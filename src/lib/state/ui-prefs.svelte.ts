// Preferências de UI (não são conteúdo de Ranking — seção 8 das notas: largura/lado/visibilidade
// da sidebar são preferência por usuário/sessão, não devem entrar no snapshot de um Ranking).
const KEY = 'ui:sidebar'

interface SidebarPrefs {
	width: number
	/** altura da barra quando side === 'bottom' (análogo a width nos outros lados) */
	height: number
	side: 'left' | 'right' | 'bottom'
	collapsed: boolean
}

function load(): SidebarPrefs {
	// no celular a barra é sempre gaveta embaixo (coluna lateral não funciona bem numa tela estreita
	// de toque) e no computador é sempre esquerda/direita (ver `viewport` e `effectiveSide` nos
	// componentes que leem `sidebar.side` — é lá que isso é forçado, não dá pra escolher o
	// contrário em nenhuma das duas telas). Aqui embaixo é só o valor inicial.
	// Também começa aberta (collapsed: false) por ser mais descobrível no primeiro acesso.
	const narrow = typeof window !== 'undefined' && window.innerWidth <= 760
	const defaults: SidebarPrefs = { width: 190, height: 220, side: narrow ? 'bottom' : 'left', collapsed: false }
	try {
		const raw = localStorage.getItem(KEY)
		if (raw) return { ...defaults, ...JSON.parse(raw) }
	} catch {
		/* ignora */
	}
	return defaults
}

export const sidebar = $state<SidebarPrefs>(load())

export function persistSidebar() {
	try {
		localStorage.setItem(KEY, JSON.stringify(sidebar))
	} catch {
		/* cota cheia / bloqueado: preferência só vale para esta sessão */
	}
}

// Tela estreita (celular) ou não — Sidebar.svelte e +page.svelte do Ranking leem isso pra forçar
// a posição da barra: sempre "embaixo" no celular, sempre esquerda/direita no computador.
const narrowQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 760px)') : null
export const viewport = $state({ narrow: narrowQuery?.matches ?? false })
narrowQuery?.addEventListener('change', (e) => {
	viewport.narrow = e.matches
})

/** Tópico do Ranking aberto no modal de edição/exclusão (duplo clique no cartão). */
export const topicEdit = $state<{ id: string | null }>({ id: null })

// Dica de uso do editor de ranking: aparece até ser dispensada (preferência do dispositivo).
const HINT_KEY = 'ui:hint-dismissed'
export const hints = $state<{ dismissed: boolean }>({
	dismissed: (() => {
		try {
			return localStorage.getItem(HINT_KEY) === '1'
		} catch {
			return false
		}
	})()
})
export function dismissHint() {
	hints.dismissed = true
	try {
		localStorage.setItem(HINT_KEY, '1')
	} catch {
		/* ignora */
	}
}

/** Painel de atalhos de teclado (abre com "?"). */
export const shortcuts = $state({ open: false })

/**
 * Tópico em destaque numa lista compartilhada: clicar num cartão mostra onde cada participante o
 * colocou e escurece os demais. Clicar de novo (ou Esc) limpa.
 */
export const topicFocus = $state<{ id: string | null }>({ id: null })
export function toggleFocus(id: string) {
	topicFocus.id = topicFocus.id === id ? null : id
}

/** Participantes (de uma lista compartilhada) cujas posições estão ocultas para mim. */
export const hiddenPeers = $state<Record<string, boolean>>({})
export function togglePeer(by: string) {
	if (hiddenPeers[by]) delete hiddenPeers[by]
	else hiddenPeers[by] = true
}
