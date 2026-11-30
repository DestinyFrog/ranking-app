// Persistência local via Dexie (IndexedDB) — substitui o localStorage do protótipo antigo:
// sem cota tão apertada e não bloqueia a thread principal (ver planning-notes.md seção 5).
import Dexie, { type EntityTable } from 'dexie'
import type { Ranking, Source } from './types'

/** Estado local de uma sala compartilhada: o Y.Doc serializado + até onde já lemos do servidor. */
export interface RoomState {
	room: string
	state: Uint8Array
	cursor: number
}

class RankingDB extends Dexie {
	sources!: EntityTable<Source, 'id'>
	rankings!: EntityTable<Ranking, 'id'>
	rooms!: EntityTable<RoomState, 'room'>

	constructor() {
		super('ranking-app')
		this.version(1).stores({
			sources: 'id, title',
			rankings: 'id, sourceId, type',
		})
		this.version(2).stores({
			sources: 'id, title',
			rankings: 'id, sourceId, type',
			rooms: 'room',
		})
	}
}

export const db = new RankingDB()
