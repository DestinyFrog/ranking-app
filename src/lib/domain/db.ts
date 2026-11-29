// Persistência local via Dexie (IndexedDB) — substitui o localStorage do protótipo antigo:
// sem cota tão apertada e não bloqueia a thread principal (ver planning-notes.md seção 5).
import Dexie, { type EntityTable } from 'dexie'
import type { Ranking, Source } from './types'

class RankingDB extends Dexie {
	sources!: EntityTable<Source, 'id'>
	rankings!: EntityTable<Ranking, 'id'>

	constructor() {
		super('ranking-app')
		this.version(1).stores({
			sources: 'id, title',
			rankings: 'id, sourceId, type',
		})
	}
}

export const db = new RankingDB()
