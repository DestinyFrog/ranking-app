<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import '../app.css';
	import Feedback from '#lib/components/Feedback.svelte';
	import Shortcuts from '#lib/components/Shortcuts.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div id="app-root">
	{@render children()}
</div>
<Feedback />
<Shortcuts />
