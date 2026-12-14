<script lang="ts">
	// Lista ordenada: os tópicos começam na barra lateral e entram aqui arrastando um TopicCard da
	// barra — a <ol> é um alvo de soltura como uma linha de tier (data-row-id + data-rank = índice),
	// e o vizinho marcado pelo TopicCard (drop-before/after) abre um espaço onde o tópico vai cair.
	// Dentro da lista a reordenação usa um arrasto próprio (só no eixo Y, reordena `order` direto),
	// mais botões ↑/↓ e × (devolve à barra); soltar um item da lista sobre a barra também devolve.
	import TopicImg from '#lib/components/TopicImg.svelte'
	import { topicEdit } from '#lib/state/ui-prefs.svelte'
	import { dnd } from '#lib/state/dnd.svelte'
	import type { ListRanking } from '#lib/domain/types'
	import type { Workspace } from '#lib/state/workspace.svelte'

	let { workspace }: { workspace: Workspace } = $props()
	const ranking = $derived(workspace.state.ranking as ListRanking)
	const topicById = $derived(new Map(ranking.topics.map((t) => [t.id, t])))

	let dragId: string | null = $state(null)
	let dragY = $state(0)
	let startY = 0
	let lastClientY = 0
	let listEl: HTMLOListElement
	let rafId: number | null = null

	// limpa os listeners de window/rAF se o componente desmontar no meio de um arrasto (ex.: o
	// usuário navega para outra página sem soltar o ponteiro)
	$effect(() => endDrag)

	// Ouvintes vão em `window`, não no botão da alça com setPointerCapture: a cada troca de posição
	// (checkSwap) o item arrastado é fisicamente movido no DOM (reordenado pelo each com chave), e
	// em arrastos rápidos numa lista comprida isso podia derrubar a captura do ponteiro no meio do
	// gesto — o arrasto "travava" (parava de seguir o cursor) sem soltar. Em `window` não tem esse
	// risco: os eventos continuam chegando não importa quanto o DOM se mova por baixo.
	function onpointerdown(ev: PointerEvent, id: string) {
		if (ev.pointerType === 'mouse' && ev.button !== 0) return
		ev.preventDefault()
		dragId = id
		startY = ev.clientY
		lastClientY = ev.clientY
		dragY = 0
		window.addEventListener('pointermove', onWindowPointerMove)
		window.addEventListener('pointerup', onWindowPointerUp)
		window.addEventListener('pointercancel', endDrag)
		if (rafId === null) rafId = requestAnimationFrame(autoScrollTick)
	}

	/**
	 * Troca o item arrastado de posição quando o CURSOR cruza o meio de um vizinho. Importante:
	 * nunca ler getBoundingClientRect() do próprio item arrastado aqui — ele já está com
	 * `transform: translateY(dragY)` aplicado, então o rect dele já inclui esse deslocamento; somar
	 * `dragY` de novo em cima disso contava o deslocamento em dobro, e cada troca "rebatizava" esse
	 * erro acumulado como zero (startY = lastClientY), fazendo o item se afastar cada vez mais do
	 * cursor conforme o arrasto continuava. Comparar o cursor direto com os vizinhos (nunca
	 * transformados) evita o problema de raiz.
	 */
	function checkSwap() {
		if (!dragId) return
		const items = [...listEl.querySelectorAll<HTMLElement>('[data-id]')]
		const draggedIndex = ranking.order.indexOf(dragId)
		if (draggedIndex < 0) return
		for (let i = 0; i < items.length; i++) {
			if (i === draggedIndex) continue
			const r = items[i].getBoundingClientRect()
			const mid = r.top + r.height / 2
			if ((i < draggedIndex && lastClientY < mid) || (i > draggedIndex && lastClientY > mid)) {
				ranking.order.splice(draggedIndex, 1)
				ranking.order.splice(i, 0, dragId)
				startY = lastClientY
				dragY = 0
				break
			}
		}
	}

	const overBar = (ev: PointerEvent) => document.elementsFromPoint(ev.clientX, ev.clientY).some((e) => e.closest('#left-bar'))

	function onWindowPointerMove(ev: PointerEvent) {
		if (!dragId) return
		lastClientY = ev.clientY
		dragY = ev.clientY - startY
		dnd.overBar = overBar(ev)
		if (!dnd.overBar) checkSwap()
	}

	function onWindowPointerUp(ev: PointerEvent) {
		if (dragId && overBar(ev)) remove(dragId)
		endDrag()
	}

	function remove(id: string) {
		const i = ranking.order.indexOf(id)
		if (i >= 0) ranking.order.splice(i, 1)
	}

	/**
	 * Rola a lista sozinha quando o ponteiro fica perto da borda de cima/baixo enquanto arrasta —
	 * sem isso, dava pra reordenar só dentro do que já estava visível na tela (o "scroll bugado").
	 * Roda em loop (não só em pointermove) porque o conteúdo precisa continuar rolando mesmo que
	 * o usuário segure o dedo/mouse parado perto da borda.
	 */
	function autoScrollTick() {
		if (!dragId) {
			rafId = null
			return
		}
		const rect = listEl.getBoundingClientRect()
		const edge = 56
		const maxSpeed = 16
		let delta = 0
		if (lastClientY < rect.top + edge) delta = -maxSpeed * ((rect.top + edge - lastClientY) / edge)
		else if (lastClientY > rect.bottom - edge) delta = maxSpeed * ((lastClientY - (rect.bottom - edge)) / edge)
		if (delta !== 0 && !dnd.overBar) {
			listEl.scrollTop += delta
			checkSwap()
		}
		rafId = requestAnimationFrame(autoScrollTick)
	}

	function endDrag() {
		dragId = null
		dragY = 0
		dnd.overBar = false
		window.removeEventListener('pointermove', onWindowPointerMove)
		window.removeEventListener('pointerup', onWindowPointerUp)
		window.removeEventListener('pointercancel', endDrag)
		if (rafId !== null) {
			cancelAnimationFrame(rafId)
			rafId = null
		}
	}

	function moveBy(index: number, dir: -1 | 1) {
		const j = index + dir
		if (j < 0 || j >= ranking.order.length) return
		;[ranking.order[index], ranking.order[j]] = [ranking.order[j], ranking.order[index]]
	}
