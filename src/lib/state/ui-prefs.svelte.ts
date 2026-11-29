// Preferências de UI (não são conteúdo de Ranking — seção 8 das notas: largura/lado/visibilidade
// da sidebar são preferência por usuário/sessão, não devem entrar no snapshot de um Ranking).
const KEY = 'ui:sidebar'

interface SidebarPrefs {
	width: number
	side: 'left' | 'right'
	collapsed: boolean
}

function load(): SidebarPrefs {
	try {
		const raw = localStorage.getItem(KEY)
		if (raw) return { width: 260, side: 'left', collapsed: false, ...JSON.parse(raw) }
	} catch {
		/* ignora */
	}
	return { width: 260, side: 'left', collapsed: false }
}

export const sidebar = $state<SidebarPrefs>(load())

export function persistSidebar() {
	try {
		localStorage.setItem(KEY, JSON.stringify(sidebar))
	} catch {
		/* cota cheia / bloqueado: preferência só vale para esta sessão */
	}
}
