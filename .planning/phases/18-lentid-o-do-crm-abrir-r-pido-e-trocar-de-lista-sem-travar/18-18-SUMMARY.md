---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 18
subsystem: web
tags: [swr, telas-raras, usos, atividade, sucessao, auditoria, compartilhadas, vitest, jsdom]

requires:
  - phase: 18-10
    provides: "GET /tarefas/usos, GET /tarefas/sucessao e GET /tarefas/atividade (cursor composto at, id), calculados no servidor com as funções do domínio"
  - phase: 18-12
    provides: "a casca autenticada nasce fatiada: o store só traz a estrutura e as Listas abertas"
  - phase: 18-13
    provides: "contagens.ts, o molde do hook de fatia (tupla com a revisão, undefined até a resposta, modo inteiro pelo domínio)"
provides:
  - "dados/tarefas/consultas-raras.ts: useUsosDaConfiguracao, useAtividadeDeTarefas e useSucessaoNasTarefas"
  - "Tags, Campos, os editores de Conjunto de Status/Campo/Tipo e o Agente contam o uso pelo servidor, sem state.tasks"
  - "Auditoria e ficha do Membro com a Atividade de Tarefa paginada e a prévia de sucessão sob demanda"
  - "Compartilhadas comigo sem cópia da regra: reexporta tarefasCompartilhadasCom do domínio"
affects: [18-19, 18-20]

actuals:
  tokens: 15850
  tasks: 3
  commits: 7

tech-stack:
  added: []
  patterns:
    - "gesto que depende do número do servidor fica desligado com \"Conferindo o uso…\" até a resposta; a coluna mostra esqueleto, nunca um 0"
    - "resposta guardada com o pedido que a originou (consulta, membroId): keepPreviousData nunca mostra a página ou o Membro de outro pedido"
    - "rota que devolve só o array pagina com limite + 1: a linha a mais é o aviso de que há mais, e o cursor é o da última linha MOSTRADA"
    - "Auditoria soma por id três fontes (estrutura, Tarefas, CRM), cada uma com o próprio cursor composto"

key-files:
  created:
    - apps/web/src/dados/tarefas/consultas-raras.ts
    - apps/web/src/dados/tarefas/consultas-raras.test.tsx
  modified:
    - apps/web/src/app/(shell)/configuracoes/tags/page.tsx
    - apps/web/src/app/(shell)/configuracoes/campos/page.tsx
    - apps/web/src/features/estrutura/configuration-editors.tsx
    - apps/web/src/features/ia/agentes/agente-completo.tsx
    - apps/web/src/features/shell/compartilhadas-comigo.tsx
    - apps/web/src/app/(shell)/configuracoes/auditoria/page.tsx
    - apps/web/src/app/(shell)/configuracoes/membros/[membro]/page.tsx
    - apps/web/src/app/(shell)/configuracoes/membros/page.tsx
    - apps/web/src/features/configuracoes/auditoria-do-crm.test.tsx
    - apps/web/src/features/configuracoes/configuracoes-sem-crm-antigo.test.tsx
    - apps/web/CONTEXT.md

key-decisions:
  - "Os usos só são pedidos quando a tela os mostra: Tags, Campos (a tabela), Status e Tipo pedem ao montar; o arquivar de Campo e o arquivar/lixeira do Agente pedem só com o diálogo aberto (pausado até lá)"
  - "A lista de Membros (a tela do botão de remover) também troca previewSuccession(state) por useSucessaoNasTarefas: o diálogo só abre com a prévia carregada (T-18-55)"
  - "A Auditoria junta por id em vez de filtrar state.activity: no modo inteiro a estrutura já traz a Atividade de Tarefa e a rota a repete"
  - "A ficha do Membro pede limite 16 (15 mostradas + a do aviso) e mostra \"N+\" quando a rota ainda tem mais"

patterns-established:
  - "Tela rara: hook de consultas-raras no topo, undefined = esqueleto, modo inteiro = função do domínio sobre o store"

requirements-completed: [D-18-07, D-18-01]

duration: 20min
completed: 2026-11-27
plan_head_before: 37adfcc78bb72709a722f671e8a5f671dadd83bc
plan_head_after: 999b052143f9bbbbf4bc1e7a927577ea5f97de90
commits: 7
status: complete

