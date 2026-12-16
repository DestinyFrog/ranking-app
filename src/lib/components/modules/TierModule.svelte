<script lang="ts">
	import TopicCard from '../TopicCard.svelte'
	import PeerCard from '../PeerCard.svelte'
	import { topicEdit, topicFocus, hiddenPeers } from '#lib/state/ui-prefs.svelte'
	import { peers } from '#lib/collab/sync.svelte'
	import { newId } from '#lib/domain/id'
	import { dnd } from '#lib/state/dnd.svelte'
	import { undo } from '#lib/state/history.svelte'
	import { toast } from '#lib/state/feedback.svelte'
	import type { Placement, TierRanking } from '#lib/domain/types'
	import type { Workspace } from '#lib/state/workspace.svelte'

	/**
	 * `viewBy` (ranking compartilhado): `null` = visão unida (as minhas posições + fantasmas dos outros);
	 * o id de uma pessoa = só a tierlist dela (a de outra pessoa é somente leitura).
	 */
	let { workspace, viewBy = null }: { workspace: Workspace; viewBy?: string | null } = $props()
	const ranking = $derived(workspace.state.ranking as TierRanking)

	/** vendo a tierlist de outra pessoa: as posições dela, sem nada editável */
	const peerPl = $derived(viewBy !== null && viewBy !== peers.me ? (peers.placements[viewBy] ?? {}) : null)

	const topicsIn = (rowId: string) =>
		ranking.topics
			.filter((t) => ranking.placements[t.id]?.place?.row === rowId)
			.sort((a, b) => ranking.placements[a.id]!.place!.rank - ranking.placements[b.id]!.place!.rank)

	const peerTopicsIn = (pl: Record<string, Placement>, rowId: string) =>
		ranking.topics.filter((t) => pl[t.id]?.place?.row === rowId).sort((a, b) => pl[a.id]!.place!.rank - pl[b.id]!.place!.rank)

	// numa aba individual não há fantasmas: cada um vê só a própria tierlist
	const others = $derived(viewBy !== null ? [] : Object.entries(peers.placements).filter(([by]) => !hiddenPeers[by]))

	/** Posições dos outros nesta linha: só aparecem (como fantasma) quando eu não pus o tópico nela. */
	const ghostsIn = (rowId: string) =>
		others
			.flatMap(([by, pl]) =>
				ranking.topics
					.filter((t) => pl[t.id]?.place?.row === rowId && ranking.placements[t.id]?.place?.row !== rowId)
					.map((t) => ({ t, by, rank: pl[t.id].place!.rank }))
			)
			.sort((a, b) => a.rank - b.rank)

	const focusOn = $derived((others.length > 0 || !!peerPl) && !!topicFocus.id)

	/** Aba de outra pessoa: onde EU coloquei o tópico, quando é numa linha diferente da dela. */
	function diffOf(topicId: string) {
		const mine = ranking.placements[topicId]?.place?.row
		if (mine === peerPl?.[topicId]?.place?.row) return undefined
		const row = ranking.rows.find((r) => r.id === mine)
		return row ? { label: row.label || '?', color: row.color } : { label: '∅', hint: 'Você ainda não posicionou este tópico' }
	}

	/** Todos os outros participantes colocaram o tópico na mesma linha que eu. */
	const agreed = (topicId: string) => {
		const row = ranking.placements[topicId]?.place?.row
		return !!row && others.length > 0 && others.every(([, pl]) => pl[topicId]?.place?.row === row)
	}

	/** tópicos de uma linha que deixa de existir voltam para a barra */
	function release(rowId: string) {
		for (const id in ranking.placements) if (ranking.placements[id].place?.row === rowId) delete ranking.placements[id]
	}

	function addRow() {
		ranking.rows.push({ id: newId('row-'), label: 'Novo', color: '#7fbfff' })
	}
	function removeRow(id: string) {
		const label = ranking.rows.find((r) => r.id === id)?.label
		release(id)
		ranking.rows.splice(
			ranking.rows.findIndex((r) => r.id === id),
			1
		)
		toast(`Linha “${label}” removida`, { action: { label: 'Desfazer', run: undo } })
	}
	function move(index: number, dir: -1 | 1) {
		const j = index + dir
		if (j < 0 || j >= ranking.rows.length) return
		;[ranking.rows[index], ranking.rows[j]] = [ranking.rows[j], ranking.rows[index]]
	}

	const nextZ = () => ++workspace.state.z

	/** Alternativa por teclado ao arrasto: mover um tópico já numa linha pra linha vizinha. */
	function onKeyMove(topicId: string, action: 'enter' | 'up' | 'down' | 'remove') {
		const current = ranking.placements[topicId]?.place
		if (!current) return
		if (action === 'remove') {
			delete ranking.placements[topicId]
			return
		}
		if (action === 'enter') return
		const idx = ranking.rows.findIndex((r) => r.id === current.row)
		const targetIdx = idx + (action === 'up' ? -1 : 1)
		if (targetIdx < 0 || targetIdx >= ranking.rows.length) return
		const targetRow = ranking.rows[targetIdx]
		const ranksInTarget = topicsIn(targetRow.id).map((t) => ranking.placements[t.id].place!.rank)
		const maxRank = ranksInTarget.length ? Math.max(...ranksInTarget) : 0
		ranking.placements[topicId] = { place: { row: targetRow.id, rank: maxRank + 2 } }
	}
