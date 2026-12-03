// Feedback ao usuário no lugar de alert/confirm/prompt nativos: toasts (com ação opcional, ex.
// "Desfazer") e diálogos de confirmação/entrada de texto baseados em Promise. Renderizados por
// components/Feedback.svelte, montado uma vez no layout raiz.

export interface Toast {
	id: number
	message: string
	kind: 'info' | 'error'
	action?: { label: string; run: () => void }
}

export const toasts = $state<Toast[]>([])
let nextId = 0

export function dismissToast(id: number) {
	const i = toasts.findIndex((t) => t.id === id)
	if (i >= 0) toasts.splice(i, 1)
}

export function toast(message: string, opts: { kind?: Toast['kind']; action?: Toast['action']; duration?: number } = {}) {
	const id = ++nextId
	toasts.push({ id, message, kind: opts.kind ?? 'info', action: opts.action })
	// toasts com ação ficam mais tempo, para dar chance de desfazer
	setTimeout(() => dismissToast(id), opts.duration ?? (opts.action ? 7000 : 3500))
	return id
}

export type DialogRequest =
	| { type: 'confirm'; title: string; message: string; confirmLabel: string; danger: boolean; resolve: (ok: boolean) => void }
	| { type: 'prompt'; title: string; label: string; value: string; maxlength?: number; multiline: boolean; resolve: (v: string | null) => void }

export const dialog = $state<{ current: DialogRequest | null }>({ current: null })

export function confirmDialog(o: { title?: string; message: string; confirmLabel?: string; danger?: boolean }): Promise<boolean> {
	return new Promise((resolve) => {
		dialog.current?.type === 'confirm' ? dialog.current.resolve(false) : dialog.current?.resolve(null as never)
		dialog.current = {
			type: 'confirm',
			title: o.title ?? 'Confirmar',
			message: o.message,
			confirmLabel: o.confirmLabel ?? 'Confirmar',
			danger: o.danger ?? false,
			resolve
		}
	})
}

/** Pede um texto; devolve null se cancelado. */
export function promptDialog(o: { title: string; label?: string; value?: string; maxlength?: number; multiline?: boolean }): Promise<string | null> {
	return new Promise((resolve) => {
		dialog.current?.type === 'confirm' ? dialog.current.resolve(false) : dialog.current?.resolve(null as never)
		dialog.current = {
			type: 'prompt',
			title: o.title,
			label: o.label ?? '',
			value: o.value ?? '',
			maxlength: o.maxlength,
			multiline: o.multiline ?? false,
			resolve
		}
	})
}

/** Copia para a área de transferência; sem permissão, abre um diálogo para copiar à mão. */
export async function copyText(text: string, okMessage: string) {
	try {
		await navigator.clipboard.writeText(text)
		toast(okMessage)
	} catch {
		await promptDialog({ title: 'Copie manualmente', value: text })
	}
}
