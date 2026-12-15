<script lang="ts">
	// só edita o valor; quem aplica --cell-size na página é o +page.svelte do ranking (este
	// controle some quando a barra é ocultada, e o tamanho não pode sumir junto)
	let { size = $bindable() }: { size: number } = $props()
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
