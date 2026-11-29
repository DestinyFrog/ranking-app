// Busca normalizada (sem acento, minúsculo) por nome + tags de busca livres.
import type { Source, Topic } from './types'

export const normalize = (s: string) =>
	s
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()

export function topicMatches(t: Topic, query: string): boolean {
	const q = normalize(query.trim())
	if (!q) return true
	return normalize(`${t.name} ${t.tags.join(' ')}`).includes(q)
}

export function sourceMatches(s: Source, query: string): boolean {
	const q = normalize(query.trim())
	if (!q) return true
	return normalize(`${s.title} ${s.tags.join(' ')}`).includes(q)
}
