<script lang="ts">
	import { untrack } from 'svelte'
	// Comparação par-a-par com ordenação por inserção binária adaptativa (ver domain/pairwise.ts e
	// planning-notes.md seção 8): o app só pergunta os pares que realmente decidem a posição
	// relativa, e sabe sozinho quando parar — sem placar coletivo, é um ranking pessoal (seção 1.1).
	import TopicImg from '#lib/components/TopicImg.svelte'
	import { topicEdit } from '#lib/state/ui-prefs.svelte'
	import { applyComparison, buildResult, createSortState, estimateTotalComparisons, nextComparison, type Winner } from '#lib/domain/pairwise'
	import { confirmDialog } from '#lib/state/feedback.svelte'
	import type { PairwiseRanking } from '#lib/domain/types'
	import type { Workspace } from '#lib/state/workspace.svelte'

	let { workspace }: { workspace: Workspace } = $props()
	const ranking = $derived(workspace.state.ranking as PairwiseRanking)
	const topicById = $derived(new Map(ranking.topics.map((t) => [t.id, t])))

	let currentPair = $state<{ aId: string; bId: string } | null>(null)

	function advance() {
		if (ranking.result) {
			currentPair = null
			return
		}
		const pair = nextComparison(ranking.sortState)
		if (!pair) {
			ranking.result = buildResult(ranking.sortState)
			currentPair = null
		} else {
			currentPair = pair
		}
	}
	// inicializa uma vez (fora de $effect: nextComparison muta sortState, não pode rodar
	// reativamente sobre o próprio estado que lê, senão vira loop)
	advance()
	// tópico novo adicionado depois (inclusive por outra pessoa): retoma a comparação se estava parada
	$effect(() => {
		void ranking.topics.length
		untrack(() => {
			if (!currentPair && !ranking.result) advance()
		})
	})

	// pilha (em memória) de estados anteriores, para "Voltar" — some ao recarregar a página
	type Snapshot = { sortState: string; comparisons: number }
	let back = $state<Snapshot[]>([])
	const snapshot = (): Snapshot => ({ sortState: JSON.stringify($state.snapshot(ranking.sortState)), comparisons: ranking.comparisons.length })
	const canBack = $derived(back.length > 0)
	const canSkip = $derived(!!currentPair && ranking.sortState.pending.length > 0)

	function goBack() {
		const prev = back.pop()
		if (!prev) return
		ranking.sortState = JSON.parse(prev.sortState)
		ranking.comparisons.splice(prev.comparisons)
		ranking.result = null
		currentPair = null
		advance()
	}

	/** Adia o item atual para o fim da fila (volta a ser perguntado depois). */
	function skip() {
		const cur = ranking.sortState.current
		if (!cur || !ranking.sortState.pending.length) return
		back.push(snapshot())
		ranking.sortState.pending.push(cur.topicId)
		ranking.sortState.current = null
		advance()
	}

	function choose(winner: Winner) {
		if (!currentPair) return
		back.push(snapshot())
		const { aId, bId } = currentPair
		ranking.comparisons.push({ aId, bId, winnerId: winner === 'tie' ? 'tie' : winner === 'a' ? aId : bId, at: new Date().toISOString() })
		applyComparison(ranking.sortState, winner)
		advance()
	}

	async function restart() {
		if (!(await confirmDialog({ title: 'Refazer comparação', message: 'Refazer a comparação do zero? O progresso e o resultado atuais serão perdidos.', confirmLabel: 'Refazer', danger: true }))) return
		back = []
		ranking.sortState = createSortState(ranking.topics.map((t) => t.id))
		ranking.comparisons = []
		ranking.result = null
		advance()
	}

	const total = $derived(estimateTotalComparisons(ranking.topics.length))
	const progress = $derived(Math.min(1, ranking.comparisons.length / Math.max(1, total)))
</script>

<svelte:window
	onkeydown={(e) => {
		const t = e.target as HTMLElement | null
		if (t?.closest('input, textarea, [contenteditable]')) return
		if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && canBack) {
			e.preventDefault()
			goBack()
		}
	}}
/>

