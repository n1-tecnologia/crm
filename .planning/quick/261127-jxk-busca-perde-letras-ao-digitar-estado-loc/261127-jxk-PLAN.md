---
phase: quick-261127-jxk
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/src/app/(shell)/buscar/page.tsx
  - apps/web/src/app/(shell)/buscar/digitacao.test.tsx
  - apps/web/src/dados/tarefas/busca.ts
  - apps/web/src/dados/tarefas/busca.test.tsx
  - apps/web/CONTEXT.md
autonomous: true
requirements: [D-18-05, D-18-12]

estimate:
  tokens: 45000
  raw_tokens: 45000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "Quem digita na /buscar letra a letra (100 ms ou 300 ms entre as letras) termina com TODAS as letras no campo: nada que chega pela URL (o eco da própria escrita, atrasado ou mais antigo que o último) sobrescreve o que a pessoa digitou"
    - "Uma pausa de ATRASO_DA_BUSCA_MS (250 ms) depois da última tecla escreve a URL UMA vez (router.replace) e dispara UMA busca por grupo (um GET /tarefas, um GET /contatos de estado ativo, e assim por diante) para o termo do campo; antes da pausa nada é pedido nem escrito"
    - "Abrir /buscar?q= por link, recarregar ou voltar do navegador põe o termo da URL no campo e busca na hora; uma mudança de URL que não veio da digitação cancela a pausa pendente e não é reescrita pela tela"
    - "Os outros chamadores de useBuscaDeTarefas (seletores de Tarefa da IA, Dependências, próximas Reuniões) continuam com a pausa do próprio hook: semPausa é opcional e o padrão não muda"
    - "Só apps/web muda: nada em apps/api nem em packages/dominio"
  artifacts:
    - path: "apps/web/src/app/(shell)/buscar/page.tsx"
      provides: "campo com rascunho local, uma pausa só (a do campo), termo da busca em estado, URL escrita depois da pausa e lida ao abrir e quando muda por fora"
      contains: "semPausa: true"
    - path: "apps/web/src/dados/tarefas/busca.ts"
      provides: "opção semPausa em OpcoesDaBuscaDeTarefas (o termo já chega depois da pausa de quem chama)"
      contains: "semPausa"
    - path: "apps/web/src/app/(shell)/buscar/digitacao.test.tsx"
      provides: "o teste de digitação com relógio falso: 100 ms e 300 ms entre letras, eco atrasado e mais antigo, link e voltar"
      contains: "useFakeTimers"
    - path: "apps/web/src/dados/tarefas/busca.test.tsx"
      provides: "caso semPausa do hook e a página aberta por link pedindo sem pausa"
      contains: "semPausa"
  key_links:
    - from: "apps/web/src/app/(shell)/buscar/page.tsx"
      to: "apps/web/src/dados/tarefas/busca.ts"
      via: "useBuscaDeTarefas(termo, { ..., semPausa: true }) e o import de ATRASO_DA_BUSCA_MS (uma pausa só, a do campo)"
      pattern: "semPausa: true"
    - from: "apps/web/src/app/(shell)/buscar/page.tsx"
      to: "next/navigation"
      via: "router.replace dentro do temporizador da pausa; useSearchParams lido só ao abrir e quando a URL muda por fora"
      pattern: "router\\.replace"
---

<objective>
Corrigir o bug do relato do time (23/11, item 4): na `/buscar`, digitar "energia", mesmo a 0,3 s por letra, deixava o campo
com "era" e buscava isso. A causa está no estado atual de `apps/web/src/app/(shell)/buscar/page.tsx` (linhas 165 e 173-178, 291-292
na leitura feita no planejamento, HEAD `169975c`): o valor do `<input>` é o `q` de `useSearchParams()` e cada tecla chama
`router.replace`. O `router.replace` do Next 16.3.4 roda dentro de uma Transition (docs em
`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/use-router.md`, linha 45), então a URL nova chega DEPOIS da
tecla seguinte, o React devolve ao campo o valor velho da URL e a próxima letra é somada a ele: letras somem.