coverage:
  - id: D1
    description: "useUsosDaConfiguracao chama GET /tarefas/usos só quando a tela monta, com o Bearer, a revisão do servidor na chave do SWR e fora da URL; devolve undefined até a resposta e mantém o número anterior na releitura; pausado não chama a rede; em modo inteiro devolve usosDaConfiguracao(state) sem rede"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/consultas-raras.test.tsx#useUsosDaConfiguracao (D-18-07)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Tags e Campos de Tarefa mostram esqueleto antes da resposta e o número do servidor depois (uma Tag ou Campo que a resposta não traz é 0 verdadeiro); nenhum dos dois lê state.tasks"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/consultas-raras.test.tsx#Tags e Campos em Configurações com os usos do servidor (D-18-07)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Os editores de Conjunto de Status (soma de statusPorLista só das Listas que consomem o Conjunto), de Campo (filled + archived) e de Tipo leem o uso do servidor; remover Tipo e arquivar Campo ficam desligados com \"Conferindo o uso…\" até os usos chegarem"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/consultas-raras.test.tsx#os editores de Conjunto de Status, Campo e Tipo com os usos do servidor (D-18-07)"
        status: pass
    human_judgment: false
  - id: D4
    description: "A ficha do Agente diz quantas Tarefas ficam sem o Responsável pelo número do servidor, e só pede os usos quando o diálogo de arquivar ou de lixeira abre"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/consultas-raras.test.tsx#a ficha do Agente com os usos do servidor (D-18-07)"
        status: pass
    human_judgment: false
  - id: D5
    description: "compartilhadas-comigo.tsx não tem cópia da regra: tarefasCompartilhadasCom é a função do domínio (identidade), e os testes antigos da barra lateral seguem verdes"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/consultas-raras.test.tsx#Compartilhadas comigo usa a regra única do domínio (D-18-07)"
        status: pass
      - kind: unit
        ref: "apps/web/src/features/shell/compartilhadas-comigo.test.tsx"
        status: pass
    human_judgment: false
  - id: D6
    description: "useAtividadeDeTarefas chama GET /tarefas/atividade com limite, cursor composto (ate, ateId), ator e objetoId, nunca mostra a página de outro cursor no lugar da pedida, e em modo inteiro vem do domínio; useSucessaoNasTarefas chama GET /tarefas/sucessao?membroId=, devolve o erro do 404 e em modo inteiro vem de previewSuccession"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/consultas-raras.test.tsx#useAtividadeDeTarefas e useSucessaoNasTarefas (D-18-07)"
        status: pass
    human_judgment: false
  - id: D7
    description: "A Auditoria pede a Atividade de Tarefa com limite 51, mostra 50, e o \"Mostrar mais\" avança o cursor composto da 50ª linha (não da 51ª); uma página curta encerra a fonte; as três fontes se juntam por id"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/consultas-raras.test.tsx#a Auditoria junta a estrutura, a Atividade de Tarefa e a do CRM (D-18-07)"
        status: pass
      - kind: unit
        ref: "apps/web/src/features/configuracoes/auditoria-do-crm.test.tsx"
        status: pass
    human_judgment: false
  - id: D8
    description: "A ficha do Membro não afirma número de atribuições antes da prévia do servidor e depois mostra o dele, soma a Atividade de Tarefa do Membro (ator) à da estrutura; o diálogo de remover Membro só abre com a prévia carregada (T-18-55)"
    requirement: "D-18-07"
    verification:
      - kind: unit
        ref: "apps/web/src/dados/tarefas/consultas-raras.test.tsx#a ficha do Membro com a prévia e a Atividade sob demanda (D-18-07) e #o diálogo de remover Membro só abre com a prévia carregada (T-18-55)"
        status: pass
    human_judgment: false
  - id: D9
    description: "A fluidez percebida das telas raras (esqueleto na hora certa, \"Conferindo o uso…\" sem piscar) com um Espaço grande, e o tempo das três rotas contra ele"
    verification: []
    human_judgment: true
    rationale: "Nenhum teste mede tempo nem a aparência; o gate 18-20 lê as linhas de leitura medida contra o Espaço grande e a prova de navegador fica com o dono."
---

# Phase 18 Plan 18: As telas raras pedem ao servidor quando abrem Summary

