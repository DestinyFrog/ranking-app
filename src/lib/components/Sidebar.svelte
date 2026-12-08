<script lang="ts">
	// Sidebar de tópicos: redimensionável, ocultável e pode mudar de lado (seção 8 das notas —
	// essas 3 preferências são de UI, não de conteúdo do Ranking, por isso vêm de ui-prefs, não
	// do workspace). Gerencia só POSIÇÃO dos tópicos (drag) dentro do Ranking aberto; editar
	// nome/imagem de um tópico é feito na página da Source (seção "topic manager"), não aqui —
	// os tópicos de um Ranking são uma cópia congelada (snapshot imutável), então editá-los aqui
	// não faria sentido propagar a lugar nenhum.
	import DisplaySelect from './DisplaySelect.svelte'
	import SizeRange from './SizeRange.svelte'
	import TopicCard from './TopicCard.svelte'
	import SearchBox from './SearchBox.svelte'
	import { topicEdit } from '#lib/state/ui-prefs.svelte'
	import { sidebar, persistSidebar } from '#lib/state/ui-prefs.svelte'
	import { topicMatches } from '#lib/domain/search'
	import { dnd } from '#lib/state/dnd.svelte'
	import type { Workspace } from '#lib/state/workspace.svelte'
	import type { FreeRanking, Placement, QuadrantRanking, Ranking, TierRanking } from '#lib/domain/types'

	let { workspace, showBar = true, onAddTopic, shared = false }: { workspace: Workspace; showBar?: boolean; onAddTopic: () => void; shared?: boolean } = $props()

	function hasPlacements(r: Ranking): r is TierRanking | QuadrantRanking | FreeRanking {
		return r.type === 'tier' || r.type === 'quadrant' || r.type === 'free'
	}

	const ranking = $derived(workspace.state.ranking)
	const placements = $derived(hasPlacements(ranking) ? ranking.placements : ({} as Record<string, Placement>))

	let query = $state('')
	// tópicos flutuantes (pos) continuam renderizados aqui: o <li> fica no DOM da barra, mas
	// vira position:fixed e passa a aparecer sobre o módulo onde foi solto (mesmo padrão do
	// protótipo antigo). Só os colocados numa linha de tier (place) somem da barra.
	const unplacedCount = $derived(ranking.topics.filter((t) => !placements[t.id]?.place).length)
	// ordem da lista (só visual, não altera o ranking): original, A–Z, mais recentes (últimos adicionados primeiro) ou aleatória
	type Order = 'original' | 'az' | 'recent' | 'random'
	let order = $state<Order>('original')
	let seed = $state(1)
	/** embaralhamento estável por semente (a lista não pula de lugar a cada mudança do ranking) */
	const hash = (id: string) => {
		let h = seed
		for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x45d9f3b) >>> 0
		return h
	}
	function sorted<T extends { id: string; name: string }>(list: T[]): T[] {
		if (order === 'az') return [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base', numeric: true }))
		if (order === 'recent') return [...list].reverse()
		if (order === 'random') return [...list].sort((a, b) => hash(a.id) - hash(b.id))
		return list
	}
	const visible = $derived(sorted(ranking.topics.filter((t) => !placements[t.id]?.place && topicMatches(t, query))))

	// seleção múltipla: Ctrl/Cmd/Shift+clique alterna; com algo selecionado, o clique simples também.
	// Arrastar um cartão selecionado leva todos os selecionados juntos.
	let selected = $state<Record<string, true>>({})
	const selectedIds = $derived(Object.keys(selected))
	function toggle(id: string) {
		if (selected[id]) delete selected[id]
		else selected[id] = true
	}
	const clearSelection = () => (selected = {})

	function place1(topicId: string, p: Placement) {
		if (!hasPlacements(ranking)) return
		if (p.pos || p.place) ranking.placements[topicId] = p
		else delete ranking.placements[topicId]
	}

	function onPlace(topicId: string, p: Placement) {
		if (!hasPlacements(ranking)) return
		const group = selected[topicId] ? ranking.topics.map((t) => t.id).filter((id) => selected[id] && id !== topicId) : []
		place1(topicId, p)
		if (group.length) {
			if (p.place) {
				// os demais entram logo depois do cartão arrastado, antes do próximo vizinho da linha
				const { row, rank } = p.place
				const taken = new Set([topicId, ...group])
				const next = ranking.topics
					.filter((t) => !taken.has(t.id) && ranking.placements[t.id]?.place?.row === row)
					.map((t) => ranking.placements[t.id].place!.rank)
					.filter((r) => r > rank)
				const hi = next.length ? Math.min(...next) : rank + 2 * (group.length + 1)
				group.forEach((id, i) => place1(id, { place: { row, rank: rank + ((hi - rank) * (i + 1)) / (group.length + 1) } }))
			} else if (p.pos) {
				group.forEach((id, i) => place1(id, { pos: { fx: p.pos!.fx + 0.02 * (i + 1), fy: p.pos!.fy + 0.02 * (i + 1), z: nextZ() } }))
			} else {
				group.forEach((id) => place1(id, {}))
			}
		}
		clearSelection()
	}
	const nextZ = () => ++workspace.state.z

	/** Alternativa por teclado ao arrasto (só "entrar" na primeira linha faz sentido aqui: os
	 * tópicos já colocados numa linha somem desta lista e viram cartões do próprio TierModule). */
	function onKeyMoveFromBar(topicId: string, action: 'enter' | 'up' | 'down' | 'remove') {
		if (action !== 'enter' || ranking.type !== 'tier' || !ranking.rows.length) return
		const row = ranking.rows[0]
		const ranksInRow = ranking.topics
			.filter((t) => ranking.placements[t.id]?.place?.row === row.id)
			.map((t) => ranking.placements[t.id].place!.rank)
		const maxRank = ranksInRow.length ? Math.max(...ranksInRow) : 0
		ranking.placements[topicId] = { place: { row: row.id, rank: maxRank + 2 } }
	}

	// redimensionar: arrastar a borda ajusta sidebar.width
	let resizing = false
	function startResize(ev: PointerEvent) {
		resizing = true
		;(ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId)
	}
	function onResizeMove(ev: PointerEvent) {
		if (!resizing) return
		const el = (ev.currentTarget as HTMLElement).closest('.sidebar') as HTMLElement
		const rect = el.getBoundingClientRect()
		const w = sidebar.side === 'left' ? ev.clientX - rect.left : rect.right - ev.clientX
		// nunca deixa menos de ~140px pro módulo (onde os tópicos são soltos), mesmo numa tela estreita
		const maxForViewport = window.innerWidth - 140
		sidebar.width = Math.min(390, maxForViewport, Math.max(130, w))
	}
	function endResize() {
		if (!resizing) return
		resizing = false
		persistSidebar()
	}
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && selectedIds.length && clearSelection()} />

