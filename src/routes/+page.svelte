<script lang="ts">
	// Biblioteca: catálogo de Sources (templates nativos somente leitura + Sources locais do
	// navegador). Criar, forkar (escolhendo Topics), importar/excluir/renomear. Abrir uma Source
	// leva para a tela dela, onde ficam os Topics e os Rankings feitos a partir deles.
	import { tick } from 'svelte'
	import { goto } from '$app/navigation'
	import { addTopic, createLocalSource, deleteSource, forkSource, listLibrary, updateSourceMeta, type LibraryEntry } from '#lib/domain/repo'
	import { parseLibraryFile } from '#lib/domain/transfer'
	import { sourceMatches, topicMatches } from '#lib/domain/search'
	import { RANKING_TYPE_ICON, RANKING_TYPE_LABEL } from '#lib/domain/types'
	import type { RankingType, Source } from '#lib/domain/types'

	const RANKING_TYPE_ORDER: RankingType[] = ['tier', 'quadrant', 'free', 'list', 'pairwise']

	let entries = $state<LibraryEntry[]>([])
	async function refresh() {
		entries = await listLibrary()
	}
	refresh()

	let query = $state('')
	const filtered = $derived(entries.filter(({ source }) => sourceMatches(source, query)))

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
		if (!confirm(`Excluir a biblioteca "${s.title}" e todos os rankings feitos a partir dela?`)) return
		await deleteSource(s.id)
		await refresh()
	}

	async function rename(s: Source) {
		const name = prompt('Novo título:', s.title)?.trim().slice(0, 60)
		if (!name || name === s.title) return
		await updateSourceMeta(s.id, { title: name })
		await refresh()
	}

	async function importFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement
		const file = input.files?.[0]
		input.value = ''
		if (!file) return
		try {
			const f = parseLibraryFile(await file.text())
			const s = await createLocalSource(f.title)
			for (const t of f.topics) await addTopic(s.id, t)
			await refresh()
			goto(`/source/${s.id}`)
		} catch (err) {
			alert((err as Error).message)
		}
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

