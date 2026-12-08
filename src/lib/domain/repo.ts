// Camada de domínio: acesso a dados + regras de negócio (fork-on-write, snapshot imutável de
// Ranking). As rotas/componentes nunca tocam `db` diretamente — sempre passam por aqui.
// Ver planning-notes.md seções 1-2 para as decisões por trás de cada regra.

import { db } from './db'
import { newId } from './id'
import { isExternalUrl, placeholder } from './image'
import { getNativeTemplate, nativeTemplates, type NativeTemplate } from './native-templates'
import { createSortState } from './pairwise'
import type {
	FreeRanking,
	ListRanking,
	PairwiseRanking,
	QuadrantRanking,
	Ranking,
	RankingType,
	Source,
	TierRanking,
	Topic
} from './types'

const now = () => new Date().toISOString()

function materializeNative(t: NativeTemplate): Source {
	return {
		id: t.id,
		title: t.name,
		kind: 'native',
		forkedFrom: null,
		tags: [],
		topics: t.topics.map((topic, i) => ({ ...topic, id: `${t.id}-${i}`, tags: topic.tags ?? [] })),
		createdAt: '1970-01-01T00:00:00.000Z',
		updatedAt: '1970-01-01T00:00:00.000Z'
	}
}

export interface LibraryEntry {
	source: Source
	topicCount: number
	/** quantos Rankings desta Source existem, por tipo (só tipos com pelo menos 1 aparecem) */
	rankingCounts: Partial<Record<RankingType, number>>
	/** última atividade (edição da biblioteca ou de um ranking dela), para ordenar por recentes */
	lastActivity: string
}

/** Catálogo da tela de biblioteca: templates nativos + Sources locais do navegador. */
export async function listLibrary(): Promise<LibraryEntry[]> {
	const locals = await db.sources.toArray()
	const natives = nativeTemplates.map(materializeNative)
	const allRankings = await db.rankings.toArray()
	const countsBySource = new Map<string, Partial<Record<RankingType, number>>>()
	const activity = new Map<string, string>()
	for (const r of allRankings) {
		if (r.updatedAt > (activity.get(r.sourceId) ?? '')) activity.set(r.sourceId, r.updatedAt)
		const counts = countsBySource.get(r.sourceId) ?? {}
		counts[r.type] = (counts[r.type] ?? 0) + 1
		countsBySource.set(r.sourceId, counts)
	}
	return [...locals, ...natives].map((source) => ({
		source,
		topicCount: source.topics.length,
		rankingCounts: countsBySource.get(source.id) ?? {},
		lastActivity: [source.updatedAt, activity.get(source.id) ?? ''].sort().pop()!
	}))
}

export async function getSource(id: string): Promise<Source | undefined> {
	const native = getNativeTemplate(id)
	if (native) return materializeNative(native)
	return db.sources.get(id)
}

export async function createLocalSource(title: string): Promise<Source> {
	const source: Source = {
		id: newId('s-'),
		title: title.trim() || 'Nova biblioteca',
		kind: 'local',
		forkedFrom: null,
		tags: [],
		topics: [],
		createdAt: now(),
		updatedAt: now()
	}
	await db.sources.put(source)
	return source
}

/** Fork explícito (tela de biblioteca): copia (todos ou alguns) Topics para uma Source local nova. */
export async function forkSource(sourceId: string, title: string, topicIds?: string[]): Promise<Source> {
	const base = await getSource(sourceId)
	if (!base) throw new Error('Source não encontrada')
	const topics = (topicIds ? base.topics.filter((t) => topicIds.includes(t.id)) : base.topics).map(cloneTopic)
	const source: Source = {
		id: newId('s-'),
		title: title.trim() || `${base.title} (cópia)`,
		kind: 'local',
		forkedFrom: sourceId,
		tags: [...base.tags],
		topics,
		createdAt: now(),
		updatedAt: now()
	}
	await db.sources.put(source)
	return source
}

/** Imagens de tópico são só URLs http(s); qualquer outra coisa vira o placeholder com a inicial. */
const imageOrPlaceholder = (img: string, name: string) => (isExternalUrl(img.trim()) ? img.trim() : placeholder(name))

const cloneTopic = (t: Topic): Topic => ({ ...t, tags: [...t.tags] })

/**
 * Fork-on-write (seção 2): qualquer mutação de Topic numa Source que não é editável no lugar
 * (hoje só as nativas; no futuro também Sources públicas de outra conta) cria uma cópia local
 * antes de aplicar a mutação. Devolve a Source (já escrevível) onde a mutação deve ser aplicada.
 */
async function ensureWritable(sourceId: string): Promise<Source> {
	const source = await getSource(sourceId)
	if (!source) throw new Error('Source não encontrada')
	if (source.kind === 'local') return source
	const fork = await forkSource(sourceId, source.title)
	return fork
}

