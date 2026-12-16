<script lang="ts">
	import { page } from '$app/state'
	import { untrack } from 'svelte'
	import { addTopic, addTopicToRanking, buildTopic, removeTopicFromRanking, getRanking, getSource, type TopicInput } from '#lib/domain/repo'
	import TopicModal from '#lib/components/TopicModal.svelte'
	import { shareRanking, shareUrl, viewLink } from '#lib/collab/share'
	import { peers, startSync } from '#lib/collab/sync.svelte'
	import { downloadBlob, exportRanking, fileSlug } from '#lib/domain/transfer'
	import { rankingToPng } from '#lib/domain/export-image'
	import { createWorkspace, saveStatus, setupAutosave, type Workspace } from '#lib/state/workspace.svelte'
	import { animalsFor } from '#lib/collab/animals'
	import { sidebar, hiddenPeers, togglePeer, topicEdit, topicFocus, hints, dismissHint, shortcuts, viewport } from '#lib/state/ui-prefs.svelte'
	import { history, redo, setupHistory, undo } from '#lib/state/history.svelte'
	import { copyText, dismissToast, toast } from '#lib/state/feedback.svelte'
	import ActionMenu from '#lib/components/ActionMenu.svelte'
	import Sidebar from '#lib/components/Sidebar.svelte'
	import TierModule from '#lib/components/modules/TierModule.svelte'
	import QuadrantModule from '#lib/components/modules/QuadrantModule.svelte'
	import FreeModule from '#lib/components/modules/FreeModule.svelte'
	import ListModule from '#lib/components/modules/ListModule.svelte'
	import PairwiseModule from '#lib/components/modules/PairwiseModule.svelte'
	import { isExternalUrl } from '#lib/domain/image'
	import { RANKING_TYPE_LABEL } from '#lib/domain/types'
	import type { Ranking } from '#lib/domain/types'

	const sourceId = $derived(page.params.id!)
	const rankingId = $derived(page.params.rid!)
	// mesma regra do Sidebar.svelte: no celular a barra é sempre embaixo, no computador é sempre
	// esquerda/direita — isso decide o flex-direction do .layout logo abaixo.
	const sidebarEffectiveSide = $derived(viewport.narrow ? 'bottom' : sidebar.side === 'bottom' ? 'left' : sidebar.side)

	let workspace = $state<Workspace | null>(null)
	let notFound = $state(false)
	/** quem recebeu o link pode não ter a biblioteca de origem; nesse caso o "voltar" vai para o início */
	let hasSource = $state(true)
	const backHref = $derived(hasSource ? `/source/${sourceId}` : '/')
	/** só biblioteca local é gravável; templates nativos ficam intactos (o tópico entra só no ranking) */
	let sourceLocal = $state(false)
	let addingTopic = $state(false)
	let pastedTopic = $state<{ img: string } | undefined>()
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
	/** aberto por um link somente leitura: só mostra, não edita nem envia nada */
	const readOnly = $derived(!!workspace?.state.ranking.share?.readonly)
	/** animal (emoji) de cada participante, estável por id */
	const animals = $derived(animalsFor([...new Set([...Object.keys(peers.colors), ...(peers.me ? [peers.me] : [])])]))
	/** participantes da sala (cor própria de cada um) e quantos tópicos cada um já posicionou */
	const participants = $derived.by(() => {
		const ranking = workspace?.state.ranking
		if (!ranking?.share) return []
		const mine = 'placements' in ranking ? Object.keys(ranking.placements).length : 0
		const others = Object.entries(peers.colors).filter(([by]) => by !== peers.me)
		return [
			...(peers.me && !ranking.share.readonly ? [{ by: peers.me, color: peers.color, label: 'Você', count: mine }] : []),
			...others.map(([by, color], i) => ({ by, color, label: `Pessoa ${i + 1}`, count: Object.keys(peers.placements[by] ?? {}).length }))
		]
	})
	const shareRoom = $derived(workspace?.state.ranking.share?.room)

	/** Aba do ranking compartilhado (tier/quadrante): `null` = todos juntos; senão, só aquela pessoa. */
	let tierView = $state<string | null>(null)
	const showTabs = $derived(
		(workspace?.state.ranking.type === 'tier' || workspace?.state.ranking.type === 'quadrant') && participants.length > 1
	)
	// se a pessoa da aba some da sala (ou a aba deixa de existir), volta para a visão unida
	const activeView = $derived(showTabs && participants.some((p) => p.by === tierView) ? tierView : null)
	const activePerson = $derived(participants.find((p) => p.by === activeView))
	$effect(() => {
		rankingId
		tierView = null
	})
	$effect(() => {
		const ws = workspace
		const room = shareRoom
		if (!ws || !room) return
		const s = untrack(() => startSync(ws, room, readOnly))
		sync = s
		return () => {
			s.destroy()
			sync = null
		}
	})

	const copyLink = (room: string) => copyText(shareUrl(room), 'Link copiado! Quem abrir poderá editar este ranking.')

	async function copyViewLink(room: string) {
		try {
			await copyText(await viewLink(room), 'Link somente leitura copiado! Quem abrir só poderá ver este ranking.')
		} catch (e) {
			toast(e instanceof Error ? e.message : 'Falha ao criar o link', { kind: 'error' })
		}
	}

	/** modo leitura: nada dentro do ranking recebe clique, arrasto, teclado ou edição */
	const blockEdit = (e: Event) => {
		if (!readOnly) return
		e.stopPropagation()
		if (e.type !== 'keydown') e.preventDefault()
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
			toast(e instanceof Error ? e.message : 'Falha ao compartilhar', { kind: 'error' })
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

	/** Colar um único link http(s) fora de qualquer campo abre o modal de novo tópico já com o link na imagem. */
	function onPaste(ev: ClipboardEvent) {
		if (!workspace || readOnly || addingTopic || editingTopic) return
		if ((ev.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable]')) return
		const text = (ev.clipboardData?.getData('text') ?? '').trim()
		if (!isExternalUrl(text) || /\s/.test(text)) return
		ev.preventDefault()
		pastedTopic = { img: text }
		addingTopic = true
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
		if (!workspace || !topicEdit.id) return
		const name = workspace.state.ranking.topics.find((t) => t.id === topicEdit.id)?.name
		removeTopicFromRanking(workspace.state.ranking, topicEdit.id)
		// ranking compartilhado: o histórico só cobre as posições, então não oferece desfazer
		toast(`“${name}” removido`, workspace.state.ranking.share ? {} : { action: { label: 'Desfazer', run: undo } })
	}

	let exporting = $state(false)
	async function exportImage() {
		if (!workspace || exporting) return
		exporting = true
		const wait = toast('Gerando imagem…', { duration: 60000 })
		try {
			const frame = workspace.frameEl()?.getBoundingClientRect() ?? { width: 1000, height: 600 }
			const ranking = $state.snapshot(workspace.state.ranking) as Ranking
			const { blob, missing } = await rankingToPng(ranking, frame)
			downloadBlob(`${fileSlug(ranking.title)}.png`, blob)
			toast(missing ? `Imagem salva. ${missing} ${missing === 1 ? 'foto não pôde' : 'fotos não puderam'} ser incluída${missing === 1 ? '' : 's'} (o site de origem bloqueia o uso) e saiu${missing === 1 ? '' : 'ram'} como inicial.` : 'Imagem salva.', { duration: missing ? 8000 : 3500 })
		} catch (e) {
			toast(e instanceof Error ? e.message : 'Falha ao gerar a imagem', { kind: 'error' })
		} finally {
			dismissToast(wait)
			exporting = false
		}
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
	setupHistory(() => (readOnly ? null : workspace))

	$effect(() => {
		load(rankingId)
	})

	const HINTS: Record<Ranking['type'], string> = {
		tier: 'Arraste os tópicos da barra para as linhas (no celular, toque e segure). Duplo clique edita; com o teclado: foque um tópico e use Enter, ↑, ↓ e Delete. Ctrl+Z desfaz.',
		quadrant: 'Arraste os tópicos para o plano. Duplo clique edita um tópico. Ctrl+Z desfaz.',
		free: 'Arraste os tópicos para onde quiser no quadro. Duplo clique edita um tópico. Ctrl+Z desfaz.',
		list: 'Arraste os tópicos da barra para a posição certa na lista (no celular, toque e segure). Na lista, arraste pela alça ou use ↑/↓ para reordenar e × para devolver à barra. Ctrl+Z desfaz.',
		pairwise: 'Escolha o melhor de cada par; o app só pergunta o necessário. Dá para voltar uma escolha ou pular um par.'
	}

	// módulos que usam a barra lateral de "não posicionados": só pairwise mostra tudo no próprio módulo
	const showBar = $derived(workspace ? workspace.state.ranking.type !== 'pairwise' : true)

	// tamanho dos cartões: aplicado aqui (e não no controle da barra) para valer com a barra
	// oculta e no modo somente leitura, onde a barra nem existe
	$effect(() => {
		const size = workspace?.state.ranking.size
		if (!size) return
		document.documentElement.style.setProperty('--cell-size', `${size}px`)
		return () => document.documentElement.style.removeProperty('--cell-size')
	})
</script>

<svelte:window onpaste={onPaste} onkeydown={(e) => e.key === 'Escape' && (topicFocus.id = null)} />

{#snippet people()}
	{#if participants.length > (readOnly ? 1 : 0)}
		<span class="people" aria-label="Participantes deste ranking">
			{#each participants as p (p.by)}
				{#if p.by === peers.me}
					<label class="avatar me" style:--peer={p.color || 'gray'} title="{p.label} {animals[p.by] ?? ''} — {p.count} {p.count === 1 ? 'tópico posicionado' : 'tópicos posicionados'}. Clique para mudar sua cor">
						{animals[p.by] ?? 'V'}
						<input type="color" value={peers.color} oninput={(e) => sync?.setColor(e.currentTarget.value)} aria-label="Sua cor neste ranking" />
					</label>
				{:else}
					<button
						class="avatar"
						class:off={hiddenPeers[p.by]}
						style:--peer={p.color || 'gray'}
						aria-pressed={!hiddenPeers[p.by]}
						onclick={() => togglePeer(p.by)}
						title="{p.label} {animals[p.by] ?? ''} — {p.count} {p.count === 1 ? 'tópico posicionado' : 'tópicos posicionados'}. Clique para {hiddenPeers[p.by] ? 'mostrar' : 'ocultar'}"
					>{animals[p.by] ?? p.label.slice(-1)}</button>
				{/if}
			{/each}
		</span>
	{/if}
{/snippet}

{#if notFound}
	<main class="empty-state">
		<p>Ranking não encontrado.</p>
		<a href={backHref}>← Voltar</a>
	</main>
{:else if !workspace}
	<div class="layout skeleton-page" aria-busy="true" aria-label="Carregando ranking">
		<aside class="sk-side"><div class="skeleton sk-bar"></div><div class="skeleton sk-bar"></div><div class="sk-grid">{#each Array(8) as _, i (i)}<div class="skeleton sk-cell"></div>{/each}</div></aside>
		<main>
			<div class="sk-head"><div class="skeleton sk-title"></div></div>
			<div class="sk-body">{#each Array(4) as _, i (i)}<div class="skeleton sk-row"></div>{/each}</div>
		</main>
	</div>
{:else}
	{@const ranking = workspace.state.ranking}
	<div class="layout" class:sidebar-right={sidebarEffectiveSide === 'right'} class:sidebar-bottom={sidebarEffectiveSide === 'bottom'}>
		{#if !readOnly}
			<Sidebar {workspace} {showBar} onAddTopic={() => ((pastedTopic = undefined), (addingTopic = true))} shared={!!ranking.share} viewBy={activeView} viewLabel={activePerson?.label} />
		{/if}
		<main>
			<header>
				<a class="back" href={backHref} title="Voltar para a biblioteca" aria-label="Voltar para a biblioteca">←<span class="long"> Biblioteca</span></a>
				<span class="type">{RANKING_TYPE_LABEL[ranking.type]}</span>
				<input bind:value={ranking.title} aria-label="Título do ranking" maxlength="60" readonly={readOnly} />
				{#if ranking.type !== 'pairwise' && !readOnly}
					<span class="history">
						<button onclick={undo} disabled={!history.canUndo} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">↶</button>
						<button onclick={redo} disabled={!history.canRedo} title="Refazer (Ctrl+Shift+Z)" aria-label="Refazer">↷</button>
					</span>
				{/if}
				<span class="saved" data-status={saveStatus.status} role="status" title={saveStatus.status === 'error' ? 'Não foi possível salvar neste navegador (armazenamento cheio ou bloqueado)' : 'As alterações são salvas automaticamente neste navegador'}>
					<span class="saved-text">{saveStatus.status === 'saving' ? 'Salvando…' : saveStatus.status === 'error' ? 'Erro ao salvar' : 'Salvo ✓'}</span>
				</span>
				{#if readOnly}
					<span class="readonly" title="Você abriu um link somente leitura: não é possível editar este ranking">Somente leitura</span>
					<span class="sync" data-status={sync?.info.status ?? 'connecting'} role="status" title="{STATUS_LABEL[sync?.info.status ?? 'connecting']}">
						<span class="sync-text">{STATUS_LABEL[sync?.info.status ?? 'connecting']}</span>
					</span>
					{@render people()}
				{:else if ranking.share}
					<span class="sync" data-status={sync?.info.status ?? 'connecting'} role="status" title="Ranking compartilhado: as alterações aparecem para todos que têm o link — {STATUS_LABEL[sync?.info.status ?? 'connecting']}">
						<span class="sync-text">{STATUS_LABEL[sync?.info.status ?? 'connecting']}</span>
					</span>
					{@render people()}
					<button class="primary" onclick={() => copyLink(ranking.share!.room)} title="Copiar o link de compartilhamento">Copiar link</button>
				{:else}
					<button class="primary" onclick={share} disabled={sharing} title="Gerar um link: quem abrir edita este ranking junto com você">
						{sharing ? 'Compartilhando…' : 'Compartilhar'}
					</button>
				{/if}
				<ActionMenu
					items={[
						...(ranking.share && !readOnly ? [{ label: 'Copiar link somente leitura', run: () => copyViewLink(ranking.share!.room) }] : []),
						{ label: 'Exportar como imagem (PNG)', run: exportImage },
						{ label: 'Exportar dados (JSON)', run: () => exportRanking(ranking) },
						{ label: 'Mostrar dicas de uso', run: () => (hints.dismissed = false) },
						{ label: 'Atalhos de teclado (?)', run: () => (shortcuts.open = true) }
					]}
				/>
			</header>
			{#if !hints.dismissed}
				<div class="hint" role="note">
					<span>💡 {HINTS[ranking.type]}</span>
					<button onclick={dismissHint} aria-label="Fechar dica">Entendi</button>
				</div>
			{/if}
			{#if showTabs}
				<nav class="tabs" aria-label="Ver tierlist">
					<button class:active={activeView === null} aria-pressed={activeView === null} onclick={() => (tierView = null)} title="Suas posições e as dos outros, juntas">Todos</button>
					{#each participants as p (p.by)}
						<button
							class:active={activeView === p.by}
							aria-pressed={activeView === p.by}
							style:--peer={p.color || 'gray'}
							onclick={() => (tierView = p.by)}
							title="{p.by === peers.me ? 'Só a sua tierlist' : `Tierlist de ${p.label} (somente leitura)`} — {p.count} {p.count === 1 ? 'tópico posicionado' : 'tópicos posicionados'}"
						><span class="dot">{animals[p.by] ?? ''}</span>{p.label}</button>
					{/each}
				</nav>
			{/if}
			<div
				class="body"
				class:readonly={readOnly}
				data-frame="main"
				use:workspace.frame
				onpointerdowncapture={blockEdit}
				onmousedowncapture={blockEdit}
				onkeydowncapture={blockEdit}
				ondblclickcapture={blockEdit}
				oncontextmenucapture={blockEdit}
			>
				{#if ranking.type === 'tier'}
					<TierModule {workspace} viewBy={activeView} />
				{:else if ranking.type === 'quadrant'}
					<QuadrantModule {workspace} viewBy={activeView} />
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
		<TopicModal topic={null} initial={pastedTopic} onSave={saveTopic} onClose={() => ((addingTopic = false), (pastedTopic = undefined))} />
	{/if}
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
	.layout.sidebar-bottom {
		flex-direction: column;
	}
	/* mesmo ajuste do breakpoint mobile: em coluna, "main" precisa ceder a altura explícita (ver
	   comentário do Sidebar.svelte sobre a mesma pegadinha de cascata) para a barra embaixo caber. */
	.layout.sidebar-bottom main {
		height: auto;
		min-height: 0;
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
		min-height: 32px;
		padding: 4px 10px;
		border: 0;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		font-size: 13px;
		cursor: pointer;
	}
	header button.primary {
		background-color: var(--color-accent);
		font-weight: 600;
	}
	header button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.saved {
		flex-shrink: 0;
		font-size: 12px;
		white-space: nowrap;
		opacity: 0.85;
	}
	.saved[data-status='error'] {
		color: var(--color-danger);
		opacity: 1;
		font-weight: 600;
	}
	.people {
		display: flex;
		flex-shrink: 0;
	}
	.avatar {
		display: grid;
		place-items: center;
		box-sizing: content-box;
		flex-shrink: 0;
		width: 22px;
		height: 22px;
		margin-left: -4px;
		border: 2px solid var(--color-surface);
		border-radius: 50%;
		background-color: var(--peer);
		color: #111;
		font-size: 13px;
		font-weight: 700;
	}
	/* `header button` (acima) é mais específico que .avatar: repete tudo que ele sobrescreveria */
	header button.avatar {
		min-height: 0;
		padding: 0;
		border: 2px solid var(--color-surface);
		background-color: var(--peer);
		color: #111;
		font-size: 13px;
		line-height: 1;
		cursor: pointer;
	}
	.avatar.off,
	header button.avatar.off {
		background-color: transparent;
		border-color: var(--peer);
		color: var(--color-text);
		opacity: 0.5;
		text-decoration: line-through;
	}
	.avatar:first-child {
		margin-left: 0;
	}
	.readonly {
		flex-shrink: 0;
		padding: 2px 8px;
		background-color: var(--color-surface-dark);
		font-size: 12px;
		white-space: nowrap;
	}
	.tabs {
		display: flex;
		gap: 2px;
		flex-shrink: 0;
		padding: 4px var(--gap) 0;
		overflow-x: auto;
		background-color: var(--color-surface);
	}
	.tabs button {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-shrink: 0;
		min-height: 32px;
		padding: 4px 12px;
		border: 0;
		border-bottom: 3px solid transparent;
		background: transparent;
		color: var(--color-text);
		font-size: 13px;
		white-space: nowrap;
		opacity: 0.7;
		cursor: pointer;
	}
	.tabs button[style] {
		border-bottom-color: color-mix(in srgb, var(--peer) 35%, transparent);
	}
	.tabs button.active {
		background-color: var(--color-surface-dark);
		border-bottom-color: var(--peer, var(--color-accent));
		font-weight: 600;
		opacity: 1;
	}
	.tabs .dot {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background-color: var(--peer);
		font-size: 12px;
	}
	.history {
		display: flex;
		gap: 2px;
		flex-shrink: 0;
	}
	.history button {
		padding: 4px 8px;
		font-size: 16px;
	}
	.hint {
		display: flex;
		align-items: center;
		gap: var(--gap);
		flex-shrink: 0;
		padding: 6px var(--gap);
		background-color: color-mix(in srgb, var(--color-accent) 35%, var(--color-bg));
		font-size: 13px;
		line-height: 1.35;
	}
	.hint span {
		flex: 1;
	}
	.hint button {
		flex-shrink: 0;
		min-height: 30px;
		padding: 4px 10px;
		border: 0;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		cursor: pointer;
	}
	@media (max-width: 760px) {
		header {
			gap: 6px;
		}
		header .type,
		header .back .long,
		header .saved-text:not(:empty) {
			font-size: 11px;
		}
		header .sync-text {
			display: none;
		}
	}
	/* seletor de cor escondido dentro do próprio círculo: clicar nele abre o seletor nativo */
	.avatar.me {
		position: relative;
		cursor: pointer;
	}
	.avatar.me input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		padding: 0;
		border: 0;
		opacity: 0;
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
	.sk-side {
		order: 0;
		flex-shrink: 0;
		width: 190px;
		padding: 20px;
		background: var(--color-surface);
	}
	.sk-bar {
		height: 30px;
		margin-bottom: 8px;
		border-radius: var(--radius);
		background-color: var(--color-surface-dark);
	}
	.sk-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 16px;
	}
	.sk-cell {
		width: 74px;
		height: 100px;
		border-radius: var(--radius);
		background-color: var(--color-surface-dark);
	}
	.sk-head {
		padding: 10px;
		background: var(--color-surface);
	}
	.sk-title {
		width: 220px;
		height: 24px;
		border-radius: var(--radius);
		background-color: var(--color-surface-dark);
	}
	.sk-body {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 10px;
	}
	.sk-row {
		height: 120px;
		border-radius: var(--radius);
		background-color: var(--color-surface-dark);
	}
	@media (max-width: 760px) {
		.sk-side {
			display: none;
		}
	}
	.body {
		flex: 1;
		min-height: 0;
	}
</style>
