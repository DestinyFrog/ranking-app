// Exporta um Ranking como imagem PNG, desenhando direto num <canvas> (sem depender do DOM).
// Imagens de tópicos são links externos: o navegador só deixa desenhá-las se o site de origem
// permitir CORS. As que não permitirem saem como o placeholder (inicial do nome) e o número delas
// é devolvido para o app avisar a pessoa.
import { isPlaceholder, placeholder } from './image'
import type { FreeRanking, ListRanking, PairwiseRanking, QuadrantRanking, Ranking, Shape, TierRanking, Topic } from './types'

type Img = HTMLImageElement
const BG = '#1e1f35'
const SURFACE = '#21222c'
const ACCENT = '#92517d'
const TEXT = '#f5f5f5'
const FONT = 'system-ui, sans-serif'

export interface ImageExport {
	blob: Blob
	/** quantas imagens não puderam ser incluídas (bloqueio de CORS ou link quebrado) */
	missing: number
}

function loadImage(src: string, cors: boolean): Promise<Img | null> {
	return new Promise((resolve) => {
		const im = new Image()
		if (cors) im.crossOrigin = 'anonymous'
		const t = setTimeout(() => resolve(null), 10000)
		im.onload = () => (clearTimeout(t), resolve(im))
		im.onerror = () => (clearTimeout(t), resolve(null))
		im.src = src
	})
}

async function loadAll(topics: Topic[]): Promise<{ imgs: Map<string, Img>; missing: number }> {
	const imgs = new Map<string, Img>()
	let missing = 0
	await Promise.all(
		topics.map(async (t) => {
			const hasReal = t.img && !isPlaceholder(t.img)
			const im = hasReal ? await loadImage(t.img, true) : null
			if (im) return void imgs.set(t.id, im)
			if (hasReal) missing++
			const ph = await loadImage(placeholder(t.name), false)
			if (ph) imgs.set(t.id, ph)
		})
	)
	return { imgs, missing }
}

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
	ctx.beginPath()
	ctx.roundRect(x, y, w, h, r)
}

/** Desenha a imagem como `object-fit: cover` + enquadramento (ox/oy) + zoom do tópico dentro da caixa. */
function drawCover(ctx: CanvasRenderingContext2D, im: Img, t: Topic, x: number, y: number, w: number, h: number) {
	const ox = (t.ox ?? 50) / 100
	const oy = (t.oy ?? 0) / 100
	const z = t.zoom ?? 1
	const s = Math.max(w / im.naturalWidth, h / im.naturalHeight)
	const dw = im.naturalWidth * s
	const dh = im.naturalHeight * s
	ctx.save()
	ctx.beginPath()
	ctx.rect(x, y, w, h)
	ctx.clip()
	const px = x + ox * w
	const py = y + oy * h
	ctx.translate(px, py)
	ctx.scale(z, z)
	ctx.translate(-px, -py)
	ctx.drawImage(im, x + (w - dw) * ox, y + (h - dh) * oy, dw, dh)
	ctx.restore()
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, lines: number): string[] {
	const words = text.split(/\s+/)
	const out: string[] = []
	let cur = ''
	for (const w of words) {
		const next = cur ? `${cur} ${w}` : w
		if (ctx.measureText(next).width <= maxW || !cur) cur = next
		else {
			out.push(cur)
			cur = w
		}
	}
	if (cur) out.push(cur)
	if (out.length > lines) {
		out.length = lines
		let last = out[lines - 1]
		while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1)
		out[lines - 1] = last + '…'
	}
	return out.map((l) => {
		let s = l
		while (s.length > 1 && ctx.measureText(s).width > maxW) s = s.slice(0, -1)
		return s
	})
}

interface Cell {
	w: number
	h: number
}

function cellSize(r: Ranking): Cell {
	const w = r.size
	if (r.display === 'name') return { w, h: 34 }
	if (r.display === 'image') return { w, h: Math.round((w * 4) / 3) }
	if (r.display === 'sphere') return { w, h: w }
	return { w, h: 32 + Math.round((w * 4) / 3) }
}

