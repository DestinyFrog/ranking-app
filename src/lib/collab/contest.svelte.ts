// Disputa de posição em ranking compartilhado: quando alguém move um tópico que OUTRA pessoa
// posicionou por último, quem moveu escolhe como decidir — jokenpo (as duas pessoas jogam, em
// tempo real), cara ou coroa (sorteio) ou média das duas posições. Até a decisão sair o tópico
// fica onde estava ("em disputa"). Tudo vive no próprio Y.Doc (mapas fora do `ranking`), então
// sincroniza pelo mesmo canal; só o iniciador da disputa altera o Ranking, para não aplicar duas vezes.
import * as Y from 'yjs'
import { newId } from '#lib/domain/id'
import type { Placement, Ranking } from '#lib/domain/types'
import type { Workspace } from '#lib/state/workspace.svelte'

export type Method = 'rps' | 'coin' | 'avg'
export type Move = 'rock' | 'paper' | 'scissors'

export interface Duel {
	id: string
	topicId: string
	/** quem moveu (iniciador) e o dono anterior da posição */
	from: string
	to: string
	/** posição pretendida por quem moveu */
	target: Placement
	round: number
	at: number
}

interface Result {
	id: string
	topicId: string
	method: Method
	moved: boolean
	at: number
}

const DUEL_TTL = 3 * 60_000
const ONLINE_TTL = 45_000
const HEARTBEAT_MS = 15_000
const BEATS: Record<Move, Move> = { rock: 'scissors', paper: 'rock', scissors: 'paper' }
const METHOD_LABEL: Record<Method, string> = { rps: 'Jokenpo', coin: 'Cara ou coroa', avg: 'Média' }

export const contest = $state({
	duels: {} as Record<string, Duel>,
	/** jogadas de jokenpo, chave `${duelId}:${by}` */
	moves: {} as Record<string, Move>,
	/** participantes (exceto eu) com a sala aberta agora */
	online: [] as string[],
	/** movimento aguardando a escolha do método */
	pending: null as null | { topicId: string; other: string; to: Placement },
	toasts: [] as { id: string; text: string }[]
})

type Api = {
	place: (id: string, p: Placement) => void
	choose: (m: Method) => void
	play: (m: Move) => void
	cancel: (topicId: string) => void
}
let api: Api | null = null

export function applyPlacement(ranking: Ranking, id: string, p: Placement) {
	if (!('placements' in ranking)) return
	if (p.pos || p.place) ranking.placements[id] = p
	else delete ranking.placements[id]
}

/** Ponto único por onde um tópico muda de posição: em sala compartilhada pode virar uma disputa. */
export function requestPlace(ranking: Ranking, id: string, p: Placement) {
	if (api) api.place(id, p)
	else applyPlacement(ranking, id, p)
}
export const chooseMethod = (m: Method) => api?.choose(m)
export const playMove = (m: Move) => api?.play(m)
export const cancelDuel = (topicId: string) => api?.cancel(topicId)
export const dismissPending = () => (contest.pending = null)

