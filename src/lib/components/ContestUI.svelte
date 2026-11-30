<script lang="ts">
	// Diálogos da disputa de posição (ver collab/contest.svelte.ts): escolha do método por quem moveu,
	// jogada de jokenpo das duas pessoas, e avisos do resultado.
	import { averagePlacement, cancelDuel, chooseMethod, contest, dismissPending, playMove, type Move } from '#lib/collab/contest.svelte'
	import { lastEditors } from '#lib/collab/sync.svelte'
	import type { Workspace } from '#lib/state/workspace.svelte'

	let { workspace }: { workspace: Workspace } = $props()
	const ranking = $derived(workspace.state.ranking)
	const nameOf = (id: string) => ranking.topics.find((t) => t.id === id)?.name ?? 'Tópico'
	const colorOf = (by: string) => lastEditors.colors[by] ?? 'currentColor'

	const pending = $derived(contest.pending)
	const otherOnline = $derived(!!pending && contest.online.includes(pending.other))
	const canAverage = $derived(
		!!pending && !!averagePlacement(ranking, 'placements' in ranking ? ranking.placements[pending.topicId] : undefined, pending.to)
	)
	const duel = $derived(Object.values(contest.duels).find((d) => d.from === lastEditors.me || d.to === lastEditors.me))
	const myMove = $derived(duel ? contest.moves[`${duel.id}:${lastEditors.me}`] : undefined)
	const iStarted = $derived(duel?.from === lastEditors.me)
	const MOVES: { m: Move; icon: string; label: string }[] = [
		{ m: 'rock', icon: '✊', label: 'Pedra' },
		{ m: 'paper', icon: '✋', label: 'Papel' },
		{ m: 'scissors', icon: '✌️', label: 'Tesoura' }
	]
</script>

{#if pending}
	<div class="backdrop" onpointerdown={(e) => e.stopPropagation()} role="presentation">
		<div class="card" role="dialog" aria-label="Disputa de posição">
			<h2>"{nameOf(pending.topicId)}" é de <span class="dot" style:background={colorOf(pending.other)}></span> outra pessoa</h2>
			<p>Esse tópico foi posicionado por outro usuário. Como decidir onde ele fica?</p>
			<button onclick={() => chooseMethod('rps')} disabled={!otherOnline} title={otherOnline ? '' : 'A outra pessoa não está online agora'}>
				✊✋✌️ Jokenpo {#if !otherOnline}<small>(ela não está online)</small>{/if}
			</button>
			<button onclick={() => chooseMethod('coin')}>🪙 Cara ou coroa</button>
			<button onclick={() => chooseMethod('avg')} disabled={!canAverage} title={canAverage ? '' : 'Só dá para tirar a média entre duas posições do mesmo tipo'}>
				➗ Média das duas posições
			</button>
			<button class="ghost" onclick={dismissPending}>Cancelar (o tópico fica onde está)</button>
		</div>
	</div>
{:else if duel}
	<div class="backdrop" onpointerdown={(e) => e.stopPropagation()} role="presentation">
		<div class="card" role="dialog" aria-label="Jokenpo">
			<h2>Jokenpo por "{nameOf(duel.topicId)}"</h2>
			<p>
				{#if iStarted}Você quer mover o tópico de <span class="dot" style:background={colorOf(duel.to)}></span> outra pessoa.
				{:else}<span class="dot" style:background={colorOf(duel.from)}></span> outra pessoa quer mover o tópico que você posicionou.{/if}
				Quem ganhar decide: {iStarted ? 'se você vencer o tópico vai para a nova posição' : 'se você vencer o tópico fica onde está'}.
			</p>
			{#if duel.round > 0}<p><small>Rodada {duel.round + 1} (houve empate)</small></p>{/if}
			<div class="moves">
				{#each MOVES as { m, icon, label } (m)}
					<button class:chosen={myMove === m} onclick={() => playMove(m)} aria-label={label} title={label}>{icon}</button>
				{/each}
			</div>
			<p><small>{myMove ? 'Aguardando a outra pessoa jogar…' : 'Escolha sua jogada.'}</small></p>
			<button class="ghost" onclick={() => cancelDuel(duel.topicId)}>{iStarted ? 'Cancelar disputa' : 'Recusar (o tópico fica onde está)'}</button>
		</div>
	</div>
{/if}

<div class="toasts" aria-live="polite">
	{#each contest.toasts as t (t.id)}<p>{t.text}</p>{/each}
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 100000;
		display: grid;
		place-items: center;
		background: rgb(0 0 0 / 0.55);
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 10px;
		box-sizing: border-box;
		width: min(340px, 90vw);
		padding: 16px;
		background: var(--color-surface);
		color: var(--color-text);
		border: var(--border-width) solid var(--color-accent);
		border-radius: var(--radius);
	}
	h2 {
		margin: 0;
		font-size: 16px;
	}
	p {
		margin: 0;
		font-size: 13px;
	}
	.dot {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		vertical-align: middle;
	}
	.moves {
		display: flex;
		gap: 8px;
		justify-content: center;
	}
	.moves button {
		font-size: 28px;
		padding: 6px 12px;
	}
	.chosen {
		outline: 3px solid var(--color-accent);
	}
	.ghost {
		opacity: 0.8;
	}
	.toasts {
		position: fixed;
		right: 12px;
		bottom: 12px;
		z-index: 100001;
		display: flex;
		flex-direction: column;
		gap: 6px;
		pointer-events: none;
	}
	.toasts p {
		margin: 0;
		padding: 8px 12px;
		background: var(--color-surface-dark);
		color: var(--color-text);
		border: var(--border-width) solid var(--color-accent);
		border-radius: var(--radius);
		font-size: 13px;
	}
</style>