</script>

{#if peerPl}
	<!-- tierlist de outra pessoa: só leitura (as linhas não têm data-row-id, então não recebem soltura) -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="tier" onclick={(e) => !(e.target as HTMLElement).closest('.peer-card') && (topicFocus.id = null)}>
		{#each ranking.rows as row (row.id)}
			{@const items = peerTopicsIn(peerPl, row.id)}
			<div class="row">
				<div class="label" style:background-color={row.color}>
					<span class="label-text">{row.label}</span>
				</div>
				<ul class="area">
					{#each items as t (t.id)}
						<PeerCard
							topic={t}
							display={ranking.display}
							color={peers.colors[viewBy!] ?? 'currentColor'}
							focused={focusOn && topicFocus.id === t.id}
							dimmed={focusOn && topicFocus.id !== t.id}
							diff={diffOf(t.id)}
							title="{t.name} — clique para destacar"
						/>
					{/each}
					{#if !items.length}
						<li class="placeholder" aria-hidden="true">Nada nesta linha</li>
					{/if}
				</ul>
			</div>
		{/each}
	</div>
{:else}
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="tier" onclick={(e) => e.target === e.currentTarget && (topicFocus.id = null)}>
	{#each ranking.rows as row, i (row.id)}
		<div class="row">
			<div class="label" style:background-color={row.color}>
				<input bind:value={row.label} aria-label="Nome da linha" maxlength="24" />
				<div class="tools">
					<input type="color" bind:value={row.color} aria-label="Cor" />
					<button onclick={() => move(i, -1)} aria-label="Subir" disabled={i === 0}>↑</button>
					<button onclick={() => move(i, 1)} aria-label="Descer" disabled={i === ranking.rows.length - 1}>↓</button>
					<button onclick={() => removeRow(row.id)} aria-label="Remover">×</button>
				</div>
			</div>
			<ul class="area" class:drop-target={dnd.row === row.id} data-row-id={row.id}>
				{#each topicsIn(row.id) as t (t.id)}
					<TopicCard
						topic={t}
						display={ranking.display}
						placement={ranking.placements[t.id]}
						onPlace={(p) => {
							if (p.pos || p.place) ranking.placements[t.id] = p
							else delete ranking.placements[t.id]
						}}
						onArm={() => {}}
						onEdit={() => (topicEdit.id = t.id)}
						frameEl={workspace.frameEl}
						framesTick={workspace.state.frames}
						{nextZ}
						onKeyMove={(action) => onKeyMove(t.id, action)}
						agreed={agreed(t.id)}
					/>
				{/each}
				{#if !topicsIn(row.id).length && !ghostsIn(row.id).length}
					<li class="placeholder" aria-hidden="true">{dnd.active ? 'Solte aqui' : 'Arraste tópicos para esta linha'}</li>
				{/if}
				{#each ghostsIn(row.id) as g (g.by + g.t.id)}
					<PeerCard
						topic={g.t}
						display={ranking.display}
						color={peers.colors[g.by] ?? 'currentColor'}
						ghost
						focused={focusOn && topicFocus.id === g.t.id}
						dimmed={focusOn && topicFocus.id !== g.t.id}
						title="{g.t.name} — posição de outra pessoa"
					/>
				{/each}
			</ul>
		</div>
	{/each}
	<button class="add" onclick={addRow}>+ Adicionar linha</button>
</div>
{/if}

<style>
	.tier {
		display: flex;
		flex-direction: column;
		gap: var(--gap);
		height: 100%;
		padding: var(--gap);
		overflow-y: auto;
	}
	.row {
		display: flex;
		flex: 1 0 auto;
		min-height: calc(var(--cell-size) + 60px);
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
	}
	.label {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4px;
		flex-shrink: 0;
		width: 110px;
		padding: 4px;
		color: #111;
	}
	.label > input {
		width: 100%;
		border: 0;
		background: transparent;
		color: inherit;
		font: 700 20px sans-serif;
		text-align: center;
	}
	.label > input:focus {
		outline: 1px dashed #111;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		opacity: 0.75;
		transition: opacity 0.15s;
	}
	/* sem hover (toque): as ferramentas ficam sempre visíveis e com alvo maior */
	@media (hover: none) {
		.tools {
			opacity: 1;
		}
	}
	.label:hover .tools,
	.label:focus-within .tools {
		opacity: 1;
	}
	.tools button {
		width: 26px;
		height: 26px;
		padding: 0;
		border: 0;
		background: rgb(0 0 0 / 0.2);
		color: #111;
		cursor: pointer;
	}
	.tools button:disabled {
		opacity: 0.3;
		cursor: default;
	}
	@media (pointer: coarse) {
		.tools button,
		.tools input[type='color'] {
			width: 34px !important;
			height: 34px !important;
		}
	}
	.tools input[type='color'] {
		width: 26px;
		height: 26px;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.area {
		display: flex;
		flex: 1;
		flex-wrap: wrap;
		align-content: flex-start;
		gap: var(--gap);
		padding: var(--gap);
		list-style: none;
	}
	.area :global(.topic) {
		margin-bottom: 0;
	}
	.area {
		transition: background-color 0.12s;
	}
	/* linha sob o ponteiro durante um arrasto */
	.area.drop-target {
		background-color: color-mix(in srgb, var(--color-accent) 28%, transparent);
		outline: 2px dashed var(--color-text);
		outline-offset: -4px;
	}
	.placeholder {
		align-self: center;
		margin: auto;
		padding: 8px;
		font-size: 13px;
		opacity: 0.75;
		pointer-events: none;
		user-select: none;
	}
	.label-text {
		font: 700 20px sans-serif;
		text-align: center;
		overflow-wrap: anywhere;
	}
	.add {
		flex-shrink: 0;
		padding: 8px;
		border: var(--border-width) dashed var(--color-accent);
		background: transparent;
		color: var(--color-text);
		cursor: pointer;
	}
	@media (max-width: 760px) {
		/* numa tela estreita, 110px fixos pro rótulo da linha deixavam pouquíssimo espaço pra
		   soltar um tópico ao lado da barra — já apertada — de tópicos */
		.label {
			width: 64px;
		}
		.label > input,
		.label-text {
			font-size: 14px;
		}
	}
</style>
