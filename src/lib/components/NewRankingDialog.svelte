<script lang="ts">
	// Escolha do tipo de ranking: cartões com ilustração e descrição + título opcional.
	import TypeArt from './TypeArt.svelte'
	import { RANKING_TYPE_DESC, RANKING_TYPE_LABEL } from '#lib/domain/types'
	import type { RankingType } from '#lib/domain/types'

	let { sourceTitle, onCreate, onClose }: { sourceTitle: string; onCreate: (type: RankingType, title: string) => void | Promise<void>; onClose: () => void } = $props()

	const TYPES: RankingType[] = ['tier', 'quadrant', 'free', 'list', 'pairwise']
	let type = $state<RankingType>('tier')
	let title = $state('')
	let busy = $state(false)

	async function submit(ev: SubmitEvent) {
		ev.preventDefault()
		if (busy) return
		busy = true
		try {
			await onCreate(type, title.trim() || RANKING_TYPE_LABEL[type])
		} finally {
			busy = false
		}
	}
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onClose()} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onpointerdown={(e) => e.stopPropagation()} onclick={(e) => e.target === e.currentTarget && onClose()}>
	<form class="card" onsubmit={submit} aria-labelledby="nr-title">
		<h2 id="nr-title">Novo ranking</h2>
		<p class="from">a partir de “{sourceTitle}”</p>
		<div class="types" role="radiogroup" aria-label="Tipo de ranking">
			{#each TYPES as t (t)}
				<button type="button" role="radio" aria-checked={type === t} class="type" class:on={type === t} onclick={() => (type = t)}>
					<TypeArt type={t} />
					<span class="txt">
						<strong>{RANKING_TYPE_LABEL[t]}</strong>
						<small>{RANKING_TYPE_DESC[t]}</small>
					</span>
				</button>
			{/each}
		</div>
		<label>
			Título (opcional)
			<input class="field" bind:value={title} placeholder={RANKING_TYPE_LABEL[type]} maxlength="60" />
		</label>
		<div class="actions">
			<button type="button" class="btn" onclick={onClose}>Cancelar</button>
			<button type="submit" class="btn primary" disabled={busy}>Criar ranking</button>
		</div>
	</form>
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 100000;
		display: grid;
		place-items: center;
		background: rgb(0 0 0 / 0.55);
		animation: fade-in 0.15s;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 10px;
		width: min(520px, 94vw);
		max-height: 94dvh;
		overflow-y: auto;
		padding: 18px;
		border: var(--border-width) solid var(--color-accent);
		border-radius: var(--radius);
		background: var(--color-surface);
		animation: pop-in 0.18s;
	}
	h2 {
		font-size: 18px;
	}
	.from {
		margin-top: -6px;
		font-size: 12px;
		opacity: 0.8;
	}
	.types {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.type {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 10px;
		border: var(--border-width) solid var(--color-surface-dark);
		border-radius: var(--radius);
		background: var(--color-surface-dark);
		color: var(--color-text);
		text-align: left;
		cursor: pointer;
	}
	.type:hover {
		border-color: var(--color-accent);
	}
	.type.on {
		border-color: var(--color-accent);
		background: color-mix(in srgb, var(--color-accent) 30%, var(--color-surface-dark));
	}
	.type :global(svg) {
		flex-shrink: 0;
		color: var(--color-text);
	}
	.txt {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.txt small {
		font-size: 12px;
		line-height: 1.35;
		opacity: 0.85;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
</style>
