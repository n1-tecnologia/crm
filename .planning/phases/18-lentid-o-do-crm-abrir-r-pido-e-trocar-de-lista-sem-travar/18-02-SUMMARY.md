---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 02
subsystem: dominio
tags: [visibilidade, ciclo-de-vida, carga-recortada, vitest, O(N)]

requires:
  - phase: 18-01
    provides: "Espaço sintético grande e a guarda de escritores de plataforma.registros (não usados aqui; a prova deste plano é por contagem de chamadas)"
provides:
  - "memberSeesTaskRecord(state, memberId, task, alcanceDaLista?): a decisão de memberSeesTask sem o find por Tarefa"
  - "visibilidadePara em O(N), com a mesma saída (estado e ocultos) de antes"
  - "@n1/dominio/fatias-do-estado: ParteInativa, ColecaoDeFatia, FatiaDeColecoes, FatiaDoEstado, cicloDeVidaIndexado, semInativos, inativosDe, ordensDaFatia"
affects: [18-03, 18-04, 18-05]

actuals:
  tokens: 10300
  tasks: 2
  commits: 4

tech-stack:
  added: []
  patterns:
    - "prova de complexidade por contagem de chamadas a métodos do array num Proxy (nunca por milissegundos)"
    - "paridade contra as funções exportadas de antes, composta, e conferida uma vez contra a saída antiga por hash (descartável)"

key-files:
  created:
    - packages/dominio/src/fatias-do-estado.ts
    - packages/dominio/src/fatias-do-estado.test.ts
    - packages/dominio/src/derive-visibilidade-escala.test.ts
  modified:
    - packages/dominio/src/derive.ts
    - packages/dominio/src/derive-visibilidade.ts
    - packages/dominio/CONTEXT.md

key-decisions:
  - "memberSeesTaskRecord ganhou um quarto parâmetro opcional (Map do alcance por Lista) em vez de a memoização morar dentro de visibilidadePara: a decisão fica uma função só, e quem decide sobre muitas Tarefas passa o Map."
  - "membroVeArquivo passou a usar memberSeesTaskRecord com a Tarefa que já tem na mão (mesma decisão, sem find); tarefasComOArquivo e membroVeArquivo seguem exportadas e iguais."
  - "cicloDeVidaIndexado reimplementa a subida com mapas por id (em vez de reaproveitar effectiveLifecycleOfContainer, que usa containerPath com find) e acrescenta um conjunto de vistas na subida por Pastas, que a original não tem (ciclo de Pastas só pararia aqui; no dado real não existe)."
  - "ordensDaFatia omite as coleções que a fatia não traz (a fatia de uma Lista leva `tasks`, nunca `lists`)."

patterns-established:
  - "Contrato do corte de ciclo de vida: semInativos e inativosDe recebem SEMPRE o estado já recortado por visibilidadePara (T-18-05)"

requirements-completed: [D-18-09, D-18-11]

duration: 6min
completed: 2026-11-27
plan_head_before: b317381db62e1420173050150cd401794cd74bf4
plan_head_after: b0ab6b854b683f52f0c06edc0cd3e0fef2f9ef9a
commits: 4
status: complete

coverage:
  - id: D1
    description: "visibilidadePara tem a mesma saída de antes para todo Membro (seed e estado sintético de ~2.000 Tarefas com concessão direta, Campo person, Arquivos nas três fontes, órfão, legado, Execução e Aprovação ancoradas em Tarefa oculta)"
    requirement: "D-18-11"
    verification:
      - kind: unit
        ref: "packages/dominio/src/derive-visibilidade-escala.test.ts#visibilidadePara — a mesma saída de antes (D-18-11)"
        status: pass
      - kind: unit
        ref: "packages/dominio/src/derive-visibilidade.test.ts (casos antigos, sem edição)"
        status: pass
    human_judgment: false
  - id: D2
    description: "visibilidadePara deixa de ser O(N²): as buscas em state.tasks não crescem de 500 para 1.000 Tarefas (606 contra 1106 antes, constante agora)"
    requirement: "D-18-11"
    verification:
      - kind: unit
        ref: "packages/dominio/src/derive-visibilidade-escala.test.ts#o mesmo número de buscas em state.tasks com 500 e com 1.000 Tarefas novas"
        status: pass
    human_judgment: false
  - id: D3
    description: "memberSeesTaskRecord decide igual a memberSeesTask para toda Tarefa e todo Membro"
    requirement: "D-18-11"
    verification:
      - kind: unit
        ref: "packages/dominio/src/derive-visibilidade-escala.test.ts#memberSeesTaskRecord"
        status: pass
    human_judgment: false
  - id: D4
    description: "cicloDeVidaIndexado concorda com effectiveLifecycleOf* para todo registro do seed (Pasta arquivada com Lista ativa, Subtarefa de Tarefa na lixeira, ciclo A->B->A, pai ausente) e não faz busca por Tarefa"
    requirement: "D-18-09"
    verification:
      - kind: unit
        ref: "packages/dominio/src/fatias-do-estado.test.ts#cicloDeVidaIndexado"
        status: pass
    human_judgment: false
  - id: D5
    description: "semInativos e inativosDe somam o Espaço visível inteiro sem repetir registro; as partes lista e conteineres trazem só o que dizem; a entrada não é mutada"
    requirement: "D-18-09"
    verification:
      - kind: unit
        ref: "packages/dominio/src/fatias-do-estado.test.ts#semInativos e inativosDe"
        status: pass
    human_judgment: false
  - id: D6
    description: "Quanto a visibilidade melhora de fato com 7,3 mil Tarefas reais em produção (a hipótese de 150-250 ms por chamada vem da pesquisa)"
    requirement: "D-18-11"
    verification: []
    human_judgment: true
    rationale: "A prova do plano é por contagem de chamadas; o tempo medido em produção só se vê depois dos planos de cache e carga (18-03 em diante)."
