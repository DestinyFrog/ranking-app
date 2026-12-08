// Compartilhar um Ranking (gera o link) e abrir um Ranking compartilhado por outra pessoa.
import * as Y from 'yjs'
import { db } from '#lib/domain/db'
import type { Ranking } from '#lib/domain/types'
import { toB64, fromB64 } from './b64'
import { docToRanking, fetchRoom, localIdentity, toDocShape } from './sync.svelte'
import { childMap, syncMap } from './ymap'

export const shareUrl = (room: string) => `${location.origin}/s/${room}`
export const viewUrl = (view: string) => `${location.origin}/v/${view}`

/** Pede ao servidor o id do link somente leitura da sala (criado na primeira vez). */
export async function viewLink(room: string): Promise<string> {
	const res = await fetch(`/api/rooms/${room}/view`, { method: 'POST' })
	if (!res.ok) throw new Error('Não foi possível criar o link somente leitura')
	return viewUrl(((await res.json()) as { view: string }).view)
}

/** Publica o Ranking no Turso e devolve o id da sala. Quem faz isso passa a sincronizar com ela. */
export async function shareRanking(ranking: Ranking): Promise<string> {
	const doc = new Y.Doc()
	doc.transact(() => {
		syncMap(doc.getMap('ranking'), structuredClone(toDocShape(ranking)) as never)
		// as posições de quem compartilha viram o ranking dele; quem entrar começa do zero
		const placements = (ranking as Ranking & { placements?: object }).placements
		if (placements) syncMap(childMap(doc.getMap('pl'), localIdentity().by), structuredClone(placements) as never, true)
	})
	const state = Y.encodeStateAsUpdate(doc)
	const res = await fetch('/api/rooms', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ update: toB64(state) })
	})
	if (!res.ok) throw new Error('Não foi possível criar o link de compartilhamento')
	const { room, seq } = (await res.json()) as { room: string; seq: number }
	await db.rooms.put({ room, state, cursor: seq })
	return room
}

/** Baixa a sala, cria (ou reaproveita) a cópia local e devolve a rota do Ranking. */
export async function openShared(room: string, readonly = false): Promise<string> {
	const r = await fetchRoom(room, -1, readonly)
	if (!r?.snapshot) throw new Error('Ranking compartilhado não encontrado')
	const doc = new Y.Doc()
	Y.applyUpdate(doc, fromB64(r.snapshot))
	for (const u of r.updates) Y.applyUpdate(doc, fromB64(u))
	const ranking = docToRanking(doc.getMap('ranking'), { room, ...(readonly && { readonly: true }) })
	if (!ranking.id || !ranking.type) throw new Error('Ranking compartilhado inválido')
	const existing = await db.rankings.get(ranking.id)
	await db.transaction('rw', db.rankings, db.rooms, async () => {
		await db.rankings.put(existing ? { ...existing, share: readonly ? (existing.share ?? ranking.share) : { room } } : ranking)
		if (!(await db.rooms.get(room))) await db.rooms.put({ room, state: Y.encodeStateAsUpdate(doc), cursor: r.seq })
	})
	return `/source/${ranking.sourceId}/ranking/${ranking.id}`
}
