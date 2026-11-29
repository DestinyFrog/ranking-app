// Templates nativos: bibliotecas bundadas no código-fonte (somente leitura). Para adicionar uma
// nova, basta colocar um .json em domain/templates/ (id precisa ser único). Os tópicos vêm sem id;
// ids são atribuídos na hora de materializar a Source (ver repo.ts).

export interface NativeTemplate {
	id: string
	name: string
	description: string
	topics: { name: string; img: string }[]
}

const files = import.meta.glob<NativeTemplate>('./templates/*.json', { eager: true, import: 'default' })

export const nativeTemplates: NativeTemplate[] = Object.values(files)
	.filter((t) => t?.id && t.name && Array.isArray(t.topics))
	.sort((a, b) => a.name.localeCompare(b.name))

export const getNativeTemplate = (id: string): NativeTemplate | undefined =>
	nativeTemplates.find((t) => t.id === id)
