// GET /api/view/:id?after=N → mesmo conteúdo de GET /api/rooms/:id, mas por um id que só dá leitura
// (não existe POST aqui: quem tem só este link não consegue escrever na sala).
import { error, json } from '@sveltejs/kit'
import { pull, roomByView } from '#lib/server/db/turso'
import type { RequestHandler } from './$types'

export const GET: RequestHandler = async ({ params, url }) => {
	if (!/^[A-Za-z0-9_-]{20,64}$/.test(params.id)) error(404, 'sala não encontrada')
	const room = await roomByView(params.id)
	if (!room) error(404, 'sala não encontrada')
	const after = Number(url.searchParams.get('after') ?? -1)
	const res = await pull(room, Number.isFinite(after) ? after : -1)
	if (!res) error(404, 'sala não encontrada')
	return json(res, { headers: { 'cache-control': 'no-store' } })
}