---

# Phase 18 Plan 02: A carga recortada no domínio Summary

**`visibilidadePara` em O(N) com a mesma saída de antes (paridade provada por Membro e por hash contra a versão antiga) e `fatias-do-estado.ts`, a definição única do corte por ciclo de vida efetivo (`semInativos`, `inativosDe`) que a api e a tela vão repetir.**

## Performance

- **Duration:** ~6 min
- **Started:** 2026-11-27T08:59Z (aprox.)
- **Completed:** 2026-11-27T09:05Z
- **Tasks:** 2
- **Files modified:** 6 (3 criados, 3 alterados)

## Accomplishments

- `memberSeesTaskRecord` em `derive.ts`; `memberSeesTask` acha a Tarefa e delega. `visibilidadePara` o usa no filtro, lê o alcance de cada Lista uma vez (Map local) e troca o laço `state.files.filter(... tarefasComOArquivo ...)` por um índice Arquivo → Tarefas montado uma passada, com as mesmas três fontes (anexo da Tarefa, anexo de Comentário, valor de Campo, inclusive em lista). Nenhum retorno antecipado novo; nenhuma operação e nenhum formato do `DataState` mudou.
- Prova de que não é O(N²): com `state.tasks` num Proxy que conta `find/filter/some/findIndex/every/indexOf/includes`, a chamada fazia 606 buscas com 500 Tarefas novas e 1.106 com 1.000 (RED); depois é a mesma contagem nos dois tamanhos e menor que 20.
- Prova de que a saída é a mesma: (a) o teste compara, para cada Membro do seed e a Pessoa da conta, `estado.tasks` e `estado.files` com a regra de antes composta de `memberSeesTask`/`membroVeArquivo`/`recortarRegistro`, e confere `ocultos` id a id; (b) uma conferência única e descartável gravou o hash (estado + ocultos, em ordem) da versão antiga para o seed e para um estado sintético de 800 Tarefas, para todo Membro de cada um (mais a Pessoa da conta e um Membro inexistente), e a nova bateu igual. Os casos antigos de `derive-visibilidade.test.ts` passam sem edição (`git diff` do arquivo vazio).
- `fatias-do-estado.ts` com `cicloDeVidaIndexado`, `semInativos`, `inativosDe` e `ordensDaFatia`, provado contra `effectiveLifecycleOfTask/List/Container` registro a registro, incluindo Lista ativa em Pasta arquivada, Subtarefa de Tarefa na lixeira, ciclo `parentTaskId` A→B→A e pai ausente. `semInativos(e).estado` mais `inativosDe(e, "tudo")` cobre cada Espaço, Pasta, Lista e Tarefa de `e` exatamente uma vez.
- `CONTEXT.md` do domínio: linha de `@n1/dominio/fatias-do-estado` na tabela e o parágrafo "Fatias do estado (Fase 18)".

## Task Commits

1. **Task 1 (tracer), RED:** `783afce` (test) paridade e contagem de buscas; falhou no alvo (606 contra 1106) e no import de `memberSeesTaskRecord`.
2. **Task 1 (tracer), GREEN:** `5eddef3` (feat) visibilidade em O(N).
3. **Task 2, RED:** `961d60a` (test) testes de `fatias-do-estado` sobre um esqueleto neutro (10 de 15 falham em asserção).
4. **Task 2, GREEN:** `b0ab6b8` (feat) o corte por ciclo de vida efetivo e o CONTEXT.