**Tags, Campos, os editores de Status/Campo/Tipo, o Agente, a Auditoria e a ficha do Membro leem usos, Atividade de Tarefa e prévia de sucessão de `GET /tarefas/usos|atividade|sucessao` só quando abrem, e Compartilhadas comigo passou à regra única do domínio.**

## Performance

- **Duration:** 20 min
- **Started:** 2026-11-27T14:15:00Z
- **Completed:** 2026-11-27T14:36:00Z
- **Tasks:** 3 (um traçador e duas automáticas, todas com RED e GREEN)
- **Files modified:** 13 (2 criados, 11 alterados)

## Accomplishments

- `dados/tarefas/consultas-raras.ts` entrega os três hooks no molde de `contagens.ts`: chave do SWR em tupla com a revisão do servidor (fora da URL, porque as rotas são `.strict()`), `undefined` até a resposta (a tela mostra esqueleto, nunca um 0), `keepPreviousData` só para o mesmo pedido, e modo inteiro pelas funções do domínio, sem rede.
- Tags e Campos mostram o uso do servidor com esqueleto antes; os editores de Conjunto de Status, Campo e Tipo e o Agente contam pelo mesmo `GET /tarefas/usos`, e os gestos "em uso" (remover Tipo, arquivar Campo, remover Status) ficam desligados com "Conferindo o uso…" até os números chegarem. Nenhum dos arquivos lê `state.tasks`.
- A Auditoria junta por id a Atividade da estrutura, a de Tarefa (limite 51: mostra 50 e a sobra avisa que há mais; o cursor sai da 50ª linha) e a do CRM; "Mostrar mais" avança o cursor de cada fonte que ainda tem mais.
- A ficha do Membro lê a prévia de `GET /tarefas/sucessao` (com esqueleto, e erro explícito se a rota recusa) e a Atividade do Membro por `ator`; a lista de Membros só abre o diálogo de remoção com a prévia carregada.
- `compartilhadas-comigo.tsx` perdeu a cópia da regra e reexporta `tarefasCompartilhadasCom` de `@n1/dominio/fatias-do-estado`, a mesma que o servidor usa para montar a estrutura (18-09).

## Task Commits

Cada tarefa seguiu RED e GREEN (o RED rodou contra um stub do hook que devolve `undefined`, então a falha é de asserção sobre o comportamento planejado, não de import):

1. **Task 1 (tracer): Tags e Campos contam o uso pelo servidor**
   - `de91fea` (test) — 5 de 6 casos falhando, o 6º ("pausado") passa por construção
   - `978974a` (feat) — `useUsosDaConfiguracao`, Tags e Campos sem `state.tasks`
2. **Task 2: editores de configuração, Agente e Compartilhadas comigo**
   - `6e67e4a` (test) — 4 de 10 falhando (Status, Tipo, Campo e a identidade da função do domínio)
   - `9616a5e` (feat) — os três editores, o Agente e a reexportação
3. **Task 3: Auditoria e ficha do Membro**
   - `cac880e` (test) — 8 de 19 falhando
   - `0febec2` (feat) — `useAtividadeDeTarefas`, `useSucessaoNasTarefas`, Auditoria, ficha e lista de Membros
4. **Ajustes de fechamento**
   - `999b052` (test) — dois testes antigos passam a mockar o hook novo; `apps/web/CONTEXT.md` descreve as consultas raras

**Plan metadata:** commits `docs(18-18)` seguintes a este arquivo (SUMMARY, STATE e ROADMAP).

## Files Created/Modified

- `apps/web/src/dados/tarefas/consultas-raras.ts` - os três hooks das telas raras
- `apps/web/src/dados/tarefas/consultas-raras.test.tsx` - 19 casos: hooks, Tags, Campos, os três editores, Agente, Compartilhadas, Auditoria, ficha e remoção de Membro
- `apps/web/src/app/(shell)/configuracoes/tags/page.tsx`, `campos/page.tsx` - uso do servidor com esqueleto
- `apps/web/src/features/estrutura/configuration-editors.tsx` - Status, Campo e Tipo pelos usos
- `apps/web/src/features/ia/agentes/agente-completo.tsx` - Tarefas atribuídas pelos usos, só com o diálogo aberto
- `apps/web/src/features/shell/compartilhadas-comigo.tsx` - regra única do domínio
- `apps/web/src/app/(shell)/configuracoes/auditoria/page.tsx`, `membros/[membro]/page.tsx`, `membros/page.tsx` - Atividade e sucessão sob demanda
- `apps/web/src/features/configuracoes/auditoria-do-crm.test.tsx`, `configuracoes-sem-crm-antigo.test.tsx` - mock do hook novo
- `apps/web/CONTEXT.md` - parágrafo "As telas raras pedem quando abrem (18-18, D-18-07)"

