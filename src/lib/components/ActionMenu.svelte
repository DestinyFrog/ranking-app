<script lang="ts" module>
	export interface MenuItem {
		label: string
		run: () => void
		danger?: boolean
		hidden?: boolean
	}
</script>

<script lang="ts">
	// Menu "⋯" sempre visível (funciona em toque, onde não existe hover). Fecha ao clicar fora,
	// com Escape ou ao escolher um item; setas ↑/↓ navegam entre os itens.
	let { items, label = 'Mais ações', align = 'right' }: { items: MenuItem[]; label?: string; align?: 'left' | 'right' } = $props()

	let open = $state(false)
	let root = $state<HTMLElement>()
	const shown = $derived(items.filter((i) => !i.hidden))

	function toggle() {
		open = !open
		if (open) queueMicrotask(() => root?.querySelector<HTMLElement>('[role=menuitem]')?.focus())
	}
	function onkeydown(e: KeyboardEvent) {
		if (!open) return
		if (e.key === 'Escape') {
			e.stopPropagation()
			open = false
			root?.querySelector<HTMLElement>('.trigger')?.focus()
		} else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault()
			const els = [...(root?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])]
			const i = els.indexOf(document.activeElement as HTMLElement)
			els[(i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length]?.focus()
		}
	}
</script>

<svelte:window
	onpointerdown={(e) => open && root && !root.contains(e.target as Node) && (open = false)}
	onkeydown={onkeydown}
/>

<span class="menu" bind:this={root}>
	<button type="button" class="trigger" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onclick={toggle}>⋯</button>
	{#if open}
		<div class="pop" class:left={align === 'left'} role="menu">
			{#each shown as item (item.label)}
				<button
					type="button"
					role="menuitem"
					class:danger={item.danger}
					onclick={() => {
						open = false
						item.run()
					}}>{item.label}</button
				>
			{/each}
		</div>
	{/if}
</span>

<style>
	.menu {
		position: relative;
		display: inline-flex;
		flex-shrink: 0;
	}
	.trigger {
		display: grid;
		place-items: center;
		min-width: 32px;
		min-height: 32px;
		padding: 0 8px;
		border: 0;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		font-size: 18px;
		line-height: 1;
		cursor: pointer;
	}
	.trigger:hover,
	.trigger[aria-expanded='true'] {
		background-color: var(--color-accent);
	}
	@media (pointer: coarse) {
		.trigger {
			min-width: 40px;
			min-height: 40px;
		}
	}
	.pop {
		position: absolute;
		top: calc(100% + 4px);
		right: 0;
		z-index: 1000;
		display: flex;
		flex-direction: column;
		min-width: 200px;
		border: var(--border-width) solid var(--color-accent);
		background-color: var(--color-surface-dark);
		box-shadow: 0 6px 18px rgb(0 0 0 / 0.5);
	}
	.pop.left {
		right: auto;
		left: 0;
	}
	.pop button {
		min-height: 40px;
		padding: 8px 12px;
		border: 0;
		background: transparent;
		color: var(--color-text);
		font-size: 14px;
		text-align: left;
		white-space: nowrap;
		cursor: pointer;
	}
	.pop button:hover,
	.pop button:focus-visible {
		background-color: var(--color-accent);
		outline: none;
	}
	.pop button.danger {
		color: var(--color-danger);
	}
</style>
