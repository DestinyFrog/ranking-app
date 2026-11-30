// Preferências de UI (não são conteúdo de Ranking — seção 8 das notas: largura/lado/visibilidade
// da sidebar são preferência por usuário/sessão, não devem entrar no snapshot de um Ranking).
const KEY = 'ui:sidebar'

interface SidebarPrefs {
	width: number
	side: 'left' | 'right'
	collapsed: boolean
}

function load(): SidebarPrefs {
	// no celular a barra ocupava largura demais e sobrava pouco espaço pra soltar um tópico no
	// módulo — sem preferência salva ainda, começa fechada numa tela estreita (mesmo padrão do
	// protótipo antigo: no mobile as gavetas começam fechadas).
	const defaults: SidebarPrefs = { width: 190, side: 'left', collapsed: window.innerWidth < 760 }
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