## Decisions Made

- Os usos só são pedidos quando a tela os mostra. Tags, a tabela de Campos, Status e Tipo mostram o número na linha e pedem ao montar; o arquivar de Campo e o arquivar/lixeira do Agente só mostram o número dentro do diálogo e ficam `pausado` até ele abrir.
- A Auditoria junta as fontes por id, em vez de filtrar `state.activity` de Tarefa: no modo inteiro a estrutura já traz a Atividade de Tarefa e a rota a repete, e o Map a colapsa.
- A ficha do Membro pede `limite` 16 (15 mostradas e uma para o aviso) e escreve "N+" na contagem quando a rota ainda tem mais; o texto "Mostrando 15 de N+" é honesto sobre o que foi lido.
- Rebaixar um Membro a Papel de base Convidado espera a prévia do servidor: sem ela não se sabe o que ele possui (o servidor decide de qualquer jeito, H2).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] A lista de Membros também lia `previewSuccession(state, …)`**
- **Found during:** Task 3
- **Issue:** a ameaça T-18-55 (`mitigate`) pede o botão de remover Membro habilitado só com a prévia carregada, mas esse botão e o diálogo moram em `configuracoes/membros/page.tsx`, que não estava em `files_modified` (a ficha `[membro]/page.tsx` não tem botão de remover). No store fatiado a prévia calculada sobre `state.tasks` contaria só as Tarefas das Listas abertas e afirmaria um "Fica sem Responsável" errado.
- **Fix:** `useSucessaoNasTarefas(target?.id)` no lugar de `previewSuccession`; o diálogo só abre com a prévia, e enquanto ela não chega aparece "Conferindo o que passa ao Sucessor…" (ou um Toast de erro que fecha o pedido).
- **Files modified:** `apps/web/src/app/(shell)/configuracoes/membros/page.tsx`
- **Verification:** o caso "o diálogo de remover Membro só abre com a prévia carregada" do `consultas-raras.test.tsx`; `membros-sucessao-no-crm.test.tsx` segue verde (modo inteiro)
- **Committed in:** `0febec2`

**2. [Rule 3 - Blocking] Dois testes antigos falavam com o store por mock parcial**
- **Found during:** verificação final (suíte inteira do web)
- **Issue:** `auditoria-do-crm.test.tsx` e `configuracoes-sem-crm-antigo.test.tsx` trocam `useData`, `useRun` e `useSession` do store por funções falsas e não montam `StoreProvider`; os hooks novos chamam `useFatiasCarregadas`/`useRevisaoDoServidor` e quebravam com "useStore fora de StoreProvider" (8 casos). Os dois arquivos não estavam em `files_modified`.
- **Fix:** cada um mocka `@/dados/tarefas/consultas-raras` (a Auditoria devolve a terceira fonte vazia; Configurações responde os usos das Tarefas do estado falso). A prova das fontes novas fica em `consultas-raras.test.tsx`.
- **Files modified:** `apps/web/src/features/configuracoes/auditoria-do-crm.test.tsx`, `apps/web/src/features/configuracoes/configuracoes-sem-crm-antigo.test.tsx`
- **Verification:** suíte inteira do web 165 arquivos, 1841 testes verdes
- **Committed in:** `999b052`

**3. [Rule 2 - Missing critical] `apps/web/CONTEXT.md` não descrevia as consultas raras**
- **Found during:** fechamento
- **Issue:** a regra do repositório (ler o CONTEXT antes de editar) pressupõe que ele descreva o que a camada faz; sem o parágrafo, a próxima tela rara copiaria `state.tasks`.
- **Fix:** um parágrafo depois do digesto (18-17) descrevendo os três hooks e as regras de tela.
- **Files modified:** `apps/web/CONTEXT.md`
- **Committed in:** `999b052`

---

