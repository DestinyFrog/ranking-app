<script lang="ts">
	// Cartão estático de um tópico posicionado por OUTRA pessoa (ranking compartilhado): não arrasta
	// nem edita. Usado como fantasma na visão unida, como conteúdo na aba de uma pessoa e na barra
	// lateral (tópicos que ela ainda não posicionou).
	import { nameFontSize } from '#lib/domain/image'
	import TopicImg from './TopicImg.svelte'
	import { toggleFocus } from '#lib/state/ui-prefs.svelte'
	import type { Topic, TopicDisplay } from '#lib/domain/types'

	let {
		topic,
		display,
		color,
		ghost = false,
		focused = false,
		dimmed = false,
		diff,
		pos,
		title
	}: {
		topic: Topic
		display: TopicDisplay
		/** cor da pessoa dona da posição */
		color: string
		/** fantasma na visão unida: translúcido e transparente ao ponteiro (não atrapalha soltar) */
		ghost?: boolean
		focused?: boolean
		dimmed?: boolean
		/** onde EU coloquei este tópico, quando difere da posição dessa pessoa */
		diff?: { label: string; color?: string; hint?: string }
		/** posição relativa ao quadro (quadrante): o cartão fica absoluto dentro dele */
		pos?: { fx: number; fy: number; z?: number }
		title?: string
	} = $props()
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<li
	class="peer-card"
	class:ghost
	class:focused
	class:dimmed
	class:sphere={display === 'sphere'}
	class:abs={!!pos}
	style:--peer={color}
	style:left={pos ? `${pos.fx * 100}%` : undefined}
	style:top={pos ? `${pos.fy * 100}%` : undefined}
	style:z-index={pos?.z}
	title={title ?? topic.name}
	onclick={ghost ? undefined : () => toggleFocus(topic.id)}
>
	{#if display !== 'image' && display !== 'sphere'}<header style:font-size="{nameFontSize(topic.name)}px"><span class="clamp">{topic.name}</span></header>{/if}
	{#if display !== 'name'}
		<div class="frame" class:round={display === 'sphere'}>
			<TopicImg {topic} />
		</div>
	{/if}
	{#if diff}
		<span class="diff" style:background-color={diff.color} title={diff.hint ?? `Você colocou em: ${diff.label}`}>{diff.label}</span>
	{/if}
</li>

<style>
	.peer-card {
		position: relative;
		width: var(--cell-size);
		height: min-content; /* como o .topic: sem isso o item estica até a altura do vizinho mais alto da linha */
		align-self: flex-start;
		border: var(--border-width) solid var(--peer);
		border-radius: var(--radius);
		list-style: none;
		cursor: pointer;
		user-select: none;
		transition: opacity 0.15s;
	}
	.peer-card.abs {
		position: absolute;
	}
	.ghost {
		opacity: 0.4;
		pointer-events: none; /* imutável: só quem colocou mexe */
		cursor: default;
	}
	.focused {
		opacity: 1;
		box-shadow: 0 0 0 2px var(--peer);
	}
	.dimmed {
		opacity: 0.1;
	}
	header {
		padding: 4px 0;
		border-radius: var(--radius) var(--radius) 0 0;
		background-color: var(--color-surface-dark);
		color: var(--color-text);
		text-align: center;
		font-size: 13px;
	}
	.clamp {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
		line-height: 1.2;
	}
	.frame {
		aspect-ratio: 3 / 4;
		overflow: hidden;
		background-color: var(--color-topic-bg);
	}
	.sphere {
		border: 0;
		border-radius: 50%;
	}
	.frame.round {
		aspect-ratio: 1 / 1;
		border: var(--border-width) solid var(--peer);
		border-radius: 50%;
		overflow: hidden; /* a imagem (e o zoom/enquadramento) fica recortada no círculo */
	}
	.peer-card :global(img) {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	/* "você colocou em…": selo no canto, com a cor da linha onde EU pus o tópico */
	.diff {
		position: absolute;
		top: -8px;
		right: -8px;
		max-width: calc(100% + 8px);
		padding: 1px 6px;
		border: 2px solid var(--color-surface);
		border-radius: 999px;
		background-color: var(--color-surface-dark);
		color: #111;
		font: 700 11px sans-serif;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.4);
	}
	.diff:not([style]) {
		color: var(--color-text);
	}
</style>
