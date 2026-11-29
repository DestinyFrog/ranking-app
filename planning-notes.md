# Ranking App — notas de planejamento

> Documento para qualquer sessão de IA (ou humano) que continue este trabalho partindo do zero, sem contexto da conversa original. Tudo aqui é fruto de uma conversa de planejamento — **nenhum código novo foi escrito ainda**, só foi **analisado** o protótipo já existente no repositório. Não assuma que uma decisão "v1" já está implementada em algum lugar sem conferir o código primeiro. Datas/decisões registradas em 2026-11-28.

---

## 1. Visão geral do produto

Um app pra criar **rankings** de qualquer coisa (personagens, países, o que for). Três entidades centrais:

- **Topic**: um item que pode ser rankeado. Tem nome, imagem, e (desejado, ainda não implementado) tags de busca.
- **Source**: uma biblioteca de Topics. Pode ser:
  - **pública**: feita por alguém, visível e usável por qualquer pessoa; só o dono pode editar os Topics dela.
  - **privada/local**: só existe no navegador de quem criou (sem conta, salva local).
- **Ranking**: uma organização específica dos Topics de uma Source, segundo um dos tipos abaixo. Uma Source pode ter vários Rankings (inclusive vários do mesmo tipo).

Qualquer pessoa que acessar o site pode criar Sources e Rankings que ficam só no navegador dela (sem conta). Só com conta os dados vão pro servidor e podem virar Sources públicas.

### 1.1 Tipos de ranking (v1 = 5 tipos, todos decididos na conversa)

| # | Tipo | Descrição | Dado armazenado por topic |
|---|------|-----------|----------------------------|
| 1 | **Tierlist** | Linhas de nível nomeadas (padrão S/A/B/C/D, mas renomeáveis/com cor), tópicos distribuídos entre elas, com ordem dentro da linha. | `{ row: id-da-linha, rank: número-fracionário }` |
| 2 | **Quadrant** | **Um único plano 2D** (não um radar de 4 eixos independentes): eixo X vai de um parâmetro a seu oposto (ex. "Sério" ↔ "Engraçado"), eixo Y vai de outro par oposto (ex. "Seguro" ↔ "Ousado"). Cada topic é um ponto (x,y) dentro desse plano. Os 4 parâmetros ficam escritos nas 4 arestas do quadro. | `{ fx, fy }` fração (0–1) do quadro do plano |
| 3 | **Free** | Quadro livre: tópicos posicionados livremente + formas de apoio (círculos, linhas, texto, e **setas** que ainda faltam implementar) | `{ fx, fy }` fração do quadro + lista de formas independente dos tópicos |
| 4 | **Pairwise/Elo** | O app mostra dois tópicos por vez, o usuário escolhe o melhor, repete N vezes; um score tipo Elo/Bradley-Terry gera o ranking final. **Decisão importante**: é um ranking **pessoal** — cada usuário faz sua própria série de comparações e tem seu próprio ranking salvo (igual aos outros tipos). **Não** é um placar coletivo contínuo da Source (essa opção foi considerada e descartada). | score numérico + posição final |
| 5 | **Lista ordenada simples** | Drag-to-reorder, do topo ao fim, sem categorias. | posição inteira/fracionária na lista |

Além dos 5 tipos: **dashboards agregados** (média, mediana, ocorrências) fazem sentido pra **tierlist, quadrant e lista ordenada/Elo** (todos têm uma representação numérica comparável entre usuários diferentes). **Não fazem sentido pra free** — não tem estrutura fixa pra agregar entre usuários diferentes.

### 1.2 Decisão de modelo do quadrant (foi perguntado e confirmado)

A pergunta feita foi: "os 4 parâmetros/arestas formam um único plano 2D, ou cada topic recebe 4 notas independentes (radar de 4 eixos)?" — **resposta confirmada: plano 2D único** (2 pares de eixos opostos). Se uma sessão futura for implementar o quadrant, é isso que deve construir — não um radar chart.

---

## 2. Regras de negócio decididas (com o porquê)

