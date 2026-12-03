// Desfazer/refazer do Ranking aberto. Guarda snapshots JSON; mudanças em rajada (digitar um
// rótulo, arrastar vários tópicos em sequência rápida) viram um único passo (debounce).
// Ranking compartilhado: só as posições do próprio usuário (`placements`) entram no histórico —
// desfazer nunca pode apagar o que outra pessoa fez no documento comum.
// Pairwise tem o próprio "voltar" no módulo, então fica de fora.
import type { Ranking } from '#lib/domain/types'
import type { Workspace } from './workspace.svelte'

export const history = $state({ canUndo: false, canRedo: false })

const LIMIT = 100
const BATCH_MS = 400

let undoStack: string[] = []
let redoStack: string[] = []
let last = ''
let batchBase: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let skipNext = false
let lastId: string | null = null
let current: () => Workspace | null = () => null

function snap(r: Ranking): string | null {
	if (r.type === 'pairwise') return null
	if (r.share) return JSON.stringify({ placements: 'placements' in r ? r.placements : {} })
	const { share: _s, ...rest } = r
	return JSON.stringify(rest)
}

function sync() {
	history.canUndo = undoStack.length > 0 || batchBase !== null
	history.canRedo = redoStack.length > 0
}

function commit() {
	clearTimeout(timer)
	if (batchBase !== null && batchBase !== last) {
		undoStack.push(batchBase)
		if (undoStack.length > LIMIT) undoStack.shift()
		redoStack = []
	}
	batchBase = null
	sync()
}

function restore(target: string) {
	const ws = current()
	if (!ws) return
	const r = ws.state.ranking as Ranking & Record<string, unknown>
	const data = JSON.parse(target) as Record<string, unknown>
	skipNext = true
	if (r.share) {
		r.placements = (data.placements ?? {}) as never
	} else {
		for (const k of Object.keys(r)) if (k !== 'id' && k !== 'share' && !(k in data)) delete r[k]
		for (const [k, v] of Object.entries(data)) if (k !== 'id') r[k] = v
	}
	last = snap(r)!
}

export function undo(): boolean {
	commit()
	const target = undoStack.pop()
	const ws = current()
	if (target === undefined || !ws) return false
	redoStack.push(last)
	restore(target)
	sync()
	return true
}

export function redo(): boolean {
	commit()
	const target = redoStack.pop()
	const ws = current()
	if (target === undefined || !ws) return false
	undoStack.push(last)
	restore(target)
	sync()
	return true
}

/** Chamar de forma síncrona na inicialização da página do ranking (registra $effect e atalhos). */
export function setupHistory(getWorkspace: () => Workspace | null) {
	current = getWorkspace

	$effect(() => {
		const ws = getWorkspace()
		if (!ws) return
		const json = snap(ws.state.ranking)
		if (ws.state.ranking.id !== lastId) {
			// ranking novo: histórico zerado
			lastId = ws.state.ranking.id
			undoStack = []
			redoStack = []
			batchBase = null
			last = json ?? ''
			sync()
			return
		}
		if (json === null) return
		if (skipNext) {
			skipNext = false
			last = json
			return
		}
		if (json === last) return
		if (batchBase === null) batchBase = last
		last = json
		sync()
		clearTimeout(timer)
		timer = setTimeout(commit, BATCH_MS)
	})

	$effect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (!(e.ctrlKey || e.metaKey) || e.altKey) return
			const t = e.target as HTMLElement | null
			// dentro de campos de texto o Ctrl+Z é do próprio campo
			if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
			const k = e.key.toLowerCase()
			if (k === 'z' && !e.shiftKey) undo() && e.preventDefault()
			else if ((k === 'z' && e.shiftKey) || k === 'y') redo() && e.preventDefault()
		}
		window.addEventListener('keydown', onKey)
		return () => {
			window.removeEventListener('keydown', onKey)
			clearTimeout(timer)
			current = () => null
			lastId = null
			undoStack = []
			redoStack = []
			batchBase = null
			sync()
		}
	})
}
