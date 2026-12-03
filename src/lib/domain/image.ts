// Utilitários de imagem de tópico: placeholder com inicial, estilo de zoom/enquadramento,
// Imagens de tópico são sempre links http(s) — não se guardam imagens coladas/arquivos.

const PLACEHOLDER = 'data:image/svg+xml;utf8,'

export const isPlaceholder = (img: string) => img.startsWith(PLACEHOLDER)

/** Imagem válida de tópico: uma URL http(s). */
export const isExternalUrl = (img: string) => /^https?:\/\//.test(img)

/** Matiz estável derivado do nome: cada tópico sem imagem ganha uma cor própria. */
const hueOf = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 17)

/** Placeholder de tópico sem imagem: inicial do nome sobre uma cor gerada, com um ícone de câmera (dica de que dá para adicionar imagem). */
export const placeholder = (name: string) =>
	PLACEHOLDER +
	encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="hsl(${hueOf(name)} 42% 36%)"/><text x="100" y="96" font-size="100" font-family="sans-serif" fill="whitesmoke" text-anchor="middle" dominant-baseline="central">${
			(name.trim()[0] ?? '?').toUpperCase().replace(/[<>&]/g, '?')
		}</text><g fill="none" stroke="whitesmoke" stroke-width="3" opacity="0.6"><rect x="150" y="164" width="30" height="20" rx="3"/><circle cx="165" cy="174" r="5"/></g></svg>`
	)

/** Estilo inline da imagem do tópico (zoom + enquadramento). */
export const imgStyle = (t: { zoom?: number; ox?: number; oy?: number }) => {
	const x = t.ox ?? 50
	const y = t.oy ?? 0
	return `object-position:${x}% ${y}%;transform-origin:${x}% ${y}%;transform:scale(${t.zoom ?? 1})`
}

/** Tamanho da fonte (px) do nome de um tópico: encolhe conforme o nome cresce, para caber em até 2 linhas. */
export const nameFontSize = (name: string) => {
	const n = name.length
	return n <= 12 ? 13 : n <= 20 ? 12 : n <= 30 ? 11 : 10.5
}
