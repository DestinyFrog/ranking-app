<script lang="ts">
	// Renderiza os toasts e o diálogo ativo de state/feedback.svelte.ts.
	import { dialog, dismissToast, toasts } from '#lib/state/feedback.svelte'

	let input = $state<HTMLInputElement | HTMLTextAreaElement>()
	let confirmBtn = $state<HTMLButtonElement>()
	let text = $state('')
	let opener: Element | null = null

	const current = $derived(dialog.current)

	// ao abrir: foca o campo (ou o botão de confirmar) e guarda quem tinha o foco, para devolver ao fechar
	$effect(() => {
		if (!current) return
		opener = document.activeElement
		text = current.type === 'prompt' ? current.value : ''
		queueMicrotask(() => {
			if (current.type === 'prompt') {
				input?.focus()
				input?.select()
			} else confirmBtn?.focus()
		})
	})

	function close(result: boolean | string | null) {
		const c = dialog.current
		if (!c) return
		dialog.current = null
		if (c.type === 'confirm') c.resolve(result === true)
		else c.resolve(typeof result === 'string' ? result : null)
		;(opener as HTMLElement | null)?.focus?.()
	}

	function submit(ev: SubmitEvent) {
		ev.preventDefault()
		if (current?.type === 'confirm') close(true)
		else close(text)
	}
</script>

<svelte:window onkeydown={(e) => current && e.key === 'Escape' && (e.stopPropagation(), close(current.type === 'confirm' ? false : null))} />

{#if current}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="backdrop" onpointerdown={(e) => e.stopPropagation()} onclick={(e) => e.target === e.currentTarget && close(current.type === 'confirm' ? false : null)}>
		<form class="card" role={current.type === 'confirm' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby="dlg-title" onsubmit={submit}>
			<h2 id="dlg-title">{current.title}</h2>
			{#if current.type === 'confirm'}
				<p>{current.message}</p>
				<div class="actions">
					<button type="button" onclick={() => close(false)}>Cancelar</button>
					<button type="submit" bind:this={confirmBtn} class={current.danger ? 'danger' : 'primary'}>{current.confirmLabel}</button>
				</div>
			{:else}
				<label>
					{#if current.label}<span>{current.label}</span>{/if}
					{#if current.multiline}
						<textarea bind:this={input} bind:value={text} maxlength={current.maxlength} rows="3"></textarea>
					{:else}
						<input bind:this={input} bind:value={text} maxlength={current.maxlength} />
					{/if}
				</label>
				<div class="actions">
					<button type="button" onclick={() => close(null)}>Cancelar</button>
					<button type="submit" class="primary">OK</button>
				</div>
			{/if}
		</form>
	</div>
{/if}

<div class="toasts" aria-live="polite" aria-atomic="false">
	{#each toasts as t (t.id)}
		<div class="toast" class:error={t.kind === 'error'} role={t.kind === 'error' ? 'alert' : 'status'}>
			<span>{t.message}</span>
			{#if t.action}
				<button
					type="button"
					class="act"
					onclick={() => {
						t.action!.run()
						dismissToast(t.id)
					}}>{t.action.label}</button
				>
			{/if}
			<button type="button" class="x" aria-label="Fechar aviso" onclick={() => dismissToast(t.id)}>×</button>
		</div>
	{/each}
</div>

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
		animation: pop-in 0.18s;
		display: flex;
		flex-direction: column;
		gap: 12px;
		width: min(360px, 90vw);
		padding: 16px;
		background: var(--color-surface);
		border: var(--border-width) solid var(--color-accent);
		color: var(--color-text);
	}
	h2 {
		font-size: 16px;
	}
	p {
		font-size: 14px;
		line-height: 1.4;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
	}
	input,
	textarea {
		width: 100%;
		padding: 8px;
		border: var(--border-width) solid var(--color-accent);
		background: var(--color-surface-dark);
		color: var(--color-text);
		font-size: 14px;
		resize: vertical;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
	button {
		min-height: 36px;
		padding: 6px 14px;
		border: var(--border-width) solid var(--color-accent);
		background: var(--color-surface-dark);
		color: var(--color-text);
		cursor: pointer;
	}
	button.primary {
		background: var(--color-accent);
	}
	button.danger {
		border-color: var(--color-danger-bg);
		background: var(--color-danger-bg);
	}
	.toasts {
		position: fixed;
		left: 50%;
		bottom: 16px;
		z-index: 300000;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		width: min(440px, 94vw);
		transform: translateX(-50%);
		pointer-events: none;
	}
	.toast {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 8px 8px 8px 14px;
		border: var(--border-width) solid var(--color-accent);
		background: var(--color-surface-dark);
		box-shadow: 0 4px 14px rgb(0 0 0 / 0.5);
		font-size: 14px;
		pointer-events: auto;
		animation: in 0.18s ease-out;
	}
	.toast.error {
		border-color: var(--color-danger-bg);
	}
	.toast span {
		flex: 1;
	}
	.toast button {
		min-height: 32px;
		padding: 4px 10px;
	}
	.toast .act {
		background: var(--color-accent);
		font-weight: 600;
	}
	.toast .x {
		padding: 4px 8px;
		border-color: transparent;
		background: transparent;
	}
	@keyframes in {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.toast {
			animation: none;
		}
	}
</style>