function drawTopic(ctx: CanvasRenderingContext2D, r: Ranking, t: Topic, im: Img | undefined, x: number, y: number, c: Cell) {
	if (r.display === 'sphere') {
		ctx.save()
		ctx.beginPath()
		ctx.arc(x + c.w / 2, y + c.h / 2, c.w / 2, 0, Math.PI * 2)
		ctx.clip()
		if (im) drawCover(ctx, im, t, x, y, c.w, c.h)
		ctx.restore()
		ctx.strokeStyle = ACCENT
		ctx.lineWidth = 2
		ctx.beginPath()
		ctx.arc(x + c.w / 2, y + c.h / 2, c.w / 2 - 1, 0, Math.PI * 2)
		ctx.stroke()
		return
	}
	let iy = y
	let ih = c.h
	if (r.display !== 'image') {
		const hh = r.display === 'name' ? c.h : 32
		ctx.fillStyle = '#14151c'
		ctx.fillRect(x, y, c.w, hh)
		ctx.fillStyle = '#fff'
		ctx.font = `600 ${c.w < 70 ? 10 : 12}px ${FONT}`
		ctx.textAlign = 'center'
		ctx.textBaseline = 'middle'
		const lines = fitText(ctx, t.name, c.w - 6, 2)
		const lh = 13
		lines.forEach((l, i) => ctx.fillText(l, x + c.w / 2, y + hh / 2 + (i - (lines.length - 1) / 2) * lh))
		iy = y + hh
		ih = c.h - hh
	}
	if (r.display !== 'name' && im) {
		drawCover(ctx, im, t, x, iy, c.w, ih)
	}
	ctx.strokeStyle = ACCENT
	ctx.lineWidth = 2
	ctx.strokeRect(x + 1, y + 1, c.w - 2, c.h - 2)
}

