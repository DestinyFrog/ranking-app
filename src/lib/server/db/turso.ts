// Cliente Turso (libSQL) — só roda no servidor. Guarda o log de updates Yjs das salas
// compartilhadas (ver src/lib/collab). As credenciais vêm de TURSO_DATABASE_URL / TURSO_AUTH_TOKEN.
import { createClient, type Client } from '@libsql/client'
import { TURSO_AUTH_TOKEN, TURSO_DATABASE_URL } from '$app/env/private'
import * as Y from 'yjs'
import { fromB64, toB64 } from '#lib/collab/b64'

let client: Client | undefined
let ready: Promise<void> | undefined

function turso(): Client {
	return (client ??= createClient({ url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN }))
}

/** Cria as tabelas na primeira chamada (idempotente). */
export function db(): Promise<Client> {
	ready ??= turso()
		.batch(
			[
				`CREATE TABLE IF NOT EXISTS rooms (
					id TEXT PRIMARY KEY,
					snapshot TEXT NOT NULL,
					snapshot_seq INTEGER NOT NULL DEFAULT 0,
					created_at TEXT NOT NULL DEFAULT (datetime('now'))
				)`,
				`CREATE TABLE IF NOT EXISTS updates (
					seq INTEGER PRIMARY KEY AUTOINCREMENT,
					room_id TEXT NOT NULL,
					data TEXT NOT NULL,
					created_at TEXT NOT NULL DEFAULT (datetime('now'))
				)`,
				`CREATE INDEX IF NOT EXISTS updates_room_seq ON updates (room_id, seq)`
			],
			'write'
		)
		// link somente leitura: coluna acrescentada depois (ignora o erro se já existir)
		.then(() => turso().execute('ALTER TABLE rooms ADD COLUMN view_id TEXT').catch(() => undefined))
		.then(() => turso().execute('CREATE UNIQUE INDEX IF NOT EXISTS rooms_view_id ON rooms (view_id)'))
		.then(() => undefined)
		.catch((e) => {
			ready = undefined
			throw e
		})
	return ready.then(turso)
}

/** Acima disso o log da sala é compactado num snapshot único. */
const COMPACT_AT = 100

export const MAX_UPDATE_B64 = 700_000

export async function createRoom(id: string, snapshotB64: string): Promise<void> {
	await (await db()).execute({ sql: 'INSERT INTO rooms (id, snapshot) VALUES (?, ?)', args: [id, snapshotB64] })
}

/** Id do link somente leitura da sala (criado na primeira vez). Só quem tem o id de edição chega aqui. */
export async function viewIdFor(roomId: string): Promise<string | null> {
	const c = await db()
	const rs = await c.execute({ sql: 'SELECT view_id FROM rooms WHERE id = ?', args: [roomId] })
	if (!rs.rows.length) return null
	if (rs.rows[0].view_id) return String(rs.rows[0].view_id)
	const b = crypto.getRandomValues(new Uint8Array(18))
	const view = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_')
	// `view_id IS NULL`: se duas abas pedirem ao mesmo tempo, vale a primeira
	await c.execute({ sql: 'UPDATE rooms SET view_id = ? WHERE id = ? AND view_id IS NULL', args: [view, roomId] })
	const again = await c.execute({ sql: 'SELECT view_id FROM rooms WHERE id = ?', args: [roomId] })
	return String(again.rows[0].view_id)
}

/** Sala a que um id de link somente leitura dá acesso (só para ler). */
export async function roomByView(viewId: string): Promise<string | null> {
	const rs = await (await db()).execute({ sql: 'SELECT id FROM rooms WHERE view_id = ?', args: [viewId] })
	return rs.rows.length ? String(rs.rows[0].id) : null
}

export async function roomExists(id: string): Promise<boolean> {
	const rs = await (await db()).execute({ sql: 'SELECT 1 FROM rooms WHERE id = ?', args: [id] })
	return rs.rows.length > 0
}

/** Insere um update; devolve o seq dele. Compacta o log quando fica grande (falha de compactação é ignorada). */
export async function appendUpdate(roomId: string, dataB64: string): Promise<number> {
	const c = await db()
	const rs = await c.execute({ sql: 'INSERT INTO updates (room_id, data) VALUES (?, ?)', args: [roomId, dataB64] })
	const seq = Number(rs.lastInsertRowid)
	try {
		const n = await c.execute({ sql: 'SELECT COUNT(*) AS n FROM updates WHERE room_id = ?', args: [roomId] })
		if (Number(n.rows[0].n) >= COMPACT_AT) await compact(roomId)
	} catch {
		/* tenta de novo no próximo update */
	}
	return seq
}

/** Junta snapshot + updates num snapshot novo. Numa transação, para duas compactações não se atropelarem. */
async function compact(roomId: string): Promise<void> {
	const tx = await (await db()).transaction('write')
	try {
		const room = await tx.execute({ sql: 'SELECT snapshot FROM rooms WHERE id = ?', args: [roomId] })
		if (!room.rows.length) return await tx.rollback()
		const ups = await tx.execute({ sql: 'SELECT seq, data FROM updates WHERE room_id = ? ORDER BY seq', args: [roomId] })
		if (!ups.rows.length) return await tx.rollback()
		const maxSeq = Number(ups.rows[ups.rows.length - 1].seq)
		const merged = Y.mergeUpdates([String(room.rows[0].snapshot), ...ups.rows.map((r) => String(r.data))].map(fromB64))
		await tx.execute({ sql: 'UPDATE rooms SET snapshot = ?, snapshot_seq = ? WHERE id = ?', args: [toB64(merged), maxSeq, roomId] })
		await tx.execute({ sql: 'DELETE FROM updates WHERE room_id = ? AND seq <= ?', args: [roomId, maxSeq] })
		await tx.commit()
	} catch (e) {
		await tx.rollback().catch(() => {})
		throw e
	} finally {
		tx.close()
	}
}

export interface Pull {
	snapshot?: string
	updates: string[]
	seq: number
}

/** Tudo que o cliente ainda não viu. `after < 0` = cliente novo (recebe o snapshot). */
export async function pull(roomId: string, after: number): Promise<Pull | null> {
	const c = await db()
	const room = await c.execute({ sql: 'SELECT snapshot, snapshot_seq FROM rooms WHERE id = ?', args: [roomId] })
	if (!room.rows.length) return null
	const snapSeq = Number(room.rows[0].snapshot_seq)
	const ups = await c.execute({
		sql: 'SELECT seq, data FROM updates WHERE room_id = ? AND seq > ? ORDER BY seq',
		args: [roomId, Math.max(after, snapSeq)]
	})
	const needSnapshot = after < 0 || after < snapSeq
	return {
		...(needSnapshot && { snapshot: String(room.rows[0].snapshot) }),
		updates: ups.rows.map((r) => String(r.data)),
		seq: ups.rows.length ? Number(ups.rows[ups.rows.length - 1].seq) : Math.max(after, snapSeq)
	}
}