export interface TopicInput {
	name: string
	img: string
	zoom?: number
	ox?: number
	oy?: number
	tags?: string[]
}

/** Monta um Topic novo a partir do formulário (id novo, imagem ou placeholder). */
export function buildTopic(input: TopicInput, id = newId('t-')): Topic {
	const name = input.name.trim()
	return {
		id,
		name,
		img: imageOrPlaceholder(input.img, name),
		...(input.zoom !== undefined && input.zoom !== 1 && { zoom: input.zoom }),
		...(input.ox !== undefined && input.ox !== 50 && { ox: input.ox }),
		...(input.oy !== undefined && input.oy !== 0 && { oy: input.oy }),
		tags: input.tags ?? []
	}
}

/** Devolve o id efetivo da Source (pode ter mudado por fork-on-write) e o Topic criado. */
export async function addTopic(sourceId: string, input: TopicInput, id?: string): Promise<{ sourceId: string; topic: Topic }> {
	const source = await ensureWritable(sourceId)
	const topic = buildTopic(input, id)
	source.topics.push(topic)
	source.updatedAt = now()
	await db.sources.put(source)
	return { sourceId: source.id, topic }
}

/**
 * Acrescenta um Topic a um Ranking já existente (aberto, possivelmente compartilhado). Sem entrada
 * em `placements` ele aparece na barra lateral; list/pairwise precisam entrar na ordem/fila.
 */
export function addTopicToRanking(ranking: Ranking, topic: Topic): void {
	if (ranking.topics.some((t) => t.id === topic.id)) return
	ranking.topics.push(topic)
	if (ranking.type === 'list') ranking.order.push(topic.id)
	else if (ranking.type === 'pairwise') {
		ranking.sortState.pending.push(topic.id)
		ranking.result = null // reabre a comparação para encaixar o novo tópico
	}
}

/** Tira um Topic só deste Ranking (a Source não é tocada): some de topics, posições, ordem e comparações. */
export function removeTopicFromRanking(ranking: Ranking, topicId: string): void {
	const i = ranking.topics.findIndex((t) => t.id === topicId)
	if (i < 0) return
	ranking.topics.splice(i, 1)
	if ('placements' in ranking) delete ranking.placements[topicId]
	if (ranking.type === 'list') ranking.order = ranking.order.filter((id) => id !== topicId)
	else if (ranking.type === 'pairwise') {
		const st = ranking.sortState
		st.pending = st.pending.filter((id) => id !== topicId)
		const at = st.sorted.indexOf(topicId)
		if (at >= 0) {
			st.sorted.splice(at, 1)
			if (st.current) {
				if (at < st.current.lo) st.current.lo--
				if (at < st.current.hi) st.current.hi--
			}
		}
		if (st.current?.topicId === topicId) st.current = null
		ranking.comparisons = ranking.comparisons.filter((c) => c.aId !== topicId && c.bId !== topicId)
		if (ranking.result) ranking.result = ranking.result.filter((r) => r.topicId !== topicId)
	}
}

export async function updateTopic(
	sourceId: string,
	topicId: string,
	patch: Partial<TopicInput>
): Promise<{ sourceId: string }> {
	const source = await ensureWritable(sourceId)
	const t = source.topics.find((x) => x.id === topicId)
	if (!t) throw new Error('Tópico não encontrado')
	if (patch.name !== undefined && patch.name.trim()) t.name = patch.name.trim()
	if (patch.img !== undefined) t.img = patch.img === t.img ? t.img : imageOrPlaceholder(patch.img, t.name)
	if (patch.zoom !== undefined) {
		if (patch.zoom === 1) delete t.zoom
		else t.zoom = patch.zoom
	}
	if (patch.ox !== undefined) {
		if (patch.ox === 50) delete t.ox
		else t.ox = patch.ox
	}
	if (patch.oy !== undefined) {
		if (patch.oy === 0) delete t.oy
		else t.oy = patch.oy
	}
	if (patch.tags !== undefined) t.tags = patch.tags
	source.updatedAt = now()
	await db.sources.put(source)
	return { sourceId: source.id }
}

export async function removeTopic(sourceId: string, topicId: string): Promise<{ sourceId: string }> {
	const source = await ensureWritable(sourceId)
	source.topics = source.topics.filter((t) => t.id !== topicId)
	source.updatedAt = now()
	await db.sources.put(source)
	return { sourceId: source.id }
}

export async function updateSourceMeta(
	sourceId: string,
	patch: { title?: string; tags?: string[] }
): Promise<{ sourceId: string }> {
	const source = await ensureWritable(sourceId)
	if (patch.title !== undefined && patch.title.trim()) source.title = patch.title.trim()
	if (patch.tags !== undefined) source.tags = patch.tags
	source.updatedAt = now()
	await db.sources.put(source)
	return { sourceId: source.id }
}

