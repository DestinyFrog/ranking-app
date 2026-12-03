<script lang="ts">
	// Imagem de tópico com tratamento único: esqueleto enquanto carrega, placeholder colorido (inicial
	// do nome) quando o tópico não tem imagem e também quando o link falha ao carregar.
	import { imgStyle, isPlaceholder, placeholder } from '#lib/domain/image'

	let { topic, alt = '', draggable = false, extraStyle = '' }: { topic: { name: string; img: string; zoom?: number; ox?: number; oy?: number }; alt?: string; draggable?: boolean; extraStyle?: string } = $props()

	let failed = $state<string | null>(null) // img que falhou (reseta sozinho quando o link muda)
	let loaded = $state<string | null>(null)
	const none = $derived(!topic.img || isPlaceholder(topic.img))
	const useFallback = $derived(none || failed === topic.img)
	const src = $derived(useFallback ? placeholder(topic.name) : topic.img)
</script>

<img
	{src}
	{alt}
	loading="lazy"
	draggable={draggable}
	class:ti-loading={!useFallback && loaded !== topic.img}
	style="{imgStyle(topic)};{extraStyle}"
	onload={() => (loaded = topic.img)}
	onerror={() => (failed = topic.img)}
/>
