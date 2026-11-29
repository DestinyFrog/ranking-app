<script lang="ts">
	// Página da Source: gerencia os Topics (biblioteca) e lista/cria os Rankings feitos a partir
	// dela. Topics são o "original editável"; cada Ranking tira uma cópia congelada deles ao ser
	// criado (versionamento por snapshot imutável — editar aqui depois não afeta Rankings já feitos).
	import { page } from '$app/state'
	import { goto } from '$app/navigation'
	import {
		addTopic,
		createRanking,
		deleteRanking,
		getSource,
		listRankings,
		removeTopic,
		renameRanking,
		updateSourceMeta,
		updateTopic
	} from '#lib/domain/repo'
	import { exportLibrary } from '#lib/domain/transfer'
	import { isPlaceholder } from '#lib/domain/image'
	import { topicMatches } from '#lib/domain/search'
	import TopicModal from '#lib/components/TopicModal.svelte'
	import { RANKING_TYPE_ICON, RANKING_TYPE_LABEL } from '#lib/domain/types'
	import type { Ranking, RankingType, Source, Topic } from '#lib/domain/types'

	const sourceId = $derived(page.params.id!)
	let source = $state<Source | null>(null)
	let baseTitle = $state<string | null>(null)
	let rankings = $state<Ranking[]>([])
	let notFound = $state(false)

	async function load(id: string) {
		notFound = false
		const s = await getSource(id)
		if (!s) {
			notFound = true
			source = null
			return
		}
		source = s
		rankings = await listRankings(s.id)
		baseTitle = s.forkedFrom ? ((await getSource(s.forkedFrom))?.title ?? null) : null
	}
	$effect(() => {
		load(sourceId)
	})

	/** Se a mutação forkou (Source nativa), navega para o clone; senão só recarrega. */
	async function afterMutation(effectiveId: string) {
		if (effectiveId !== sourceId) await goto(`/source/${effectiveId}`)
		else await load(sourceId)
	}

	async function renameSource() {
		if (!source) return
		const name = prompt('Novo título da biblioteca:', source.title)?.trim().slice(0, 60)
		if (!name || name === source.title) return
		const { sourceId: id } = await updateSourceMeta(source.id, { title: name })
		await afterMutation(id)
	}

	async function editTags() {
		if (!source) return
		const raw = prompt('Tags de busca (separadas por vírgula, só usadas para buscar, não aparecem como metadado):', source.tags.join(', '))
		if (raw === null) return
		const tags = raw
			.split(',')
			.map((t) => t.trim())
			.filter(Boolean)
		const { sourceId: id } = await updateSourceMeta(source.id, { tags })
		await afterMutation(id)
	}

	let query = $state('')
	const visibleTopics = $derived((source?.topics ?? []).filter((t) => topicMatches(t, query)))

	let modalMode = $state<'none' | 'add' | { topic: Topic }>('none')

	async function saveTopic(input: { name: string; img: string; zoom?: number; ox?: number; oy?: number }) {
		if (!source) return
		if (modalMode === 'add') {
			const { sourceId: id } = await addTopic(source.id, input)
			await afterMutation(id)
		} else if (modalMode !== 'none') {
			const { sourceId: id } = await updateTopic(source.id, modalMode.topic.id, input)
			await afterMutation(id)
		}
	}
	async function deleteCurrentTopic() {
		if (!source || modalMode === 'none' || modalMode === 'add') return
		const { sourceId: id } = await removeTopic(source.id, modalMode.topic.id)
		await afterMutation(id)
	}

	function doExportLibrary() {
		if (source) exportLibrary(source)
	}

	// ---- novo ranking ----
	let creatingRanking = $state(false)
	let newRankingType = $state<RankingType>('tier')
	let newRankingTitle = $state('')
	const types: RankingType[] = ['tier', 'quadrant', 'free', 'list', 'pairwise']

	async function submitNewRanking(ev: SubmitEvent) {
		ev.preventDefault()
		if (!source) return
		const r = await createRanking(source.id, newRankingType, newRankingTitle || RANKING_TYPE_LABEL[newRankingType])
		creatingRanking = false
		newRankingTitle = ''
		goto(`/source/${source.id}/ranking/${r.id}`)
	}

	async function removeRanking(r: Ranking) {
		if (!confirm(`Excluir o ranking "${r.title}"?`)) return
		await deleteRanking(r.id)
		rankings = rankings.filter((x) => x.id !== r.id)
	}

	async function renameTheRanking(r: Ranking) {
		const name = prompt('Novo título do ranking:', r.title)?.trim().slice(0, 60)
		if (!name || name === r.title) return
		await renameRanking(r.id, name)
		rankings = rankings.map((x) => (x.id === r.id ? { ...x, title: name } : x))
	}
</script>