- **Fork-on-write em qualquer mutação**: adicionar, editar OU remover um Topic numa Source pública que não é sua cria uma cópia privada na conta de quem editou. A formulação original do usuário só mencionava "adicionar elemento", mas na conversa concluímos que a regra deveria valer pra qualquer mutação — senão editar/remover um topic de uma Source alheia ficaria sem definição.
- **Versionamento por snapshot imutável** (decisão explícita, perguntada via múltipla escolha contra a alternativa "referência viva"): quando um Ranking é criado, ele tira uma cópia congelada dos Topics usados naquele momento. Se o dono da Source editar ou remover Topics depois, os Rankings antigos **não** mudam nem quebram — continuam com os dados de quando foram criados. Consequência prática pro dashboard agregado: ao agregar rankings "atuais" de uma Source pública, rankings antigos que referenciam topics já removidos da Source ficam de fora da agregação "ao vivo" (mas continuam existindo/visíveis individualmente).
- **Posições sempre em fração do quadro, nunca pixel bruto**: pra renderizar igual (preservar proporção) em qualquer tamanho/aspecto de tela. **O protótipo existente já implementa isso corretamente** — ver seção 4.
- **Realtime/colaboração ao vivo explicitamente adiada pra fase 2.** Perguntado e respondido: v1 é single-user. Então a escolha entre Yjs (proposta: backend convencional + Postgres como fonte da verdade, Yjs só sincroniza a sessão ao vivo) vs Gun.js (proposta: totalmente descentralizado, sem backend central) **não precisa ser decidida agora** — só vira relevante quando a fase 2 começar.
- **Anônimo = local, conta = servidor.** Sem conta, tudo fica no navegador (hoje: localStorage no protótipo; recomendação dada na conversa: migrar pra IndexedDB via Dexie.js quando houver reescrita, porque localStorage tem cota pequena e é síncrono/bloqueante). Com conta, os dados vão pro servidor. **Em aberto**: o fluxo de migração de dados locais pra uma conta recém-criada (merge? sobrescrita? o quê fazer em conflito?) nunca foi definido em detalhe.

---

## 3. Detalhes de frontend pedidos pelo usuário (requisitos, não necessariamente já implementados num projeto novo — mas boa parte já existe no protótipo, ver seção 4)

- **Drag-and-drop confiável**: pedido explícito pra usar técnicas que evitem os problemas comuns desse tipo de interação (conflito toque-vs-scroll, acessibilidade/alternativa por teclado, performance ao reordenar). O protótipo já resolve boa parte disso de um jeito specific — ver seção 4.3.
- **Sidebar de tópicos/rankings**: deve ficar à **esquerda** por padrão, mas **adaptável** pelo usuário (redimensionável e/ou configurável — a conversa não especificou se "adaptável" inclui mudar de lado, só redimensionar foi o que ficou mais claro pelo contexto).
- **Busca**: duas barras distintas — uma pra buscar **Sources** (na tela de biblioteca/catálogo), outra pra buscar **Topics dentro de um Ranking** (na sidebar, enquanto se está organizando).
- **Metadados de Source**:
  - título editável pelo autor
  - indicação visível de "criada a partir de outra Source" (origem do fork) — **hoje o protótipo NÃO guarda essa proveniência** (ver lacuna na seção 4.4)
  - tag indicando pública vs local
  - campo de texto livre pra tags, usado **só pra busca** (não necessariamente exibido como metadado visível)
- **Metadados de Ranking**:
  - título
  - seletor de "modo de exibição" dos tópicos dentro do ranking. Modos pedidos: **só imagem**, **imagem + nome**, **esfera** (avatar circular). O usuário pediu pra eu sugerir mais opções se tivesse — **o protótipo já tem exatamente essas 3 opções mais uma quarta, "só nome"** (ver seção 4.4), que pode ser adotada como a 4ª opção oficial.
- **Metadados de Topic**:
  - nome, imagem, tags de busca
  - controles de posição da imagem: **zoom, deslocamento horizontal e deslocamento vertical** (enquadramento/crop) — **o protótipo já implementa isso com UI completa**, ver seção 4.4.
  - possibilidade de **copiar o link da imagem** — atenção: só faz sentido quando a imagem é uma URL externa de verdade; uma imagem colada (print de tela) vira dado binário embutido (`data:` URI) sem link real pra copiar. Isso precisa ser tratado na UI (ex.: esconder/desabilitar o botão "copiar link" quando a imagem não é uma URL).

---

## 4. Protótipo existente — análise completa

### 4.1 Onde está e o que é

Caminho: **`/home/calisto/cat/ranking-app`** (a pasta `plan/`, onde este arquivo vive, é uma subpasta dele, criada só pra estas notas de planejamento — não tem relação de código com o resto do projeto).

