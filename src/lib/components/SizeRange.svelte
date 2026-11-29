<script lang="ts">
	let { size = $bindable() }: { size: number } = $props()

	$effect(() => {
		document.documentElement.style.setProperty('--cell-size', `${size}px`)
		return () => document.documentElement.style.removeProperty('--cell-size')
	})
</script>

<input type="range" min="50" max="140" step="2" bind:value={size} aria-label="Largura dos tópicos" title="Largura dos tópicos: {size}px" />

<style>
	input {
		box-sizing: border-box;
		width: 100%;
		margin: 4px 0 0;
		accent-color: var(--color-accent);
		cursor: pointer;
	}
</style>