/** Média das duas posições; null quando não faz sentido (tipos diferentes, ou remoção). */
export function averagePlacement(ranking: Ranking, a: Placement | undefined, b: Placement): Placement | null {
	if (a?.pos && b.pos) {
		return { pos: { fx: (a.pos.fx + b.pos.fx) / 2, fy: (a.pos.fy + b.pos.fy) / 2, z: Math.max(a.pos.z, b.pos.z) } }
	}
	if (a?.place && b.place && ranking.type === 'tier') {
		const ia = ranking.rows.findIndex((r) => r.id === a.place!.row)
		const ib = ranking.rows.findIndex((r) => r.id === b.place!.row)
		if (ia < 0 || ib < 0) return null
		const row = ranking.rows[Math.round((ia + ib) / 2)]
		return { place: { row: row.id, rank: (a.place.rank + b.place.rank) / 2 } }
	}
	return null
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

export function createContest(
	doc: Y.Doc,
	ws: Workspace,
	me: { by: string },
	ownerOf: (topicId: string) => { by: string } | undefined
) {
	const duels = doc.getMap<Duel>('duels')
	const moves = doc.getMap<Move>('moves')
	const presence = doc.getMap<number>('presence')
	const results = doc.getMap<Result>('results')
	const seen = new Set<string>()
	let ready = false
	let lastBeat = 0
	const ranking = () => ws.state.ranking
	const live = (d: Duel) => Date.now() - d.at < DUEL_TTL
	const local = (fn: () => void) => doc.transact(fn, 'local')

	function toast(text: string) {
		const id = newId('toast-')
		contest.toasts.push({ id, text })
		setTimeout(() => (contest.toasts = contest.toasts.filter((t) => t.id !== id)), 5000)
	}
	const nameOf = (id: string) => ranking().topics.find((t) => t.id === id)?.name ?? 'Tópico'

	function refresh() {
		const now = Date.now()
		contest.duels = Object.fromEntries([...duels.entries()].filter(([, d]) => live(d)))
		contest.moves = Object.fromEntries(moves.entries())
		contest.online = [...presence.entries()].filter(([by, ts]) => by !== me.by && now - ts < ONLINE_TTL).map(([by]) => by)
		resolveDuels()
	}

	/** Grava o resultado; só quem iniciou chama isto, e só ele aplica a posição. */
	function settle(topicId: string, target: Placement, moved: boolean, method: Method, duel?: Duel) {
		if (moved) applyPlacement(ranking(), topicId, target)
		local(() => {
			if (duel) {
				duels.delete(topicId)
				moves.delete(`${duel.id}:${duel.from}`)
				moves.delete(`${duel.id}:${duel.to}`)
			}
			results.set(topicId, { id: newId('r-'), topicId, method, moved, at: Date.now() })
		})
	}

	function resolveDuels() {
		for (const d of Object.values(contest.duels)) {
			if (d.from !== me.by) continue
			const a = moves.get(`${d.id}:${d.from}`)
			const b = moves.get(`${d.id}:${d.to}`)
			if (!a || !b) continue
			if (a === b) {
				local(() => {
					moves.delete(`${d.id}:${d.from}`)
					moves.delete(`${d.id}:${d.to}`)
					duels.set(d.topicId, { ...d, round: d.round + 1 })
				})
				toast('Empate! Joguem de novo.')
			} else settle(d.topicId, d.target, BEATS[a] === b, 'rps', d)
		}
	}

	api = {
		place(id, p) {
			const r = ranking()
			const cur = 'placements' in r ? r.placements[id] : undefined
			const owner = ownerOf(id)
			if (!owner || owner.by === me.by || !(cur?.pos || cur?.place) || same(cur, p)) return applyPlacement(r, id, p)
			if (contest.duels[id]) return toast(`"${nameOf(id)}" está em disputa.`)
			contest.pending = { topicId: id, other: owner.by, to: p }
		},
		choose(method) {
			const p = contest.pending
			if (!p) return
			const r = ranking()
			const cur = 'placements' in r ? r.placements[p.topicId] : undefined
			if (method === 'avg') {
				const avg = averagePlacement(r, cur, p.to)
				if (!avg) return
				contest.pending = null
				settle(p.topicId, avg, true, 'avg')
			} else if (method === 'coin') {
				contest.pending = null
				settle(p.topicId, p.to, Math.random() < 0.5, 'coin')
			} else {
				if (!contest.online.includes(p.other)) return
				contest.pending = null
				const d: Duel = { id: newId('d-'), topicId: p.topicId, from: me.by, to: p.other, target: p.to, round: 0, at: Date.now() }
				local(() => duels.set(p.topicId, d))
			}
		},
		play(move) {
			const d = Object.values(contest.duels).find((x) => x.from === me.by || x.to === me.by)
			if (d) local(() => moves.set(`${d.id}:${me.by}`, move))
		},
		cancel(topicId) {
			const d = duels.get(topicId)
			if (!d) return
			if (d.from === me.by) settle(topicId, d.target, false, 'rps', d)
			else
				local(() => {
					duels.delete(topicId)
					moves.delete(`${d.id}:${d.from}`)
					moves.delete(`${d.id}:${d.to}`)
					results.set(topicId, { id: newId('r-'), topicId, method: 'rps', moved: false, at: Date.now() })
				})
		}
	}

	results.observe(() => {
		for (const r of results.values()) {
			if (seen.has(r.id)) continue
			seen.add(r.id)
			if (ready) toast(`${METHOD_LABEL[r.method]} — "${nameOf(r.topicId)}" ${r.moved ? 'foi movido' : 'ficou onde estava'}.`)
		}
	})
	duels.observe(refresh)
	moves.observe(refresh)
	presence.observe(refresh)

	function beat() {
		if (document.visibilityState === 'hidden' || Date.now() - lastBeat < HEARTBEAT_MS) return refresh()
		lastBeat = Date.now()
		local(() => presence.set(me.by, lastBeat))
	}
	beat()
	const timer = setInterval(beat, 5000)

	return {
		/** chamar depois do 1º download da sala: resultados antigos não viram aviso */
		markReady() {
			if (ready) return
			for (const r of results.values()) seen.add(r.id)
			ready = true
			beat()
		},
		destroy() {
			clearInterval(timer)
			api = null
			contest.duels = {}
			contest.moves = {}
			contest.online = []
			contest.pending = null
		}
	}
}