<div class="pairwise">
	{#if ranking.topics.length < 2}
		<p class="hint">Adicione pelo menos 2 tópicos na Source para comparar.</p>
	{:else if ranking.result}
		<div class="result">
			<header>
				<h2>Resultado</h2>
				<span class="result-actions">
					<button onclick={goBack} disabled={!canBack} title="Desfazer a última escolha e reabrir a comparação (Ctrl+Z)">↶ Voltar</button>
					<button onclick={restart}>Refazer comparação</button>
				</span>
			</header>
			<ol>
				{#each ranking.result as r (r.topicId)}
					{@const t = topicById.get(r.topicId)}
					{#if t}
						<li ondblclick={() => (topicEdit.id = t.id)} title="Duplo clique para editar ou excluir">
							<span class="rank">#{r.rank}</span>
							<div class="thumb"><TopicImg topic={t} /></div>
							<span class="name">{t.name}</span>
						</li>
					{/if}
				{/each}
			</ol>
		</div>
	{:else if currentPair}
		{@const a = topicById.get(currentPair.aId)}
		{@const b = topicById.get(currentPair.bId)}
		<div class="progress-bar" title="{ranking.comparisons.length} comparações feitas">
			<div class="fill" style:width={`${progress * 100}%`}></div>
		</div>
		<p class="question">Qual é melhor?</p>
		<div class="duel">
			{#if a}
				<button class="card" onclick={() => choose('a')}>
					<div class="thumb"><TopicImg topic={a} /></div>
					<span class="name">{a.name}</span>
				</button>
			{/if}
			<button class="tie" onclick={() => choose('tie')} title="Empate">=</button>
			{#if b}
				<button class="card" onclick={() => choose('b')}>
					<div class="thumb"><TopicImg topic={b} /></div>
					<span class="name">{b.name}</span>
				</button>
			{/if}
		</div>
		<div class="controls">
			<button onclick={goBack} disabled={!canBack} title="Desfazer a última escolha (Ctrl+Z)">↶ Voltar</button>
			<button onclick={skip} disabled={!canSkip} title="Não sei escolher agora: pergunta este item de novo mais tarde">Pular</button>
		</div>
	{/if}
</div>

<style>
	.pairwise {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--gap);
		height: 100%;
		padding: calc(var(--gap) * 2);
		overflow-y: auto;
	}
	.hint {
		opacity: 0.8;
		margin: auto;
	}
	.progress-bar {
		width: min(480px, 100%);
		height: 6px;
		background-color: var(--color-surface-dark);
	}
	.progress-bar .fill {
		height: 100%;
		background-color: var(--color-accent);
		transition: width 0.2s;
	}
	.question {
		font-size: 14px;
		opacity: 0.8;
	}
	.duel {
		display: flex;
		align-items: center;
		gap: var(--gap);
	}
	.card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		width: 180px;
		padding: var(--gap);
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface);
		color: var(--color-text);
		cursor: pointer;
	}
	.card:hover {
		background-color: var(--color-surface-dark);
	}
	.card .thumb {
		width: 100%;
		aspect-ratio: 3 / 4;
		overflow: hidden;
		background-color: var(--color-topic-bg);
	}
	.card .thumb :global(img) {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.tie {
		flex-shrink: 0;
		width: 40px;
		height: 40px;
		border: var(--border-width) solid var(--color-accent);
		border-radius: 50%;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		font-size: 18px;
		cursor: pointer;
	}
	.result {
		width: min(480px, 100%);
	}
	.result header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: var(--gap);
	}
	.result-actions {
		display: flex;
		gap: 6px;
	}
	.controls {
		display: flex;
		gap: var(--gap);
	}
	.controls button {
		min-height: 36px;
		padding: 6px 14px;
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		cursor: pointer;
	}
	.controls button:disabled,
	.result button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.result button {
		padding: 6px 10px;
		border: 0;
		background-color: var(--color-accent);
		color: var(--color-text);
		cursor: pointer;
	}
	.result ol {
		display: flex;
		flex-direction: column;
		gap: 6px;
		list-style: none;
	}
	.result li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 10px;
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
	}
	.rank {
		flex-shrink: 0;
		width: 32px;
		font-weight: 700;
		opacity: 0.8;
		text-align: center;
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
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
