<script lang="ts">
	import TopicCard from '../TopicCard.svelte'
	import { topicEdit, topicFocus, hiddenPeers } from '#lib/state/ui-prefs.svelte'
	import { peers } from '#lib/collab/sync.svelte'
	import { nameFontSize } from '#lib/domain/image'
	import { newId } from '#lib/domain/id'
	import TopicImg from '#lib/components/TopicImg.svelte'
	import { dnd } from '#lib/state/dnd.svelte'
	import { undo } from '#lib/state/history.svelte'
	import { toast } from '#lib/state/feedback.svelte'
	import type { TierRanking } from '#lib/domain/types'
	import type { Workspace } from '#lib/state/workspace.svelte'

	let { workspace }: { workspace: Workspace } = $props()
	const ranking = $derived(workspace.state.ranking as TierRanking)

	const topicsIn = (rowId: string) =>
		ranking.topics
			.filter((t) => ranking.placements[t.id]?.place?.row === rowId)
			.sort((a, b) => ranking.placements[a.id]!.place!.rank - ranking.placements[b.id]!.place!.rank)

	const others = $derived(Object.entries(peers.placements).filter(([by]) => !hiddenPeers[by]))

	/** Posições dos outros nesta linha: só aparecem (como fantasma) quando eu não pus o tópico nela. */
	const ghostsIn = (rowId: string) =>
		others
			.flatMap(([by, pl]) =>
				ranking.topics
					.filter((t) => pl[t.id]?.place?.row === rowId && ranking.placements[t.id]?.place?.row !== rowId)
					.map((t) => ({ t, by, rank: pl[t.id].place!.rank }))
			)
			.sort((a, b) => a.rank - b.rank)

	const focusOn = $derived(others.length > 0 && !!topicFocus.id)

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

<svelte:window onkeydown={(e) => e.key === 'Escape' && (topicFocus.id = null)} />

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
					<li class="ghost" class:focused={focusOn && topicFocus.id === g.t.id} class:dimmed={focusOn && topicFocus.id !== g.t.id} class:sphere={ranking.display === 'sphere'} style:--peer={peers.colors[g.by] ?? 'currentColor'} title="{g.t.name} — posição de outra pessoa">
						{#if ranking.display !== 'image' && ranking.display !== 'sphere'}<header style:font-size="{nameFontSize(g.t.name)}px"><span class="clamp">{g.t.name}</span></header>{/if}
						{#if ranking.display !== 'name'}
							<div class="frame" class:round={ranking.display === 'sphere'}>
								<TopicImg topic={g.t} />
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	{/each}
	<button class="add" onclick={addRow}>+ Adicionar linha</button>
</div>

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
	.ghost {
		width: var(--cell-size);
		height: min-content; /* como o .topic: sem isso o item estica até a altura do vizinho mais alto da linha */
		align-self: flex-start;
		border: var(--border-width) solid var(--peer);
		border-radius: var(--radius);
		overflow: hidden;
		opacity: 0.4;
		pointer-events: none; /* imutável: só quem colocou mexe */
		user-select: none;
		transition: opacity 0.15s;
	}
	.ghost.focused {
		opacity: 1;
		box-shadow: 0 0 0 2px var(--peer);
	}
	.ghost.dimmed {
		opacity: 0.1;
	}
	.ghost header {
		padding: 4px 0;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		text-align: center;
		font-size: 13px;
	}
	.ghost .clamp {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
		line-height: 1.2;
	}
	.ghost .frame {
		aspect-ratio: 3 / 4;
		background-color: var(--color-topic-bg);
	}
	.ghost.sphere {
		border: 0;
		border-radius: 50%;
		overflow: visible;
	}
	.ghost .frame.round {
		aspect-ratio: 1 / 1;
		border: var(--border-width) solid var(--peer);
		border-radius: 50%;
		overflow: hidden; /* a imagem (e o zoom/enquadramento) fica recortada no círculo */
	}
	.ghost :global(img) {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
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
		.label > input {
			font-size: 14px;
		}
	}
</style>
