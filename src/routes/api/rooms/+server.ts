// POST /api/rooms { update } — cria uma sala a partir do estado inicial (update Yjs em base64).
// O id da sala é aleatório e longo: quem tem o link edita (sem login).
import { error, json } from '@sveltejs/kit'
import { createRoom, MAX_UPDATE_B64 } from '#lib/server/db/turso'
import type { RequestHandler } from './$types'

const roomId = () => {
	const b = crypto.getRandomValues(new Uint8Array(18))
	return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_')
}

export const POST: RequestHandler = async ({ request }) => {
	const { update } = (await request.json().catch(() => ({}))) as { update?: unknown }
	if (typeof update !== 'string' || !update || update.length > MAX_UPDATE_B64) error(400, 'update inválido')
	const id = roomId()
	await createRoom(id, update)
	return json({ room: id, seq: 0 })
}
