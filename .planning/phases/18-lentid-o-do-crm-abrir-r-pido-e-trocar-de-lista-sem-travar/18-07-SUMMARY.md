---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 07
subsystem: api
tags: [gate-local, escala, cache-do-espaco, nginx, gzip, docker, provas]

requires:
  - phase: 18-04
    provides: "cache do Espaço e gravação em 2 idas, medidos pelas linhas `leitura medida` e `gravacao medida`"
  - phase: 18-05
    provides: "GET /estado sem inativos e GET /estado/inativos?parte=conteineres|lista|tudo"
  - phase: 18-06
    provides: "a web pede arquivados e lixeira sob demanda; 404 de /estado/inativos vale `semRota`"
provides:
  - "apps/api/src/e2e/escala-degrau-1.test.ts: o cenário de escala do Degrau 1 (3 testes, só contagem e razão)"
  - "18-PROVAS.md: os números do gate local (Docker) e o registro honesto de que a produção não foi medida"
  - "gzip de application/json no modelo do nginx e a prova 5 em Docker (provar-nginx.sh)"
  - "documentação do Degrau 1 nos CONTEXT.md (raiz, apps/api/deploy, apps/api/src/rotas)"
affects: [18-19, 18-20]

actuals:
  tokens: 15000
  tasks: 2
  commits: 3

tech-stack:
  added: []
  patterns:
    - "o gate de escala afirma contagens e razões (linhasLidas, idasEVoltas, cache hit/miss), nunca milissegundo absoluto"
    - "a prova do nginx roda em contêiner de upstream, sem tocar a VPS"

key-files:
  created:
    - apps/api/src/e2e/escala-degrau-1.test.ts
  modified:
    - .planning/phases/18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar/18-PROVAS.md
    - apps/api/deploy/nginx-n1-crm-api.conf
    - apps/api/deploy/provar-nginx.sh
    - apps/api/deploy/CONTEXT.md
    - apps/api/src/rotas/CONTEXT.md
    - CONTEXT.md

key-decisions:
  - "O dono decidiu em 2026-11-27 fazer a fase inteira e publicar tudo de uma única vez, no fim (18-20 Task 3): a Task 3 do 18-07 (publicar e medir o Degrau 1 em produção) fica adiada, não feita."
  - "As diretivas gzip ficam em linha simples no modelo do nginx (correção 2cbfec3 depois do primeiro commit do bloco)."

patterns-established:
  - "Um número de Docker nunca vira promessa de tempo de tela: 18-PROVAS.md separa o gate local da medida do dono."

requirements-completed: [D-18-12]
requirements-partial: [D-18-11, D-18-13]

duration: ~1 sessão em duas partes (Tasks 1 e 2; fechamento depois da resposta do dono)
completed: 2026-11-27
plan_head_before: 803966df358d3d768ec64c01cc54815194667adc
plan_head_after: 2cbfec3f40c9e74285c30940b3ff20b8a8506f59
commits: 3
status: complete

coverage:
  - id: D1
    description: "Gate local do Degrau 1 na escala do relato (49.205 registros, 6.504 Tarefas ativas, 400 inativas): 2º GET /estado acerta o cache com 0 linhas lidas e visibilidadeMs 0; o corpo não traz as inativas e /estado/inativos?parte=tudo traz todas; uma gravação com acerto mede idasEVoltas 2"
    requirement: "D-18-12"
    verification:
      - kind: e2e
        ref: "apps/api/src/e2e/escala-degrau-1.test.ts (3 testes, Postgres 16 em Docker)"
        status: pass
    human_judgment: false
  - id: D2
    description: "npm run check na raiz, no mesmo contêiner: typecheck, lint, tokens, contratos e testes dos três workspaces"
    verification:
      - kind: other
        ref: "npm run check (única falha: whatsapp-cloud.test.ts, baseline que só falha com META_APP_SECRET no ambiente; 50 de 50 com a variável vazia)"
        status: pass
    human_judgment: false
  - id: D3
    description: "gzip de application/json no modelo do nginx; a prova 5 do provar-nginx.sh mostra Content-Encoding: gzip no JSON, cru sem Accept-Encoding e nenhum Content-Encoding no fluxo SSE"
    requirement: "D-18-13"
    verification:
      - kind: other
        ref: "bash apps/api/deploy/provar-nginx.sh (provas 1 a 5 ok, em Docker)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Medida de produção do Degrau 1 (espaco:tamanho, tempos do Chrome, perfil de Performance da Contas a pagar, linhas do journal, Lixeira e os dois interruptores na tela, gzip no nginx real)"
    requirement: "D-18-11"
    verification: []
    human_judgment: true
    rationale: "Task 3 (checkpoint:human-action, blocking-human): só o dono publica e mede em produção. Adiada por decisão dele para a publicação única do 18-20 Task 3; nenhuma medida existe."
