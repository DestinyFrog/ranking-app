<script lang="ts">
	// Biblioteca: catálogo de Sources (templates nativos somente leitura + Sources locais do
	// navegador). Criar, forkar (escolhendo Topics), importar/excluir/renomear. Abrir uma Source
	// leva para a tela dela, onde ficam os Topics e os Rankings feitos a partir deles.
	import { tick } from 'svelte'
	import { goto } from '$app/navigation'
	import { addTopic, createLocalSource, importRanking, createRanking, deleteSource, forkSource, listLibrary, updateSourceMeta, type LibraryEntry } from '#lib/domain/repo'
	import { parseImport } from '#lib/domain/transfer'
	import { sourceMatches, topicMatches } from '#lib/domain/search'
	import { RANKING_TYPE_ICON, RANKING_TYPE_LABEL } from '#lib/domain/types'
	import { confirmDialog, promptDialog, toast } from '#lib/state/feedback.svelte'
	import ActionMenu from '#lib/components/ActionMenu.svelte'
	import SearchBox from '#lib/components/SearchBox.svelte'
	import TopicImg from '#lib/components/TopicImg.svelte'
	import NewRankingDialog from '#lib/components/NewRankingDialog.svelte'
	import { shortcuts } from '#lib/state/ui-prefs.svelte'
	import type { RankingType, Source } from '#lib/domain/types'

	const RANKING_TYPE_ORDER: RankingType[] = ['tier', 'quadrant', 'free', 'list', 'pairwise']

	let entries = $state<LibraryEntry[]>([])
	let loaded = $state(false)
	async function refresh() {
		entries = await listLibrary()
		loaded = true
	}
	refresh()
	// pede ao navegador que não apague os dados locais (IndexedDB) quando faltar espaço
	navigator.storage?.persist?.().catch(() => {})

	let query = $state('')
	type Filter = 'all' | 'mine' | 'native'
	type Sort = 'recent' | 'name' | 'size'
	let filter = $state<Filter>('all')
	let sort = $state<Sort>('recent')
	const filtered = $derived(
		entries
			.filter(({ source }) => (filter === 'all' ? true : filter === 'mine' ? source.kind === 'local' : source.kind === 'native') && sourceMatches(source, query))
			.sort((a, b) =>
				sort === 'name' ? a.source.title.localeCompare(b.source.title, 'pt-BR') : sort === 'size' ? b.topicCount - a.topicCount : b.lastActivity.localeCompare(a.lastActivity)
			)
	)
	const mineCount = $derived(entries.filter((e) => e.source.kind === 'local').length)

	// aviso (dispensável) de que os dados ficam só neste navegador
	const BANNER_KEY = 'ui:local-data-notice'
	let showNotice = $state(!localStorage.getItem(BANNER_KEY))
	function dismissNotice() {
		showNotice = false
		try {
			localStorage.setItem(BANNER_KEY, '1')
		} catch {
			/* ignora */
		}
	}

	// novo ranking direto do cartão
	let rankingFor = $state<Source | null>(null)
	async function createRankingFor(type: RankingType, name: string) {
		if (!rankingFor) return
		const r = await createRanking(rankingFor.id, type, name)
		const sid = rankingFor.id
		rankingFor = null
		goto(`/source/${sid}/ranking/${r.id}`)
	}

	let creating = $state(false)
	let title = $state('')
	let titleInput = $state<HTMLInputElement>()
	async function startCreate() {
		creating = true
		await tick()
		titleInput?.focus()
	}
	async function create(ev: SubmitEvent) {
		ev.preventDefault()
		if (!title.trim()) return
		const s = await createLocalSource(title)
		creating = false
		title = ''
		goto(`/source/${s.id}`)
	}

	async function remove(s: Source) {
		const ok = await confirmDialog({
			title: 'Excluir biblioteca',
			message: `Excluir a biblioteca "${s.title}" e todos os rankings feitos a partir dela? Isso não pode ser desfeito.`,
			confirmLabel: 'Excluir',
			danger: true
		})
		if (!ok) return
		await deleteSource(s.id)
		await refresh()
		toast(`Biblioteca "${s.title}" excluída`)
	}

	async function rename(s: Source) {
		const name = (await promptDialog({ title: 'Renomear biblioteca', label: 'Novo título', value: s.title, maxlength: 60 }))?.trim().slice(0, 60)
		if (!name || name === s.title) return
		await updateSourceMeta(s.id, { title: name })
		await refresh()
	}

	async function importFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement
		const file = input.files?.[0]
		input.value = ''
		if (file) await importFrom(file)
	}

	/** Biblioteca (`*.library.json`) ou ranking (`*.ranking.json`) exportados. */
	async function importFrom(file: File) {
		try {
			const imp = parseImport(await file.text())
			if (imp.kind === 'library') {
				const s = await createLocalSource(imp.file.title)
				for (const t of imp.file.topics) await addTopic(s.id, t)
				await refresh()
				goto(`/source/${s.id}`)
			} else {
				const { source, ranking } = await importRanking(imp.ranking)
				await refresh()
				goto(`/source/${source.id}/ranking/${ranking.id}`)
			}
		} catch (err) {
			toast((err as Error).message, { kind: 'error' })
		}
	}

	// arrastar o arquivo .json para a página também importa
	let dropping = $state(false)
	const hasFile = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
	function ondrop(e: DragEvent) {
		if (!hasFile(e)) return
		e.preventDefault()
		dropping = false
		const file = e.dataTransfer?.files[0]
		if (file) void importFrom(file)
	}

	// ---- forkar a partir de uma Source existente, escolhendo Topics ----
	let base = $state<Source | null>(null)
	let forkTitle = $state('')
	let forkQuery = $state('')
	let picked = $state(new Set<string>())

	function startFork(s: Source) {
		base = s
		forkTitle = `${s.title} (cópia)`
		forkQuery = ''
		picked = new Set()
	}
	const forkVisible = $derived((base?.topics ?? []).filter((t) => topicMatches(t, forkQuery)))
	function toggle(id: string) {
		const n = new Set(picked)
		n.has(id) ? n.delete(id) : n.add(id)
		picked = n
	}
	function pickVisible(on: boolean) {
		const n = new Set(picked)
		for (const t of forkVisible) on ? n.add(t.id) : n.delete(t.id)
		picked = n
	}
	async function createFork(ev: SubmitEvent) {
		ev.preventDefault()
		if (!base || !picked.size) return
		const s = await forkSource(base.id, forkTitle, [...picked])
		base = null
		await refresh()
		goto(`/source/${s.id}`)
	}
