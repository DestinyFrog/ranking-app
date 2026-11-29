// Ranking "Pairwise/Elo" (seção 1.1 #4 e seção 8 das notas): em vez de Elo com pares aleatórios
// (ou comparar todos os pares possíveis, O(n²) — inviável em bibliotecas grandes), usa uma
// ordenação por inserção binária adaptativa: só pergunta os pares que realmente decidem a posição
// relativa (O(n log n) comparações), e sabe sozinha quando parar. O estado é serializável, então
// uma comparação não terminada pode ser persistida e retomada depois.

import type { SortState } from './types'

export function createSortState(topicIds: string[]): SortState {
	return { sorted: [], pending: [...topicIds], current: null }
}

export interface NextComparison {
	/** id já inserido em `sorted`, no meio da faixa de busca binária atual */
	aId: string
	/** id sendo inserido */
	bId: string
}

/**
 * Avança o estado por todos os passos triviais (lista vazia, inserção que já convergiu) e
 * devolve o próximo par a comparar, ou null se a ordenação terminou.
 */
export function nextComparison(state: SortState): NextComparison | null {
	for (;;) {
		if (!state.current) {
			const topicId = state.pending.shift()
			if (topicId === undefined) return null
			if (state.sorted.length === 0) {
				state.sorted.push(topicId)
				continue
			}
			state.current = { topicId, lo: 0, hi: state.sorted.length }
		}
		const { topicId, lo, hi } = state.current
		if (lo >= hi) {
			state.sorted.splice(lo, 0, topicId)
			state.current = null
			continue
		}
		const mid = (lo + hi) >> 1
		return { aId: state.sorted[mid], bId: topicId }
	}
}

export type Winner = 'a' | 'b' | 'tie'

/** Aplica o resultado da comparação atual (winner='a' → aId é melhor; 'b' → bId é melhor). */
export function applyComparison(state: SortState, winner: Winner) {
	if (!state.current) return
	const mid = (state.current.lo + state.current.hi) >> 1
	if (winner === 'a') state.current.lo = mid + 1
	else if (winner === 'b') state.current.hi = mid
	else {
		// empate: insere logo após o pivô, sem continuar a busca binária por essa inserção
		state.current.lo = mid + 1
		state.current.hi = mid + 1
	}
}

export const isSortComplete = (state: SortState) => state.pending.length === 0 && state.current === null

/** rank 1 = melhor colocado. Só é significativo quando isSortComplete(state). */
export const buildResult = (state: SortState) => state.sorted.map((topicId, i) => ({ topicId, rank: i + 1 }))

/** Estimativa grosseira do total de comparações (para uma barra de progresso), não um limite exato. */
export const estimateTotalComparisons = (n: number) => Math.max(0, Math.ceil(n * Math.log2(Math.max(2, n))))