---

# Phase 18 Plan 07: Gate local do Degrau 1, gzip no nginx e a produção adiada Summary

**O Degrau 1 passou no gate local de Docker na escala do relato (2º `GET /estado` com 0 linhas lidas, 400 inativas fora da carga, gravação em 2 idas com `cache: "hit"`) e o modelo do nginx ganhou gzip de JSON provado em contêiner; a Task 3, a medida em produção, ficou adiada por decisão do dono para a publicação única do fim da fase, e não há nenhum número de produção.**

## Performance

- **Duration:** Tasks 1 e 2 numa sessão; o fechamento (esta continuação) só registrou a decisão do dono.
- **Completed:** 2026-11-27 (data do registro; a Task 3 não foi executada)
- **Tasks:** 2 de 3 (a Task 3 adiada, ver "Itens adiados")
- **Files modified:** 7 (1 criado, 6 alterados)

## Accomplishments

- **Cenário de escala** `escala-degrau-1.test.ts` sobre `montarEspacoGrande({ arquivadas: 300, naLixeira: 100, listaArquivada: true })`: 49.205 registros, 6.504 Tarefas ativas, 400 inativas. Afirma contagem e razão, não milissegundo:
  - 1º `GET /estado` `miss` com 49.205 linhas lidas e `idasEVoltas: 1`; 2º `hit` com **`linhasLidas: 0`**, `visibilidadeMs: 0` e corpo byte a byte igual.
  - Nenhuma inativa no corpo de `GET /estado`; `GET /estado/inativos?parte=tudo` traz todas, já com `cache: "hit"`.
  - `POST /operacoes/updateTask` com acerto: **`cache: "hit"` e `idasEVoltas: 2`**, 0 linhas lidas; o `GET` seguinte acerta de novo.
- **Números do gate (Docker local, uma execução; valem a razão, não os milissegundos):** `miss` 442,6 ms (SQL 152,3; hidratar 131,8; visibilidade 67,8; serializar 77,7), `hit` 77,2 ms (serializar 61,9), carga de ~20,9 MB contra ~21,2 MB sem o corte (razão 0,984: o corte tira só 1,6 % dos bytes), gravação 349,5 ms com 2 linhas gravadas.
- **Leitura honesta:** o corte de inativos vale por correção (Lixeira e arquivados saem da carga), não por tamanho; a carga ainda embute o `DataState` inteiro das ativas, que é o alvo do Degrau 2. O ganho do Degrau 1 é o 2º `GET` não ler linha nenhuma e não recalcular a visibilidade.
- **`npm run check`** no mesmo contêiner: typecheck, lint (0 erros), tokens e contratos passaram; web 1.660 e domínio 2.736 testes verdes; api com **uma** falha de baseline (`whatsapp-cloud.test.ts`, só falha quando `META_APP_SECRET` existe no ambiente; 50 de 50 com ela vazia). Nenhuma regressão.
- **gzip no nginx:** `gzip` de `application/json` (não de `text/event-stream`) no `location /` do modelo `nginx-n1-crm-api.conf`; prova 5 em `provar-nginx.sh` (244.901 para 5.955 bytes no JSON repetitivo de prova, cru sem `Accept-Encoding`, sem `Content-Encoding` no SSE, primeiro quadro SSE em 108 ms). Esse JSON comprime 41x e o de produção não vai: o ganho real é do `curl` do dono na VPS.
- **Documentação do Degrau 1** em `CONTEXT.md` (raiz), `apps/api/deploy/CONTEXT.md` e `apps/api/src/rotas/CONTEXT.md`.

## Task Commits

1. **Task 1 (tracer): gate local na escala do relato** - `fb8aa29` (test)
2. **Task 2: gzip de JSON no nginx, prova 5 em Docker, CONTEXT do Degrau 1** - `94c79db` (feat)
3. **Task 2, correção: diretivas gzip em linha simples** - `2cbfec3` (fix)
4. **Task 3: NÃO executada** (checkpoint do dono, adiado)

**Plan metadata:** commit `docs(18-07): ...` (PROVAS, SUMMARY, STATE, ROADMAP). `commits: 3` é medido de `plan_head_before` (`803966d`) até `2cbfec3`, antes deste commit de documentação.

## Files Created/Modified

- `apps/api/src/e2e/escala-degrau-1.test.ts` - o cenário de escala (cache, corte de inativos, gravação em 2 idas).
- `apps/api/deploy/nginx-n1-crm-api.conf` - `gzip` de `application/json` no `location /`.
- `apps/api/deploy/provar-nginx.sh` - prova 5 (gzip no JSON, cru sem `Accept-Encoding`, SSE sem `Content-Encoding`).
- `apps/api/deploy/CONTEXT.md`, `apps/api/src/rotas/CONTEXT.md`, `CONTEXT.md` - o Degrau 1 e o roteiro do dono.
- `.planning/phases/18-.../18-PROVAS.md` - números do gate local e o registro de que a produção não foi medida.

