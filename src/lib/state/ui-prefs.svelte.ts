// Preferências de UI (não são conteúdo de Ranking — seção 8 das notas: largura/lado/visibilidade
// da sidebar são preferência por usuário/sessão, não devem entrar no snapshot de um Ranking).
const KEY = 'ui:sidebar'

interface SidebarPrefs {
	width: number
	side: 'left' | 'right'
	collapsed: boolean
}

function load(): SidebarPrefs {
	// no celular a barra vira uma gaveta embaixo (ver Sidebar.svelte), então começa aberta também.
	const defaults: SidebarPrefs = { width: 190, side: 'left', collapsed: false }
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