const luminance = (hex: string) => {
	const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
	if (!m) return 0.5
	const [r, g, b] = [1, 2, 3].map((i) => parseInt(m[i], 16) / 255)
	return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function header(ctx: CanvasRenderingContext2D, title: string, W: number) {
	ctx.fillStyle = TEXT
	ctx.font = `700 28px ${FONT}`
	ctx.textAlign = 'left'
	ctx.textBaseline = 'middle'
	ctx.fillText(title, 24, 34, W - 48)
}
const HEAD = 68

function make(w: number, h: number) {
	const canvas = document.createElement('canvas')
	canvas.width = w
	canvas.height = h
	const ctx = canvas.getContext('2d')!
	ctx.fillStyle = BG
	ctx.fillRect(0, 0, w, h)
	return { canvas, ctx }
}

/** Mede e desenha. `draw=false` só calcula a altura (as linhas do tier crescem conforme os tópicos). */
function renderTier(r: TierRanking, imgs: Map<string, Img>) {
	const W = 1200
	const LABEL = 150
	const GAP = 10
	const c = cellSize(r)
	const perRow = Math.max(1, Math.floor((W - LABEL - GAP * 2 - 24) / (c.w + GAP)))
	const rowsData = r.rows.map((row) => {
		const ts = r.topics.filter((t) => r.placements[t.id]?.place?.row === row.id).sort((a, b) => r.placements[a.id].place!.rank - r.placements[b.id].place!.rank)
		const lines = Math.max(1, Math.ceil(ts.length / perRow))
		return { row, ts, h: Math.max(90, lines * (c.h + GAP) + GAP) }
	})
	const H = HEAD + rowsData.reduce((a, d) => a + d.h + 6, 0) + 18
	const { canvas, ctx } = make(W, H)
	header(ctx, r.title, W)
	let y = HEAD
	for (const { row, ts, h } of rowsData) {
		ctx.fillStyle = SURFACE
		ctx.fillRect(12, y, W - 24, h)
		ctx.fillStyle = row.color
		ctx.fillRect(12, y, LABEL, h)
		ctx.fillStyle = luminance(row.color) > 0.5 ? '#111' : '#fff'
		ctx.font = `700 24px ${FONT}`
		ctx.textAlign = 'center'
		ctx.textBaseline = 'middle'
		const ls = fitText(ctx, row.label, LABEL - 20, 3)
		ls.forEach((l, i) => ctx.fillText(l, 12 + LABEL / 2, y + h / 2 + (i - (ls.length - 1) / 2) * 28))
		ts.forEach((t, i) => {
			const cx = 12 + LABEL + GAP + (i % perRow) * (c.w + GAP)
			const cy = y + GAP + Math.floor(i / perRow) * (c.h + GAP)
			drawTopic(ctx, r, t, imgs.get(t.id), cx, cy, c)
		})
		y += h + 6
	}
	return canvas
}

function renderPlane(r: QuadrantRanking | FreeRanking, imgs: Map<string, Img>, frame: { width: number; height: number }) {
	const isQ = r.type === 'quadrant'
	const PAD = isQ ? 44 : 0
	const W = Math.max(600, Math.round(frame.width)) + PAD * 2
	const planeH = Math.max(400, Math.round(frame.height))
	const H = HEAD + planeH + PAD * 2
	const { canvas, ctx } = make(W, H)
	header(ctx, r.title, W)
	const px = PAD
	const py = HEAD + PAD
	const pw = W - PAD * 2
	ctx.fillStyle = SURFACE
	ctx.fillRect(px, py, pw, planeH)
	ctx.strokeStyle = ACCENT
	ctx.lineWidth = 2
	ctx.strokeRect(px, py, pw, planeH)
	if (isQ) {
		ctx.beginPath()
		ctx.moveTo(px + pw / 2, py)
		ctx.lineTo(px + pw / 2, py + planeH)
		ctx.moveTo(px, py + planeH / 2)
		ctx.lineTo(px + pw, py + planeH / 2)
		ctx.stroke()
		const L = (r as QuadrantRanking).axisLabels
		ctx.fillStyle = TEXT
		ctx.font = `600 18px ${FONT}`
		ctx.textAlign = 'center'
		ctx.textBaseline = 'middle'
		ctx.fillText(L.top, W / 2, py - PAD / 2, pw)
		ctx.fillText(L.bottom, W / 2, py + planeH + PAD / 2, pw)
		ctx.save()
		ctx.translate(px - PAD / 2, py + planeH / 2)
		ctx.rotate(-Math.PI / 2)
		ctx.fillText(L.left, 0, 0, planeH)
		ctx.restore()
		ctx.save()
		ctx.translate(px + pw + PAD / 2, py + planeH / 2)
		ctx.rotate(Math.PI / 2)
		ctx.fillText(L.right, 0, 0, planeH)
		ctx.restore()
	} else {
		for (const s of (r as FreeRanking).shapes) drawShape(ctx, s, px, py)
	}
	const c = cellSize(r)
	for (const t of r.topics) {
		const pos = r.placements[t.id]?.pos
		if (!pos) continue
		drawTopic(ctx, r, t, imgs.get(t.id), px + pos.fx * pw, py + pos.fy * planeH, c)
	}
	return canvas
}

function drawShape(ctx: CanvasRenderingContext2D, s: Shape, ox: number, oy: number) {
	ctx.save()
	ctx.translate(ox, oy)
	ctx.strokeStyle = s.color
	ctx.fillStyle = s.color
	ctx.lineWidth = 4
	ctx.lineCap = 'round'
	if (s.kind === 'line' || s.kind === 'arrow') {
		ctx.beginPath()
		ctx.moveTo(s.x1, s.y1)
		ctx.lineTo(s.x2, s.y2)
		ctx.stroke()
		if (s.kind === 'arrow') {
			const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1)
			ctx.beginPath()
			ctx.moveTo(s.x2, s.y2)
			ctx.lineTo(s.x2 - 14 * Math.cos(a - 0.4), s.y2 - 14 * Math.sin(a - 0.4))
			ctx.lineTo(s.x2 - 14 * Math.cos(a + 0.4), s.y2 - 14 * Math.sin(a + 0.4))
			ctx.closePath()
			ctx.fill()
		}
	} else if (s.kind === 'circle') {
		ctx.beginPath()
		ctx.arc(s.cx, s.cy, s.r, 0, Math.PI * 2)
		ctx.stroke()
	} else {
		ctx.font = `600 ${s.size}px ${FONT}`
		ctx.textBaseline = 'top'
		ctx.textAlign = 'left'
		ctx.fillText(s.text, s.x, s.y)
	}
	ctx.restore()
}

