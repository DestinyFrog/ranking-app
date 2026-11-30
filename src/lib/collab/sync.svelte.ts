// Sincronização de um Ranking compartilhado: o Ranking do Workspace é espelhado num Y.Doc, os
// updates Yjs vão por POST para um log no Turso e os outros clientes buscam os novos por polling
// (o Turso não tem push). O Y.Doc fica guardado no Dexie (tabela `rooms`) para funcionar offline.
import * as Y from 'yjs'
import { db } from '#lib/domain/db'
import type { Ranking } from '#lib/domain/types'
import type { Workspace } from '#lib/state/workspace.svelte'
import { fromB64, toB64 } from './b64'
import { fromMap, syncMap } from './ymap'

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
			doc.transact(() => syncMap(root, toDocShape(structuredClone(snap)) as never), 'local')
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
		destroy() {
			dead = true
			stopLocal?.()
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
