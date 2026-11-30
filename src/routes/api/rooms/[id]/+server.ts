// GET  /api/rooms/:id?after=N  → o que mudou desde o cursor N (-1 = tudo, com snapshot)
// POST /api/rooms/:id { update } → acrescenta um update Yjs (base64) ao log da sala
import { error, json } from '@sveltejs/kit'
import { appendUpdate, MAX_UPDATE_B64, pull, roomExists } from '#lib/server/db/turso'
import type { RequestHandler } from './$types'

const validId = (id: string) => /^[A-Za-z0-9_-]{20,64}$/.test(id)

export const GET: RequestHandler = async ({ params, url }) => {
	if (!validId(params.id)) error(404, 'sala não encontrada')
	const after = Number(url.searchParams.get('after') ?? -1)
	const res = await pull(params.id, Number.isFinite(after) ? after : -1)
	if (!res) error(404, 'sala não encontrada')
	return json(res, { headers: { 'cache-control': 'no-store' } })
}

export const POST: RequestHandler = async ({ params, request }) => {
	if (!validId(params.id) || !(await roomExists(params.id))) error(404, 'sala não encontrada')
	const { update } = (await request.json().catch(() => ({}))) as { update?: unknown }
	if (typeof update !== 'string' || !update || update.length > MAX_UPDATE_B64) error(400, 'update inválido')
	return json({ seq: await appendUpdate(params.id, update) })
}