**Total deviations:** 3 auto-fixed (2 missing critical, 1 blocking)
**Impact on plan:** nenhum no contrato das rotas; uma tela a mais (lista de Membros) migrada por exigência da ameaça T-18-55, e dois arquivos de teste ajustados.

## Issues Encountered

- O primeiro teste de página liberava a resposta antes de o `fetch` acontecer (o pedido espera o `getSession`); o teste passou a esperar o pedido e só então liberar. Era erro do teste, não do hook.
- A busca por `getByRole("dialog")` não achou o `ConfirmDialog` (o papel dele é `alertdialog`), e o Tipo "Tarefa" do Espaço Comercial é o padrão da plataforma e mostra "padrão da plataforma" em vez de número: os dois testes foram ajustados.
- `lixeira/page.tsx` ainda lê `state.tasks` (linhas 86 e 269); não é desta fase de plano (a lixeira é D-18-09) e fica para o plano que a cobre ou para a guarda do 18-20.

## Verification

Web sem banco (`DATABASE_URL= DATABASE_URL_MIGRACAO=`), nenhum Docker nem rede:

- Task 1: `consultas-raras.test.tsx` 6 de 6; `tsc --noEmit` e `eslint` limpos nos quatro arquivos.
- Task 2: `consultas-raras.test.tsx src/features/shell src/features/ia/agentes` 15 arquivos, 132 testes; `tsc` e `eslint` limpos.
- Task 3: `consultas-raras.test.tsx` 19 de 19; `src/dados/tarefas src/features/shell "src/app/(shell)/configuracoes"` 21 arquivos, 214 testes; `tsc` e `eslint` limpos.
- Regressão: suíte inteira do web, 165 arquivos e 1841 testes passam; `npm run build -w @n1/web` compila.
- Critérios de aceitação: `useUsosDaConfiguracao` 2 em Tags e 2 em Campos; `state.tasks` 0 em Tags, Campos, `configuration-editors.tsx` e `agente-completo.tsx`; `export function tarefasCompartilhadasCom` 0 e `@n1/dominio/fatias-do-estado` 1 em `compartilhadas-comigo.tsx`; `useAtividadeDeTarefas` 2 na Auditoria e `useSucessaoNasTarefas` 3 na ficha do Membro; `previewSuccession(state` 0 na ficha e na lista de Membros.
- Gate do tracer: re-rodado o `<verify>` da Task 1 (vitest, tsc, eslint) antes da expansão: passou.

## Threat Model

T-18-53 mitigada: a Auditoria e a ficha leem a Atividade de `GET /tarefas/atividade` (recortada no servidor, 18-10) e nada calcula acesso na tela. T-18-54 mitigada: remover Tipo, arquivar Campo e remover Status ficam desligados com "Conferindo o uso…" até os usos chegarem (teste do Tipo e do Campo), e o domínio no servidor recusa de qualquer jeito. T-18-55 mitigada na ficha (rebaixar a Convidado espera a prévia) e na lista de Membros (o diálogo só abre com a prévia). T-18-SC: nenhum pacote novo.

## Threat Flags

Nenhum: o plano só passa leituras existentes a rotas que 18-10 já recorta por quem pergunta, sem endpoint, caminho de autenticação ou arquivo novo na fronteira.

## Known Stubs

Nenhum.

## Next Phase Readiness

Pronto para 18-19 e 18-20. Para a guarda do 18-20 (`LEITORES_DE_TAREFAS`): `lixeira/page.tsx` ainda lê `state.tasks`, e `compartilhadas-comigo.tsx` segue chamando `tarefasCompartilhadasCom(data, …)` sobre o store (a regra é a do domínio; o estado parcial traz as compartilhadas na estrutura). Segue sem prova de navegador: o aspecto do esqueleto e do "Conferindo o uso…" e o tempo das três rotas contra o Espaço grande.

## Self-Check: PASSED

- Arquivos criados conferidos com `[ -f ]`: `consultas-raras.ts` e `consultas-raras.test.tsx` existem.
- Commits conferidos com `git merge-base --is-ancestor`: `de91fea`, `978974a`, `6e67e4a`, `9616a5e`, `cac880e`, `0febec2` e `999b052` estão no HEAD.
- `commits: 7` medido de `plan_head_before` até `plan_head_after`.
