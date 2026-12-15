// Cada participante de um ranking compartilhado ganha um animal marinho (emoji) estável, derivado do id.
const ANIMALS = [
	'🐳', '🐋', '🐬', '🦈', '🐙', '🦑', '🦀', '🦞', '🦐', '🐠', '🐟', '🐡', '🦭', '🪼', '🐚', '🐢',
	'🦦', '🐧', '🦪', '🪸'
]

function hash(s: string) {
	let h = 5381
	for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
	return Math.abs(h)
}

/**
 * Animal de cada id. Se dois ids caem no mesmo animal, o de ordem alfabética maior avança para o
 * próximo livre — assim o resultado não depende da ordem de chegada.
 */
export function animalsFor(ids: string[]): Record<string, string> {
	const used = new Set<number>()
	const out: Record<string, string> = {}
	for (const id of [...ids].sort()) {
		let i = hash(id) % ANIMALS.length
		for (let n = 0; n < ANIMALS.length && used.has(i); n++) i = (i + 1) % ANIMALS.length
		used.add(i)
		out[id] = ANIMALS[i]
	}
	return out
}
