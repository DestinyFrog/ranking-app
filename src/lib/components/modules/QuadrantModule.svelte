<script lang="ts">
	// Plano 2D único (não um radar de 4 eixos independentes, ver planning-notes.md 1.2): eixo X de
	// um parâmetro a seu oposto, eixo Y de outro par oposto. Ao contrário do protótipo antigo, os
	// rótulos dos 4 eixos agora são persistidos em `ranking.axisLabels` (lacuna #1 das notas) em
	// vez de $state local do componente.
	//
	// Ranking compartilhado: os MEUS cartões são desenhados pela barra lateral (position:fixed sobre
	// o plano); aqui ficam só os das outras pessoas — fantasmas na visão unida, ou os cartões de uma
	// pessoa na aba dela (somente leitura).
	import PeerCard from '../PeerCard.svelte'
	import { peers } from '#lib/collab/sync.svelte'
	import { hiddenPeers, topicFocus } from '#lib/state/ui-prefs.svelte'
	import type { Placement, QuadrantRanking } from '#lib/domain/types'
	import type { Workspace } from '#lib/state/workspace.svelte'

	/** `null` = visão unida; id de uma pessoa = só os cartões dela (ver TierModule) */
	let { workspace, viewBy = null }: { workspace: Workspace; viewBy?: string | null } = $props()
	const ranking = $derived(workspace.state.ranking as QuadrantRanking)

	const peerView = $derived(viewBy !== null && viewBy !== peers.me)
	/** de quem são os cartões desenhados aqui: a pessoa da aba, ou (visão unida) todos os outros visíveis */
	const shown = $derived<[string, Record<string, Placement>][]>(
		peerView ? [[viewBy!, peers.placements[viewBy!] ?? {}]] : viewBy !== null ? [] : Object.entries(peers.placements).filter(([by]) => !hiddenPeers[by])
	)
	const cards = $derived(shown.flatMap(([by, pl]) => ranking.topics.filter((t) => pl[t.id]?.pos).map((t) => ({ by, t, pos: pl[t.id].pos! }))))
	const focusOn = $derived((peerView || shown.length > 0) && !!topicFocus.id)

	/** Quadrante (↖ ↗ ↙ ↘) do CENTRO do cartão: `pos` é o canto superior esquerdo, em fração do plano. */
	function quadrantOf(pos: { fx: number; fy: number }) {
		workspace.state.frames // recalcula quando o plano muda de tamanho
		const r = workspace.frameEl()?.getBoundingClientRect()
		const size = ranking.size
		const cx = pos.fx + (r?.width ? size / 2 / r.width : 0)
		const cy = pos.fy + (r?.height ? (size * 0.75) / r.height : 0)
		return (cy < 0.5 ? (cx < 0.5 ? '↖' : '↗') : cx < 0.5 ? '↙' : '↘')
	}
	const quadrantName = (q: string) => {
		const { top, bottom, left, right } = ranking.axisLabels
		return `${q === '↖' || q === '↗' ? top : bottom} / ${q === '↖' || q === '↙' ? left : right}`
	}
	/** Aba de outra pessoa: onde EU coloquei o tópico, quando cai noutro quadrante. */
	function diffOf(topicId: string, theirs: { fx: number; fy: number }) {
		const mine = ranking.placements[topicId]?.pos
		if (!mine) return { label: '∅', hint: 'Você ainda não posicionou este tópico' }
		const q = quadrantOf(mine)
		return q === quadrantOf(theirs) ? undefined : { label: `${q} ${quadrantName(q)}` }
	}
</script>

<div class="quadrant">
	<input class="side top" bind:value={ranking.axisLabels.top} aria-label="Lado superior" readonly={peerView} />
	<input class="side left" bind:value={ranking.axisLabels.left} aria-label="Lado esquerdo" readonly={peerView} />
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="plane" data-plane="main" use:workspace.frame onclick={(e) => peerView && !(e.target as HTMLElement).closest('.peer-card') && (topicFocus.id = null)}>
		<div class="axis h"></div>
		<div class="axis v"></div>
		{#if cards.length}
			<ul class="peers">
				{#each cards as c (c.by + c.t.id)}
					<PeerCard
						topic={c.t}
						display={ranking.display}
						color={peers.colors[c.by] ?? 'currentColor'}
						ghost={!peerView}
						pos={peerView ? c.pos : { fx: c.pos.fx, fy: c.pos.fy }}
						focused={focusOn && topicFocus.id === c.t.id}
						dimmed={focusOn && topicFocus.id !== c.t.id}
						diff={peerView ? diffOf(c.t.id, c.pos) : undefined}
						title={peerView ? `${c.t.name} — clique para destacar` : `${c.t.name} — posição de outra pessoa`}
					/>
				{/each}
			</ul>
		{/if}
	</div>
	<input class="side right" bind:value={ranking.axisLabels.right} aria-label="Lado direito" readonly={peerView} />
	<input class="side bottom" bind:value={ranking.axisLabels.bottom} aria-label="Lado inferior" readonly={peerView} />
</div>

<style>
	.quadrant {
		display: grid;
		grid-template-columns: 36px 1fr 36px;
		grid-template-rows: 36px 1fr 36px;
		grid-template-areas:
			'. top .'
			'left plane right'
			'. bottom .';
		height: 100%;
		padding: var(--gap);
		gap: 4px;
	}
	.side {
		min-width: 0;
		min-height: 0;
		border: 0;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		font-size: 14px;
		text-align: center;
	}
	.side:focus {
		outline: 1px dashed var(--color-accent);
	}
	/* a borda colorida de cada rótulo fica sempre no lado físico que encosta no plano — o que
	   muda por rótulo, já que .left ainda sofre um rotate(180deg) depois do writing-mode (que
	   troca qual lado físico é o seu "começo" de novo) */
	.top {
		grid-area: top;
		border-bottom: var(--border-width) solid var(--color-accent);
	}
	.bottom {
		grid-area: bottom;
		border-top: var(--border-width) solid var(--color-accent);
	}
	.left {
		grid-area: left;
		writing-mode: vertical-rl;
		transform: rotate(180deg);
		border-left: var(--border-width) solid var(--color-accent);
	}
	.right {
		grid-area: right;
		writing-mode: vertical-rl;
		border-left: var(--border-width) solid var(--color-accent);
	}
	.plane {
		grid-area: plane;
		position: relative;
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
	}
	.peers {
		position: absolute;
		inset: 0;
		margin: 0;
		padding: 0;
		list-style: none;
		pointer-events: none;
	}
	.peers :global(.peer-card:not(.ghost)) {
		pointer-events: auto;
	}
	.axis {
		position: absolute;
		background-color: var(--color-accent);
		opacity: 0.8;
	}
	.axis.h {
		left: 0;
		right: 0;
		top: 50%;
		height: var(--border-width);
	}
	.axis.v {
		top: 0;
		bottom: 0;
		left: 50%;
		width: var(--border-width);
	}
</style>