Correção: o campo vira um rascunho local que a URL nunca sobrescreve; a pausa de `ATRASO_DA_BUSCA_MS` (250 ms) depois da última
tecla atualiza a URL e o termo da busca de uma vez; a URL continua sendo a fonte ao abrir por link, recarregar e voltar do
navegador.

**Decisão de camada da pausa (pedida pelo orquestrador, Claude's Discretion):** o hook `useBuscaDeTarefas`
(`apps/web/src/dados/tarefas/busca.ts`) já tem pausa própria de 250 ms na CHAVE do SWR, mas as quatro consultas do CRM
(`useContatos`, `useEmpresas`, `useNegocios`, `useConversas`, via `useBuscaNoCrm`) não têm nenhuma (o 18-14-SUMMARY registra
"digitar ainda dispara uma requisição por tecla nesses quatro grupos"). Se a página pusesse a sua pausa e passasse o termo ao
hook, o grupo Tarefas esperaria 500 ms (pausa dobrada). Por isso, na `/buscar`, **a pausa mora no campo, uma só**: a página guarda
o `termo` que já esperou a pausa e o entrega a todos os grupos, e o hook ganha a opção `semPausa` (padrão desligado), que a
página liga. Os outros quatro chamadores do hook (Reuniões, Âncora do chat, ensaio do Agente, Dependências) não mudam. Efeito
colateral aceito e testado: a `/buscar` aberta por link pede Tarefas na hora (o termo da URL já é um termo pronto), como as
consultas do CRM já faziam.

Purpose: destravar o teste de digitação da medida do dono (D-18-12) e cumprir "com atraso curto ao digitar" de D-18-05 também
para os grupos do CRM (uma requisição por pausa, T-18-44).
Output: `page.tsx` com o campo local e a pausa única, a opção `semPausa` em `busca.ts`, o teste novo
`apps/web/src/app/(shell)/buscar/digitacao.test.tsx`, o ajuste de `busca.test.tsx` e uma linha no `apps/web/CONTEXT.md`.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@CONTEXT.md
@apps/web/CONTEXT.md
@apps/web/AGENTS.md
@apps/web/src/app/(shell)/buscar/page.tsx
@apps/web/src/dados/tarefas/busca.ts
@apps/web/src/dados/tarefas/busca.test.tsx
@.planning/phases/18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar/18-14-SUMMARY.md

Observado ao vivo no planejamento (2026-11-27, HEAD `169975c`, ramo `fase-18/lentidao-do-crm`, `apps/` e `packages/` limpos):
- Next `16.3.4`. `router.replace(href, { scroll })` navega dentro de uma Transition; uma navegação só de search params mantém o
  estado dos Client Components (`bfcacheId` não muda, `use-router.md` linhas 50 e 162).
- `eslint-plugin-react-hooks` 7.1.1, ligado por `eslint-config-next` com o `recommended`: `react-hooks/set-state-in-effect`,
  `react-hooks/refs`, `react-hooks/set-state-in-render` e `react-hooks/purity` são **error**; `exhaustive-deps` é warn. Uma sonda
  com o formato descrito na Task 1 (estado `texto`/`termo`/`urlVista`/`enviados`, ajuste guardado durante o render, temporizador
  num efeito com `[texto, termo, router]`, `params` lido por um ref atualizado em efeito) passou no eslint do projeto com 0 erros
  e 0 avisos (`npx eslint --stdin --stdin-filename "src/app/(shell)/buscar/sonda.tsx"`, rodado de `apps/web`).
- Linha de base verde: `npm --prefix apps/web run test -- src/dados/tarefas/busca.test.tsx src/features/shell/busca-e-lixeira-do-crm.test.tsx src/features/shell/visibilidade-na-tela.test.tsx`
  (3 arquivos, 35 testes, ~4 s); `npm --prefix apps/web run typecheck` limpo (~2 s); `npm --prefix apps/web run lint` com 0 erros
  e 2 avisos que já existiam (~20 s).
- O store tem um `setInterval` de `INTERVALO_DA_REVISAO_MS = 5_000` (`apps/web/src/dados/store.ts:1347,1359`): com relógio falso,
  cada caso do teste novo deve ficar abaixo de 5 s simulados (ou confirmar que `verificarRevisao` não faz nada com o transporte
  do teste).
- `apps/web/vitest.config.mts` inclui `src/**/*.test.tsx`; teste de página colocado na pasta da rota tem precedente
  (`apps/web/src/app/(shell)/notificacoes/notificacoes.test.tsx`). Arquivo `.tsx` que precisa de DOM começa com
  `// @vitest-environment jsdom`.

Interfaces que o executor usa (de `apps/web/src/dados/tarefas/busca.ts`, sem reler):
- `export const ATRASO_DA_BUSCA_MS = 250;`
- `export interface OpcoesDaBuscaDeTarefas { incluirArquivadas?; responsavelId?; tipoId?; abertas?; limite?; pausado? }` (todos `readonly`)
- `export function useBuscaDeTarefas(termo: string, opcoes?: OpcoesDaBuscaDeTarefas): { data; isLoading; error }`
- Hoje: `const [esperado, setEsperado] = useState("")`, efeito com `setTimeout(() => setEsperado(q), ATRASO_DA_BUSCA_MS)` e
  `const pronto = q === "" || q === esperado`.
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: Traçador — digitar com pausas curtas deixa o campo inteiro e faz UMA escrita de URL e UMA busca por grupo</name>
  <files>apps/web/src/app/(shell)/buscar/digitacao.test.tsx, apps/web/src/app/(shell)/buscar/page.tsx, apps/web/src/dados/tarefas/busca.ts</files>
  <precondition>`git rev-parse --abbrev-ref HEAD` imprime `fase-18/lentidao-do-crm` (não criar ramo nem worktree; a publicação da Fase 18 é uma só, no fim)</precondition>
  <behavior>
    - Caso (a): com `?q=` vazio, digitar "energia solar" (13 caracteres) letra a letra com 100 ms entre as letras, cada letra somada ao valor QUE O CAMPO MOSTRA naquele momento, termina com o campo exatamente "energia solar".
    - Durante a digitação e até 249 ms depois da última letra: nenhum `router.replace` e nenhum `fetch` a `/tarefas`, `/contatos`, `/empresas`, `/negocios` ou `/conversas`.
    - Aos 250 ms depois da última letra (e drenando as promessas): `router.replace` chamado UMA vez, com caminho `/buscar` e `q` = "energia solar" (ler por `new URL(caminho, "http://x").searchParams.get("q")`, porque o espaço vira `+`) e `{ scroll: false }`; exatamente um `/tarefas` com `q=energia solar`; exatamente um `/contatos` com `estado=ativo` e `q=energia solar`; nenhum pedido com qualquer prefixo do termo.
    - Contra o código de hoje o caso falha (o campo fica com uma letra só, e `router.replace` é chamado a cada tecla): rodar e ver falhar antes de mexer na página.
  </behavior>
  <action>
    RED. Criar `apps/web/src/app/(shell)/buscar/digitacao.test.tsx` no molde do bloco "a página Buscar (D-18-05, D-18-10)" de
    `apps/web/src/dados/tarefas/busca.test.tsx`: primeira linha `// @vitest-environment jsdom`; `vi.hoisted` com `obterSessao`, um
    `parametros` mutável (`{ atual: new URLSearchParams() }`) e um roteador ESTÁVEL criado uma vez (`{ replace: vi.fn(), push: vi.fn() }`);
    mock de `@/autenticacao/cliente-navegador` igual ao vizinho; mock de `next/navigation` com `usePathname: () => "/buscar"`,
    `useRouter: () => roteador` (o MESMO objeto em todo render: o efeito da pausa depende de `router`, e um objeto novo por render
    reiniciaria o temporizador) e `useSearchParams: () => parametros.atual`. O `replace` NÃO mexe em `parametros`: o eco da URL é
    entregue pelo próprio teste (Task 2), como no navegador, em que ele chega depois. `fetch` com `vi.stubGlobal`, roteado: `/tarefas`
    devolve `{ ok: true, revisao: 1, itens: [], total: 0 }`, o resto `{ ok: true, itens: [], total: 0 }`. Montar `BuscarPage` dentro de
    `SWRConfig` (`provider: () => new Map()`, `dedupingInterval: 0`) e `StoreProvider` com `buildSeed()`, `sessao={{ memberId: "mem_thiago" }}`
    e um `Transporte` cujos `gravar`/`hidratar` falham, como o vizinho; guardar o `rerender` do `render` para a Task 2. `vi.useFakeTimers()`
    antes de montar e `vi.useRealTimers()` no `afterEach`, junto de `cleanup()` e `vi.unstubAllGlobals()`. Helpers: `correr(ms)` igual ao
    vizinho (`act` + `vi.advanceTimersByTimeAsync`); `digitar(campo, texto, intervaloMs)` que, para cada caractere, faz
    `fireEvent.change(campo, { target: { value: campo.value + caractere } })` dentro de `act` e depois `correr(intervaloMs)`; o campo
    se acha por `screen.getByPlaceholderText("Nome, identificador legível, conteúdo")`. Somar ao valor que o campo MOSTRA é o que faz
    o teste reproduzir o bug. Escrever o caso (a) do `<behavior>`, rodar e confirmar que falha (anotar a falha no SUMMARY).

    GREEN em `apps/web/src/dados/tarefas/busca.ts`: acrescentar `semPausa?: boolean` a `OpcoesDaBuscaDeTarefas`, documentado como "o
    termo já chega depois da pausa de quem chama (a `/buscar`, cuja pausa é do campo): o hook não espera de novo". Com ele ligado,
    `pronto` é verdadeiro sem esperar (`q === "" || opcoes.semPausa === true || q === esperado`) e o efeito do temporizador sai cedo
    (acrescentar `opcoes.semPausa` às dependências). Nada mais muda no hook: sem a opção, o comportamento é o de hoje para os outros
    quatro chamadores.

    GREEN em `apps/web/src/app/(shell)/buscar/page.tsx` (pausa no campo, decisão do `<objective>`; D-18-05, D-18-12):
    - Importar `ATRASO_DA_BUSCA_MS` de `@/dados/tarefas/busca` (a mesma constante, para não haver dois números).
    - `query` continua sendo `params.get("q") ?? ""`. Quatro estados nascem dele: `texto` (o rascunho que o campo mostra), `termo` (o
      que já esperou a pausa e é o termo da busca), `urlVista` (o último `q` que a tela viu) e `enviados` (lista `readonly string[]`,
      começa vazia, com os valores escritos na URL cujo eco ainda não chegou). Tudo em ESTADO, não em ref: a regra `react-hooks/refs`
      (error) proíbe ler ref durante o render e `react-hooks/set-state-in-effect` (error) proíbe `setState` síncrono em efeito.
    - Durante o render, o ajuste guardado do React ("guardar informação de renders anteriores"): se `query !== urlVista`, fazer
      `setUrlVista(query)` e decidir. Se `query` é o ÚLTIMO de `enviados`, é o eco da última escrita: esvaziar `enviados`. Se está em
      `enviados` mas não é o último, é o eco atrasado de uma escrita mais antiga: tirar de `enviados` esse valor e tudo antes dele
      (`slice(indice + 1)`) e NÃO tocar em `texto` nem em `termo`. Se não está em `enviados`, a URL mudou por fora (link, recarga, voltar,
      a pílula da barra global): `setEnviados([])`, `setTexto(query)` e `setTermo(query)`, o que também busca na hora (sem pausa: não há
      tecla a esperar).
    - Um ref `paramsAtuais` (`useRef(params)`) atualizado num efeito com `[params]`, para o temporizador montar a URL com os parâmetros de
      AGORA sem pôr `params` nem `query` nas dependências (o eco chegando no meio da pausa não pode reiniciá-la).
    - A pausa: um efeito com dependências `[texto, termo, router]` que sai cedo se `texto === termo` e, senão, agenda
      `setTimeout(..., ATRASO_DA_BUSCA_MS)` com retorno que limpa o temporizador. Quando dispara: `setTermo(texto)`, acrescentar `texto` a
      `enviados` (forma funcional do setter) e `router.replace` com o caminho montado como hoje (cópia de `paramsAtuais.current`, `q`
      posto se `texto` não for vazio e apagado se for, `/buscar?…` ou `/buscar`, `{ scroll: false }`). Escrever SEMPRE que disparar, mesmo
      que a URL visível pareça já ter o valor: com um eco atrasado na tela, a URL ainda vai andar para a escrita anterior. Uma mudança
      por fora iguala `texto` e `termo`, então a limpeza do efeito cancela a pausa pendente sozinha.
    - O `<input>` do termo passa a ter como valor o rascunho `texto` e o `onChange` só faz `setTexto(event.target.value)`. A função que
      escrevia a URL a cada tecla sai.
    - Tudo o que busca ou mostra o termo usa `termo`, não `query`: `const term = termo.trim().toLowerCase()`, `useBuscaNoCrm(termo, ready,
      includeInactive)`, `useBuscaDeTarefas(termo, { incluirArquivadas: includeInactive, limite: POR_GRUPO, pausado: !ready, semPausa: true })`
      e o título do `EmptyState` de "Nada encontrado para". O efeito do foco continua em `query` (chegar sem termo põe o foco no campo).
    Rodar o caso (a) até passar e rodar os três arquivos vizinhos (o caso da página aberta por link em `busca.test.tsx` deve quebrar no
    `toHaveLength(0)` logo depois de montar: é a mudança de comportamento esperada e a Task 2 o ajusta; nenhum outro caso pode quebrar).
    Commitar só por caminho explícito: `git add "apps/web/src/app/(shell)/buscar/page.tsx" "apps/web/src/app/(shell)/buscar/digitacao.test.tsx" apps/web/src/dados/tarefas/busca.ts`
    e `git commit` (mensagem `fix(261127-jxk): o campo da Busca guarda o que a pessoa digita e busca uma vez por pausa`, com a atribuição
    da sessão). Nunca `git add -A` nem `git add .`: a árvore tem arquivos de outras fases que não entram.
  </action>
  <verify>
    <automated>npm --prefix apps/web run test -- buscar/digitacao</automated>
  </verify>
  <done>O caso (a) passa: campo "energia solar", nenhum pedido nem escrita antes de 250 ms, depois UM `router.replace` com `q=energia solar`, UM `/tarefas` e UM `/contatos` ativo com esse `q`, e nenhum pedido de prefixo. A falha do caso contra o código antigo está anotada. Commit feito só com os três caminhos.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Expansão — o ritmo do relato (300 ms), o eco atrasado e mais antigo, link e voltar, e semPausa no hook</name>
  <files>apps/web/src/app/(shell)/buscar/digitacao.test.tsx, apps/web/src/dados/tarefas/busca.test.tsx, apps/web/src/app/(shell)/buscar/page.tsx</files>
  <behavior>
    - (relato) Digitar "eletricidade" (12 letras) a 300 ms por letra, mais que a pausa: o campo termina "eletricidade"; cada pausa escreve a URL uma vez (12 `router.replace`, um por prefixo, do "e" ao termo inteiro) e cada prefixo de 2 letras ou mais é pedido a `/tarefas` UMA vez (11 pedidos, em ordem, sem repetição; o "e" sozinho não pede nada). Manter o relógio simulado do caso abaixo de 5 s.
    - (b) No meio da digitação do caso acima, entregar ecos ATRASADOS e mais antigos que a última escrita (por exemplo, depois de o campo mostrar "eletr", pôr `parametros.atual` com `q=ele` e rerenderizar; mais adiante, `q=eletri` com o campo já em "eletrici"): o campo nunca volta ao valor do eco, a digitação seguinte continua somando ao que a pessoa digitou, e o eco não gera pedido novo (a contagem por `q` continua 1). Rerenderizar com a MESMA URL (um render qualquer) também não muda nada.
    - (c) Com a digitação assentada e o eco final entregue, a URL que muda por fora (`parametros.atual` com `q=contrato`, valor nunca escrito pela tela, e rerender, como um link ou o voltar do navegador) põe "contrato" no campo, pede `/tarefas?q=contrato` sem esperar a pausa (só drenando promessas) e não chama `router.replace` com ele.
    - (c') Pausa pendente cancelada: digitar mais uma letra e, antes de 250 ms, mudar a URL por fora para `q=boleto`; o campo mostra "boleto", e depois de 300 ms nenhum `router.replace` nem `/tarefas` saiu com o texto digitado e cancelado.
    - (hook) Em `busca.test.tsx`, no bloco "useBuscaDeTarefas (D-18-05)": com `semPausa: true`, `montar("con", { semPausa: true })` pede `q=con` sem esperar 250 ms (só `correr(0)`), e trocar para "cont" pede de novo na hora: um pedido por termo.
    - (página por link) O caso "o grupo Tarefas mostra os itens da rota com o total, e nenhum pedido sai antes da pausa" muda de nome para dizer que a Busca aberta por link pede sem esperar a pausa (a pausa é do campo): sai só a asserção de zero pedidos logo depois de montar; o `waitFor` e o `toHaveLength(1)` ficam.
  </behavior>
  <action>
    Acrescentar a `apps/web/src/app/(shell)/buscar/digitacao.test.tsx` os casos (relato), (b), (c) e (c') do `<behavior>`, usando os
    helpers da Task 1 e um helper novo `ecoDaUrl(q)` que troca `parametros.atual` por `new URLSearchParams({ q })` (ou vazio para "") e
    chama o `rerender` com a mesma árvore dentro de `act`. Contar os pedidos por `q` lendo as URLs de `fetch` (como `chamadasDeTarefas`
    do vizinho) e os `router.replace` pelas chamadas do mock estável, zerando os mocks entre casos. O caso (relato) reproduz o ritmo do
    relato do time (0,3 s por letra); o (b) é o que prova que a releitura da URL não sobrescreve o campo, inclusive o eco de uma escrita
    mais antiga que a última (o cenário de servidor lento em que o bug real aparecia).

    Em `apps/web/src/dados/tarefas/busca.test.tsx`: acrescentar o caso (hook) de `semPausa` no bloco do hook e ajustar o caso da página
    aberta por link conforme o `<behavior>` (o nome passa a dizer que a página pede sem pausa ao abrir por link; tirar só a linha que
    exige zero pedidos logo depois de `montarPagina()`). Atualizar o comentário do topo do arquivo numa frase: na página, a pausa é do
    campo e o hook vai com `semPausa`.

    Se algum caso expuser um defeito na página (por exemplo, o eco atrasado reiniciando a pausa ou a mudança por fora sendo reescrita),
    corrigir em `apps/web/src/app/(shell)/buscar/page.tsx` mantendo o desenho da Task 1 e as regras de lint dela (nada de `setState`
    síncrono em efeito, nada de ler ref no render). Não tocar nos outros chamadores do hook nem em `apps/api` ou `packages/dominio`.
    Não rodar testes da api; nunca ler nem imprimir `apps/api/.env`.

    Commitar só por caminho explícito: `git add "apps/web/src/app/(shell)/buscar/digitacao.test.tsx" apps/web/src/dados/tarefas/busca.test.tsx`
    (mais `"apps/web/src/app/(shell)/buscar/page.tsx"` se ele mudou nesta task) e `git commit` (mensagem
    `test(261127-jxk): eco atrasado da URL, link e voltar na Busca, e semPausa no hook`, com a atribuição da sessão).
  </action>
  <verify>
    <automated>npm --prefix apps/web run test -- buscar/digitacao src/dados/tarefas/busca.test.tsx src/features/shell/busca-e-lixeira-do-crm.test.tsx src/features/shell/visibilidade-na-tela.test.tsx</automated>
  </verify>
  <done>Os quatro arquivos passam: o novo com (a), (relato), (b), (c) e (c'); `busca.test.tsx` com o caso `semPausa` e o caso da página por link ajustado; `busca-e-lixeira-do-crm.test.tsx` e `visibilidade-na-tela.test.tsx` sem mudança e verdes. Commit feito só com os caminhos listados.</done>
</task>

<task type="auto">
  <name>Task 3: Documentação da pausa no campo e o gate da web</name>
  <files>apps/web/src/app/(shell)/buscar/page.tsx, apps/web/src/dados/tarefas/busca.ts, apps/web/CONTEXT.md</files>
  <action>
    Comentários e CONTEXT (pt-BR, no tom dos vizinhos):
    - `apps/web/src/app/(shell)/buscar/page.tsx`, comentário do topo: na frase da Fase 18 sobre Tarefas, dizer que a pausa de
      `ATRASO_DA_BUSCA_MS` depois da última tecla é do CAMPO (uma só para todos os grupos, inclusive Contatos, Empresas, Negócios e
      Conversas, que antes pediam a cada tecla) e que o hook vai com `semPausa`. Trocar o parágrafo que hoje diz que o campo ainda troca
      a rota a cada tecla e que a correção é à parte por um que descreva o campo novo: o rascunho é local e a URL nunca o sobrescreve; a
      URL (`?q=`) é escrita depois da pausa e lida ao abrir, recarregar e quando muda por fora (link, voltar); o eco da própria escrita,
      mesmo atrasado ou de uma escrita mais antiga, é reconhecido por `enviados` e não toca no campo; aberta por link, a Busca pede na
      hora. Citar o relato (23/11, item 4) e D-18-12 (o teste de digitação do dono).
    - `apps/web/src/dados/tarefas/busca.ts`, comentário do topo: acrescentar à lista que, com `semPausa`, o termo vira pedido na hora
      porque quem chama já esperou (a `/buscar`), e que o padrão continua com a pausa.
    - `apps/web/CONTEXT.md`, parágrafo "Procurar Tarefa é no servidor (Fase 18, 18-14)" (linhas 298-305 na leitura do planejamento):
      uma frase dizendo que na `/buscar` a pausa é do campo (rascunho local, URL escrita depois da pausa, todos os grupos com uma
      requisição por pausa) e o hook vai com `semPausa`, e que o teste é `src/app/(shell)/buscar/digitacao.test.tsx`.

    Gate da web, da raiz: `npm --prefix apps/web run typecheck`, `npm --prefix apps/web run lint` (0 erros; os 2 avisos de antes podem
    continuar, nenhum aviso novo nos arquivos desta tarefa) e os testes dos três diretórios vizinhos. Não rodar `npm run check` da raiz
    nem testes da api (só web; a api precisa de banco).

    Conferências de escopo (rodar e anotar no SUMMARY): `git diff --name-only 169975c -- apps/api packages/dominio` vazio;
    `git diff --name-only 169975c` lista só os cinco caminhos de `files_modified`.

    Commitar só por caminho explícito: `git add "apps/web/src/app/(shell)/buscar/page.tsx" apps/web/src/dados/tarefas/busca.ts apps/web/CONTEXT.md`
    e `git commit` (mensagem `docs(261127-jxk): a pausa da Busca é do campo`, com a atribuição da sessão). Os arquivos de outras fases
    que estão modificados ou não rastreados na árvore (`.planning/config.json`, `.planning/milestone.lock`, `.planning/state.json`,
    `docs/09-planejamento/*`, `att_o-que-falta-*.html`, os `.gitkeep` de outras fases, `.planning/phases/13-*`,
    `.planning/phases/16-*/chat-utils.ts`, `10-PROVAS.md`) não entram em nenhum commit.
  </action>
  <verify>
    <automated>npm --prefix apps/web run typecheck && npm --prefix apps/web run lint && npm --prefix apps/web run test -- buscar/ src/dados/tarefas/ src/features/shell/ && test "$(grep -c 'value={texto}' 'apps/web/src/app/(shell)/buscar/page.tsx')" = 1 && test "$(grep -c 'value={query}' 'apps/web/src/app/(shell)/buscar/page.tsx')" = 0 && test "$(grep -c 'semPausa: true' 'apps/web/src/app/(shell)/buscar/page.tsx')" -ge 1 && test "$(grep -v '^ *\*' 'apps/web/src/app/(shell)/buscar/page.tsx' | grep -c 'ATRASO_DA_BUSCA_MS')" -ge 2 && test "$(grep -c 'pré-requisito do teste de digitação' 'apps/web/src/app/(shell)/buscar/page.tsx')" = 0 && test "$(grep -c 'semPausa' apps/web/src/dados/tarefas/busca.ts)" -ge 2 && test -z "$(git diff --name-only 169975c -- apps/api packages/dominio)"</automated>
    <human-check>Do dono, na medida de produção de D-18-12 (não é do executor): no Chrome, na `/buscar`, digitar "energia" a cerca de 0,3 s por letra; o campo fica com "energia" e o DevTools mostra um `GET /tarefas` (e um de cada grupo do CRM) por pausa.</human-check>
  </verify>
  <done>Typecheck limpo, lint sem erro e sem aviso novo, os testes de `buscar/`, `src/dados/tarefas/` e `src/features/shell/` verdes; o comentário de `page.tsx` já não diz que a correção do campo é à parte; `busca.ts` e `apps/web/CONTEXT.md` descrevem `semPausa` e a pausa no campo; nada em `apps/api` nem `packages/dominio` mudou; commit feito só com os três caminhos.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| link compartilhado → `/buscar?q=` | o `q` da URL é entrada não confiável: vai ao campo, às chaves do SWR e de volta à URL |
| navegador → api (`GET /tarefas`, `/contatos`, `/empresas`, `/negocios`, `/conversas`) | cada pausa vira pedidos autenticados; quem recorta o que o Membro vê é o servidor (T-18-45, T-15-36) |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-jxk-01 | Tampering | `router.replace` no temporizador de `page.tsx` | low | mitigate | o caminho é sempre `/buscar` fixo mais `URLSearchParams` (valor codificado), nunca o texto cru como URL, então um `q` como `javascript:` não vira navegação (aviso de `use-router.md`); o React escapa o valor do `<input>` |
| T-jxk-02 | Denial of Service | pedidos por tecla aos cinco grupos da Busca | medium | mitigate | uma pausa de `ATRASO_DA_BUSCA_MS` no campo e uma requisição por grupo por pausa (casos (a) e (relato) contam); os grupos do CRM, que pediam a cada tecla, ganham a mesma pausa (T-18-44) |
| T-jxk-03 | Information Disclosure | resultados da Busca | low | accept | nada muda no recorte: o servidor continua filtrando por Membro e Papel; a página não decide acesso (T-18-45) |
| T-jxk-SC | Tampering | npm/pip/cargo installs | high | accept | este plano não instala pacote nenhum; sem instalação não há o que auditar |
</threat_model>

<verification>
- `npm --prefix apps/web run test -- buscar/digitacao src/dados/tarefas/busca.test.tsx src/features/shell/busca-e-lixeira-do-crm.test.tsx src/features/shell/visibilidade-na-tela.test.tsx` verde.
- `npm --prefix apps/web run typecheck` e `npm --prefix apps/web run lint` sem erro.
- `git diff --name-only 169975c -- apps/api packages/dominio` vazio; `git log --stat 169975c..HEAD` só com os cinco caminhos de `files_modified`.
</verification>

<success_criteria>
- Digitar 8 letras ou mais com pausas curtas (100 ms) ou no ritmo do relato (300 ms) termina com todas as letras no campo, provado com relógio falso.
- Uma busca por grupo por pausa, e nenhuma antes dela; nenhum pedido de prefixo dentro de uma pausa.
- O eco da URL, atrasado ou mais antigo, nunca sobrescreve o campo; a URL que muda por fora (link, voltar) atualiza o campo e busca na hora.
- A pausa existe uma vez só na `/buscar` (no campo); os outros chamadores de `useBuscaDeTarefas` seguem com a pausa do hook.
- Só `apps/web`; ramo `fase-18/lentidao-do-crm`; commits só por caminho explícito.
</success_criteria>

<output>
Criar `.planning/quick/261127-jxk-busca-perde-letras-ao-digitar-estado-loc/261127-jxk-SUMMARY.md` ao terminar, com a falha do
caso (a) contra o código antigo, os números dos testes, as duas conferências de escopo e a nota de que o teste de digitação do dono
(D-18-12) deixa de depender desta correção.
</output>