</script>

<ol class="list" class:drop-target={dnd.row === 'list'} data-row-id="list" bind:this={listEl}>
	{#each ranking.order as id, i (id)}
		{@const t = topicById.get(id)}
		{#if t}
			<li
				class="item"
				class:dragging={dragId === id}
				data-id={id}
				data-rank={i}
				ondblclick={() => (topicEdit.id = id)}
				title="Duplo clique para editar ou excluir"
				style={dragId === id ? `transform:translateY(${dragY}px)` : ''}
			>
				<span class="rank">#{i + 1}</span>
				<div class="move-buttons">
					<button onclick={() => moveBy(i, -1)} disabled={i === 0} aria-label="Mover {t.name} para cima" title="Mover para cima">↑</button>
					<button
						onclick={() => moveBy(i, 1)}
						disabled={i === ranking.order.length - 1}
						aria-label="Mover {t.name} para baixo"
						title="Mover para baixo">↓</button
					>
				</div>
				<button
					class="handle"
					aria-label="Arrastar para reordenar {t.name}"
					title="Arrastar para reordenar"
					onpointerdown={(e) => onpointerdown(e, id)}>⠿</button
				>
				{#if ranking.display === 'sphere'}
					<div class="sphere"><TopicImg topic={t} /></div>
				{:else}
					{#if ranking.display !== 'name'}
						<div class="thumb"><TopicImg topic={t} /></div>
					{/if}
					{#if ranking.display !== 'image'}
						<span class="name">{t.name}</span>
					{/if}
				{/if}
				<button class="remove" onclick={() => remove(id)} aria-label="Devolver {t.name} para a barra" title="Devolver para a barra">×</button>
			</li>
		{/if}
	{:else}
		<li class="placeholder" aria-hidden="true">{dnd.active ? 'Solte aqui' : 'Arraste os tópicos da barra para cá, na posição que quiser'}</li>
	{/each}
</ol>

<style>
	.list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		height: 100%;
		padding: var(--gap);
		overflow-y: auto;
		overscroll-behavior: contain;
		list-style: none;
		max-width: 480px;
	}
	.list.drop-target {
		outline: 3px dashed var(--color-text);
		outline-offset: -6px;
	}
	.item {
		position: relative;
		display: flex;
		align-items: center;
		gap: 10px;
		flex-shrink: 0;
		padding: 6px 10px;
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
		transition: margin 0.15s;
	}
	/* arrastando um tópico da barra: o vizinho marcado pelo TopicCard abre uma vaga (os itens
	   de baixo descem) no lugar exato onde ele vai entrar */
	.item:global(.drop-before) {
		margin-top: 56px;
	}
	.item:global(.drop-after) {
		margin-bottom: 56px;
	}
	.item:global(.drop-before)::before,
	.item:global(.drop-after)::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		height: 46px;
		border: var(--border-width) dashed var(--color-accent);
		background-color: color-mix(in srgb, var(--color-accent) 15%, transparent);
		pointer-events: none;
	}
	.item:global(.drop-before)::before {
		top: -55px;
	}
	.item:global(.drop-after)::after {
		bottom: -55px;
	}
	.placeholder {
		display: grid;
		place-items: center;
		min-height: 120px;
		padding: var(--gap);
		border: var(--border-width) dashed var(--color-accent);
		opacity: 0.8;
		text-align: center;
	}
	.remove {
		flex-shrink: 0;
		width: 26px;
		height: 26px;
		margin-left: auto;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: rgb(255 255 255 / 0.08);
		color: var(--color-text);
		cursor: pointer;
	}
	.remove:hover {
		background-color: var(--color-accent);
	}
	.item.dragging {
		position: relative;
		z-index: 10;
		box-shadow: 0 6px 16px rgb(0 0 0 / 0.5);
	}
	.rank {
		flex-shrink: 0;
		width: 32px;
		font-weight: 700;
		opacity: 0.8;
		text-align: center;
	}
	.move-buttons {
		display: flex;
		flex-direction: column;
		flex-shrink: 0;
		gap: 2px;
	}
	.move-buttons button {
		width: 20px;
		height: 18px;
		padding: 0;
		border: 0;
		background: rgb(255 255 255 / 0.08);
		color: var(--color-text);
		font-size: 11px;
		line-height: 1;
		cursor: pointer;
	}
	.move-buttons button:disabled {
		opacity: 0.3;
		cursor: default;
	}
	.handle {
		flex-shrink: 0;
		padding: 4px 8px;
		border: 0;
		background: transparent;
		color: var(--color-text);
		font-size: 16px;
		cursor: grab;
		touch-action: none;
	}
	.thumb {
		flex-shrink: 0;
		width: calc(var(--cell-size) * 0.6);
		aspect-ratio: 3 / 4;
		overflow: hidden;
		background-color: var(--color-topic-bg);
	}
	.thumb :global(img) {
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		user-select: none;
	}
	.sphere {
		flex-shrink: 0;
		width: 44px;
		aspect-ratio: 1 / 1;
		border-radius: 50%;
		overflow: hidden;
		background-color: var(--color-topic-bg);
	}
	.sphere :global(img) {
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		user-select: none;
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
