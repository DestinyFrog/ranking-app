import { defineEnvVars } from '@sveltejs/kit/env'

const required = (name: string) => (value: string | undefined) => {
	if (!value) throw new Error(`${name} não configurada (veja .env.example)`)
	return value
}

export const variables = defineEnvVars({
	TURSO_DATABASE_URL: { schema: required('TURSO_DATABASE_URL'), description: 'URL libsql:// do banco Turso' },
	TURSO_AUTH_TOKEN: { schema: required('TURSO_AUTH_TOKEN'), description: 'Token de acesso do banco Turso' }
})