Stack real confirmada: **Vite + Svelte 5 (modo runes) + TypeScript**, **100% client-only**, sem SvelteKit (`svelte.config.js` só reexporta um `SvelteConfig` vazio; não há dependência `@sveltejs/kit`, só `@sveltejs/vite-plugin-svelte`), sem backend, sem contas. Persistência inteiramente via `localStorage` do navegador.

`package.json` tem uma dependência **`gun`** (`^0.2020.1241`) + `@types/gun`, mas **grep confirmado em todo `src/`: zero usos** — não está importada nem referenciada em lugar nenhum. É uma dependência instalada antecipando uma feature futura (provavelmente sync/multiplayer), nunca integrada.

Histórico de commits relevante (`git log --oneline`, do mais recente ao mais antigo): `rename local lib`, `share pure templates`, `export image`, `arcos hxh template`, `improve drag topic on mobile`, `improve topics`, `fix mobile scroll`, `top`, `improve add topic`, `mobile improvement`, `fix quadrant movement and free topic z-index`, `fix some things`, `persist data`, `presist data in local storage`, `create libraries`, `improve topic select`, `v2`, `fix drag and drop al <li> tag`, `fix css`, `config and lint`. Mostra um app já iterado várias vezes, com atenção real a mobile e persistência.

### 4.2 Mapa de arquivos (`src/`)

```
src/
  App.svelte                      — raiz: guarda `current: ITemplate | null`, alterna entre Library e Workspace
  app.css                         — CSS global, incl. regras touch-action/overscroll-behavior pra mobile
  main.ts                         — bootstrap Vite/Svelte padrão
  assets/
    types.d.ts                    — todas as interfaces/tipos globais (ver 4.4)
    templates/*.json              — 7 templates nativos (seed data, somente leitura): chainsaw-man-characters,
                                     countries-flags, gurren-lagann-characters, hxh-archs, hxh-characters,
                                     jigokuraku-characters, jjk_characters
  lib/
    store.svelte.ts   (272 linhas) — estado reativo global (Svelte 5 runes) + toda a lógica de domínio
    persist.ts        (109 linhas) — camada de persistência em localStorage, com migração de formato antigo
    templates.ts      (19 linhas)  — carrega os templates JSON via import.meta.glob
    transfer.ts       (40 linhas)  — import/export de arquivos JSON (ranking completo vs só biblioteca)
    share.ts          (13 linhas)  — gera/lê o link de um template via hash da URL (#t=<id>)
    exportImage.ts    (149 linhas) — exporta a tierlist como PNG
    Library.svelte    (331 linhas) — tela de catálogo: listar/buscar/criar/renomear/excluir/fork/import/export
    Workspace.svelte  (306 linhas) — layout principal de um ranking aberto: rail + aside + módulo ativo + autosave
    RankingAside.svelte (60 linhas) — painel esquerdo (sidebar) com a lista de tópicos + editor + add
    ModuleRail.svelte (103 linhas) — rail vertical de ícones pra trocar/adicionar módulos (tier/quadrant/free)
    UlTopic.svelte     (49 linhas) — lista de tópicos não posicionados (os que ainda estão "na barra")
    Topic.svelte      (302 linhas) — cartão de um tópico: TODO o drag-and-drop mora aqui (ver 4.3)
    TopicEditor.svelte (137 linhas) — modal de editar um tópico (nome, imagem, zoom/enquadramento, excluir)
    AddTopic.svelte   (165 linhas) — modal de criar um tópico novo (nome, imagem, zoom/enquadramento)
    DisplaySelect.svelte (34 linhas) — seletor do modo de exibição dos tópicos (both/name/image/sphere)
    SizeRange.svelte   (22 linhas) — slider que controla `--cell-size` (tamanho dos cartões de tópico)
    TierModule.svelte (149 linhas) — renderiza as linhas de tier, add/renomear/remover/reordenar linha
    QuadrantModule.svelte (66 linhas) — renderiza o plano 2D com os 4 rótulos de eixo editáveis
    FreeModule.svelte (247 linhas) — canvas livre: linha/círculo/texto, mover/redimensionar/cor/excluir
    Switch.svelte      (89 linhas) — componente de toggle genérico (não investigado a fundo)
```

### 4.3 Mecanismo de drag-and-drop (o core técnico do app)