<main>
	{#if base}
		<h1>Novo a partir de "{base.title}"</h1>
		<form class="fork" onsubmit={createFork}>
			<input bind:value={forkTitle} placeholder="Título da nova biblioteca" maxlength="60" required aria-label="Título da nova biblioteca" />
			<button type="submit" disabled={!picked.size}>Criar com {picked.size} {picked.size === 1 ? 'tópico' : 'tópicos'}</button>
			<button type="button" class="ghost" onclick={() => (base = null)}>Cancelar</button>
		</form>
		<div class="bar">
			<input type="search" placeholder="Buscar tópico…" aria-label="Buscar tópico" bind:value={forkQuery} />
			<button type="button" class="ghost" onclick={() => pickVisible(true)}>Selecionar {forkQuery.trim() ? 'filtrados' : 'todos'}</button>
			<button type="button" class="ghost" onclick={() => pickVisible(false)}>Limpar</button>
		</div>
		<ul class="picker">
			{#each forkVisible as t (t.id)}
				<li>
					<button type="button" class:on={picked.has(t.id)} aria-pressed={picked.has(t.id)} onclick={() => toggle(t.id)}>
						<img src={t.img} alt="" loading="lazy" />
						<span>{t.name}</span>
						{#if picked.has(t.id)}<b class="tick">✓</b>{/if}
					</button>
				</li>
			{:else}
				<p class="empty">Nenhum tópico encontrado.</p>
			{/each}
		</ul>
	{:else}
		<h1>Biblioteca de rankings</h1>
		{#if creating}
			<form class="create" onsubmit={create} onkeydown={(e) => e.key === 'Escape' && (creating = false)}>
				<input bind:this={titleInput} bind:value={title} placeholder="Título da biblioteca" maxlength="60" required />
				<button type="submit">Criar</button>
				<button type="button" onclick={() => (creating = false)}>Cancelar</button>
			</form>
		{:else}
			<div class="actions">
				<button type="button" class="new" onclick={startCreate}>+ Nova biblioteca</button>
				<label class="new import" title="Importar uma biblioteca exportada em JSON">
					Importar arquivo<input type="file" accept="application/json,.json" onchange={importFile} hidden />
				</label>
			</div>
		{/if}
		<input type="search" placeholder="Pesquisar bibliotecas…" aria-label="Pesquisar bibliotecas" bind:value={query} />

		{#if filtered.length}
			<ul>
				{#each filtered as { source: s, topicCount, rankingCounts } (s.id)}
					<li>
						{#if s.kind === 'local'}
							<button type="button" class="del" onclick={() => remove(s)} aria-label="Excluir biblioteca" title="Excluir biblioteca">×</button>
							<button type="button" class="fork-btn shift2" onclick={() => rename(s)} aria-label="Renomear biblioteca" title="Renomear">✎</button>
						{/if}
						<button type="button" class="fork-btn" class:shift={s.kind === 'local'} onclick={() => startFork(s)} aria-label="Criar novo a partir desta" title="Criar novo a partir desta, escolhendo tópicos">⧉</button>
						<button class="card" class:mine={s.kind === 'local'} onclick={() => goto(`/source/${s.id}`)}>
							<span class="badge" class:mine={s.kind === 'local'}>{s.kind === 'local' ? '● Local' : '◆ Nativo'}</span>
							{#if s.forkedFrom}<span class="origin">forkada</span>{/if}
							<span class="thumbs">
								{#each s.topics.slice(0, 4) as topic (topic.id)}
									<img src={topic.img} alt="" loading="lazy" />
								{/each}
							</span>
							<strong>{s.title}</strong>
							<span class="meta-row">
								<small>{topicCount} {topicCount === 1 ? 'item' : 'itens'}</small>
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
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">Nenhuma biblioteca encontrada.</p>
		{/if}
	{/if}
</main>

<style>
	main {
		flex: 1;
		min-width: 0;
		max-width: 900px;
		margin: 0 auto;
		padding: 24px var(--gap);
		overflow-y: auto;
	}
	h1 {
		font-size: 22px;
		margin-bottom: var(--gap);
	}
	input {
		width: 100%;
		padding: 8px 10px;
		margin-bottom: 16px;
		border: var(--border-width) solid var(--color-surface);
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		font-size: 14px;
	}
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: var(--gap);
		list-style: none;
	}
	li button {
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: 100%;
		padding: var(--gap);
		border: 0;
		background-color: var(--color-surface);
		color: var(--color-text);
		text-align: left;
		cursor: pointer;
	}
	li button:hover {
		outline: var(--border-width) solid var(--color-accent);
	}
	small {
		opacity: 0.7;
	}
	li {
		position: relative;
	}
	.fork-btn {
		position: absolute;
		top: 4px;
		right: 4px;
		z-index: 1;
		width: 24px;
		height: 24px;
		padding: 0;
		align-items: center;
		justify-content: center;
		text-align: center;
		line-height: 1;
		border: 0;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		cursor: pointer;
		opacity: 0;
	}
	.fork-btn.shift {
		right: 32px;
	}
	.fork-btn.shift2 {
		right: 60px;
	}
	li:hover .fork-btn,
	.fork-btn:focus-visible {
		opacity: 1;
	}
	.fork-btn:hover {
		background-color: var(--color-accent);
	}
	.fork {
		display: flex;
		flex-wrap: wrap;
		gap: var(--gap);
		margin-bottom: 16px;
	}
	.fork input {
		margin-bottom: 0;
		flex: 1;
	}
	.fork button,
	.bar button {
		padding: 8px 12px;
		border: 0;
		background-color: var(--color-accent);
		color: var(--color-text);
		font-size: 14px;
		cursor: pointer;
	}
	.fork button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.fork .ghost,
	.bar .ghost {
		background-color: var(--color-surface);
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		gap: var(--gap);
		margin-bottom: 16px;
	}
	.bar input {
		margin-bottom: 0;
		flex: 1;
	}
	.picker {
		grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
	}
	.picker li button {
		position: relative;
		padding: 4px;
		gap: 4px;
		border: var(--border-width) solid transparent;
		text-align: center;
		font-size: 12px;
	}
	.picker li button.on {
		border-color: var(--color-accent);
		background-color: color-mix(in srgb, var(--color-accent) 30%, var(--color-surface));
	}
	.picker img {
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
		background-color: var(--color-accent);
		font-size: 12px;
	}
	.del {
		position: absolute;
		top: 4px;
		right: 4px;
		z-index: 1;
		width: 24px;
		height: 24px;
		padding: 0;
		align-items: center;
		justify-content: center;
		border: 0;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		cursor: pointer;
	}
	.new,
	.create button {
		padding: 8px 12px;
		border: 0;
		background-color: var(--color-accent);
		color: var(--color-text);
		font-size: 14px;
		cursor: pointer;
	}
	.new {
		margin-bottom: 16px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--gap);
	}
	.import {
		background-color: var(--color-surface) !important;
		display: inline-block;
	}
	.card {
		border-left: 4px solid var(--color-surface-dark) !important;
	}
	.card.mine {
		border-left-color: var(--color-accent) !important;
	}
	.badge {
		align-self: flex-start;
		padding: 2px 8px;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		opacity: 0.8;
	}
	.badge.mine {
		background-color: var(--color-accent);
		opacity: 1;
	}
	.origin {
		align-self: flex-start;
		font-size: 10px;
		opacity: 0.6;
		font-style: italic;
	}
	.create {
		display: flex;
		flex-wrap: wrap;
		gap: var(--gap);
		margin-bottom: 16px;
	}
	.create input {
		margin-bottom: 0;
		flex: 1;
	}
	.create button[type='button'] {
		background-color: var(--color-surface);
	}
	.thumbs {
		display: flex;
		gap: 2px;
		height: 60px;
	}
	.thumbs img {
		flex: 1;
		min-width: 0;
		object-fit: cover;
	}
	.meta-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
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
		background-color: var(--color-surface-dark);
		font-size: 12px;
		opacity: 0.9;
	}
	.rbadge b {
		font-size: 10px;
		opacity: 0.8;
	}
	.empty {
		opacity: 0.7;
	}
</style>