function renderRows(title: string, rows: { rank: number; t: Topic }[], r: Ranking, imgs: Map<string, Img>, note?: string) {
	const W = 720
	const RH = 64
	const H = HEAD + Math.max(1, rows.length) * (RH + 6) + (note ? 40 : 18)
	const { canvas, ctx } = make(W, H)
	header(ctx, title, W)
	if (note) {
		ctx.fillStyle = TEXT
		ctx.globalAlpha = 0.8
		ctx.font = `14px ${FONT}`
		ctx.textAlign = 'left'
		ctx.fillText(note, 24, HEAD + 10)
		ctx.globalAlpha = 1
	}
	let y = HEAD + (note ? 28 : 0)
	for (const { rank, t } of rows) {
		ctx.fillStyle = SURFACE
		ctx.fillRect(12, y, W - 24, RH)
		ctx.strokeStyle = ACCENT
		ctx.lineWidth = 2
		ctx.strokeRect(13, y + 1, W - 26, RH - 2)
		ctx.fillStyle = TEXT
		ctx.font = `700 20px ${FONT}`
		ctx.textAlign = 'center'
		ctx.textBaseline = 'middle'
		ctx.fillText(`#${rank}`, 44, y + RH / 2)
		const im = imgs.get(t.id)
		if (r.display !== 'name') {
			const s = RH - 12
			if (r.display === 'sphere') {
				ctx.save()
				ctx.beginPath()
				ctx.arc(84 + s / 2, y + RH / 2, s / 2, 0, Math.PI * 2)
				ctx.clip()
				if (im) drawCover(ctx, im, t, 84, y + 6, s, s)
				ctx.restore()
			} else if (im) drawCover(ctx, im, t, 84, y + 6, s, s)
		}
		if (r.display !== 'image') {
			ctx.font = `600 18px ${FONT}`
			ctx.textAlign = 'left'
			ctx.fillText(t.name, 84 + (r.display === 'name' ? 0 : RH + 4), y + RH / 2, W - 140)
		}
		y += RH + 6
	}
	return canvas
}

/** Gera o PNG do ranking. `frame` é o tamanho do quadro na tela (quadrante/área livre usam posições proporcionais). */
export async function rankingToPng(r: Ranking, frame: { width: number; height: number }): Promise<ImageExport> {
	const { imgs, missing } = await loadAll(r.topics)
	const byId = new Map(r.topics.map((t) => [t.id, t]))
	let canvas: HTMLCanvasElement
	if (r.type === 'tier') canvas = renderTier(r, imgs)
	else if (r.type === 'quadrant' || r.type === 'free') canvas = renderPlane(r, imgs, frame)
	else if (r.type === 'list') {
		const rows = (r as ListRanking).order.flatMap((id, i) => (byId.has(id) ? [{ rank: i + 1, t: byId.get(id)! }] : []))
		canvas = renderRows(r.title, rows, r, imgs)
	} else {
		const p = r as PairwiseRanking
		const rows = (p.result ?? []).flatMap((x) => (byId.has(x.topicId) ? [{ rank: x.rank, t: byId.get(x.topicId)! }] : []))
		canvas = renderRows(r.title, rows, r, imgs, p.result ? undefined : 'Comparação ainda não concluída')
	}
	const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
	if (!blob) throw new Error('Não foi possível gerar a imagem')
	return { blob, missing }
}
