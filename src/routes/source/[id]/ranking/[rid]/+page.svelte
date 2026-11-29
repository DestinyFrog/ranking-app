<script lang="ts">
	import { page } from '$app/state'
	import { getRanking } from '#lib/domain/repo'
	import { exportRanking } from '#lib/domain/transfer'
	import { createWorkspace, setupAutosave, type Workspace } from '#lib/state/workspace.svelte'
	import { sidebar } from '#lib/state/ui-prefs.svelte'
	import Sidebar from '#lib/components/Sidebar.svelte'
	import TierModule from '#lib/components/modules/TierModule.svelte'
	import QuadrantModule from '#lib/components/modules/QuadrantModule.svelte'
	import FreeModule from '#lib/components/modules/FreeModule.svelte'
	import ListModule from '#lib/components/modules/ListModule.svelte'
	import PairwiseModule from '#lib/components/modules/PairwiseModule.svelte'
	import { RANKING_TYPE_LABEL } from '#lib/domain/types'
	import type { Ranking } from '#lib/domain/types'

	const sourceId = $derived(page.params.id!)
	const rankingId = $derived(page.params.rid!)

	let workspace = $state<Workspace | null>(null)
	let notFound = $state(false)

	async function load(id: string) {
		notFound = false
		workspace = null
		const r = await getRanking(id)
		if (!r) {
			notFound = true
			return
		}
		workspace = createWorkspace(r)
	}
	// registrado de forma síncrona aqui (nunca dentro do load async acima): $effect só pode ser
	// criado durante a inicialização do componente.
	setupAutosave(() => workspace)

	$effect(() => {
		load(rankingId)
	})

	// módulos que usam a barra lateral de "não posicionados / flutuantes" (tier/quadrant/free);
	// list e pairwise mostram todos os tópicos direto no próprio módulo.
	const showBar = $derived(workspace ? workspace.state.ranking.type === 'tier' || workspace.state.ranking.type === 'quadrant' || workspace.state.ranking.type === 'free' : true)
</script>

{#if notFound}
	<main class="empty-state">
		<p>Ranking não encontrado.</p>
		<a href="/source/{sourceId}">← Voltar para a biblioteca</a>
	</main>
{:else if workspace}
	{@const ranking = workspace.state.ranking}
	<div class="layout" class:sidebar-right={sidebar.side === 'right'}>
		<Sidebar {workspace} {showBar} />
		<main>
			<header>
				<a class="back" href="/source/{sourceId}" title="Voltar para a biblioteca">← Biblioteca</a>
				<span class="type">{RANKING_TYPE_LABEL[ranking.type]}</span>
				<input bind:value={ranking.title} aria-label="Título do ranking" maxlength="60" />
				<button onclick={() => exportRanking(ranking)} title="Baixar este ranking em JSON">Exportar ranking</button>
			</header>
			<div class="body" data-frame="main" use:workspace.frame>
				{#if ranking.type === 'tier'}
					<TierModule {workspace} />
				{:else if ranking.type === 'quadrant'}
					<QuadrantModule {workspace} />
				{:else if ranking.type === 'free'}
					<FreeModule {workspace} />
				{:else if ranking.type === 'list'}
					<ListModule {workspace} />
				{:else}
					<PairwiseModule {workspace} />
				{/if}
			</div>
		</main>
	</div>
{/if}

<style>
	.empty-state {
		display: flex;
		flex-direction: column;
		gap: 10px;
		align-items: flex-start;
		padding: 24px;
	}
	.layout {
		display: flex;
		flex: 1;
		width: 100%;
		min-width: 0;
		min-height: 0;
		height: 100%;
		overflow: hidden;
	}
	main {
		flex: 1;
		min-width: 0;
		height: 100%;
		display: flex;
		flex-direction: column;
		order: 1;
	}
	header {
		display: flex;
		align-items: center;
		gap: var(--gap);
		flex-shrink: 0;
		padding: 6px var(--gap);
		background-color: var(--color-surface);
	}
	header .back {
		flex-shrink: 0;
		color: var(--color-text);
		font-size: 12px;
		text-decoration: none;
		opacity: 0.8;
	}
	header .type {
		flex-shrink: 0;
		color: var(--color-accent);
		font-size: 12px;
		white-space: nowrap;
	}
	header input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		color: var(--color-text);
		font-size: 15px;
		font-weight: 600;
	}
	header button {
		flex-shrink: 0;
		padding: 4px 8px;
		border: 0;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		font-size: 12px;
		cursor: pointer;
	}
	.body {
		flex: 1;
		min-height: 0;
	}
</style>
