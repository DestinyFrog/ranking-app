<script lang="ts">
	// Editor de zoom/enquadramento de imagem, compartilhado por AddTopic e TopicEditor (seção 8
	// das notas: evita duplicar a mesma lógica de pan/zoom nos dois lugares).
	import { imgStyle } from '#lib/domain/image'

	let {
		img,
		zoom = $bindable(1),
		ox = $bindable(50),
		oy = $bindable(0)
	}: { img: string; zoom?: number; ox?: number; oy?: number } = $props()

	let pan: { x: number; y: number; ox: number; oy: number } | null = null
	function panStart(ev: PointerEvent) {
		pan = { x: ev.clientX, y: ev.clientY, ox, oy }
		;(ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId)
	}
	function panMove(ev: PointerEvent) {
		if (!pan) return
		const r = (ev.currentTarget as HTMLElement).getBoundingClientRect()
		const clamp = (v: number) => Math.min(100, Math.max(0, v))
		// quanto maior o zoom, mais o arrasto precisa andar para cobrir 0-100%
		const k = 100 / Math.max(zoom - 1, 0.25)
		ox = clamp(pan.ox - ((ev.clientX - pan.x) / r.width) * k)
		oy = clamp(pan.oy - ((ev.clientY - pan.y) / r.height) * k)
	}
	const panEnd = () => (pan = null)
	const resetFrame = () => {
		zoom = 1
		ox = 50
		oy = 0
	}
</script>

<div
	class="preview"
	role="img"
	aria-label="Prévia: arraste para enquadrar"
	onpointerdown={panStart}
	onpointermove={panMove}
	onpointerup={panEnd}
	onpointercancel={panEnd}
>
	<img src={img} alt="" draggable="false" style={imgStyle({ zoom, ox, oy })} />
</div>
<label
	>Zoom: {zoom.toFixed(1)}×
	<input type="range" min="1" max="4" step="0.1" bind:value={zoom} />
</label>
<div class="pos">
	<label>Horizontal <input type="range" min="0" max="100" bind:value={ox} /></label>
	<label>Vertical <input type="range" min="0" max="100" bind:value={oy} /></label>
</div>
<button type="button" onclick={resetFrame}>Redefinir enquadramento</button>

<style>
	.preview {
		width: 120px;
		aspect-ratio: 3 / 4;
		align-self: center;
		overflow: hidden;
		border-radius: var(--radius);
		background: var(--color-topic-bg);
		cursor: grab;
		touch-action: none;
	}
	.preview img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		user-select: none;
	}
	.pos {
		display: flex;
		gap: 8px;
	}
	.pos label {
		flex: 1;
		min-width: 0;
	}
	input[type='range'] {
		width: 100%;
		min-width: 0;
		box-sizing: border-box;
		padding: 0;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
	}
	button {
		padding: 6px 10px;
		cursor: pointer;
		color: var(--color-text);
		background: var(--color-surface-dark);
		border: var(--border-width) solid var(--color-accent);
		border-radius: var(--radius);
	}
</style>
