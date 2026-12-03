// Estado reativo de um Workspace aberto (um Ranking específico). Substitui o `board` global
// único do protótipo antigo por uma instância por rota, já que agora cada Ranking vive na sua
// própria página (/source/[id]/ranking/[rid]) e pode haver mais de uma aberta (abas diferentes).
import { updateRanking } from '#lib/domain/repo'
import type { Ranking } from '#lib/domain/types'

export function createWorkspace(initial: Ranking) {
	const state = $state({
		ranking: initial,
		/** contador de z-index compartilhado entre tópicos e formas desta sessão (não persistido) */
		z: 0,
		/** incrementado pelo ResizeObserver (ação `frame`) para recalcular posições em % no resize */
		frames: 0,
		/** tópico armado para receber uma imagem colada (Ctrl+V) */
		pasteId: null as string | null,
		/** tópico com o editor aberto (duplo clique / botão direito) */
		editId: null as string | null
	})

	const frameEl = () =>
		document.querySelector<HTMLElement>('[data-plane="main"]') ?? document.querySelector<HTMLElement>('[data-frame="main"]')

	function frame(node: HTMLElement) {
		const ro = new ResizeObserver(() => state.frames++)
		ro.observe(node)
		return { destroy: () => ro.disconnect() }
	}

	return { state, frame, frameEl }
}

/** Estado do autosave local (mostrado no cabeçalho). */
export const saveStatus = $state<{ status: 'saved' | 'saving' | 'error' }>({ status: 'saved' })

export type Workspace = ReturnType<typeof createWorkspace>

/**
 * Autosave local com debounce curto: qualquer mudança (inclusive soltar um tópico) regrava.
 * Precisa ser chamada de forma síncrona no topo do <script> do componente de rota (nunca de
 * dentro de um `async`/depois de um `await`, como dentro do loader que busca o Ranking) —
 * `$effect` só pode ser registrado durante a inicialização do componente. Por isso recebe uma
 * função getter (o Workspace pode ainda não existir quando o efeito é registrado).
 */
export function setupAutosave(getWorkspace: () => Workspace | null) {
	let saveTimer: ReturnType<typeof setTimeout>
	let lastRankingId: string | null = null

	const persist = async () => {
		const ws = getWorkspace()
		if (!ws) return
		saveStatus.status = 'saving'
		try {
			await updateRanking(structuredClone($state.snapshot(ws.state.ranking)) as Ranking)
			saveStatus.status = 'saved'
		} catch {
			saveStatus.status = 'error'
		}
	}

	$effect(() => {
		const ws = getWorkspace()
		if (!ws) return
		// lê tudo (serializando) para o efeito reagir a qualquer mudança profunda do ranking
		const json = JSON.stringify(ws.state.ranking)
		if (ws.state.ranking.id !== lastRankingId) {
			// acabou de carregar (ou trocou de ranking): não há nada nosso para salvar ainda
			lastRankingId = ws.state.ranking.id
			return
		}
		void json
		saveStatus.status = 'saving'
		clearTimeout(saveTimer)
		saveTimer = setTimeout(persist, 150)
	})

	// fechar/recarregar/trocar de aba logo após soltar: grava na hora
	$effect(() => {
		const flush = () => {
			clearTimeout(saveTimer)
			persist()
		}
		const onVis = () => document.visibilityState === 'hidden' && flush()
		window.addEventListener('pagehide', flush)
		document.addEventListener('visibilitychange', onVis)
		return () => {
			window.removeEventListener('pagehide', flush)
			document.removeEventListener('visibilitychange', onVis)
		}
	})
}
