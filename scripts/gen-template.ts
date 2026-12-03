#!/usr/bin/env bun
// Gera (ou atualiza) um template em src/lib/domain/templates/<id>.library.json a partir de uma
// lista de nomes. Imagem: Wikipedia (pageimages). Tags: Wikidata ("instância de", P31).
//
// Uso:
//   bun scripts/gen-template.ts --id frutas --title "Frutas" --hint fruta Pera Maçã Uva
//   bun scripts/gen-template.ts --id frutas --title "Frutas" --file nomes.txt   (um nome por linha)
//
// Opções:
//   --id     nome do arquivo (obrigatório)
//   --title  título da biblioteca (obrigatório se o arquivo ainda não existe)
//   --hint   palavra de contexto somada à busca, pra desambiguar (ex.: "fruta", "país", "anime")
//   --wiki   host de outra wiki MediaWiki/Fandom (ex.: brawlstars.fandom.com); melhor pra personagens de jogos/animes
//   --lang   idioma da Wikipedia (padrão: pt)
//   --file   arquivo com os nomes, um por linha
//   --tags   1 para buscar tags no Wikidata (padrão: 0; costumam vir genéricas, ex. "táxon")
//
// Se o JSON já existir, só acrescenta nomes novos: o que já está lá (inclusive edições manuais) é mantido.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		id: { type: 'string' },
		title: { type: 'string' },
		hint: { type: 'string', default: '' },
		lang: { type: 'string', default: 'pt' },
		wiki: { type: 'string' },
		file: { type: 'string' },
		tags: { type: 'string', default: '0' }
	}
})

if (!values.id) {
	console.error('faltou --id')
	process.exit(1)
}

const out = new URL(`../src/lib/domain/templates/${values.id}.library.json`, import.meta.url).pathname
const lang = values.lang!
const UA = { 'User-Agent': 'tier-template-generator/1.0 (local script)' }

type Topic = { name: string; img: string; tags: string[] }
type Library = { version: 1; kind: 'library'; title: string; topics: Topic[] }

const names = [
	...positionals,
	...(values.file ? readFileSync(values.file, 'utf8').split('\n') : [])
]
	.map((n) => n.trim())
	.filter(Boolean)

let lib: Library
if (existsSync(out)) {
	lib = JSON.parse(readFileSync(out, 'utf8'))
	if (values.title) lib.title = values.title
} else {
	if (!values.title) {
		console.error('arquivo novo: informe --title')
		process.exit(1)
	}
	lib = { version: 1, kind: 'library', title: values.title, topics: [] }
}

async function getJson(url: string) {
	for (let i = 0; ; i++) {
		const r = await fetch(url, { headers: UA })
		if (r.status === 429 && i < 5) {
			await Bun.sleep(2000 * (i + 1))
			continue
		}
		if (!r.ok) throw new Error(`${r.status} ${url}`)
		return r.json() as Promise<any>
	}
}

async function wikidataLabels(qid: string): Promise<string[]> {
	const e = await getJson(
		`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=${qid}`
	)
	const claims = e.entities?.[qid]?.claims?.P31 ?? []
	const ids: string[] = claims.map((c: any) => c.mainsnak?.datavalue?.value?.id).filter(Boolean)
	if (!ids.length) return []
	const l = await getJson(
		`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels&languages=${lang}|en&ids=${ids.join('|')}`
	)
	return ids
		.map((id) => l.entities?.[id]?.labels?.[lang]?.value ?? l.entities?.[id]?.labels?.en?.value)
		.filter(Boolean)
}

// Fandom serve a API em /api.php; Wikipedia, Bulbapedia e a maioria das outras em /w/api.php
const apiCache = new Map<string, string>()
async function apiPath(host: string): Promise<string> {
	if (apiCache.has(host)) return apiCache.get(host)!
	for (const path of ['/api.php', '/w/api.php']) {
		const url = `https://${host}${path}`
		const r = await fetch(`${url}?action=query&format=json&meta=siteinfo`, { headers: UA }).catch(() => null)
		if (r?.ok && (r.headers.get('content-type') ?? '').includes('json')) {
			apiCache.set(host, url)
			return url
		}
	}
	throw new Error(`não achei a API MediaWiki em ${host}`)
}

// "Rainha=Queen": o nome exibido (Rainha) difere do título da página na wiki (Queen)
async function lookup(entry: string): Promise<{ topic: Topic; page: string } | null> {
	const [name, term = name] = entry.split('=').map((x) => x.trim())
	const base = values.wiki ? await apiPath(values.wiki) : `https://${lang}.wikipedia.org/w/api.php`
	// com wiki dedicada o contexto já está implícito: a busca usa só o termo
	const q = encodeURIComponent(values.wiki ? term : `${term} ${values.hint}`.trim())
	const d = await getJson(
		`${base}?action=query&format=json&generator=search&gsrsearch=${q}&gsrlimit=8&gsrnamespace=0` +
			`&prop=pageimages|pageprops&piprop=thumbnail&pithumbsize=600&ppprop=wikibase_item`
	)
	const norm = (x: string) =>
		x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s*\(.*\)$/, '').trim()
	const t = norm(term)
	// ignora subpáginas (Foo/Gallery) e páginas sem imagem; prefere título exato, depois início, depois contém
	const rank = (title: string) => {
		const n = norm(title)
		return n === t ? 0 : n.startsWith(t + ' ') || t.startsWith(n + ' ') ? 1 : n.split(/\s+/).includes(t) ? 2 : 9
	}
	const page: any = (Object.values(d.query?.pages ?? {}) as any[])
		.filter((p) => !p.title.includes('/') && p.thumbnail?.source)
		.map((p) => ({ p, r: rank(p.title) }))
		.filter((x) => x.r < 9)
		.sort((x, y) => x.r - y.r || x.p.index - y.p.index)[0]?.p
	if (!page) return null
	const img: string | undefined = values.wiki
		? page.thumbnail?.source?.replace(/\/scale-to-width-down\/\d+/, '')
		: page.thumbnail?.source?.split('?')[0]
	if (!img) return null
	const qid: string | undefined = page.pageprops?.wikibase_item
	const tags = values.tags === '1' && qid ? await wikidataLabels(qid).catch(() => []) : []
	return { topic: { name, img, tags }, page: page.title }
}

const have = new Set(lib.topics.map((t) => t.name.toLowerCase()))
const display = (e: string) => e.split('=')[0].trim()
const missing: string[] = []

for (const name of names) {
	if (have.has(display(name).toLowerCase())) {
		console.log(`= ${name} (já existe)`)
		continue
	}
	try {
		await Bun.sleep(300)
		const r = await lookup(name)
		if (!r) {
			missing.push(name)
			console.log(`✗ ${name}: sem imagem`)
			continue
		}
		lib.topics.push(r.topic)
		have.add(display(name).toLowerCase())
		console.log(`✓ ${name} → "${r.page}" [${r.topic.tags.join(', ')}]`)
	} catch (e) {
		missing.push(name)
		console.log(`✗ ${name}: ${(e as Error).message}`)
	}
}

writeFileSync(out, JSON.stringify(lib, null, 2) + '\n')
console.log(`\n${out}\n${lib.topics.length} tópicos${missing.length ? `, sem resultado: ${missing.join(', ')}` : ''}`)