**Plan metadata:** commit `docs(18-02): complete ...` (SUMMARY, STATE, ROADMAP).

## Decisions Made

Ver `key-decisions` no cabeçalho. Em resumo: o `Map` do alcance por Lista é parâmetro opcional da própria `memberSeesTaskRecord`; `membroVeArquivo` também usa a variante por registro; `cicloDeVidaIndexado` não reaproveita `effectiveLifecycleOfContainer` (que custa um `containerPath` com `find` por chamada); `ordensDaFatia` omite as coleções que a fatia não traz.

## Deviations from Plan

### Auto-fixed Issues

None - o plano foi executado como escrito.

### Desvios de processo (não de código)

- **TDD tracer (Task 1):** o RED é válido no alvo da contagem (606 contra 1106, na asserção planejada), mas o caso `memberSeesTaskRecord` falhou por `TypeError: memberSeesTaskRecord is not a function` (a função ainda não existia), que não é uma asserção do comportamento. Os casos de paridade passaram sobre o código antigo, de propósito: eles provam que a referência é a de antes. O classificador `gsd_run check tdd-red-evidence` não foi usado porque o plano é `type: execute`, não `type: tdd`.
- **TDD (Task 2):** o RED foi feito sobre um esqueleto de `fatias-do-estado.ts` com retorno neutro (o módulo precisa existir para a importação carregar), e 10 dos 15 casos falharam em asserção; os 5 que passaram no esqueleto eram os de ausência (`toBeUndefined`) e o de não-crescimento de buscas, que o esqueleto cumpre trivialmente.
- **Lint:** `packages/dominio` não tem ESLint próprio no `check`; só `tsc --noEmit` foi rodado (limpo).

---

**Total deviations:** 0 de código, 3 de processo registrados.
**Impact on plan:** nenhum no escopo; o código e os testes são os do plano.

## Issues Encountered

- O primeiro `sed -i` do ambiente (macOS) falhou por causa do padrão com quebra de linha; refeito pela ferramenta de edição. Um import (`memberSeesTask`) que `membroVeArquivo` ainda usava foi tirado por engano e restaurado antes de qualquer commit (a suíte pegou na hora).
- O arquivo temporário da conferência por hash (`zz-golden-1802.test.ts`) e o de inspeção do seed foram apagados antes de qualquer commit; nenhum chegou ao repositório.

## Achados para os próximos planos

- `tarefasComOArquivo` e `membroVeArquivo` ainda são O(N) por chamada (usadas pela rota de download, uma por vez): não são o caminho quente e ficaram iguais, como o plano pediu.
- `grantsOn` filtra `state.grants` por Tarefa (duas vezes): custo O(N × concessões). Com poucas concessões não aparece; se o Espaço real tiver milhares, vale um índice por `resourceId` no 18-03/18-04.
- O 18-05 deve chamar `semInativos`/`inativosDe` sobre `visibilidadePara(...).estado`, nunca sobre o estado inteiro (T-18-05).

## Known Stubs

None.

## Threat Flags

None - sem superfície nova de rede, auth ou schema. T-18-04 (visibilidade reescrita deixando passar algo oculto) está mitigado pela paridade por Membro e pela conferência por hash contra a versão antiga, com Aprovação, Execução e Arquivo ancorados em Tarefa oculta; T-18-05 pelo contrato no cabeçalho de `fatias-do-estado.ts` e no `CONTEXT.md` (a api o aplica no 18-05); T-18-SC: nenhum pacote instalado.

## User Setup Required

None.

## Next Phase Readiness

- Pronto para 18-03 (cache por revisão) e 18-05 (carga recortada na api): a visibilidade é barata e `@n1/dominio/fatias-do-estado` existe com a regra única.
- Nada bloqueando.

## Verification

- Task 1: `vitest run src/derive-visibilidade.test.ts src/derive-visibilidade-escala.test.ts` + `tsc --noEmit`: passa.
- Task 2: `vitest run src/fatias-do-estado.test.ts src/derive-visibilidade.test.ts` + `tsc --noEmit`: passa.
- Suíte do pacote: `vitest run` em `packages/dominio` (com `DATABASE_URL=` e `DATABASE_URL_MIGRACAO=` vazios): 142 arquivos, 2.736 testes, todos passam; `tsc --noEmit` limpo.
- Critérios de aceite: `export function memberSeesTaskRecord` = 1; `memberSeesTaskRecord` em `derive-visibilidade.ts` = 3; `git diff --stat` de `derive-visibilidade.test.ts` vazio; as quatro funções exportadas de `fatias-do-estado.ts` = 4; "Fase 18" em `CONTEXT.md` = 2.
- Nenhum comando tocou `.env`, banco ou serviço remoto.

## Self-Check: PASSED
