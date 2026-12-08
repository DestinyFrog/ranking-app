// Sincronização de um Ranking compartilhado: o Ranking do Workspace é espelhado num Y.Doc, os
// updates Yjs vão por POST para um log no Turso e os outros clientes buscam os novos por polling
// (o Turso não tem push). O Y.Doc fica guardado no Dexie (tabela `rooms`) para funcionar offline.
import * as Y from 'yjs'
import { db } from '#lib/domain/db'
import type { Placement, Ranking } from '#lib/domain/types'
import type { Workspace } from '#lib/state/workspace.svelte'
import { fromB64, toB64 } from './b64'
import { fromMap, syncMap, childMap, patchInto, deepEqual } from './ymap'

/**
 * Estado reativo do ranking compartilhado aberto. Cada pessoa tem o seu próprio ranking (as posições
 * ficam em `pl[by]` no documento); aqui ficam as posições das OUTRAS pessoas e as cores de todos.
 * Vazio fora de um ranking compartilhado.
 */
export type Editor = { by: string; color: string }
export type Placements = Record<string, Placement>
export const peers = $state<{ me: string; color: string; colors: Record<string, string>; placements: Record<string, Placements> }>({
	me: '',
	color: '',
	colors: {},
	placements: {}
})

/** Identidade anônima deste dispositivo: id + cor estáveis (localStorage). */
export function localIdentity(): Editor {
	try {
		const raw = localStorage.getItem('tier-editor')
		if (raw) return JSON.parse(raw) as Editor
	} catch {
		/* sem storage: identidade só desta sessão */
	}
	const id: Editor = { by: Math.random().toString(36).slice(2, 10), color: '' }
	try {
		localStorage.setItem('tier-editor', JSON.stringify(id))
	} catch {
		/* ignora */
	}
	return id
}

/** Matiz (0-359) mais distante dos já usados na sala; sem ninguém ainda, parte de um matiz derivado do id. */
function pickHue(used: number[], seed: string): number {
	if (!used.length) return [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)
	let best = 0
	let bestDist = -1
	for (let h = 0; h < 360; h += 10) {
		const d = Math.min(...used.map((u) => Math.min(Math.abs(h - u), 360 - Math.abs(h - u))))
		if (d > bestDist) [best, bestDist] = [h, d]
	}
	return best
}
const hslToHex = (h: number, s = 0.9, l = 0.58) => {
	const a = s * Math.min(l, 1 - l)
	const f = (n: number) => {
		const k = (n + h / 30) % 12
		return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
			.toString(16)
			.padStart(2, '0')
	}
	return `#${f(0)}${f(8)}${f(4)}`
}
/** matiz (0-359) de uma cor #rrggbb */
const hueOf = (c: string) => {
	const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c)
	if (!m) return 0
	const [r, g, b] = [1, 2, 3].map((i) => parseInt(m[i], 16) / 255)
	const max = Math.max(r, g, b)
	const d = max - Math.min(r, g, b)
	if (!d) return 0
	const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
	return Math.round((h * 60 + 360) % 360)
}

type Plain = Record<string, unknown>

export type SyncStatus = 'connecting' | 'synced' | 'offline' | 'gone'

const POLL_MS = 2000
const POLL_HIDDEN_MS = 10000
const PUSH_DEBOUNCE_MS = 300
const MAX_BACKOFF_MS = 15000

/** `share` é metadado local (qual sala este dispositivo usa), nunca vai para o documento. */
export const toDocShape = ({ share: _s, ...rest }: Ranking) => {
	const { placements: _p, ...doc } = rest as Ranking & { placements?: Placements }
	return doc
}

const placementsIn = (r: Ranking): Placements | undefined => ('placements' in r ? r.placements : undefined)
const hasPlacements = (r: Pick<Ranking, 'type'>) => r.type === 'tier' || r.type === 'quadrant' || r.type === 'free'

/** O Ranking local: partes compartilhadas vêm do documento; `placements` é sempre o do próprio usuário. */
export const docToRanking = (root: Y.Map<unknown>, share: Ranking['share'], mine: Placements = {}): Ranking => {
	const r = fromMap(root) as unknown as Ranking
	return { ...r, ...(hasPlacements(r) && { placements: mine }), share } as Ranking
}