</script>

<svelte:window
	ondragover={(e) => {
		if (!hasFile(e)) return
		e.preventDefault()
		dropping = true
	}}
	ondragleave={(e) => !e.relatedTarget && (dropping = false)}
	ondrop={ondrop}
/>

<main class:dropping>
	{#if base}
		<h1>Novo a partir de "{base.title}"</h1>
		<form class="row-form" onsubmit={createFork}>
			<input class="field" bind:value={forkTitle} placeholder="Título da nova biblioteca" maxlength="60" required aria-label="Título da nova biblioteca" />
			<button type="submit" class="btn primary" disabled={!picked.size}>Criar com {picked.size} {picked.size === 1 ? 'tópico' : 'tópicos'}</button>
			<button type="button" class="btn" onclick={() => (base = null)}>Cancelar</button>
		</form>
		<div class="row-form">
			<div class="grow"><SearchBox bind:value={forkQuery} placeholder="Buscar tópico…" label="Buscar tópico" /></div>
			<button type="button" class="btn" onclick={() => pickVisible(true)}>Selecionar {forkQuery.trim() ? 'filtrados' : 'todos'}</button>
			<button type="button" class="btn" onclick={() => pickVisible(false)}>Limpar</button>
		</div>
		<ul class="picker">
			{#each forkVisible as t (t.id)}
				<li>
					<button type="button" class:on={picked.has(t.id)} aria-pressed={picked.has(t.id)} onclick={() => toggle(t.id)}>
						<TopicImg topic={t} />
						<span>{t.name}</span>
						{#if picked.has(t.id)}<b class="tick">✓</b>{/if}
					</button>
				</li>
			{:else}
				<p class="empty">Nenhum tópico encontrado.</p>
			{/each}
		</ul>
	{:else}
		<header class="top">
			<h1>Biblioteca de rankings</h1>
			<button class="btn ghost sm" onclick={() => (shortcuts.open = true)} title="Atalhos de teclado (?)" aria-label="Atalhos de teclado">?</button>
		</header>

		{#if showNotice}
			<div class="notice" role="note">
				<span>💾 Suas bibliotecas e rankings ficam <b>só neste navegador</b>: limpar os dados do site apaga tudo. Exporte suas bibliotecas (JSON) para guardar uma cópia.</span>
				<button class="btn sm" onclick={dismissNotice}>Entendi</button>
			</div>
		{/if}

		{#if creating}
			<form class="row-form" onsubmit={create} onkeydown={(e) => e.key === 'Escape' && (creating = false)}>
				<input class="field" bind:this={titleInput} bind:value={title} placeholder="Título da biblioteca" maxlength="60" required aria-label="Título da biblioteca" />
				<button type="submit" class="btn primary">Criar</button>
				<button type="button" class="btn" onclick={() => (creating = false)}>Cancelar</button>
			</form>
		{:else}
			<div class="row-form">
				<button type="button" class="btn primary" onclick={startCreate}>+ Nova biblioteca</button>
				<label class="btn" title="Importar uma biblioteca ou ranking exportado em JSON (ou arraste o arquivo para cá)">
					Importar arquivo<input type="file" accept="application/json,.json" onchange={importFile} hidden />
				</label>
			</div>
		{/if}

		<div class="filters">
			<div class="grow"><SearchBox bind:value={query} placeholder="Pesquisar bibliotecas…  ( / )" label="Pesquisar bibliotecas" /></div>
			<div class="seg" role="group" aria-label="Filtrar bibliotecas">
				<button class:on={filter === 'all'} aria-pressed={filter === 'all'} onclick={() => (filter = 'all')}>Todas</button>
				<button class:on={filter === 'mine'} aria-pressed={filter === 'mine'} onclick={() => (filter = 'mine')}>Minhas{mineCount ? ` (${mineCount})` : ''}</button>
				<button class:on={filter === 'native'} aria-pressed={filter === 'native'} onclick={() => (filter = 'native')}>Nativas</button>
			</div>
			<select class="field sort" bind:value={sort} aria-label="Ordenar bibliotecas">
				<option value="recent">Mais recentes</option>
				<option value="name">Nome (A–Z)</option>
				<option value="size">Mais itens</option>
			</select>
		</div>

		{#if !loaded}
			<ul class="cards" aria-busy="true" aria-label="Carregando bibliotecas">
				{#each Array(6) as _, i (i)}
					<li class="skeleton sk-card"></li>
				{/each}
			</ul>
		{:else if filtered.length}
			<ul class="cards">
				{#each filtered as { source: s, topicCount, rankingCounts } (s.id)}
					<li class="card-wrap" class:mine={s.kind === 'local'}>
						<div class="card-menu">
							<ActionMenu
								label="Ações da biblioteca {s.title}"
								items={[
									{ label: 'Criar novo a partir desta…', run: () => startFork(s) },
									{ label: 'Renomear', run: () => rename(s), hidden: s.kind !== 'local' },
									{ label: 'Excluir', run: () => remove(s), danger: true, hidden: s.kind !== 'local' }
								]}
							/>
						</div>
						<button class="card" onclick={() => goto(`/source/${s.id}`)}>
							<span class="thumbs">
								{#each s.topics.slice(0, 4) as topic (topic.id)}
									<TopicImg {topic} />
								{:else}
									<span class="no-thumbs">Biblioteca vazia</span>
								{/each}
							</span>
							<strong class="title">{s.title}</strong>
							<span class="meta-row">
								<small>
									{topicCount} {topicCount === 1 ? 'item' : 'itens'} · {s.kind === 'local' ? 'Minha' : 'Nativa'}{#if s.forkedFrom} · cópia{/if}
								</small>
								{#if Object.keys(rankingCounts).length}
									<span class="ranking-badges">
										{#each RANKING_TYPE_ORDER.filter((t) => rankingCounts[t]) as t (t)}
											<span class="rbadge" title="{RANKING_TYPE_LABEL[t]}: {rankingCounts[t]}">
												{RANKING_TYPE_ICON[t]}{#if rankingCounts[t]! > 1}<b>{rankingCounts[t]}</b>{/if}
											</span>
										{/each}
									</span>
								{/if}
							</span>
						</button>
						<button class="quick" onclick={() => (rankingFor = s)} disabled={!topicCount} title={topicCount ? 'Criar um ranking com os itens desta biblioteca' : 'Adicione itens à biblioteca primeiro'}>+ Criar ranking</button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">
				{#if query.trim() || filter !== 'all'}Nenhuma biblioteca encontrada com esses filtros.{:else}Nenhuma biblioteca ainda. Crie a primeira acima.{/if}
			</p>
		{/if}
	{/if}
</main>

{#if rankingFor}
	<NewRankingDialog sourceTitle={rankingFor.title} onCreate={createRankingFor} onClose={() => (rankingFor = null)} />
{/if}

<style>
	main.dropping {
		outline: 3px dashed var(--color-accent);
		outline-offset: -8px;
	}
	main {
		flex: 1;
		min-width: 0;
		max-width: 980px;
		margin: 0 auto;
		padding: 24px var(--gap);
		overflow-y: auto;
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--gap);
		margin-bottom: var(--gap);
	}
	h1 {
		font-size: 22px;
		margin-bottom: var(--gap);
	}
	.top h1 {
		margin: 0;
	}
	.notice {
		display: flex;
		align-items: center;
		gap: var(--gap);
		padding: 8px 12px;
		margin-bottom: 14px;
		border-radius: var(--radius);
		background-color: color-mix(in srgb, var(--color-accent) 30%, var(--color-bg));
		font-size: 13px;
		line-height: 1.4;
	}
	.notice span {
		flex: 1;
	}
	.row-form {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--gap);
		margin-bottom: 14px;
	}
	.row-form .field {
		flex: 1;
		min-width: 180px;
		width: auto;
	}
	.grow {
		flex: 1;
		min-width: 180px;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--gap);
		margin-bottom: 16px;
	}
	.sort {
		width: auto;
		cursor: pointer;
	}
	.seg {
		display: flex;
		border: var(--border-width) solid var(--color-surface);
		border-radius: var(--radius);
		overflow: hidden;
	}
	.seg button {
		min-height: 36px;
		padding: 4px 12px;
		border: 0;
		background: transparent;
		color: var(--color-text);
		font-size: 13px;
		cursor: pointer;
	}
	.seg button:hover {
		background-color: var(--color-surface);
	}
	.seg button.on {
		background-color: var(--color-accent);
		font-weight: 600;
	}
	.cards,
	.picker {
		display: grid;
		gap: var(--gap);
		list-style: none;
	}
	.cards {
		grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
	}
	.sk-card {
		height: 190px;
		border-radius: var(--radius);
	}
	.card-wrap {
		position: relative;
		display: flex;
		flex-direction: column;
		border-radius: var(--radius);
		background-color: var(--color-surface);
		border-left: 4px solid var(--color-surface-dark);
		overflow: visible;
		transition: box-shadow 0.15s;
	}
	.card-wrap.mine {
		border-left-color: var(--color-accent);
	}
	.card-wrap:hover,
	.card-wrap:focus-within {
		box-shadow: 0 0 0 var(--border-width) var(--color-accent);
	}
	.card-menu {
		position: absolute;
		top: 6px;
		right: 6px;
		z-index: 2;
	}
	.card {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 8px;
		width: 100%;
		padding: 0 0 8px;
		border: 0;
		background: transparent;
		color: var(--color-text);
		text-align: left;
		cursor: pointer;
	}
	.thumbs {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 2px;
		height: 110px;
		border-radius: 0 var(--radius) 0 0;
		overflow: hidden;
		background-color: var(--color-surface-dark);
	}
	.thumbs :global(img) {
		width: 100%;
		height: 100%;
		min-width: 0;
		object-fit: cover;
	}
	.no-thumbs {
		grid-column: 1 / -1;
		display: grid;
		place-items: center;
		font-size: 13px;
		opacity: 0.8;
	}
	.title {
		padding: 0 10px;
		font-size: 15px;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}
	.meta-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 0 10px;
	}
	small {
		font-size: 12px;
		opacity: 0.85;
	}
	.ranking-badges {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 4px;
	}
	.rbadge {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 1px 6px;
		border-radius: var(--radius);
		background-color: var(--color-surface-dark);
		font-size: 12px;
	}
	.rbadge b {
		font-size: 10px;
	}
	.quick {
		min-height: 38px;
		margin: 0 8px 8px;
		border: var(--border-width) dashed var(--color-accent);
		border-radius: var(--radius);
		background: transparent;
		color: var(--color-text);
		font-size: 13px;
		cursor: pointer;
	}
	.quick:hover:not(:disabled) {
		background-color: var(--color-accent);
		border-style: solid;
	}
	.quick:disabled {
		opacity: 0.5;
	}
	.picker {
		grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
	}
	.picker li button {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 4px;
		width: 100%;
		padding: 4px;
		border: var(--border-width) solid transparent;
		border-radius: var(--radius);
		background-color: var(--color-surface);
		color: var(--color-text);
		font-size: 12px;
		text-align: center;
		cursor: pointer;
	}
	.picker li button:hover {
		border-color: var(--color-accent);
	}
	.picker li button.on {
		border-color: var(--color-accent);
		background-color: color-mix(in srgb, var(--color-accent) 30%, var(--color-surface));
	}
	.picker :global(img) {
		width: 100%;
		aspect-ratio: 1;
		object-fit: cover;
	}
	.picker span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tick {
		position: absolute;
		top: 6px;
		right: 6px;
		width: 20px;
		height: 20px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background-color: var(--color-accent);
		font-size: 12px;
	}
	.empty {
		opacity: 0.85;
	}
</style>
