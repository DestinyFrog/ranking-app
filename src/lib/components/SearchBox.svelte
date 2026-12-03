<script lang="ts">
	// Campo de busca com botão de limpar (✕) e contador opcional. A tecla "/" foca o primeiro campo
	// de busca da página (ver Shortcuts.svelte).
	let { value = $bindable(''), placeholder = 'Buscar…', label = placeholder, count, compact = false }: { value: string; placeholder?: string; label?: string; count?: string; compact?: boolean } = $props()
	let el = $state<HTMLInputElement>()
</script>

<div class="search" class:compact>
	<input bind:this={el} type="search" class="field" {placeholder} aria-label={label} bind:value onkeydown={(e) => e.key === 'Escape' && value && ((value = ''), e.stopPropagation())} />
	{#if value}
		<button
			type="button"
			class="clear"
			aria-label="Limpar busca"
			title="Limpar busca"
			onclick={() => {
				value = ''
				el?.focus()
			}}>✕</button
		>
	{/if}
	{#if count}<small class="count" aria-live="polite">{count}</small>{/if}
</div>

<style>
	.search {
		position: relative;
		width: 100%;
	}
	.field {
		padding-right: 32px;
	}
	.compact .field {
		min-height: 30px;
		padding: 3px 28px 3px 8px;
		font-size: 12px;
	}
	.clear {
		position: absolute;
		top: 0;
		right: 0;
		width: 32px;
		height: 36px;
		border: 0;
		background: transparent;
		color: var(--color-text);
		opacity: 0.8;
		cursor: pointer;
	}
	.compact .clear {
		width: 28px;
		height: 30px;
		font-size: 11px;
	}
	.clear:hover {
		opacity: 1;
	}
	.count {
		display: block;
		margin-top: 2px;
		font-size: 11px;
		opacity: 0.8;
	}
</style>
