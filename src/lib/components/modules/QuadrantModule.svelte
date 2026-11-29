<script lang="ts">
	// Plano 2D único (não um radar de 4 eixos independentes, ver planning-notes.md 1.2): eixo X de
	// um parâmetro a seu oposto, eixo Y de outro par oposto. Ao contrário do protótipo antigo, os
	// rótulos dos 4 eixos agora são persistidos em `ranking.axisLabels` (lacuna #1 das notas) em
	// vez de $state local do componente.
	import type { QuadrantRanking } from '#lib/domain/types'
	import type { Workspace } from '#lib/state/workspace.svelte'

	let { workspace }: { workspace: Workspace } = $props()
	const ranking = $derived(workspace.state.ranking as QuadrantRanking)
</script>

<div class="quadrant">
	<input class="side top" bind:value={ranking.axisLabels.top} aria-label="Lado superior" />
	<input class="side left" bind:value={ranking.axisLabels.left} aria-label="Lado esquerdo" />
	<div class="plane" data-plane="main" use:workspace.frame>
		<div class="axis h"></div>
		<div class="axis v"></div>
	</div>
	<input class="side right" bind:value={ranking.axisLabels.right} aria-label="Lado direito" />
	<input class="side bottom" bind:value={ranking.axisLabels.bottom} aria-label="Lado inferior" />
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
	.axis {
		position: absolute;
		background-color: var(--color-accent);
		opacity: 0.6;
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