Tudo implementado **à mão com Pointer Events nativos**, sem nenhuma biblioteca de DnD (confirmado via grep por `svelte-dnd-action`, `dnd-kit`, `sortablejs`, `interactjs`, `react-dnd`, `vuedraggable`, `draggable.js` — zero resultados). O mecanismo principal vive em `Topic.svelte`:

- **Por que Pointer Events e não HTML5 Drag**: comentário no próprio código — "o drag HTML5 não funciona em celular". Pointer Events unificam mouse/toque/caneta num só conjunto de handlers.
- **Diferenciar scroll de arrasto no toque**: dentro da sidebar (`#left-bar`), um toque só vira arrasto depois de **300ms de long-press** (`holdTimer`). Antes disso, o gesto rola a barra normalmente. Se o dedo se mover mais de 8px antes do timer disparar, cancela o drag e deixa rolar.
- **`touch-action` dinâmico**: `.topic` começa com `touch-action: pan-y` (permite rolagem vertical da barra); quando o tópico vira `.floating` (já posicionado fora da barra), muda pra `touch-action: none` (o drag assume 100% do controle do toque).
- **Feedback tátil**: `navigator.vibrate?.(15)` ao iniciar um arrasto.
- **Hit-test no drop**: usa `document.elementsFromPoint(x, y)` pra descobrir o que está embaixo do ponto onde o usuário soltou. Antes do hit-test, desativa `pointer-events` do próprio elemento arrastado (senão ele se encontraria a si mesmo na pilha). Decide entre 3 destinos: dentro de uma linha de tier (`[data-row-id]`), de volta pra barra (`#left-bar`, excluindo tópicos que já estão flutuando por cima dela), ou flutuando livre (grava `{fx, fy}` relativo ao quadro do módulo).
- **Reordenar sem custo O(n) — indexação fracionária**: cada tópico numa linha de tier tem um `rank: number` (float, não índice de array). Ao soltar entre dois tópicos existentes, o novo rank vira a média entre os ranks vizinhos (`(lo + hi) / 2`). Isso evita ter que reindexar todos os irmãos a cada reordenação.
- **Alternativa por teclado**: **só existe no nível das linhas de tier** (`TierModule.svelte`, botões ↑/↓ pra mover a linha inteira, com `aria-label`/`disabled` nos limites) — **não existe nenhuma forma de mover um tópico individual entre linhas/posições sem o gesto de arrastar.** Isso é uma lacuna de acessibilidade real se for levado a sério.
- **Z-index global**: `board.z` é um contador compartilhado por todos os módulos — garante que o último tópico manipulado sempre fique por cima, mesmo trocando de módulo.
- **CSS de suporte em `app.css`**: `html`/`body` com `overflow: hidden; overscroll-behavior: none;` e `body { position: fixed; inset: 0; touch-action: pan-x pan-y; }` pra travar o "elastic scroll" do iOS mesmo que algum elemento filho meça mais que o viewport num instante de drag. Em telas ≤760px, inputs/selects/textareas forçam `font-size: 16px` pra evitar o zoom automático do Safari ao focar um campo pequeno.
- **FreeModule tem seu próprio mini-mecanismo de drag** (`drag(ev, move)` em `FreeModule.svelte`) — mesmo padrão de Pointer Events, mas separado do de `Topic.svelte`, usado pra mover/redimensionar formas (linha, círculo, texto).
- **Nenhuma animação FLIP/transição** ao reordenar (confirmado: zero ocorrências de `flip`/`animate:`/`crossfade` no código) — a reordenação é instantânea via Svelte `{#each ... (id)}` keyed, sem suavização.

### 4.4 Modelo de dados atual (tipos e estado)

De `src/assets/types.d.ts`:

```ts
interface ITopic {
  name: string
  img: string
  id?: number
  zoom?: number   // 1 = sem zoom
  ox?: number     // enquadramento horizontal, 0–100%, padrão 50
  oy?: number     // enquadramento vertical, 0–100%, padrão 0 (topo)
}

type ModuleType = "tier" | "quadrant" | "free"

interface IModule {
  id: number
  type: ModuleType
  name: string
}

interface IPlacement {
  pos?: { z: number; fx?: number; fy?: number; x?: number; y?: number } // flutuando; fx/fy = fração do quadro
  place?: { row: number; rank: number }                                  // dentro de uma linha de tier
}

type TopicDisplay = "both" | "name" | "image" | "sphere"
```

