// Compartilhar um Ranking (gera o link) e abrir um Ranking compartilhado por outra pessoa.
import * as Y from 'yjs'
import { db } from '#lib/domain/db'
import type { Ranking } from '#lib/domain/types'
import { toB64, fromB64 } from './b64'
import { docToRanking, fetchRoom, localIdentity, toDocShape } from './sync.svelte'
import { childMap, syncMap } from './ymap'

export const shareUrl = (room: string) => `${location.origin}/s/${room}`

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
export async function openShared(room: string): Promise<string> {
	const r = await fetchRoom(room, -1)
	if (!r?.snapshot) throw new Error('Ranking compartilhado não encontrado')
	const doc = new Y.Doc()
	Y.applyUpdate(doc, fromB64(r.snapshot))
	for (const u of r.updates) Y.applyUpdate(doc, fromB64(u))
	const ranking = docToRanking(doc.getMap('ranking'), { room })
	if (!ranking.id || !ranking.type) throw new Error('Ranking compartilhado inválido')
	const existing = await db.rankings.get(ranking.id)
	await db.transaction('rw', db.rankings, db.rooms, async () => {
		await db.rankings.put(existing ? { ...existing, share: { room } } : ranking)
		if (!(await db.rooms.get(room))) await db.rooms.put({ room, state: Y.encodeStateAsUpdate(doc), cursor: r.seq })
	})
	return `/source/${ranking.sourceId}/ranking/${ranking.id}`
}
