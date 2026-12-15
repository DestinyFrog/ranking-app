<script lang="ts">
	// Cartão de um tópico com todo o mecanismo de drag-and-drop: Pointer Events nativos (cobrem
	// mouse/toque/caneta — o drag HTML5 não funciona em celular), long-press de 300ms para
	// diferenciar arrasto de rolagem na barra lateral, hit-test por elementsFromPoint ao soltar
	// (linha de tier / barra / flutuando), indexação fracionária de rank. Portado quase ao pé da
	// letra de old/src/lib/Topic.svelte, mas parametrizado (sem depender de um store global) para
	// poder ser reusado pelos módulos Tier, Quadrant e Free.
	import { isPlaceholder, nameFontSize } from '#lib/domain/image'
	import TopicImg from './TopicImg.svelte'
	import { dnd } from '#lib/state/dnd.svelte'
	import { peers } from '#lib/collab/sync.svelte'
	import { topicFocus, toggleFocus } from '#lib/state/ui-prefs.svelte'
	import type { Placement, Topic, TopicDisplay } from '#lib/domain/types'

	let {
		topic,
		display,
		placement,
		onPlace,
		armed = false,
		onArm,
		onEdit,
		frameEl,
		framesTick,
		nextZ,
		onKeyMove,
		agreed = false,
		selected = false,
		selecting = false,
		onToggle
	}: {
		topic: Topic
		display: TopicDisplay
		placement: Placement | undefined
		onPlace: (p: Placement) => void
		armed?: boolean
		onArm: () => void
		onEdit: () => void
		frameEl: () => HTMLElement | null
		framesTick: number
		nextZ: () => number
		/**
		 * Alternativa por teclado ao arrasto (gap de acessibilidade #10 das notas: no protótipo
		 * antigo só as linhas inteiras tinham botões ↑/↓, não havia como mover um tópico individual
		 * sem arrastar). Só passado pelo TierModule, onde "linha" é um conceito significativo.
		 */
		onKeyMove?: (action: 'enter' | 'up' | 'down' | 'remove') => void
		/** ranking compartilhado: todos os participantes colocaram este tópico na mesma linha */
		agreed?: boolean
		/** seleção múltipla (barra lateral): este cartão está selecionado */
		selected?: boolean
		/** já existe alguma seleção: um clique simples passa a alternar a seleção */
		selecting?: boolean
		onToggle?: () => void
	} = $props()

	// lista compartilhada: com um tópico em destaque, os outros ficam escurecidos
	const shared = $derived(Object.keys(peers.placements).length > 0)
	const dimmed = $derived(shared && !!topicFocus.id && topicFocus.id !== topic.id)
	const focusClick = () => shared && toggleFocus(topic.id)

	function onkeydown(ev: KeyboardEvent) {
		if (!onKeyMove) return
		if (ev.key === 'Enter' && !placement?.place) {
			ev.preventDefault()
			onKeyMove('enter')
		} else if (ev.key === 'ArrowUp' && placement?.place) {
			ev.preventDefault()
			onKeyMove('up')
		} else if (ev.key === 'ArrowDown' && placement?.place) {
			ev.preventDefault()
			onKeyMove('down')
		} else if ((ev.key === 'Delete' || ev.key === 'Backspace') && placement?.place) {
			ev.preventDefault()
			onKeyMove('remove')
		}
	}


	let element: HTMLLIElement
	let dragging = false
	let offset_x = 0
	let offset_y = 0
	let down_x = 0
	let down_y = 0

	// Flutuando: posição vem do estado. Durante o arrasto o estilo é manipulado direto no DOM
	// e só ao soltar o estado é atualizado (o componente não remonta no meio do gesto).
	const pos = $derived(placement?.pos)
	const style = $derived.by(() => {
		if (!pos) return ''
		framesTick // recalcula quando o quadro muda de tamanho
		let x = 0
		let y = 0
		const r = frameEl()?.getBoundingClientRect()
		if (r) {
			x = r.left + pos.fx * r.width
			y = r.top + pos.fy * r.height
		}
		// nunca fica fora da tela depois de encolher a janela
		x = Math.min(Math.max(0, x), Math.max(0, window.innerWidth - (element?.offsetWidth ?? 0)))
		y = Math.min(Math.max(0, y), Math.max(0, window.innerHeight - (element?.offsetHeight ?? 0)))
		return `position:fixed;left:${x}px;top:${y}px;z-index:${pos.z}`
	})

	let holdTimer: ReturnType<typeof setTimeout> | undefined
	let pending: PointerEvent | null = null
	const inBar = () => !!element.closest('#left-bar') && element.style.position !== 'fixed'

	function startDrag(ev: PointerEvent) {
		const rect = element.getBoundingClientRect()
		offset_x = ev.clientX - rect.left
		offset_y = ev.clientY - rect.top

		element.style.zIndex = nextZ().toString()
		element.style.position = 'fixed'
		element.style.left = `${rect.left}px`
		element.style.top = `${rect.top}px`

		dragging = true
		try {
			element.setPointerCapture(ev.pointerId)
		} catch {
			/* ignora */
		}
		navigator.vibrate?.(15)
	}

	// No toque, editar é duplo toque (segurar é só para arrastar)
	let lastType = 'mouse'
	let lastTap = 0
	function registerTap() {
		const now = Date.now()
		if (now - lastTap < 350) {
			lastTap = 0
			onEdit()
		} else lastTap = now
	}

	function onpointerdown(ev: PointerEvent) {
		lastType = ev.pointerType
		if (ev.pointerType === 'mouse' && ev.button !== 0) return
		down_x = ev.clientX
		down_y = ev.clientY
		if (ev.pointerType === 'touch' && inBar()) {
			pending = ev
			clearTimeout(holdTimer)
			holdTimer = setTimeout(() => {
				if (pending) startDrag(pending)
				pending = null
			}, 300)
			return
		}
		startDrag(ev)
	}

	// depois que o arrasto começa, impede o navegador de rolar a barra
	function blockScroll(e: TouchEvent) {
		if (dragging) e.preventDefault()
	}
	$effect(() => {
		element.addEventListener('touchmove', blockScroll, { passive: false })
		return () => element.removeEventListener('touchmove', blockScroll)
	})

	function onpointermove(ev: PointerEvent) {
		if (pending && Math.hypot(ev.clientX - down_x, ev.clientY - down_y) > 8) {
			clearTimeout(holdTimer) // moveu antes de segurar: é rolagem
			pending = null
		}
		if (!dragging) return
		const maxX = window.innerWidth - element.offsetWidth
		const maxY = window.innerHeight - element.offsetHeight
		const x = Math.min(Math.max(0, ev.clientX - offset_x), Math.max(0, maxX))
		const y = Math.min(Math.max(0, ev.clientY - offset_y), Math.max(0, maxY))
		element.style.left = `${x}px`
		element.style.top = `${y}px`
		if (!feedbackQueued) {
			feedbackQueued = true
			requestAnimationFrame(() => {
				feedbackQueued = false
				if (dragging) showFeedback(ev.clientX, ev.clientY)
			})
		}
	}

	// ---- feedback visual do arrasto: linha de destino, barra e marcador de inserção ----
	let feedbackQueued = false
	let marked: HTMLElement | null = null
	function clearFeedback() {
		marked?.classList.remove('drop-before', 'drop-after')
		marked = null
		dnd.active = false
		dnd.row = null
		dnd.overBar = false
	}

	/** Hit-test: de qual linha/barra o ponteiro está e entre quais irmãos o cartão entraria. */
	function locate(clientX: number, clientY: number) {
		const rect = element.getBoundingClientRect()
		element.style.pointerEvents = 'none' // para o hit-test não achar o próprio tópico
		const stack = document.elementsFromPoint(clientX, clientY)
		element.style.pointerEvents = ''

		const rowEl = stack.map((e) => e.closest<HTMLElement>('[data-row-id]')).find(Boolean) ?? null
		const isFloating = (e: Element) => e.closest<HTMLElement>('.topic')?.style.position === 'fixed'
		const overBar = stack.some((e) => e.closest('#left-bar') && !isFloating(e))

		let others: { el: HTMLElement; rank: number }[] = []
		let at = 0
		if (rowEl && !overBar) {
			others = [...rowEl.querySelectorAll<HTMLElement>('[data-id]')]
				.filter((li) => li !== element)
				.map((li) => ({ el: li, rank: Number(li.dataset.rank) }))
				.filter((o) => !Number.isNaN(o.rank))
				.sort((a, b) => a.rank - b.rank)
			const cx = rect.left + rect.width / 2
			others.forEach(({ el }, i) => {
				const r = el.getBoundingClientRect()
				const above = r.bottom < clientY
				const sameLineLeft = clientY <= r.bottom && clientY >= r.top && r.left + r.width / 2 < cx
				if (above || sameLineLeft) at = i + 1
			})
		}
		return { rect, rowEl, overBar, others, at }
	}

	function showFeedback(clientX: number, clientY: number) {
		const { rowEl, overBar, others, at } = locate(clientX, clientY)
		dnd.active = true
		dnd.overBar = overBar
		dnd.row = rowEl && !overBar ? (rowEl.dataset.rowId ?? null) : null
		marked?.classList.remove('drop-before', 'drop-after')
		marked = null
		if (dnd.row && others.length) {
			if (at < others.length) {
				marked = others[at].el
				marked.classList.add('drop-before')
			} else {
				marked = others[others.length - 1].el
				marked.classList.add('drop-after')
			}
		}
	}

	function clearInline() {
		element.style.position = ''
		element.style.left = ''
		element.style.top = ''
		element.style.zIndex = ''
	}

	// Decide onde o tópico fica ao soltar: barra, linha de tier ou flutuando
	function drop(ev: PointerEvent) {
		const { rowEl, overBar, others, at } = locate(ev.clientX, ev.clientY)
		clearFeedback()

		if (rowEl && !overBar) {
			const row = rowEl.dataset.rowId!
			const lo = others[at - 1]?.rank ?? (others[at]?.rank ?? 0) - 2
			const hi = others[at]?.rank ?? lo + 2
			clearInline()
			onPlace({ place: { row, rank: (lo + hi) / 2 } })
		} else if (overBar) {
			clearInline()
			onPlace({})
		} else {
			const x = parseFloat(element.style.left)
			const y = parseFloat(element.style.top)
			const fr = frameEl()?.getBoundingClientRect()
			clearInline()
			if (fr?.width && fr.height) onPlace({ pos: { fx: (x - fr.left) / fr.width, fy: (y - fr.top) / fr.height, z: nextZ() } })
		}
	}

	function onpointerup(ev: PointerEvent) {
		const target = ev.currentTarget as HTMLElement
		clearTimeout(holdTimer)
		if (pending && ev.type === 'pointerup') {
			if (selecting && onToggle) onToggle()
			else {
				focusClick()
				if (isPlaceholder(topic.img)) onArm()
				registerTap()
			}
		}
		pending = null
		if (dragging && ev.type === 'pointercancel') {
			clearInline()
			clearFeedback()
		}
		if (dragging && ev.type === 'pointerup') {
			const click = Math.hypot(ev.clientX - down_x, ev.clientY - down_y) < 5
			const modifier = ev.ctrlKey || ev.metaKey || ev.shiftKey
			if (click && onToggle && (modifier || selecting)) {
				// clique de seleção: não é um arrasto, o cartão fica onde estava
				clearInline()
				clearFeedback()
				if (pos) element.style.cssText = style
				onToggle()
			} else {
				drop(ev)
				if (click) focusClick()
				if (click && isPlaceholder(topic.img)) onArm()
				if (click && ev.pointerType === 'touch') registerTap()
			}
		}
		dragging = false
		if (target.hasPointerCapture(ev.pointerId)) target.releasePointerCapture(ev.pointerId)
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role -->
<li
	class="topic"
	class:is-sphere={display === 'sphere'}
	class:armed
	class:selected
	class:dimmed
	class:floating={!!pos}
	title={(agreed ? 'Todos concordam com esta linha — ' : '') + (armed
		? `${topic.name} — cole uma imagem ou link (Ctrl+V)`
		: onKeyMove
			? `${topic.name} — arraste, ou foque e use Enter/↑/↓/Delete`
			: `${topic.name} — duplo clique/toque para editar`)}
	bind:this={element}
	data-id={topic.id}
	data-rank={placement?.place?.rank}
	{style}
	{onpointerdown}
	{onpointermove}
	{onpointerup}
	ondblclick={() => lastType !== 'touch' && onEdit()}
	oncontextmenu={(e) => {
		e.preventDefault()
		if (lastType !== 'touch') onEdit()
	}}
	onpointercancel={onpointerup}
	{onkeydown}
	role="button"
	tabindex="0"
>
	{#if display === 'sphere'}
		<div class="sphere" role="img" aria-label={topic.name} title={topic.name}>
			<TopicImg {topic} />
		</div>
	{:else}
		{#if display !== 'image'}
			<header style:font-size="{nameFontSize(topic.name)}px">
				<span class="clamp">{topic.name}</span>
				<span class="full" aria-hidden="true">{topic.name}</span>
			</header>
		{/if}
		{#if display !== 'name'}
			<div class="frame"><TopicImg {topic} alt={topic.name} /></div>
		{/if}
	{/if}
	{#if agreed}<span class="agree" aria-hidden="true">🤝</span>{/if}
</li>

<style>
	.topic {
		user-select: none;
		width: var(--cell-size);
		height: min-content;
		margin-bottom: var(--gap);
		border: var(--border-width) solid var(--color-accent);
		border-radius: var(--radius);
		overflow: hidden;
		cursor: pointer;
		touch-action: pan-y; /* permite rolar a barra; o arrasto começa após segurar */
	}
	.topic {
		position: relative;
	}
	.agree {
		position: absolute;
		right: 2px;
		bottom: 2px;
		font-size: 16px;
		line-height: 1;
		pointer-events: none;
		filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.7));
	}
	.topic.selected {
		outline: var(--border-width) solid var(--color-text);
		outline-offset: 1px;
		box-shadow: 0 0 0 3px var(--color-accent);
	}
	.topic {
		transition:
			opacity 0.15s,
			filter 0.15s;
	}
	.topic.dimmed {
		opacity: 0.25;
		filter: brightness(0.5) grayscale(0.4);
	}
	.topic.floating {
		touch-action: none;
	}
	/* marcador de inserção durante o arrasto: barra clara ao lado do cartão vizinho */
	:global(.topic.drop-before) {
		box-shadow: -6px 0 0 -1px var(--color-text);
	}
	:global(.topic.drop-after) {
		box-shadow: 6px 0 0 -1px var(--color-text);
	}
	.topic header {
		position: relative;
		padding: 4px 3px;
		border-bottom: var(--border-width) solid var(--color-accent);
		background-color: #14151c;
		color: #fff;
		font-weight: 600;
		text-shadow: 0 1px 2px #000;
		text-align: center;
		user-select: none;
		font-size: 13px;
	}
	/* nome: até 2 linhas com reticências; o completo aparece sobre o card ao passar o mouse/focar */
	.clamp {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
		line-height: 1.2;
	}
	.full {
		display: none;
		position: absolute;
		inset: 0 0 auto 0;
		z-index: 3;
		padding: 4px 3px;
		background-color: #14151c;
		box-shadow: 0 3px 8px rgb(0 0 0 / 0.5);
		overflow-wrap: anywhere;
		line-height: 1.2;
	}
	.topic:hover .full,
	.topic:focus-visible .full {
		display: block;
	}
	.topic.armed {
		outline: var(--border-width) solid var(--color-text);
		outline-offset: 2px;
		animation: armed 1s ease-in-out infinite alternate;
	}
	.topic.is-sphere {
		border: 0;
		border-radius: 50%;
		overflow: visible;
	}
	.sphere {
		position: relative;
		width: 100%;
		aspect-ratio: 1 / 1;
		border: var(--border-width) solid var(--color-accent);
		border-radius: 50%;
		background-color: var(--color-topic-bg);
		box-shadow: 0 4px 10px rgb(0 0 0 / 0.45);
		pointer-events: none;
		overflow: hidden;
	}
	.sphere::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: 50%;
		background: radial-gradient(circle at 70% 75%, transparent 55%, rgb(0 0 0 / 0.45));
	}
	.frame {
		overflow: hidden;
		aspect-ratio: 3 / 4;
		background-color: var(--color-topic-bg);
	}
	.sphere :global(img) {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.frame :global(img) {
		display: block;
		width: 100%;
		height: 100%;
		background-color: var(--color-topic-bg);
		object-fit: cover;
		user-select: none;
		touch-action: none;
		-webkit-user-drag: none;
		pointer-events: none;
	}
	@keyframes armed {
		to {
			outline-color: var(--color-accent);
		}
	}
</style>
