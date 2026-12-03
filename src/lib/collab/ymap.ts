// Mapeamento Ranking (objeto JSON) <-> Y.Map. A granularidade define o que mescla e o que é
// "último a escrever vence":
//  - objetos viram Y.Map aninhados (cada campo é independente);
//  - `topics`, `rows` e `shapes` (listas de objetos com `id`) viram Y.Map id -> Y.Map, com `__o` p/ ordem,
//    então editar tópicos diferentes (ou campos diferentes do mesmo) mescla sem conflito;
//  - `placements` guarda cada posição como valor atômico: mover o mesmo tópico = último vence;
//  - demais arrays e primitivos são valores atômicos.
import * as Y from 'yjs'

type Plain = Record<string, unknown>

const LISTS = new Set(['topics', 'rows', 'shapes'])
const FLAT = new Set(['placements'])
const ORDER = '__o'

const isObj = (v: unknown): v is Plain => typeof v === 'object' && v !== null && !Array.isArray(v)

function deepEqual(a: unknown, b: unknown): boolean {
	if (a === b) return true
	if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
	if (Array.isArray(a) !== Array.isArray(b)) return false
	const ka = Object.keys(a)
	const kb = Object.keys(b)
	if (ka.length !== kb.length) return false
	return ka.every((k) => deepEqual((a as Plain)[k], (b as Plain)[k]))
}

function setAtomic(y: Y.Map<unknown>, k: string, v: unknown) {
	if (!deepEqual(y.get(k), v)) y.set(k, structuredClone(v))
}

export function childMap(y: Y.Map<unknown>, k: string): Y.Map<unknown> {
	const c = y.get(k)
	if (c instanceof Y.Map) return c
	const m = new Y.Map<unknown>()
	y.set(k, m)
	return m
}

function syncList(y: Y.Map<unknown>, arr: Plain[]) {
	const ids = new Set(arr.map((e) => String(e.id)))
	for (const id of [...y.keys()]) if (!ids.has(id)) y.delete(id)
	arr.forEach((el, i) => syncMap(childMap(y, String(el.id)), { ...el, [ORDER]: i }))
}

/** Faz o Y.Map refletir `obj`, escrevendo só o que mudou. Chamar dentro de `doc.transact`. */
export function syncMap(y: Y.Map<unknown>, obj: Plain, flat = false) {
	for (const k of [...y.keys()]) if (obj[k] === undefined) y.delete(k)
	for (const [k, v] of Object.entries(obj)) {
		if (v === undefined) continue
		if (flat) setAtomic(y, k, v)
		else if (LISTS.has(k) && Array.isArray(v)) syncList(childMap(y, k), v as Plain[])
		else if (FLAT.has(k) && isObj(v)) syncMap(childMap(y, k), v, true)
		else if (isObj(v)) syncMap(childMap(y, k), v)
		else setAtomic(y, k, v)
	}
}

export function fromMap(y: Y.Map<unknown>, flat = false): Plain {
	const out: Plain = {}
	for (const [k, v] of y.entries()) {
		if (!(v instanceof Y.Map)) out[k] = structuredClone(v)
		else if (flat) out[k] = v.toJSON()
		else if (LISTS.has(k)) {
			out[k] = [...v.values()]
				.filter((c): c is Y.Map<unknown> => c instanceof Y.Map)
				.map((c) => fromMap(c))
				.sort((a, b) => (a[ORDER] as number) - (b[ORDER] as number) || String(a.id).localeCompare(String(b.id)))
				.map(({ [ORDER]: _o, ...rest }) => rest)
		} else out[k] = fromMap(v, FLAT.has(k))
	}
	return out
}

/**
 * Atualiza `target` (estado reativo) in-place para ficar igual a `src`, tocando só o que mudou:
 * objetos e itens de lista com `id` mantêm a identidade, então a UI não re-renderiza (nem pisca)
 * o que não foi alterado por uma atualização remota.
 */
export function patchInto(target: Plain, src: Plain) {
	for (const k of Object.keys(target)) if (!(k in src)) delete target[k]
	for (const [k, v] of Object.entries(src)) {
		const cur = target[k]
		if (deepEqual(cur, v)) continue
		if (isObj(v) && isObj(cur)) patchInto(cur, v)
		else if (Array.isArray(v) && Array.isArray(cur) && v.every((e) => isObj(e) && 'id' in e) && cur.every((e) => isObj(e) && 'id' in e)) {
			const byId = new Map((cur as Plain[]).map((e) => [e.id, e]))
			const next = (v as Plain[]).map((e) => {
				const old = byId.get(e.id)
				if (!old) return e
				patchInto(old, e)
				return old
			})
			if (next.length !== cur.length || next.some((e, i) => e !== cur[i])) cur.splice(0, cur.length, ...next)
		} else target[k] = v
	}
}

export { deepEqual }
