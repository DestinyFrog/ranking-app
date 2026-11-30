<script lang="ts">
	import { page } from '$app/state'
	import { untrack } from 'svelte'
	import { addTopic, addTopicToRanking, buildTopic, removeTopicFromRanking, getRanking, getSource, type TopicInput } from '#lib/domain/repo'
	import ContestUI from '#lib/components/ContestUI.svelte'
	import TopicModal from '#lib/components/TopicModal.svelte'
	import { shareRanking, shareUrl } from '#lib/collab/share'
	import { lastEditors, startSync } from '#lib/collab/sync.svelte'
	import { exportRanking } from '#lib/domain/transfer'
	import { createWorkspace, setupAutosave, type Workspace } from '#lib/state/workspace.svelte'
	import { sidebar, topicEdit } from '#lib/state/ui-prefs.svelte'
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
	/** quem recebeu o link pode não ter a biblioteca de origem; nesse caso o "voltar" vai para o início */
	let hasSource = $state(true)
	const backHref = $derived(hasSource ? `/source/${sourceId}` : '/')
	/** só biblioteca local é gravável; templates nativos ficam intactos (o tópico entra só no ranking) */
	let sourceLocal = $state(false)
	let addingTopic = $state(false)
	let sync = $state<ReturnType<typeof startSync> | null>(null)
	let sharing = $state(false)

	async function load(id: string) {
		notFound = false
		workspace = null
		const r = await getRanking(id)
		if (!r) {
			notFound = true
			return
		}
		const src = await getSource(r.sourceId)
		hasSource = !!src
		sourceLocal = src?.kind === 'local'
		workspace = createWorkspace(r)
	}

	// Ranking compartilhado (tem `share.room`): mantém sincronizado enquanto a página estiver aberta.
	// (`$derived` só notifica quando a sala muda: trocar o objeto `ranking` por um do servidor não pode reiniciar o sync)
	const shareRoom = $derived(workspace?.state.ranking.share?.room)
	$effect(() => {
		const ws = workspace
		const room = shareRoom
		if (!ws || !room) return
		const s = untrack(() => startSync(ws, room))
		sync = s
		return () => {
			s.destroy()
			sync = null
		}
	})

	async function copyLink(room: string) {
		const url = shareUrl(room)
		try {
			await navigator.clipboard.writeText(url)
			alert('Link copiado! Quem abrir poderá editar este ranking.')
		} catch {
			prompt('Copie o link:', url)
		}
	}

	async function share() {
		if (!workspace || sharing) return
		sharing = true
		try {
			const ranking = workspace.state.ranking
			const room = await shareRanking($state.snapshot(ranking) as Ranking)
			ranking.share = { room } // dispara o sync (efeito acima) e o autosave
			await copyLink(room)
		} catch (e) {
			alert(e instanceof Error ? e.message : 'Falha ao compartilhar')
		} finally {
			sharing = false
		}
	}

	/** Adiciona no ranking (sincroniza com quem compartilha) e, se houver, na biblioteca local de origem. */
	async function saveTopic(input: TopicInput) {
		if (!workspace) return
		const ranking = workspace.state.ranking
		const topic = buildTopic(input)
		addTopicToRanking(ranking, topic)
		if (sourceLocal) await addTopic(ranking.sourceId, input, topic.id).catch(() => {})
	}

	const editingTopic = $derived(workspace?.state.ranking.topics.find((t) => t.id === topicEdit.id) ?? null)

	/** Edita a cópia do tópico neste Ranking (a biblioteca de origem não muda). */
	function editTopic(input: TopicInput) {
		const t = workspace?.state.ranking.topics.find((x) => x.id === topicEdit.id)
		if (!t) return
		const { id: _id, ...fields } = buildTopic(input, t.id)
		delete t.zoom
		delete t.ox
		delete t.oy
		Object.assign(t, fields)
	}

	function deleteTopic() {
		if (workspace && topicEdit.id) removeTopicFromRanking(workspace.state.ranking, topicEdit.id)
	}

	const STATUS_LABEL = {
		connecting: 'Conectando…',
		synced: 'Sincronizado',
		offline: 'Offline — tentando reconectar',
		gone: 'Sala não existe mais'
	} as const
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
		<a href={backHref}>← Voltar</a>
	</main>
{:else if workspace}
	{@const ranking = workspace.state.ranking}
	<div class="layout" class:sidebar-right={sidebar.side === 'right'}>
		<Sidebar {workspace} {showBar} />
		<main>
			<header>
				<a class="back" href={backHref} title="Voltar">← Biblioteca</a>
				<span class="type">{RANKING_TYPE_LABEL[ranking.type]}</span>
				<input bind:value={ranking.title} aria-label="Título do ranking" maxlength="60" />
				{#if ranking.share}
					<span class="sync" data-status={sync?.info.status ?? 'connecting'} title="Ranking compartilhado: as alterações aparecem para todos que têm o link">
						{STATUS_LABEL[sync?.info.status ?? 'connecting']}
					</span>
					{#if lastEditors.color}
						<input
							type="color"
							class="mycolor"
							value={lastEditors.color}
							oninput={(e) => sync?.setColor(e.currentTarget.value)}
							title="Sua cor neste ranking: contorna os tópicos que você alterou por último"
							aria-label="Sua cor neste ranking"
						/>
					{/if}
					<button onclick={() => copyLink(ranking.share!.room)} title="Copiar o link de compartilhamento">Copiar link</button>
				{:else}
					<button onclick={share} disabled={sharing} title="Gerar um link: quem abrir edita este ranking junto com você">
						{sharing ? 'Compartilhando…' : 'Compartilhar'}
					</button>
				{/if}
				<button onclick={() => (addingTopic = true)} title="Adicionar um tópico a este ranking{ranking.share ? ' (todos que têm o link verão)' : ''}">+ Tópico</button>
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
	{#if addingTopic}
		<TopicModal topic={null} onSave={saveTopic} onClose={() => (addingTopic = false)} />
	{/if}
	<ContestUI {workspace} />
	{#if editingTopic}
		{#key editingTopic.id}
			<TopicModal topic={editingTopic} onSave={editTopic} onDelete={deleteTopic} onClose={() => (topicEdit.id = null)} />
		{/key}
	{/if}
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
	header .mycolor {
		flex-shrink: 0;
		width: 28px;
		height: 28px;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	header .sync {
		flex-shrink: 0;
		font-size: 12px;
		white-space: nowrap;
		opacity: 0.85;
	}
	header .sync::before {
		content: '●';
		margin-right: 4px;
		color: #ffdf7f;
	}
	header .sync[data-status='synced']::before {
		color: #bfff7f;
	}
	header .sync[data-status='offline']::before,
	header .sync[data-status='gone']::before {
		color: #ff7f7f;
	}
	.body {
		flex: 1;
		min-height: 0;
	}
</style>