**Nota importante sobre `TopicDisplay`**: já tem **4 opções**, não 3 — `both` (nome+imagem), `name` (só nome), `image` (só imagem), `sphere` (esfera/avatar circular). O pedido do usuário citou só 3 ("só imagem, imagem e nome, esfera"); `name` (só nome) é a 4ª que já existe e pode ser adotada como opção oficial também.

De `store.svelte.ts` (não está em `types.d.ts`, mas faz parte do modelo real):

```ts
interface ITierRow { id: number; label: string; color: string }

interface Line   { id: number; kind: 'line';   x1: number; y1: number; x2: number; y2: number; color: string }
interface Circle { id: number; kind: 'circle'; cx: number; cy: number; r: number; color: string }
interface Text    { id: number; kind: 'text';   x: number; y: number; text: string; size: number; color: string }
type Shape = Line | Circle | Text   // falta "arrow" aqui pro pedido original ser 100% atendido

interface ISnapshot {
  version: 1
  template: string          // id da "biblioteca" (ranking) — NÃO é proveniência de fork, é o próprio id
  title: string
  savedAt: string
  display: TopicDisplay
  size?: number
  active: number            // módulo visível no momento do save
  z: number
  topics: ITopic[]
  modules: IModule[]
  rows: Record<number, ITierRow[]>               // linhas de tier, por módulo
  layouts: Record<number, Record<number, IPlacement>>  // posição de cada topic, por módulo
  shapes?: Record<number, Shape[]>               // formas do módulo livre, por módulo
}
```

**Estado global reativo** (`store.svelte.ts`, Svelte 5 `$state`):

- `board` — o "board" atualmente aberto: `{ topics, z, active, display, size, modules }`. **É um único objeto module-level** — só um ranking fica aberto/em memória por vez (trocar de ranking = descarregar este e carregar outro via `loadTopics()`/`restore()`).
- `tierRows: Record<moduleId, ITierRow[]>`, `shapesByModule: Record<moduleId, Shape[]>`, `layouts: Record<moduleId, Record<topicId, IPlacement>>` — tudo indexado por módulo, fora de `board` mas sincronizado com ele.
- `ui = { pasteId: number | null }` — qual tópico está "armado" pra receber uma imagem colada (Ctrl+V).
- `edit = { id: number | null }` — qual tópico está com o modal de edição aberto.
- `frames = { n: number }` — contador incrementado por um `ResizeObserver` (ação `use:frame`), existe só pra forçar recomputar posições em `%` quando o quadro de um módulo muda de tamanho.

**Como as posições em fração funcionam**: `frameEl(moduleId)` procura no DOM por `[data-plane="<id>"]` (usado pelo `QuadrantModule`) ou, se não achar, `[data-frame="<id>"]` (usado genericamente pelos outros módulos). `Topic.svelte` lê `pos.fx`/`pos.fy`, multiplica pela `getBoundingClientRect()` desse elemento, e recalcula sempre que `frames.n` muda. Isso é exatamente a técnica de "posição como fração do container real, recalculada no resize" — **não precisa reinventar isso numa reescrita, só replicar o padrão**.

**Como `QuadrantModule.svelte` funciona**: os 4 rótulos de eixo (`top`, `bottom`, `left`, `right`, com defaults tipo "Característica A/B/C/D") são `$state` **local do componente**, ligados via `bind:value` a inputs de texto nas 4 bordas de um grid CSS. **Bug/lacuna confirmada**: esses rótulos **não fazem parte de `IModule` nem de `ISnapshot`** — são perdidos ao recarregar a página, trocar de módulo e voltar, ou exportar/importar o ranking. Se uma sessão futura for reaproveitar esse módulo, precisa promover esses 4 campos pra dentro do modelo persistido (ex.: adicionar `axisLabels?: {top,bottom,left,right}` em `IModule`).

### 4.5 Como funciona hoje o conceito de "biblioteca" (o embrião do Source/Ranking)

Não existe uma entidade `ISource` hoje. O que existe:

