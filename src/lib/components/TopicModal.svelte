<script lang="ts">
	// Modal única de adicionar/editar um Topic da Source (une old/AddTopic.svelte e
	// old/TopicEditor.svelte, que duplicavam a mesma lógica de zoom/enquadramento — seção 8 das
	// notas pede para extrair isso num componente único).
	import ImageEditor from './ImageEditor.svelte'
	import { isExternalUrl, isPlaceholder } from '#lib/domain/image'
	import { confirmDialog, copyText, dialog } from '#lib/state/feedback.svelte'
	import type { Topic } from '#lib/domain/types'

	let {
		topic,
		initial,
		onSave,
		onDelete,
		onClose
	}: {
		topic: Topic | null
		/** valores iniciais ao adicionar (ex.: link colado) */
		initial?: { img?: string }
		onSave: (input: { name: string; img: string; zoom?: number; ox?: number; oy?: number; tags?: string[] }) => void
		onDelete?: () => void
		onClose: () => void
	} = $props()

	let name = $state(topic?.name ?? '')
	let img = $state(topic ? (isPlaceholder(topic.img) ? '' : topic.img) : (initial?.img ?? ''))
	let zoom = $state(topic?.zoom ?? 1)
	let ox = $state(topic?.ox ?? 50)
	let oy = $state(topic?.oy ?? 0)
	let tags = $state((topic?.tags ?? []).join(', '))
	let imgError = $state('')
	let nameInput: HTMLInputElement | undefined = $state()
	// ao abrir, já deixa o cursor no nome
	$effect(() => nameInput?.focus())

	const parseTags = (s: string) =>
		s
			.split(',')
			.map((t) => t.trim())
			.filter(Boolean)

	// colar várias linhas no nome cria um tópico por linha (só faz sentido ao adicionar)
	function onnamepaste(ev: ClipboardEvent) {
		if (topic) return
		const text = ev.clipboardData?.getData('text') ?? ''
		if (!/\r?\n/.test(text)) return
		ev.preventDefault()
		const lines = text.split(/\r?\n/).filter((l) => l.trim())
		for (const line of lines) onSave({ name: line, img: '' })
		onClose()
	}

	function submit(ev: SubmitEvent) {
		ev.preventDefault()
		if (!name.trim()) return nameInput?.focus()
		// só links http(s); o valor original de um tópico antigo (ex.: imagem colada) passa sem mudança
		if (img.trim() && !isExternalUrl(img.trim()) && img !== topic?.img) {
			imgError = 'A imagem precisa ser um link (http:// ou https://)'
			return
		}
		onSave({ name, img, zoom, ox, oy, tags: parseTags(tags) })
		onClose()
	}

	async function remove() {
		if (!topic) return
		// no ranking a exclusão oferece "Desfazer" (toast da página); aqui só confirma quando é irreversível
		if (!(await confirmDialog({ title: 'Excluir tópico', message: `Excluir "${topic.name}"?`, confirmLabel: 'Excluir', danger: true }))) return
		onDelete?.()
		onClose()
	}

	const copyLink = () => copyText(img, 'Link copiado!')
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && !dialog.current && onClose()} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onpointerdown={(e) => e.stopPropagation()} onclick={(e) => e.target === e.currentTarget && onClose()}>
	<form class="card" onsubmit={submit}>
		<h2>{topic ? 'Editar tópico' : 'Novo tópico'}</h2>
		{#if img}
			<ImageEditor {img} bind:zoom bind:ox bind:oy />
		{/if}
		<label>Nome <input bind:this={nameInput} bind:value={name} onpaste={onnamepaste} placeholder={topic ? '' : 'Várias linhas coladas criam vários tópicos'} /></label>
		<label
			>Imagem
			<span class="img">
				<input bind:value={img} oninput={() => (imgError = '')} inputmode="url" placeholder="Cole o link (URL) da imagem" />
				{#if img}<button type="button" onclick={() => (img = '')} aria-label="Remover imagem">×</button>{/if}
			</span>
		</label>
		{#if imgError}<p class="error" role="alert">{imgError}</p>{/if}
		{#if img && isExternalUrl(img)}
			<button type="button" onclick={copyLink}>Copiar link da imagem</button>
		{/if}
		<label>Tags de busca (separadas por vírgula) <input bind:value={tags} placeholder="ex: protagonista, arco 2" /></label>
		<div class="actions">
			{#if topic}<button type="button" class="danger" onclick={remove}>Excluir</button>{/if}
			<span></span>
			<button type="button" onclick={onClose}>Cancelar</button>
			<button type="submit" class="primary">{topic ? 'Salvar' : 'Adicionar'}</button>
		</div>
	</form>
</div>

<style>
	.error {
		margin: 0;
		color: var(--color-danger);
		font-size: 12px;
	}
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
		animation: pop-in 0.18s;
		display: flex;
		flex-direction: column;
		gap: 10px;
		box-sizing: border-box;
		width: min(320px, 90vw);
		max-height: 90vh;
		overflow-y: auto;
		padding: 16px;
		background: var(--color-surface);
		color: var(--color-text);
		border: var(--border-width) solid var(--color-accent);
		border-radius: var(--radius);
	}
	h2 {
		font-size: 16px;
		margin: 0;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
	}
	.img {
		display: flex;
		gap: 2px;
	}
	input {
		width: 100%;
		min-width: 0;
		box-sizing: border-box;
		padding: 6px;
		background: var(--color-surface-dark);
		color: var(--color-text);
		border: var(--border-width) solid var(--color-accent);
		border-radius: var(--radius);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
	.actions span {
		flex: 1;
	}
	button {
		padding: 6px 10px;
		cursor: pointer;
		color: var(--color-text);
		background: var(--color-surface-dark);
		border: var(--border-width) solid var(--color-accent);
		border-radius: var(--radius);
	}
	.img button {
		padding: 0 8px;
	}
	.primary {
		background: var(--color-accent) !important;
	}
	.danger {
		border-color: var(--color-danger-bg);
		color: var(--color-danger);
	}
</style>
