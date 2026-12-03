<script lang="ts">
	// Atalhos globais: "?" abre o painel de atalhos, "/" foca a busca da página.
	import { shortcuts } from '#lib/state/ui-prefs.svelte'

	const GROUPS: { title: string; items: [string, string][] }[] = [
		{
			title: 'Geral',
			items: [
				['?', 'Mostrar/ocultar esta lista'],
				['/', 'Ir para a busca'],
				['Esc', 'Fechar diálogo, menu ou limpar a busca']
			]
		},
		{
			title: 'Editor de ranking',
			items: [
				['Ctrl + Z', 'Desfazer'],
				['Ctrl + Shift + Z  ou  Ctrl + Y', 'Refazer'],
				['Duplo clique / botão direito', 'Editar ou excluir um tópico'],
				['Tocar e segurar (celular)', 'Começar a arrastar um tópico']
			]
		},
		{
			title: 'Tópico em foco (Tierlist)',
			items: [
				['Enter', 'Colocar na primeira linha'],
				['↑  /  ↓', 'Mover para a linha acima/abaixo'],
				['Delete', 'Devolver à barra de tópicos']
			]
		}
	]

	function isTyping(t: EventTarget | null) {
		const el = t as HTMLElement | null
		return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.ctrlKey || e.metaKey || e.altKey) return
		if (e.key === 'Escape' && shortcuts.open) {
			shortcuts.open = false
			return
		}
		if (isTyping(e.target)) return
		if (e.key === '?') {
			e.preventDefault()
			shortcuts.open = !shortcuts.open
		} else if (e.key === '/') {
			const input = document.querySelector<HTMLInputElement>('input[type="search"]')
			if (input) {
				e.preventDefault()
				input.focus()
			}
		}
	}
</script>

<svelte:window {onkeydown} />

{#if shortcuts.open}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="backdrop" onclick={(e) => e.target === e.currentTarget && (shortcuts.open = false)}>
		<div class="card" role="dialog" aria-modal="true" aria-labelledby="sc-title">
			<h2 id="sc-title">Atalhos de teclado</h2>
			{#each GROUPS as g (g.title)}
				<h3>{g.title}</h3>
				<dl>
					{#each g.items as [k, d] (k)}
						<dt><kbd>{k}</kbd></dt>
						<dd>{d}</dd>
					{/each}
				</dl>
			{/each}
			<button class="btn primary" onclick={() => (shortcuts.open = false)}>Fechar</button>
		</div>
	</div>
{/if}

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 200000;
		display: grid;
		place-items: center;
		background: rgb(0 0 0 / 0.55);
		animation: fade-in 0.15s;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: min(460px, 92vw);
		max-height: 90dvh;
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
	h3 {
		margin-top: 8px;
		font-size: 12px;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		opacity: 0.8;
	}
	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 6px 14px;
		align-items: center;
		font-size: 14px;
	}
	kbd {
		display: inline-block;
		padding: 2px 8px;
		border: 1px solid var(--color-accent);
		border-radius: var(--radius);
		background: var(--color-surface-dark);
		font: 12px ui-monospace, monospace;
		white-space: nowrap;
	}
	.btn {
		align-self: flex-end;
		margin-top: 10px;
	}
</style>
