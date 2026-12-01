// Templates nativos: bibliotecas bundadas no código-fonte (somente leitura), no mesmo formato que o
// site exporta ("Exportar biblioteca": `{ version, kind: 'library', title, topics }`). Para adicionar
// uma nova, basta colocar um `<id>.library.json` em domain/templates/: o id é o nome do arquivo e
// precisa ser único. Os tópicos vêm sem id; ids são atribuídos na hora de materializar a Source (ver repo.ts).
import type { LibraryFile } from './transfer'

export interface NativeTemplate {
	id: string
	name: string
	topics: LibraryFile['topics']
}

const files = import.meta.glob<LibraryFile>('./templates/*.library.json', { eager: true, import: 'default' })

export const nativeTemplates: NativeTemplate[] = Object.entries(files)
	.filter(([, f]) => f?.kind === 'library' && f.title && Array.isArray(f.topics))
	.map(([path, f]) => ({ id: path.slice(path.lastIndexOf('/') + 1).replace(/\.library\.json$/, ''), name: f.title, topics: f.topics }))
	.sort((a, b) => a.name.localeCompare(b.name))

export const getNativeTemplate = (id: string): NativeTemplate | undefined =>
	nativeTemplates.find((t) => t.id === id)
