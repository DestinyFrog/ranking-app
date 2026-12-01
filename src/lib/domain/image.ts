// Utilitários de imagem de tópico: placeholder com inicial, estilo de zoom/enquadramento,
// Imagens de tópico são sempre links http(s) — não se guardam imagens coladas/arquivos.

const PLACEHOLDER = 'data:image/svg+xml;utf8,'

export const isPlaceholder = (img: string) => img.startsWith(PLACEHOLDER)

/** Imagem válida de tópico: uma URL http(s). */
export const isExternalUrl = (img: string) => /^https?:\/\//.test(img)

export const placeholder = (name: string) =>
	PLACEHOLDER +
	encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#92517d"/><text x="100" y="100" font-size="100" font-family="sans-serif" fill="whitesmoke" text-anchor="middle" dominant-baseline="central">${
			(name.trim()[0] ?? '?').toUpperCase().replace(/[<>&]/g, '?')
		}</text></svg>`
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
	return n <= 14 ? 13 : n <= 22 ? 11.5 : n <= 32 ? 10.5 : 9.5
}
