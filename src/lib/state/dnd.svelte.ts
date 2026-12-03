// Estado do arrasto em andamento (só para feedback visual: destaque da linha de destino e da barra).
export const dnd = $state<{ active: boolean; row: string | null; overBar: boolean }>({ active: false, row: null, overBar: false })
