// Import/export de arquivos JSON. Por enquanto só a "biblioteca" (Topics de uma Source) é
// importável — um Ranking depende de ids de Topics específicos de uma Source (snapshot imutável),
// então reimportar um Ranking isolado noutra Source é ambíguo e fica para uma próxima rodada.
import { isExternalUrl, placeholder } from './image'
import type { Ranking, Source, Topic } from './types'

export interface LibraryFile {
	version: 1
	kind: 'library'
	title: string
	topics: Pick<Topic, 'name' | 'img' | 'zoom' | 'ox' | 'oy' | 'tags'>[]
}

const slug = (s: string) =>
	s
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '') || 'ranking'

export function download(name: string, data: unknown) {
	const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
	const a = document.createElement('a')
	a.href = URL.createObjectURL(blob)
	a.download = name
	a.click()
	URL.revokeObjectURL(a.href)
}

export function downloadBlob(name: string, blob: Blob) {
	const a = document.createElement('a')
	a.href = URL.createObjectURL(blob)
	a.download = name
	a.click()
	setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export const fileSlug = slug

export function exportLibrary(source: Source) {
	const topics = source.topics.map(({ name, img, zoom, ox, oy, tags }) => ({ name, img, zoom, ox, oy, tags }))
	download(`${slug(source.title)}.library.json`, { version: 1, kind: 'library', title: source.title, topics } satisfies LibraryFile)
}

export function exportRanking(ranking: Ranking) {
	download(`${slug(ranking.title)}.ranking.json`, ranking)
}

export function parseLibraryFile(text: string): LibraryFile {
	let d: unknown
	try {
		d = JSON.parse(text)
	} catch {
		throw new Error('Arquivo não é um JSON válido')
	}
	const f = d as Partial<LibraryFile>
	if (f?.kind !== 'library' || !Array.isArray(f.topics) || !f.topics.every((t) => t && typeof t.name === 'string' && typeof t.img === 'string'))
		throw new Error('Arquivo não reconhecido (esperado uma biblioteca exportada)')
	// imagens são só links http(s): qualquer outra coisa (data URL, caminho, etc.) é descartada e vira o placeholder
	const topics = f.topics.map((t) => ({ ...t, img: isExternalUrl(t.img.trim()) ? t.img.trim() : '' }))
	return { version: 1, kind: 'library', title: String(f.title ?? 'Biblioteca importada'), topics }
}

const RANKING_TYPES = ['tier', 'quadrant', 'free', 'list', 'pairwise']

/** Lê um ranking exportado (`*.ranking.json`). Imagens que não são links http(s) viram o placeholder. */
export function parseRankingFile(d: unknown): Ranking {
	const r = d as Partial<Ranking> | null
	if (!r || !RANKING_TYPES.includes(r.type as string) || !Array.isArray(r.topics) || typeof r.title !== 'string' || !r.topics.every((t) => t && typeof t.id === 'string' && typeof t.name === 'string' && typeof t.img === 'string'))
		throw new Error('Arquivo não reconhecido (esperado uma biblioteca ou ranking exportado)')
	const topics = r.topics.map((t) => ({ ...t, tags: Array.isArray(t.tags) ? t.tags : [], img: isExternalUrl(t.img.trim()) ? t.img.trim() : placeholder(t.name) }))
	return { ...(r as Ranking), topics }
}

/** Lê o texto de um arquivo importado: biblioteca ou ranking. */
export function parseImport(text: string): { kind: 'library'; file: LibraryFile } | { kind: 'ranking'; ranking: Ranking } {
	let d: unknown
	try {
		d = JSON.parse(text)
	} catch {
		throw new Error('Arquivo não é um JSON válido')
	}
	if ((d as { kind?: string } | null)?.kind === 'library') return { kind: 'library', file: parseLibraryFile(text) }
	return { kind: 'ranking', ranking: parseRankingFile(d) }
}