- Cada "biblioteca" (o termo usado no código) é identificada por um **id string**: ou o id de um template nativo (ex. `"hxh-characters"`), ou um id gerado (`newId()` em `persist.ts`: `` `r-${Date.now().toString(36)}${random}` ``) pra bibliotecas criadas/forkadas pelo usuário.
- **Templates nativos são sempre copiados, nunca referenciados ao vivo.** Abrir um template nativo (`App.svelte`) gera um novo id (`newId()`), copia os topics com `custom: true`, e só começa a autosalvar quando o estado realmente muda (comparação com uma `baseline` tirada no momento da abertura, em `Workspace.svelte`). Isso evita criar uma entrada salva vazia só por ter espiado o template.
- **Fork com seleção granular já existe** (`Library.svelte`, função `startFork`/`createFork`): o usuário escolhe quais tópicos específicos de uma biblioteca existente entram na nova cópia (com busca e seleção em lote: "selecionar todos/filtrados" / "limpar"). **Porém não há nenhum campo de proveniência salvo** — depois de criado, o fork não guarda de qual biblioteca/template ele veio. É puramente um fluxo de UI, sem rastro persistido.
- **Um "ranking" (entrada salva) hoje contém, no mesmo blob**: os topics **e** todos os seus módulos (tier/quadrant/free) **e** todas as posições. Ou seja, **Source e Ranking(s) estão fundidos numa única unidade de persistência** — diferente do modelo "Source separada, com N Rankings independentes" desenhado na conversa. `board.modules` já suporta múltiplas instâncias (inclusive mais de uma do mesmo tipo) dentro dessa mesma biblioteca, então o conceito de "vários Rankings a partir da mesma lista de Topics" já existe parcialmente — só não é compartilhável/reutilizável **entre bibliotecas diferentes**.
- **Badge "● Local" vs "◆ Nativo"** já existe visualmente na `Library.svelte` — é a distinção público/local pedida, só que "nativo" aqui significa "template bundado no código-fonte", não "publicado por outro usuário num servidor" (não existe esse conceito ainda, claro, porque não há backend).
- **Import/export de arquivo** já existe em 2 formatos, validados em `transfer.ts`:
  - `.tier.json` — ranking completo (`ISnapshot`: topics + módulos + posições)
  - `.library.json` — só os topics (`{ version: 1, kind: 'library', title, topics }`)

### 4.6 Persistência (localStorage)

Tudo em `persist.ts`, sem servidor, sem IndexedDB:

- Chave de conteúdo: `` `tier:save:${id}` `` → um `ISnapshot` serializado em JSON.
- Chave de índice: `tier:items` → array de `{ id, name }`, usado pra listar bibliotecas na `Library.svelte` sem carregar o conteúdo inteiro de cada uma.
- **Migração de formato já aconteceu uma vez**: a função `migrate()` roda automaticamente ao carregar o módulo e converte o esquema antigo (`tier:libraries` + salvamento por id de template nativo direto) pro esquema atual (`tier:items` + ids prefixados com `r-`). É o precedente/padrão a seguir se um dia for preciso migrar o schema de novo.
- **Autosave com debounce de 150ms** (`Workspace.svelte`, efeito reativo que serializa `snapshot()` inteiro a cada mudança), **mais flush forçado** em `pagehide` e quando `visibilitychange` detecta a aba ficando oculta — garante que fechar a aba no meio de um gesto não perde o estado.
- **Falhas de escrita são engolidas silenciosamente**: todo `localStorage.setItem` está em `try/catch` sem repassar o erro nem avisar o usuário. Se a cota estourar, o usuário simplesmente não percebe que parou de salvar.
- **Imagens coladas (print) são comprimidas no cliente antes de salvar**: função `shrink()` em `store.svelte.ts`, reduz pra no máximo 400px no maior lado e reencoda como JPEG qualidade 0.85, exatamente "porque o salvamento local tem cota" (comentário no código). Isso é uma consequência direta de depender só de localStorage — numa versão com backend/object storage isso provavelmente deixaria de ser necessário (ou mudaria de propósito, virando otimização de upload em vez de contorno de cota).
- Imagens por URL externa são guardadas como string crua (o link mesmo); imagens coladas viram `data:` URI — essa é a distinção relevante pro requisito de "copiar link de imagem" (só funciona pra URLs reais).

### 4.7 Editor de imagem (zoom/enquadramento) — já implementado por completo

Em `TopicEditor.svelte` e `AddTopic.svelte` (duplicado nos dois, poderia ser extraído num componente compartilhado numa refatoração futura):