{#if sidebar.collapsed}
	<div class="reopen" class:right={sidebar.side === 'right'}>
		<button
			onclick={() => {
				sidebar.collapsed = false
				persistSidebar()
			}}
			title="Mostrar barra de tópicos"
			aria-label="Mostrar barra de tópicos"
		>
			{sidebar.side === 'left' ? '»' : '«'}
		</button>
		<button class="reopen-label" onclick={() => { sidebar.collapsed = false; persistSidebar() }} title="Mostrar barra de tópicos" aria-label="Mostrar barra de tópicos">Tópicos</button>
		<button onclick={onAddTopic} title="Adicionar tópico" aria-label="Adicionar tópico">+</button>
	</div>
{:else}
	<aside id="left-bar" class="sidebar" class:drop-target={dnd.overBar} class:right={sidebar.side === 'right'} style:width={`${sidebar.width}px`}>
		<div class="toolbar">
			<button class="add-topic" onclick={onAddTopic} title="Adicionar um tópico a este ranking{shared ? ' (todos que têm o link verão)' : ''}">+ Tópico</button>
			<DisplaySelect bind:display={ranking.display} />
			<SizeRange bind:size={ranking.size} />
			<div class="sidebar-actions">
				<button
					onclick={() => {
						sidebar.side = sidebar.side === 'left' ? 'right' : 'left'
						persistSidebar()
					}}
					title="Mudar a barra de lado"
					aria-label="Mudar a barra de lado"
				>
					⇄
				</button>
				<button
					onclick={() => {
						sidebar.collapsed = true
						persistSidebar()
					}}
					title="Ocultar barra"
					aria-label="Ocultar barra"
				>
					{sidebar.side === 'left' ? '«' : '»'}
				</button>
			</div>
		</div>

		{#if showBar}
			<div class="search"><SearchBox compact bind:value={query} placeholder="Buscar tópico…  ( / )" label="Buscar tópico pelo nome" count={query.trim() ? `${visible.length} de ${unplacedCount}` : `${unplacedCount} a colocar`} /></div>
			<div class="order">
				<select
					bind:value={order}
					onchange={() => order === 'random' && (seed = (Math.random() * 2 ** 31) | 0)}
					aria-label="Ordenar tópicos"
					title="Ordem dos tópicos nesta barra"
				>
					<option value="original">Ordem original</option>
					<option value="az">Nome (A–Z)</option>
					<option value="recent">Mais recentes</option>
					<option value="random">Aleatória</option>
				</select>
				{#if order === 'random'}
					<button onclick={() => (seed = (Math.random() * 2 ** 31) | 0)} title="Embaralhar de novo" aria-label="Embaralhar de novo">🔀</button>
				{/if}
			</div>
			{#if selectedIds.length}
				<div class="selection">
					<span>{selectedIds.length} selecionado{selectedIds.length > 1 ? 's' : ''} — arraste um para mover todos</span>
					<button onclick={clearSelection}>Limpar</button>
				</div>
			{/if}
			<ul class="ul-topic">
				{#each visible as topic (topic.id)}
					<TopicCard
						{topic}
						display={ranking.display}
						placement={placements[topic.id]}
						onPlace={(p) => onPlace(topic.id, p)}
						onArm={() => {}}
						selected={!!selected[topic.id]}
						selecting={selectedIds.length > 0}
						onToggle={() => toggle(topic.id)}
						onEdit={() => (topicEdit.id = topic.id)}
						frameEl={workspace.frameEl}
						framesTick={workspace.state.frames}
						{nextZ}
						onKeyMove={ranking.type === 'tier' ? (action) => onKeyMoveFromBar(topic.id, action) : undefined}
					/>
				{:else}
					<p class="empty">
						{#if query.trim()}
							Nenhum tópico encontrado.
						{:else if !ranking.topics.length}
							Nenhum tópico ainda. Use “+ Tópico” para adicionar.
						{:else}
							Todos os tópicos já foram colocados.
						{/if}
					</p>
				{/each}
			</ul>
		{/if}

		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="resize-handle" onpointerdown={startResize} onpointermove={onResizeMove} onpointerup={endResize} onpointercancel={endResize}></div>
	</aside>
{/if}

<style>
	.sidebar {
		--padding: calc(var(--gap) * 2);
		position: relative;
		box-sizing: border-box;
		flex-shrink: 0;
		height: 100%;
		padding: var(--padding);
		background-color: var(--color-surface);
		display: flex;
		flex-direction: column;
		min-height: 0;
		order: 0;
	}
	.sidebar.right {
		order: 2;
	}
	/* durante um arrasto: soltar aqui devolve o tópico à barra */
	.sidebar.drop-target {
		outline: 3px dashed var(--color-text);
		outline-offset: -6px;
	}
	.add-topic {
		min-height: 34px;
		border: 0;
		background-color: var(--color-accent);
		color: var(--color-text);
		font-weight: 600;
		cursor: pointer;
	}
	/* celular: a barra vira uma gaveta embaixo (a largura/lado salvos são do desktop e não comem a
	   área do módulo onde o tópico é solto). O id #left-bar continua valendo para o hit-test do arrasto. */
	@media (max-width: 760px) {
		.sidebar {
			order: 2;
			width: 100% !important;
			height: 38dvh;
			padding: 8px var(--gap);
			border-top: var(--border-width) solid var(--color-accent);
		}
		.sidebar.right {
			order: 2;
		}
		.toolbar {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
		}
		.toolbar > :global(*) {
			flex: 1 1 110px;
		}
		.sidebar-actions {
			flex: 0 0 auto !important;
		}
		.resize-handle {
			display: none;
		}
		.reopen,
		.reopen.right {
			flex-direction: row;
			order: 2;
			width: 100%;
			height: 44px;
			border-top: var(--border-width) solid var(--color-accent);
		}
		.reopen .reopen-label {
			writing-mode: horizontal-tb;
			flex: 1;
		}
		.reopen button {
			min-width: 56px;
		}
	}
	.toolbar {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-bottom: var(--gap);
		flex-shrink: 0;
	}
	.sidebar-actions {
		display: flex;
		gap: 4px;
	}
	.sidebar-actions button {
		flex: 1;
		min-height: 30px;
		padding: 4px;
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		cursor: pointer;
	}
	.search {
		margin-bottom: var(--gap);
		flex-shrink: 0;
	}
	.order {
		display: flex;
		gap: 4px;
		flex-shrink: 0;
		margin-bottom: var(--gap);
	}
	.order select {
		flex: 1;
		min-width: 0;
		min-height: 28px;
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		font-size: 12px;
	}
	.order button {
		min-height: 28px;
		padding: 0 8px;
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		cursor: pointer;
	}
	.selection {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-shrink: 0;
		margin-bottom: var(--gap);
		font-size: 12px;
	}
	.selection span {
		flex: 1;
	}
	.selection button {
		min-height: 26px;
		padding: 2px 8px;
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		cursor: pointer;
	}
	.ul-topic {
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		gap: var(--gap);
		width: 100%;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overflow-x: hidden;
		scrollbar-width: thin;
		scrollbar-color: var(--color-accent) transparent;
		list-style: none;
	}
	.ul-topic :global(.topic) {
		margin-bottom: 0;
	}
	.empty {
		font-size: 12px;
		opacity: 0.8;
	}
	/* alça de redimensionar: faixa de 14px (fácil de acertar) com um filete que aparece ao passar o mouse */
	.resize-handle {
		position: absolute;
		top: 0;
		right: -7px;
		z-index: 5;
		width: 14px;
		height: 100%;
		cursor: ew-resize;
		touch-action: none;
	}
	.resize-handle::after {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		left: 5px;
		width: 4px;
		border-radius: 2px;
		background-color: var(--color-accent);
		opacity: 0;
		transition: opacity 0.15s;
	}
	.resize-handle:hover::after,
	.resize-handle:active::after {
		opacity: 1;
	}
	.sidebar.right .resize-handle {
		right: auto;
		left: -7px;
	}
	.reopen {
		display: flex;
		flex-direction: column;
		flex-shrink: 0;
		width: 28px;
		height: 100%;
		background-color: var(--color-surface);
		order: 0;
	}
	.reopen button {
		min-height: 40px;
		border: 0;
		background: transparent;
		color: var(--color-text);
		cursor: pointer;
	}
	.reopen button:hover {
		background-color: var(--color-accent);
	}
	.reopen .reopen-label {
		flex: 1;
		writing-mode: vertical-rl;
		font-size: 12px;
		letter-spacing: 0.06em;
	}
	.reopen.right {
		order: 2;
	}
</style>