export async function deleteSource(id: string): Promise<void> {
	await db.transaction('rw', db.sources, db.rankings, async () => {
		await db.sources.delete(id)
		const rankings = await db.rankings.where('sourceId').equals(id).toArray()
		await db.rankings.bulkDelete(rankings.map((r) => r.id))
	})
}

export async function listRankings(sourceId: string): Promise<Ranking[]> {
	return db.rankings.where('sourceId').equals(sourceId).toArray()
}

export async function getRanking(id: string): Promise<Ranking | undefined> {
	return db.rankings.get(id)
}

const DEFAULT_TIER_ROWS = [
	{ label: 'S', color: '#ff7f7f' },
	{ label: 'A', color: '#ffbf7f' },
	{ label: 'B', color: '#ffdf7f' },
	{ label: 'C', color: '#ffff7f' },
	{ label: 'D', color: '#bfff7f' }
]

/** Cria um Ranking tirando uma cópia congelada dos Topics atuais da Source (snapshot imutável). */
export async function createRanking(sourceId: string, type: RankingType, title: string): Promise<Ranking> {
	const source = await getSource(sourceId)
	if (!source) throw new Error('Source não encontrada')
	const topics = source.topics.map(cloneTopic)
	const base = {
		id: newId('r-'),
		sourceId,
		title: title.trim() || 'Novo ranking',
		display: 'both' as const,
		size: 74,
		topics,
		createdAt: now(),
		updatedAt: now()
	}
	let ranking: Ranking
	if (type === 'tier') {
		ranking = {
			...base,
			type: 'tier',
			rows: DEFAULT_TIER_ROWS.map((r) => ({ id: newId('row-'), ...r })),
			placements: {}
		} satisfies TierRanking
	} else if (type === 'quadrant') {
		ranking = {
			...base,
			type: 'quadrant',
			axisLabels: { top: 'Característica A', bottom: 'Característica B', left: 'Característica C', right: 'Característica D' },
			placements: {}
		} satisfies QuadrantRanking
	} else if (type === 'free') {
		ranking = { ...base, type: 'free', shapes: [], placements: {} } satisfies FreeRanking
	} else if (type === 'list') {
		ranking = { ...base, type: 'list', order: topics.map((t) => t.id) } satisfies ListRanking
	} else {
		ranking = {
			...base,
			type: 'pairwise',
			sortState: createSortState(topics.map((t) => t.id)),
			comparisons: [],
			result: null
		} satisfies PairwiseRanking
	}
	await db.rankings.put(ranking)
	return ranking
}

export async function updateRanking(ranking: Ranking): Promise<void> {
	ranking.updatedAt = now()
	await db.rankings.put(ranking)
}

export async function renameRanking(id: string, title: string): Promise<void> {
	const r = await db.rankings.get(id)
	if (!r || !title.trim()) return
	r.title = title.trim()
	r.updatedAt = now()
	await db.rankings.put(r)
}

/**
 * Importa um ranking exportado: cria uma biblioteca local com os tópicos dele (mesmos ids, para as
 * posições continuarem valendo) e um ranking novo apontando para ela. Nunca vem compartilhado.
 */
export async function importRanking(data: Ranking): Promise<{ source: Source; ranking: Ranking }> {
	const { share: _share, ...rest } = structuredClone(data)
	const source: Source = {
		id: newId('s-'),
		title: data.title.trim() || 'Ranking importado',
		kind: 'local',
		forkedFrom: null,
		tags: [],
		topics: rest.topics.map(cloneTopic),
		createdAt: now(),
		updatedAt: now()
	}
	const ranking = { ...rest, id: newId('r-'), sourceId: source.id, createdAt: now(), updatedAt: now() } as Ranking
	await db.sources.put(source)
	await db.rankings.put(ranking)
	return { source, ranking }
}

/** Duplica um ranking (cópia independente, não compartilhada) para testar outra versão. */
export async function duplicateRanking(id: string): Promise<Ranking | undefined> {
	const r = await db.rankings.get(id)
	if (!r) return
	const { share: _share, ...rest } = structuredClone(r)
	const copy = { ...rest, id: newId('r-'), title: `${r.title} (cópia)`.slice(0, 60), createdAt: now(), updatedAt: now() } as Ranking
	await db.rankings.put(copy)
	return copy
}

export async function deleteRanking(id: string): Promise<void> {
	const r = await db.rankings.get(id)
	await db.rankings.delete(id)
	if (r?.share) await db.rooms.delete(r.share.room)
}

/** Desfaz uma exclusão de ranking (recoloca o objeto como estava). */
export async function restoreRanking(ranking: Ranking): Promise<void> {
	await db.rankings.put(ranking)
}