- Slider de **zoom** (1× a 4×, passo 0.1).
- Sliders de **enquadramento horizontal e vertical** (`ox`/`oy`, 0–100%).
- **Arrastar a própria prévia da imagem** também reenquadra (pan direto na prévia), com a velocidade do arrasto **compensada pelo nível de zoom** (`k = 100 / max(zoom - 1, 0.25)`) — assim o ponto da imagem que está sob o dedo/cursor continua acompanhando o movimento corretamente mesmo em zooms altos.
- Botão "redefinir enquadramento" (volta zoom=1, ox=50, oy=0).
- O resultado é aplicado via `imgStyle()`: `object-position: {ox}% {oy}%; transform-origin: {ox}% {oy}%; transform: scale({zoom})`.

### 4.8 `FreeModule` — já é rico, não é um quadro em branco

Suporta hoje: **linha** (com alças nas duas pontas pra redimensionar/reformar), **círculo** (com alça de raio), **texto** (editável por um campo na toolbar, com alça de redimensionar fonte). Cada forma: pode mover (arrastar o corpo), mudar de cor (color picker na toolbar, aplica à forma selecionada ou define a cor padrão da próxima forma nova), e excluir (botão ou tecla Delete/Backspace, com Escape pra desselecionar). As formas sempre renderizam **atrás** dos tópicos (z-index controlado). **Falta apenas "seta"** do pedido original do usuário (ele pediu círculos, linhas, setas e textos).

---

## 5. Stack decidida (pra uma eventual reescrita/evolução com backend)

- **SvelteKit + TypeScript + Bun** — fullstack (frontend + API routes no mesmo projeto).
- **PostgreSQL + Drizzle ORM** — relacional pra Users/Sources/Topics/Rankings, com `JSONB` pro payload específico de cada tipo de ranking.
- **Auth.js** (ou Lucia, mencionado como alternativa) pra contas.
- Sugestões adicionais discutidas (não fechadas como obrigatórias, mas recomendadas): **Dexie.js (IndexedDB)** pra persistência local de usuários anônimos (melhor que localStorage: sem limite de cota tão apertado, não bloqueia a thread principal); **SVG** pro canvas do modo free (em vez de Canvas/WebGL) pela simplicidade de reatividade com Svelte; **Yjs** (não Gun.js) se/quando a colaboração em tempo real da fase 2 for implementada, mantendo Postgres como fonte da verdade.
- **Decisão explícita de estilo de código**: o usuário pediu pra **não forçar MVC** como rótulo arquitetural — priorizar **código legível e que minimize bugs** acima de qualquer padrão nomeado. Na prática isso foi traduzido como: rotas do SvelteKit (`+page.server.ts`/`+server.ts`) ficam **finas**, só orquestram; lógica de domínio (fork-on-write, snapshot, cálculo de Elo, agregação de dashboard) fica em funções separadas e testáveis; tipagem forte de ponta a ponta (Drizzle infere do schema + Zod valida nos limites de input externo); testes concentrados nos pontos de maior risco de bug (Elo, fork, agregação, conversão de coordenadas do canvas livre).

⚠️ **Importante pra qualquer sessão futura**: o protótipo existente (seção 4) é Vite+Svelte puro, **não SvelteKit**, sem backend. A pergunta "evoluir esse código existente in-place vs migrar pra SvelteKit do zero reaproveitando a lógica" foi levantada na conversa mas **explicitamente não respondida ainda** — o usuário pediu, por duas vezes, pra só registrar a análise por enquanto ("por enquanto só estou criando anotações"). **Não tome essa decisão sozinho(a); pergunte ao usuário antes de começar a escrever código de verdade.**

---

## 6. Lacunas / pontos de atenção (consolidado)

1. Rótulos dos eixos do quadrant não são persistidos (seção 4.4).
2. Falta forma "seta" no módulo livre (seção 4.8).
3. Largura da sidebar de tópicos está acoplada ao mesmo slider que controla o tamanho dos cartões (`--cell-size`, `SizeRange.svelte`) — não é um painel independentemente redimensionável.
4. Sem tags de busca em Topic — busca hoje é só por `name` normalizado (sem acento, minúsculo, substring).
5. "Copiar link de imagem" só é significativo pra imagens que são URL; imagens coladas viram `data:` URI sem link real — a UI precisa diferenciar os dois casos.
6. Source e Ranking ainda são uma coisa só (acoplados num único blob salvo) — ver seção 4.5.
7. Fork não guarda proveniência (de qual biblioteca/template ele veio) — nada impede implementar isso, só não existe hoje.
8. Falhas de escrita no localStorage são silenciosas, sem feedback ao usuário.
9. `gun` é dependência morta (zero uso no código) — decidir se remove ou mantém pra uso futuro real.
10. Sem alternativa de teclado pra mover um tópico individual entre posições (só linhas inteiras de tier têm botões ↑/↓) — lacuna de acessibilidade.
11. Nenhum conceito de conta/usuário/backend ainda — esperado nesta fase, só registrando.