/** Posições de um usuário no documento (`pl[by]`, mapa plano topicId -> Placement). */
export const placementsOf = (pl: Y.Map<unknown>, by: string): Placements => {
	const m = pl.get(by)
	return m instanceof Y.Map ? (m.toJSON() as Placements) : {}
}

export async function fetchRoom(room: string, after: number, readonly = false) {
	const res = await fetch(`/api/${readonly ? 'view' : 'rooms'}/${room}?after=${after}`, { cache: 'no-store' })
	if (res.status === 404) return null
	if (!res.ok) throw new Error(`HTTP ${res.status}`)
	return (await res.json()) as { snapshot?: string; updates: string[]; seq: number }
}

/** `readonly`: link somente leitura — só busca; nunca envia nada nem entra na sala com cor/posições. */
export function startSync(ws: Workspace, room: string, readonly = false) {
	const doc = new Y.Doc()
	const root = doc.getMap<unknown>('ranking')
	/** posições de cada participante: by -> (topicId -> Placement) */
	const pl = doc.getMap<unknown>('pl')
	/** cor de cada participante nesta sala (by -> cor), escolhida para ficar distante das demais */
	const users = doc.getMap<string>('users')
	const me = localIdentity()
	peers.me = me.by
	const readPeers = () => {
		peers.color = users.get(me.by) ?? ''
		const colors = Object.fromEntries(users.entries())
		if (!deepEqual($state.snapshot(peers.colors), colors)) peers.colors = colors
		const next = Object.fromEntries([...pl.keys()].filter((by) => by !== me.by).map((by) => [by, placementsOf(pl, by)]))
		// só troca o que mudou: reatribuir tudo faz os fantasmas dos outros re-renderizarem (piscarem)
		for (const by of Object.keys(peers.placements)) if (!(by in next)) delete peers.placements[by]
		for (const [by, p] of Object.entries(next)) if (!deepEqual($state.snapshot(peers.placements[by]), p)) peers.placements[by] = p
	}
	pl.observeDeep(readPeers)
	users.observe(readPeers)

	/** Garante uma cor para este dispositivo na sala (depois de conhecer quem já está nela). */
	function ensureColor() {
		let c = users.get(me.by)
		if (!c) {
			c = hslToHex(pickHue([...users.values()].map(hueOf), me.by))
			// origem 'local': precisa ir para o servidor. Se ficasse de fora, os updates seguintes deste
			// cliente dependeriam de um update que ninguém recebeu e os outros nunca os aplicariam.
			const color = c
			doc.transact(() => users.set(me.by, color), 'local')
		}
		me.color = c
	}
	const info = $state({ status: 'connecting' as SyncStatus })
	let cursor = -1
	let pending: Uint8Array[] = []
	let remoteChanged = false
	let dead = false
	let pollTimer: ReturnType<typeof setTimeout>
	let pushTimer: ReturnType<typeof setTimeout>
	let saveTimer: ReturnType<typeof setTimeout>
	let failures = 0
	let polling = false
	let stopLocal: (() => void) | undefined

	const share = () => ws.state.ranking.share
	const isGone = () => (info.status as SyncStatus) === 'gone'

	doc.on('update', (u: Uint8Array, origin: unknown) => {
		clearTimeout(saveTimer)
		saveTimer = setTimeout(persist, 300)
		if (origin === 'remote') remoteChanged = true
		else if (origin === 'local') {
			pending.push(u)
			clearTimeout(pushTimer)
			pushTimer = setTimeout(() => void tick(false), PUSH_DEBOUNCE_MS)
		}
	})

	function persist() {
		void db.rooms.put({ room, state: Y.encodeStateAsUpdate(doc), cursor })
	}

	/** posições do próprio usuário: o estado local manda (o documento só as espelha) */
	const mine = () => $state.snapshot(placementsIn(ws.state.ranking) ?? placementsOf(pl, me.by)) as Placements

	function applyRemoteToState() {
		if (!remoteChanged) return
		remoteChanged = false
		patchInto(ws.state.ranking as unknown as Plain, docToRanking(root, share(), mine()) as unknown as Plain)
	}

	async function push() {
		if (readonly || !pending.length) return
		const body = pending
		pending = []
		const res = await fetch(`/api/rooms/${room}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ update: toB64(Y.mergeUpdates(body)) })
		}).catch(() => null)
		if (!res?.ok) {
			pending = [...body, ...pending]
			if (res?.status === 404) info.status = 'gone'
			throw new Error('push falhou')
		}
	}

	async function pullAll() {
		const r = await fetchRoom(room, cursor, readonly)
		if (!r) {
			info.status = 'gone'
			return false
		}
		if (r.snapshot) Y.applyUpdate(doc, fromB64(r.snapshot), 'remote')
		for (const u of r.updates) Y.applyUpdate(doc, fromB64(u), 'remote')
		cursor = Math.max(cursor, r.seq)
		if (!readonly) ensureColor()
		applyRemoteToState()
		return true
	}

	/** Um ciclo: envia o que está pendente e busca o que há de novo. */
	async function tick(reschedule: boolean) {
		if (dead || isGone()) return
		if (reschedule) {
			if (polling) return
			polling = true
		}
		try {
			await push()
			if (reschedule || cursor < 0) {
				if (!(await pullAll())) return
			}
			failures = 0
			if (!isGone()) info.status = 'synced'
		} catch {
			failures++
			info.status = 'offline'
		} finally {
			if (reschedule) polling = false
		}
		if (reschedule && !dead && !isGone()) {
			const base = document.visibilityState === 'hidden' ? POLL_HIDDEN_MS : POLL_MS
			pollTimer = setTimeout(() => void tick(true), Math.min(base * 2 ** Math.min(failures, 4), MAX_BACKOFF_MS))
		}
	}

	async function start() {
		const saved = await db.rooms.get(room)
		if (dead) return
		if (saved) {
			Y.applyUpdate(doc, saved.state, 'init')
			cursor = saved.cursor
			// reenvia tudo o que este dispositivo tem (inclusive edições feitas offline): o merge é idempotente
			if (!readonly) pending.push(Y.encodeStateAsUpdate(doc))
			ws.state.ranking = docToRanking(root, share(), mine())
			if (!readonly) ensureColor()
		}
		await tick(false)
		if (dead) return
		if (cursor < 0 && !isGone()) await tick(false) // 1ª tentativa de baixar a sala falhou
		if (dead || isGone()) return
		void tick(true)
	}

	// espelha edições locais no documento (reage a qualquer mudança profunda do Ranking)
	stopLocal = $effect.root(() => {
		$effect(() => {
			if (readonly) return
			const snap = $state.snapshot(ws.state.ranking) as Ranking
			if (cursor < 0 && root.size === 0) return // ainda não baixou a sala: não sobrescrever com estado local
			const next = toDocShape(structuredClone(snap)) as unknown as Plain
			if (!me.color) return // ainda sem cor na sala (não baixou o documento)
			doc.transact(() => {
				syncMap(root, next as never)
				if (hasPlacements(snap)) syncMap(childMap(pl, me.by), (placementsIn(snap) ?? {}) as never, true)
			}, 'local')
		})
	})

	const wake = () => {
		clearTimeout(pollTimer)
		void tick(true)
	}
	window.addEventListener('online', wake)
	document.addEventListener('visibilitychange', wake)

	void start()

	return {
		info,
		/** o próprio usuário escolhe a cor com que aparece nesta sala */
		setColor(color: string) {
			if (readonly) return
			if (!/^#[0-9a-f]{6}$/i.test(color)) return
			me.color = color
			doc.transact(() => users.set(me.by, color), 'local')
		},
		destroy() {
			dead = true
			stopLocal?.()
			peers.placements = {}
			clearTimeout(pollTimer)
			clearTimeout(pushTimer)
			clearTimeout(saveTimer)
			window.removeEventListener('online', wake)
			document.removeEventListener('visibilitychange', wake)
			persist()
			doc.destroy()
		}
	}
}