## Decisions Made

- O dono adiou a Task 3 e a publicação do Degrau 1 para uma única publicação no fim da fase (decisão de 2026-11-27, registrada em `18-PROVAS.md`). O plano fecha sem a prova de produção que ele mesmo exigia como fronteira (D-18-11); isso é uma exceção explícita do dono, não uma reinterpretação.
- Diretivas gzip em linha simples no modelo (o primeiro commit as escrevia de outro jeito; ver `2cbfec3`).

## Deviations from Plan

### Desvio de fluxo (decisão do dono, não deviation rule)

**Task 3 (`checkpoint:human-action`, `gate="blocking-human"`) adiada.** O plano mandava parar até o dono publicar a web e depois a api e colar as medidas de produção, e dizia que nenhum plano 18-08+ começa antes disso. O dono respondeu "prefiro fazer tudo e depois publicar tudo de uma unica vez". Resultado: os passos 5 a 8 da Task 3 não foram feitos e passam à Task 3 do 18-20; os planos seguintes seguem sem a medida de produção do Degrau 1.

### Auto-fixed Issues

**1. [Rule 1 - Bug] Diretivas gzip do modelo do nginx**
- **Found during:** Task 2 (prova 5 em Docker)
- **Fix:** as diretivas passaram para linha simples no modelo.
- **Files modified:** `apps/api/deploy/nginx-n1-crm-api.conf`
- **Committed in:** `2cbfec3`

---

**Total deviations:** 1 auto-fix (Rule 1) e 1 adiamento por decisão do dono.
**Impact on plan:** o escopo local (Tasks 1 e 2) está completo; o escopo de produção (Task 3) não aconteceu.

## Itens adiados / o que fica com o dono

Nada disso foi feito e nada foi medido em produção:

1. `npm run espaco:tamanho` em produção (composição real do Espaço; confirma ou derruba a hipótese A2).
2. Tempos do Chrome no `GET /estado` de produção.
3. Perfil de Performance do Chrome no clique de Contas a pagar. **O 18-19 Task 1 depende dele (OQ-1) e ele não existirá antes do 18-19**, então essa Task 1 deve pedir o dado ao dono como ponto de decisão.
4. Linhas `leitura medida` e `gravacao medida` do journal da VM.
5. Conferência na tela da Lixeira e dos interruptores `Mostrar arquivados` e `Mostrar arquivadas`.
6. gzip no nginx real da VPS: não aplicado nem conferido (se a VPS já comprime, o bloco é redundante).

**A reconciliar no 18-20 Task 3:** os `CONTEXT.md` (raiz, `apps/api/deploy`, `apps/api/src/rotas`) e o 18-06 registram a ordem de publicação do Degrau 1 como "web antes da api". Com a publicação única do fim da fase, vale a ordem que a Task 3 do 18-20 declarar; esses textos não foram alterados aqui e o 18-20 precisa conciliá-los.

## Issues Encountered

- `whatsapp-cloud.test.ts` falha no `npm run check` quando `META_APP_SECRET` existe no ambiente (baseline conhecido, fora desta fase); passa 50 de 50 com a variável vazia.

## Known Stubs

None.

## Threat Flags

None - sem rota, tabela ou pacote novo; só um cenário de teste, um bloco de nginx (modelo, não aplicado na VPS) e documentação.

## User Setup Required

None agora. A publicação (api e web) e as medidas de produção são do dono e foram adiadas para o 18-20 Task 3. Nenhuma tarefa deste plano rodou `publicar.sh`, SSH na VM ou tocou dado de produção.

## Next Phase Readiness

- O 18-08 pode começar: o gate local do Degrau 1 passou. A fronteira "Degrau 1 em produção antes do Degrau 2" **não** foi cumprida, por decisão do dono.
- O 18-19 Task 1 não terá o perfil do Chrome (OQ-1) e deve pedi-lo ao dono como checkpoint de decisão.

## Verification

- `escala-degrau-1.test.ts`: 3 testes passam no Postgres 16 em Docker (contêiner próprio, `.env` não lido).
- `npm run check` na raiz: tudo verde, salvo a falha de baseline descrita acima.
- `bash apps/api/deploy/provar-nginx.sh`: provas 1 a 5 ok.
- Esta continuação só tocou documentação (`18-PROVAS.md`, este SUMMARY); nenhum teste foi reexecutado.

## Self-Check: PASSED

Commits `fb8aa29`, `94c79db` e `2cbfec3` existem no ramo `fase-18/lentidao-do-crm`; `escala-degrau-1.test.ts`, `18-PROVAS.md` e `18-07-SUMMARY.md` estão no disco.
