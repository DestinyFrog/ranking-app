// Sincronização de um Ranking compartilhado: o Ranking do Workspace é espelhado num Y.Doc, os
// updates Yjs vão por POST para um log no Turso e os outros clientes buscam os novos por polling
// (o Turso não tem push). O Y.Doc fica guardado no Dexie (tabela `rooms`) para funcionar offline.
import * as Y from 'yjs'
import { db } from '#lib/domain/db'
import type { Ranking } from '#lib/domain/types'
import type { Workspace } from '#lib/state/workspace.svelte'
import { createContest } from './contest.svelte'
import { fromB64, toB64 } from './b64'
import { fromMap, syncMap } from './ymap'

/** Quem mexeu por último em cada tópico (topicId -> cor/id do autor). Reativo; vazio fora de um ranking compartilhado. */
export type Editor = { by: string; color: string }
export const lastEditors = $state<{ map: Record<string, Editor>; me: string; color: string; colors: Record<string, string> }>({
	map: {},
	me: '',
	color: '',
	colors: {}
})

/** Identidade anônima deste dispositivo: id + cor estáveis (localStorage). */
function localIdentity(): Editor {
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
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Ids de tópicos que diferem entre o documento atual e o novo estado local. */
function changedTopics(cur: Plain, next: Plain): string[] {
	const out = new Set<string>()
	const diffById = (a: Plain = {}, b: Plain = {}) => {
		for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[id], b[id])) out.add(id)
	}
	diffById(cur.placements as Plain, next.placements as Plain)
	const byId = (l: unknown) => Object.fromEntries(((l as { id: string }[]) ?? []).map((t) => [t.id, t]))
	diffById(byId(cur.topics), byId(next.topics))
	const co = (cur.order as string[]) ?? []
	const no = (next.order as string[]) ?? []
	no.forEach((id, i) => co[i] !== id && out.add(id))
	return [...out]
}

export type SyncStatus = 'connecting' | 'synced' | 'offline' | 'gone'

const POLL_MS = 2000
const POLL_HIDDEN_MS = 10000
const PUSH_DEBOUNCE_MS = 300
const MAX_BACKOFF_MS = 15000

/** `share` é metadado local (qual sala este dispositivo usa), nunca vai para o documento. */
export const toDocShape = ({ share: _s, ...rest }: Ranking) => rest

export const docToRanking = (root: Y.Map<unknown>, share: Ranking['share']): Ranking => ({
	...(fromMap(root) as unknown as Ranking),
	share
})

export async function fetchRoom(room: string, after: number) {
	const res = await fetch(`/api/rooms/${room}?after=${after}`, { cache: 'no-store' })
	if (res.status === 404) return null
	if (!res.ok) throw new Error(`HTTP ${res.status}`)
	return (await res.json()) as { snapshot?: string; updates: string[]; seq: number }
}

export function startSync(ws: Workspace, room: string) {
	const doc = new Y.Doc()
	const root = doc.getMap<unknown>('ranking')
	const last = doc.getMap<Editor>('last')
	/** cor de cada participante nesta sala (by -> cor), escolhida para ficar distante das demais */
	const users = doc.getMap<string>('users')
	const me = localIdentity()
	lastEditors.me = me.by
	const readLast = () => {
		lastEditors.color = users.get(me.by) ?? ''
		lastEditors.colors = Object.fromEntries(users.entries())
		lastEditors.map = Object.fromEntries([...last.entries()].map(([id, e]) => [id, { by: e.by, color: users.get(e.by) ?? e.color }]))
	}
	last.observe(readLast)
	users.observe(readLast)

	/** Garante uma cor para este dispositivo na sala (depois de conhecer quem já está nela). */
	function ensureColor() {
		let c = users.get(me.by)
		if (!c) {
			c = hslToHex(pickHue([...users.values()].map(hueOf), me.by))
			users.set(me.by, c)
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

	const contest = createContest(doc, ws, me, (id) => lastEditors.map[id])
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

	function applyRemoteToState() {
		if (!remoteChanged) return
		remoteChanged = false
		ws.state.ranking = docToRanking(root, share())
	}

	async function push() {
		if (!pending.length) return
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
		const r = await fetchRoom(room, cursor)
		if (!r) {
			info.status = 'gone'
			return false
		}
		if (r.snapshot) Y.applyUpdate(doc, fromB64(r.snapshot), 'remote')
		for (const u of r.updates) Y.applyUpdate(doc, fromB64(u), 'remote')
		cursor = Math.max(cursor, r.seq)
		ensureColor()
		contest.markReady()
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
			pending.push(Y.encodeStateAsUpdate(doc))
			ws.state.ranking = docToRanking(root, share())
			ensureColor()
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
			const snap = $state.snapshot(ws.state.ranking) as Ranking
			if (cursor < 0 && root.size === 0) return // ainda não baixou a sala: não sobrescrever com estado local
			const next = toDocShape(structuredClone(snap)) as unknown as Plain
			if (!me.color) return // ainda sem cor na sala (não baixou o documento)
			const changed = changedTopics(fromMap(root), next)
			doc.transact(() => {
				syncMap(root, next as never)
				for (const id of changed) last.set(id, me)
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
			if (!/^#[0-9a-f]{6}$/i.test(color)) return
			me.color = color
			doc.transact(() => users.set(me.by, color), 'local')
		},
		destroy() {
			dead = true
			stopLocal?.()
			lastEditors.map = {}
			contest.destroy()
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
