// Modelo de dados do app: Topic (item rankeável), Source (biblioteca de Topics) e
// Ranking (uma organização específica dos Topics de uma Source, num dos 5 tipos).
// Ver /planning-notes.md seções 1-2 para o raciocínio por trás destas decisões.

export interface Topic {
	id: string
	name: string
	img: string
	/** 1 = sem zoom */
	zoom?: number
	/** enquadramento horizontal, 0-100%, padrão 50 */
	ox?: number
	/** enquadramento vertical, 0-100%, padrão 0 (topo) */
	oy?: number
	/** tags de busca livres, não exibidas como metadado */
	tags: string[]
}

export type TopicDisplay = 'both' | 'name' | 'image' | 'sphere'

export type SourceKind = 'native' | 'local'

/** Uma biblioteca de Topics. Native = template bundado (somente leitura); local = anônima, no navegador. */
export interface Source {
	id: string
	title: string
	kind: SourceKind
	/** id da Source da qual esta foi forkada (fork-on-write ou fork explícito); null = original */
	forkedFrom: string | null
	/** tags de busca livres da própria Source (não exibidas, só usadas em busca) */
	tags: string[]
	topics: Topic[]
	createdAt: string
	updatedAt: string
}

export type RankingType = 'tier' | 'quadrant' | 'free' | 'list' | 'pairwise'

export interface TierRow {
	id: string
	label: string
	color: string
}

export interface Line {
	id: string
	kind: 'line'
	x1: number
	y1: number
	x2: number
	y2: number
	color: string
}
export interface Circle {
	id: string
	kind: 'circle'
	cx: number
	cy: number
	r: number
	color: string
}
export interface TextShape {
	id: string
	kind: 'text'
	x: number
	y: number
	text: string
	size: number
	color: string
}
export interface Arrow {
	id: string
	kind: 'arrow'
	x1: number
	y1: number
	x2: number
	y2: number
	color: string
}
export type Shape = Line | Circle | TextShape | Arrow

/** Posição de um tópico flutuando sobre um módulo: fração (0..1) do quadro do módulo. */
export interface FloatPlacement {
	fx: number
	fy: number
	z: number
}

/**
 * Onde um tópico está dentro de UM Ranking: flutuando (pos, fração do quadro) ou dentro de
 * uma linha de tier (place). Os dois são opcionais e mutuamente exclusivos; nenhum dos dois
 * presente = tópico ainda na barra lateral, sem posição.
 */
export interface Placement {
	pos?: FloatPlacement
	place?: { row: string; rank: number }
}

export interface RankingBase {
	id: string
	sourceId: string
	type: RankingType
	title: string
	display: TopicDisplay
	/** largura dos cartões de tópico, px */
	size: number
	/**
	 * Cópia congelada dos Topics da Source no momento da criação do Ranking (versionamento por
	 * snapshot imutável, seção 1 das notas). Editar/remover Topics na Source depois não afeta
	 * Rankings já criados.
	 */
	topics: Topic[]
	/** sala de compartilhamento deste Ranking neste dispositivo (metadado local, não é sincronizado) */
	share?: { room: string; /** link somente leitura: `room` é o id de leitura e nada é enviado */ readonly?: boolean }
	createdAt: string
	updatedAt: string
}

export interface TierRanking extends RankingBase {
	type: 'tier'
	rows: TierRow[]
	/** tópicos sem entrada aqui ficam na barra lateral, sem posição */
	placements: Record<string, Placement>
}

export interface QuadrantRanking extends RankingBase {
	type: 'quadrant'
	axisLabels: { top: string; bottom: string; left: string; right: string }
	placements: Record<string, Placement>
}

export interface FreeRanking extends RankingBase {
	type: 'free'
	shapes: Shape[]
	placements: Record<string, Placement>
}

export interface ListRanking extends RankingBase {
	type: 'list'
	/** ordem dos tópicos já colocados na lista, do topo ao fim; os que não estão aqui ficam na barra lateral */
	order: string[]
}

export interface Comparison {
	aId: string
	bId: string
	winnerId: string | 'tie'
	at: string
}

/** Estado (resumível) de uma ordenação por inserção binária adaptativa. Ver domain/pairwise.ts. */
export interface SortState {
	/** ids ordenados do melhor para o pior */
	sorted: string[]
	/** ids ainda não inseridos */
	pending: string[]
	/** inserção em andamento, busca binária em [lo, hi) de `sorted` */
	current: { topicId: string; lo: number; hi: number } | null
}

export interface PairwiseRanking extends RankingBase {
	type: 'pairwise'
	sortState: SortState
	comparisons: Comparison[]
	/** preenchido quando a ordenação termina */
	result: { topicId: string; rank: number }[] | null
}

export type Ranking = TierRanking | QuadrantRanking | FreeRanking | ListRanking | PairwiseRanking

export const RANKING_TYPE_LABEL: Record<RankingType, string> = {
	tier: 'Tierlist',
	quadrant: 'Quadrante',
	free: 'Área livre',
	list: 'Lista ordenada',
	pairwise: 'Comparação (Elo)',
}

export const RANKING_TYPE_ICON: Record<RankingType, string> = {
	tier: '☰',
	quadrant: '✚',
	free: '✎',
	list: '≡',
	pairwise: '⇄',
}

export const RANKING_TYPE_DESC: Record<RankingType, string> = {
	tier: 'Distribua os itens em níveis (S, A, B…). O formato clássico e mais rápido.',
	quadrant: 'Posicione cada item num plano com dois eixos opostos, como “sério ↔ engraçado”.',
	free: 'Quadro livre: solte os itens onde quiser e desenhe linhas, setas e textos.',
	list: 'Uma lista numerada: arraste os itens para a posição exata, do 1º ao último.',
	pairwise: 'Compare dois itens por vez; o app descobre a ordem sozinho, sem você precisar decidir tudo de uma vez.'
}
