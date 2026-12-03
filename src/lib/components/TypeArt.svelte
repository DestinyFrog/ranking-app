<script lang="ts">
	// Mini-ilustração de cada tipo de ranking (usada no seletor de novo ranking).
	import type { RankingType } from '#lib/domain/types'
	let { type }: { type: RankingType } = $props()
</script>

<svg viewBox="0 0 72 44" width="72" height="44" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5">
	{#if type === 'tier'}
		{#each [{ c: '#ff7f7f', y: 4 }, { c: '#ffbf7f', y: 15 }, { c: '#ffdf7f', y: 26 }, { c: '#bfff7f', y: 37 }] as { c, y } (y)}
			<rect x="2" y={y} width="12" height="7" rx="1" fill={c} stroke="none" />
			<rect x="16" y={y} width="54" height="7" rx="1" opacity="0.5" />
		{/each}
		<rect x="20" y="4.5" width="6" height="6" fill="currentColor" stroke="none" opacity="0.6" />
		<rect x="28" y="4.5" width="6" height="6" fill="currentColor" stroke="none" opacity="0.6" />
		<rect x="20" y="26.5" width="6" height="6" fill="currentColor" stroke="none" opacity="0.6" />
	{:else if type === 'quadrant'}
		<rect x="4" y="3" width="64" height="38" rx="2" opacity="0.5" />
		<path d="M36 3v38M4 22h64" opacity="0.6" />
		<circle cx="20" cy="12" r="3.5" fill="currentColor" stroke="none" />
		<circle cx="52" cy="14" r="3.5" fill="currentColor" stroke="none" />
		<circle cx="46" cy="32" r="3.5" fill="currentColor" stroke="none" />
		<circle cx="14" cy="30" r="3.5" fill="currentColor" stroke="none" />
	{:else if type === 'free'}
		<rect x="4" y="3" width="64" height="38" rx="2" stroke-dasharray="3 3" opacity="0.5" />
		<rect x="10" y="9" width="10" height="10" fill="currentColor" stroke="none" opacity="0.7" />
		<circle cx="48" cy="26" r="8" />
		<path d="M24 34 L40 14 M40 14 l-6 1 M40 14 l-1 6" />
	{:else if type === 'list'}
		{#each [6, 17, 28] as y, i (y)}
			<text x="5" y={y + 7} font-size="9" fill="currentColor" stroke="none">{i + 1}</text>
			<rect x="16" y={y} width="10" height="10" fill="currentColor" stroke="none" opacity="0.7" />
			<rect x="30" y={y + 2} width="38" height="6" rx="1" opacity="0.5" />
		{/each}
	{:else}
		<rect x="6" y="8" width="22" height="28" rx="2" fill="currentColor" stroke="none" opacity="0.6" />
		<rect x="44" y="8" width="22" height="28" rx="2" fill="currentColor" stroke="none" opacity="0.6" />
		<text x="36" y="26" font-size="12" text-anchor="middle" fill="currentColor" stroke="none">vs</text>
	{/if}
</svg>