<main>
	<a class="back" href="/">← Biblioteca</a>

	{#if notFound}
		<p class="empty">Biblioteca não encontrada.</p>
	{:else if source}
		<div class="layout">
			<div class="left">
				<header class="meta">
					<div class="title-row">
						<h1>{source.title}</h1>
						{#if source.kind === 'local'}<button class="icon" onclick={renameSource} title="Renomear" aria-label="Renomear">✎</button>{/if}
					</div>
					<div class="badges">
						<span class="badge" class:mine={source.kind === 'local'}>{source.kind === 'local' ? '● Local' : '◆ Nativo (edições criam uma cópia)'}</span>
						{#if baseTitle}<span class="origin">forkada de "{baseTitle}"</span>{/if}
					</div>
					<div class="meta-actions">
						<button class="export" onclick={doExportLibrary}>Exportar biblioteca (JSON)</button>
						<button class="export" onclick={editTags} title="Tags de busca da biblioteca (não aparecem como metadado)">
							Tags de busca{source.tags.length ? ` (${source.tags.length})` : ''}
						</button>
					</div>
				</header>

				<section class="rankings">
					<div class="rankings-head">
						<h2>Rankings</h2>
						<button class="add" onclick={() => (creatingRanking = true)}>+ Novo ranking</button>
					</div>
					{#if creatingRanking}
						<form class="new-ranking" onsubmit={submitNewRanking}>
							<div class="type-picker">
								{#each types as t (t)}
									<button type="button" class:on={newRankingType === t} onclick={() => (newRankingType = t)}>
										{RANKING_TYPE_ICON[t]} {RANKING_TYPE_LABEL[t]}
									</button>
								{/each}
							</div>
							<input bind:value={newRankingTitle} placeholder={RANKING_TYPE_LABEL[newRankingType]} maxlength="60" />
							<div class="actions">
								<button type="button" onclick={() => (creatingRanking = false)}>Cancelar</button>
								<button type="submit" class="primary">Criar</button>
							</div>
						</form>
					{/if}
					{#if rankings.length}
						<ul class="ranking-list">
							{#each rankings as r (r.id)}
								<li>
									<a class="ranking-card" href="/source/{source.id}/ranking/{r.id}">
										<span class="icon">{RANKING_TYPE_ICON[r.type]}</span>
										<span class="info">
											<strong>{r.title}</strong>
											<small>{RANKING_TYPE_LABEL[r.type]} · {r.topics.length} tópicos</small>
										</span>
									</a>
									<div class="ranking-tools">
										<button onclick={() => renameTheRanking(r)} aria-label="Renomear ranking" title="Renomear">✎</button>
										<button onclick={() => removeRanking(r)} aria-label="Excluir ranking" title="Excluir">×</button>
									</div>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="empty">Nenhum ranking ainda. Crie um acima.</p>
					{/if}
				</section>
			</div>

			<section class="topics">
				<div class="topics-head">
					<h2>Tópicos ({source.topics.length})</h2>
					<input type="search" placeholder="Buscar tópico…" aria-label="Buscar tópico" bind:value={query} />
					<button class="add" onclick={() => (modalMode = 'add')}>+ Tópico</button>
				</div>
				{#if visibleTopics.length}
					<ul class="grid">
						{#each visibleTopics as t (t.id)}
							<li>
								<button class="topic-card" onclick={() => (modalMode = { topic: t })}>
									<img src={t.img} alt="" loading="lazy" class:placeholder={isPlaceholder(t.img)} />
									<span>{t.name}</span>
								</button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="empty">Nenhum tópico encontrado.</p>
				{/if}
			</section>
		</div>

		{#if modalMode !== 'none'}
			<TopicModal
				topic={modalMode === 'add' ? null : modalMode.topic}
				onSave={saveTopic}
				onDelete={modalMode === 'add' ? undefined : deleteCurrentTopic}
				onClose={() => (modalMode = 'none')}
			/>
		{/if}
	{/if}
</main>

<style>
	main {
		flex: 1;
		min-width: 0;
		max-width: 1240px;
		margin: 0 auto;
		padding: 24px var(--gap);
		overflow-y: auto;
	}
	/* no computador: dados + rankings à esquerda, tópicos à direita (lado a lado, cada um com o
	   próprio scroll) — empilha de volta (tópicos depois) numa tela estreita */
	.layout {
		display: grid;
		grid-template-columns: minmax(280px, 380px) 1fr;
		align-items: start;
		gap: 32px;
	}
	.left {
		min-width: 0;
	}
	@media (max-width: 860px) {
		/* no celular: tópicos ficam embaixo, mas esticam até a base da tela (em vez de parar numa
		   altura fixa com espaço vazio sobrando) — cada bloco rola por conta própria, como nas
		   colunas do desktop, só que empilhadas verticalmente */
		main {
			height: 100%;
			min-height: 0;
			overflow-y: hidden;
		}
		.layout {
			grid-template-columns: 1fr;
			grid-template-rows: auto 1fr;
			align-items: stretch;
			gap: 0;
			height: 100%;
			min-height: 0;
		}
		.left {
			overflow-y: auto;
		}
		.topics {
			display: flex;
			flex-direction: column;
			min-height: 0;
		}
	}
	.back {
		display: inline-block;
		margin-bottom: var(--gap);
		color: var(--color-text);
		opacity: 0.8;
	}
	h1 {
		font-size: 22px;
	}
	h2 {
		font-size: 16px;
	}
	.meta {
		margin-bottom: 24px;
	}
	.title-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.icon {
		padding: 4px 8px;
		border: 0;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		cursor: pointer;
	}
	.badges {
		display: flex;
		gap: 8px;
		align-items: center;
		margin: 8px 0;
	}
	.badge {
		padding: 2px 8px;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		background-color: var(--color-surface-dark);
		opacity: 0.8;
	}
	.badge.mine {
		background-color: var(--color-accent);
		opacity: 1;
	}
	.origin {
		font-size: 11px;
		opacity: 0.6;
		font-style: italic;
	}
	.meta-actions {
		display: flex;
		gap: 8px;
	}
	.export {
		padding: 6px 10px;
		border: 0;
		background-color: var(--color-surface);
		color: var(--color-text);
		cursor: pointer;
	}
	.topics-head,
	.rankings-head {
		display: flex;
		align-items: center;
		gap: var(--gap);
		margin-bottom: 10px;
	}
	.topics-head input {
		flex: 1;
		padding: 6px 8px;
		background-color: var(--color-surface-dark);
		border: var(--border-width) solid var(--color-surface-dark);
		color: var(--color-text);
	}
	.add {
		padding: 6px 12px;
		border: 0;
		background-color: var(--color-accent);
		color: var(--color-text);
		cursor: pointer;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
		align-content: start;
		gap: 8px;
		list-style: none;
		max-height: 75vh;
		overflow-y: auto;
		margin-bottom: 28px;
		padding-right: 4px;
	}
	@media (max-width: 860px) {
		.grid {
			max-height: none;
			flex: 1;
			min-height: 0;
		}
	}
	.topic-card {
		display: flex;
		flex-direction: column;
		gap: 4px;
		width: 100%;
		padding: 4px;
		border: 0;
		background-color: var(--color-surface);
		color: var(--color-text);
		cursor: pointer;
		font-size: 12px;
		text-align: center;
	}
	.topic-card:hover {
		outline: var(--border-width) solid var(--color-accent);
	}
	.topic-card img {
		width: 100%;
		aspect-ratio: 3 / 4;
		object-fit: cover;
		background-color: var(--color-topic-bg);
	}
	.topic-card img.placeholder {
		opacity: 0.7;
	}
	.topic-card span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.new-ranking {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: var(--gap);
		margin-bottom: 12px;
		background-color: var(--color-surface);
	}
	.type-picker {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.type-picker button {
		padding: 6px 10px;
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		cursor: pointer;
	}
	.type-picker button.on {
		background-color: var(--color-accent);
	}
	.new-ranking input {
		padding: 6px 8px;
		background-color: var(--color-surface-dark);
		border: var(--border-width) solid var(--color-surface-dark);
		color: var(--color-text);
	}
	.new-ranking .actions {
		display: flex;
		gap: 8px;
		justify-content: flex-end;
	}
	.new-ranking button {
		padding: 6px 12px;
		cursor: pointer;
	}
	.new-ranking .primary {
		background-color: var(--color-accent);
		border: 0;
		color: var(--color-text);
	}
	.ranking-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		list-style: none;
	}
	.ranking-list li {
		display: flex;
		align-items: stretch;
		background-color: var(--color-surface);
	}
	.ranking-card {
		display: flex;
		align-items: center;
		gap: 10px;
		flex: 1;
		min-width: 0;
		padding: 10px var(--gap);
		color: var(--color-text);
		text-decoration: none;
	}
	.ranking-card:hover {
		background-color: var(--color-surface-dark);
	}
	.ranking-card .icon {
		font-size: 18px;
		opacity: 0.8;
	}
	.ranking-card .info {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.ranking-card small {
		opacity: 0.7;
	}
	.ranking-tools {
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 0 6px;
	}
	.ranking-tools button {
		padding: 6px 8px;
		border: 0;
		background: transparent;
		color: var(--color-text);
		cursor: pointer;
		opacity: 0.6;
	}
	.ranking-tools button:hover {
		opacity: 1;
	}
	.empty {
		opacity: 0.7;
	}
</style>
