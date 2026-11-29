// Utilitários de imagem de tópico: placeholder com inicial, estilo de zoom/enquadramento,
// compressão de imagens coladas (print de tela) e leitura da área de transferência.
// Portado de old/src/lib/store.svelte.ts.

const PLACEHOLDER = 'data:image/svg+xml;utf8,'

export const isPlaceholder = (img: string) => img.startsWith(PLACEHOLDER)

/** Só imagens que são uma URL http(s) de verdade têm um link real para copiar. */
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

/** Reduz a imagem colada (print de tela é grande e o salvamento local tem cota). */
async function shrink(file: Blob, max = 400): Promise<string> {
	const bmp = await createImageBitmap(file)
	const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
	const c = document.createElement('canvas')
	c.width = Math.round(bmp.width * k)
	c.height = Math.round(bmp.height * k)
	c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
	return c.toDataURL('image/jpeg', 0.85)
}

/** Imagem (arquivo) ou link http(s) vindo da área de transferência; null se não houver. */
export async function imageFromClipboard(ev: ClipboardEvent): Promise<string | null> {
	const cd = ev.clipboardData
	if (!cd) return null
	const file = [...cd.files].find((f) => f.type.startsWith('image/'))
	if (file) return shrink(file).catch(() => URL.createObjectURL(file))
	const text = cd.getData('text').trim()
	return /^https?:\/\/\S+$/.test(text) ? text : null
}
