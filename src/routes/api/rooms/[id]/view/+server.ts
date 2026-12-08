// POST /api/rooms/:id/view → id do link somente leitura da sala (quem tem o link de edição pode pedir)
import { error, json } from '@sveltejs/kit'
import { viewIdFor } from '#lib/server/db/turso'
import type { RequestHandler } from './$types'

export const POST: RequestHandler = async ({ params }) => {
	if (!/^[A-Za-z0-9_-]{20,64}$/.test(params.id)) error(404, 'sala não encontrada')
	const view = await viewIdFor(params.id)
	if (!view) error(404, 'sala não encontrada')
	return json({ view })
}
