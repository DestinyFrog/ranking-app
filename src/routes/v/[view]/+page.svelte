<script lang="ts">
	// Link somente leitura: baixa o ranking da sala, cria a cópia local e abre o editor.
	import { goto } from '$app/navigation'
	import { page } from '$app/state'
	import { openShared } from '#lib/collab/share'

	let error = $state('')

	$effect(() => {
		const room = page.params.view!
		error = ''
		openShared(room, true)
			.then((url) => goto(url, { replaceState: true }))
			.catch((e) => (error = e instanceof Error ? e.message : 'Não foi possível abrir o ranking'))
	})
</script>

<main class="state">
	{#if error}
		<p>{error}</p>
		<a href="/">← Ir para o início</a>
	{:else}
		<p>Abrindo ranking compartilhado…</p>
	{/if}
</main>

<style>
	.state {
		display: flex;
		flex-direction: column;
		gap: 10px;
		align-items: flex-start;
		padding: 24px;
	}
</style>