---

## 7. Decisões/perguntas ainda em aberto

Para quem continuar este trabalho, estas perguntas **ainda não foram respondidas pelo usuário** e devem ser levantadas antes de agir sobre elas:

- **Reaproveitar o protótipo existente in-place vs migrar pra SvelteKit do zero?** (a mais importante e bloqueante — muda completamente o plano de trabalho)
- **Modelo de dados final pra separar Source de Ranking** — hoje estão fundidos no protótipo; o modelo "conversado" (Source com N Topics, N Rankings independentes referenciando a mesma Source) ainda precisa ser desenhado em schema de verdade (tabelas Postgres, por exemplo).
- **Fluxo de migração de dados locais (anônimo) pra uma conta recém-criada** — merge automático? perguntar ao usuário o que fazer em conflito? substituir?
- **Moderação de conteúdo em Sources públicas** — mencionado como preocupação futura, nunca aprofundado (quem modera, como denunciar, o que acontece com conteúdo denunciado).
- ~~Algoritmo de comparação do ranking Pairwise/Elo~~ — **decidido**: adaptativo tipo merge sort (ver seção 8, já não é mais uma sugestão e sim a abordagem escolhida).
- ~~"Adaptável" da sidebar~~ — **decidido**: a sidebar deve ser **redimensionável + ocultável + capaz de mudar de lado** (esquerda/direita), não só redimensionável.

---

## 8. Decisões de detalhe (confirmadas em 2026-11-28) e outras sugestões

- **Algoritmo do ranking Pairwise/Elo — DECIDIDO: adaptativo tipo merge sort.** Comparar todos os pares possíveis de uma Source com muitos topics é O(n²) — inviável em bibliotecas grandes (ex. 50 topics = 1225 comparações). A abordagem escolhida mostra só os pares que realmente ajudam a decidir a posição relativa (O(n log n) comparações, como um merge sort/insertion sort binário guiado pelas escolhas do usuário) em vez de Elo puro com pares aleatórios. Vantagem adicional: o próprio algoritmo de ordenação sabe quando parar (quando não precisa de mais pares pra terminar de ordenar), em vez de depender de um número fixo arbitrário de rodadas definido na UI. **Ainda em aberto**: o detalhe exato de implementação (qual algoritmo de sorting adaptativo usar, como tratar empates/"não sei dizer", como persistir o estado intermediário de uma comparação não terminada) não foi especificado — fica pra quando for implementar de fato.
- **Sidebar — DECIDIDO: redimensionável + ocultável + pode mudar de lado** (esquerda/direita), não só redimensionável. Isso muda o requisito original ("deve ficar à esquerda, mas adaptável") pra um painel com 3 graus de liberdade: largura, visibilidade, e lado. Implicação de implementação: a largura/lado/visibilidade são preferências de **UI**, não de conteúdo de um Ranking — não devem ir dentro do snapshot/schema de um Ranking, e sim numa preferência separada por usuário/sessão (ex. localStorage próprio ou campo de preferências de usuário no backend).
- **Campo de proveniência de fork**: ao desenhar o schema novo de Source, incluir desde já um campo tipo `forkedFrom: sourceId | null` — o protótipo mostrou que é fácil esquecer isso (o fork lá não guarda essa informação) e readicionar depois é mais caro que prever desde o início.
- **Separar o editor de zoom/enquadramento de imagem num componente único**: hoje `TopicEditor.svelte` e `AddTopic.svelte` duplicam a mesma lógica de pan/zoom da prévia. Se o protótipo for reaproveitado, extrair isso reduz duplicação e risco de bug (um corrigido, o outro não).
- **Adotar oficialmente as 4 opções de exibição já existentes** (`both`, `name`, `image`, `sphere`) em vez de só as 3 que foram pedidas — já estão implementadas e testadas no protótipo.
