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
	import { topicEdit } from '#lib/state/ui-prefs.svelte'
	import { sidebar, persistSidebar } from '#lib/state/ui-prefs.svelte'
	import { topicMatches } from '#lib/domain/search'
	import type { Workspace } from '#lib/state/workspace.svelte'
	import type { FreeRanking, Placement, QuadrantRanking, Ranking, TierRanking } from '#lib/domain/types'

	let { workspace, showBar = true }: { workspace: Workspace; showBar?: boolean } = $props()

	function hasPlacements(r: Ranking): r is TierRanking | QuadrantRanking | FreeRanking {
		return r.type === 'tier' || r.type === 'quadrant' || r.type === 'free'
	}

	const ranking = $derived(workspace.state.ranking)
	const placements = $derived(hasPlacements(ranking) ? ranking.placements : ({} as Record<string, Placement>))

	let query = $state('')
	// tópicos flutuantes (pos) continuam renderizados aqui: o <li> fica no DOM da barra, mas
	// vira position:fixed e passa a aparecer sobre o módulo onde foi solto (mesmo padrão do
	// protótipo antigo). Só os colocados numa linha de tier (place) somem da barra.
	const visible = $derived(ranking.topics.filter((t) => !placements[t.id]?.place && topicMatches(t, query)))

	function onPlace(topicId: string, p: Placement) {
		if (!hasPlacements(ranking)) return
		if (p.pos || p.place) ranking.placements[topicId] = p
		else delete ranking.placements[topicId]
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

{#if sidebar.collapsed}
	<button
		class="reopen"
		class:right={sidebar.side === 'right'}
		onclick={() => {
			sidebar.collapsed = false
			persistSidebar()
		}}
		title="Mostrar barra de tópicos"
		aria-label="Mostrar barra de tópicos"
	>
		{sidebar.side === 'left' ? '»' : '«'}
	</button>
{:else}
	<aside id="left-bar" class="sidebar" class:right={sidebar.side === 'right'} style:width={`${sidebar.width}px`}>
		<div class="toolbar">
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
			<input type="search" class="search" placeholder="Buscar tópico…" aria-label="Buscar tópico pelo nome" bind:value={query} />
			<ul class="ul-topic">
				{#each visible as topic (topic.id)}
					<TopicCard
						{topic}
						display={ranking.display}
						placement={placements[topic.id]}
						onPlace={(p) => onPlace(topic.id, p)}
						onArm={() => {}}
						onEdit={() => (topicEdit.id = topic.id)}
						frameEl={workspace.frameEl}
						framesTick={workspace.state.frames}
						{nextZ}
						onKeyMove={ranking.type === 'tier' ? (action) => onKeyMoveFromBar(topic.id, action) : undefined}
					/>
				{:else}
					<p class="empty">Nenhum tópico encontrado.</p>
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
		overflow-y: auto;
		overflow-x: hidden;
		scrollbar-width: thin;
		scrollbar-color: var(--color-accent) transparent;
		order: 0;
	}
	.sidebar.right {
		order: 2;
	}
	@media (max-width: 760px) {
		/* a largura/lado é uma preferência salva do desktop; numa tela de celular ela não pode
		   comer a área do módulo (onde o tópico é solto) — por isso um teto à parte aqui, além do
		   clamp já aplicado ao redimensionar (ui-prefs.svelte.ts / onResizeMove) */
		.sidebar {
			max-width: min(60vw, 210px);
		}
	}
	.toolbar {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-bottom: var(--gap);
	}
	.sidebar-actions {
		display: flex;
		gap: 4px;
	}
	.sidebar-actions button {
		flex: 1;
		padding: 4px;
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		cursor: pointer;
	}
	.search {
		width: 100%;
		padding: 4px 6px;
		margin-bottom: var(--gap);
		border: var(--border-width) solid var(--color-surface-dark);
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		font-size: 12px;
	}
	.ul-topic {
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		gap: var(--gap);
		width: 100%;
		list-style: none;
	}
	.ul-topic :global(.topic) {
		margin-bottom: 0;
	}
	.empty {
		font-size: 12px;
		opacity: 0.7;
	}
	.resize-handle {
		position: absolute;
		top: 0;
		right: -3px;
		width: 6px;
		height: 100%;
		cursor: ew-resize;
		touch-action: none;
	}
	.sidebar.right .resize-handle {
		right: auto;
		left: -3px;
	}
	.reopen {
		flex-shrink: 0;
		width: 22px;
		height: 100%;
		border: 0;
		background-color: var(--color-surface);
		color: var(--color-text);
		cursor: pointer;
		order: 0;
	}
	.reopen.right {
		order: 2;
	}
</style>
