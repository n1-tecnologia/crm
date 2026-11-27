---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 01
subsystem: testing
tags: [postgres, vitest, vite-node, observabilidade, espaco-sintetico, cache-por-revisao]

requires:
  - phase: 12-gravacao
    provides: "medirTamanho (medir-gravacao.ts) e o molde da CLI gravacao:medir"
provides:
  - "montarEspacoGrande/semearEspacoGrande/limparEspacoGrande: Espaço sintético de ~6.500 Tarefas, determinístico, só em Postgres local"
  - "CLI só-leitura `npm run espaco:tamanho` (medirComposicao, formatarComposicao, lerArgumentosDoTamanho)"
  - "guarda por teste de quem escreve em plataforma.registros (ESCRITORES_PERMITIDOS), pré-condição do cache por revisão"
affects: [18-02, 18-03, 18-04, 18-07, 18-20]

actuals:
  tokens: 12500
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "CLI só-leitura: transação `begin transaction read only` + rollback, argumentos lidos por função pura antes de qualquer conexão"
    - "guarda por leitura do código-fonte (molde de regime-dos-chamadores.test.ts) com função de varredura pura provada com texto plantado"

key-files:
  created:
    - apps/api/src/testes/espaco-grande.ts
    - apps/api/src/testes/espaco-grande.test.ts
    - apps/api/src/observabilidade/tamanho-do-espaco.ts
    - apps/api/src/observabilidade/tamanho-do-espaco.cli.ts
    - apps/api/src/observabilidade/tamanho-do-espaco.test.ts
    - apps/api/src/persistencia/escritores-de-registros.test.ts
  modified:
    - apps/api/package.json
    - apps/api/src/observabilidade/CONTEXT.md
    - apps/api/src/testes/CONTEXT.md

key-decisions:
  - "A Lista Solicitações de pagamento não existe no seed: o gerador a clona da de Contas a pagar com o id fixo de estruturas-fixas (as Tarefas dela usam moldes de Contas a pagar)."
  - "Lista comum escolhida: lst_ativacao (a de mais Tarefas fora da Pasta do Financeiro, fld_financeiro); a Lista arquivada opcional clona a comum e leva 30 Tarefas ativas."
  - "medirComposicao aceita um PoolClient opcional para os testes conferirem as instruções; medirTamanho segue em conexão própria (já é read only)."
  - "A leitura dos argumentos mora em tamanho-do-espaco.ts (lerArgumentosDoTamanho) e roda ANTES de carregarEnv(): sem --workspace= a CLI sai 2 sem ler o ambiente nem abrir conexão."

patterns-established:
  - "Espaço sintético para gates de escala: ids base 36 acima de maiorIdDe(buildSeed()), sem sorteio nem relógio"
  - "Lista fechada de escritores de uma tabela, com o motivo de cada um, guardada por teste que lê o código-fonte"

requirements-completed: [D-18-11, D-18-12, D-18-13]

coverage:
  - id: D1
    description: "montarEspacoGrande monta 6.504 Tarefas ativas (2.861/1.700/1.500/443), 5-7 Atividades por Tarefa, ids base 36 únicos acima do seed, determinístico, ~1,5 KB por Tarefa; semearEspacoGrande recusa banco remoto"
    requirement: "D-18-12"
    verification:
      - kind: unit
        ref: "apps/api/src/testes/espaco-grande.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "CLI espaco:tamanho só lê (read only + rollback), imprime só números e ids de Lista, sai 2 sem --workspace= ou com chave desconhecida antes de abrir conexão, e a contagem bate com a do estado semeado"
    requirement: "D-18-13"
    verification:
      - kind: integration
        ref: "apps/api/src/observabilidade/tamanho-do-espaco.test.ts (Postgres de Docker 55801)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Nenhum arquivo de produção fora de ESCRITORES_PERMITIDOS escreve em plataforma.registros; a guarda acusa uma escrita plantada com arquivo e linha"
    requirement: "D-18-11"
    verification:
      - kind: unit
        ref: "apps/api/src/persistencia/escritores-de-registros.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "O que o dono vê quando roda espaco:tamanho em produção (a distribuição real por Lista, hipótese A2 da pesquisa)"
    requirement: "D-18-13"
    verification: []
    human_judgment: true
    rationale: "Só o dono roda o comando contra o ws_n1 real; nenhum teste enxerga produção."

duration: 10min
completed: 2026-11-27
plan_head_before: 7f52791d669796fbf6a236673fd71b3c2b49cfda
plan_head_after: 1064a4eeafeda3f50692b42ad39ab7aec345bdda
commits: 3
status: complete
---

# Phase 18 Plan 01: Medir antes de cortar (Wave 0) Summary

**Espaço sintético determinístico de ~6.500 Tarefas para os gates de escala, CLI só-leitura `espaco:tamanho` para o dono medir a composição real do `ws_n1`, e uma guarda por teste que fecha a lista de quem escreve em `plataforma.registros` (pré-condição do cache por revisão).**

## Performance

- **Duration:** ~10 min
- **Started:** 2026-11-27T08:48Z (aprox.)
- **Completed:** 2026-11-27T08:58Z
- **Tasks:** 3
- **Files modified:** 9 (6 criados, 3 alterados)

## Accomplishments

- `montarEspacoGrande()` devolve o seed mais 6.504 Tarefas ativas (Contas a pagar 2.861, Solicitações de pagamento 1.700, Contas a receber 1.500, `lst_ativacao` 443), 5 a 7 Atividades por Tarefa nova e ~1,5 KB de JSON por Tarefa; com `{ arquivadas, naLixeira, listaArquivada }` acrescenta o que os planos de corte do arquivado precisam. Semeado num Postgres local (default + 300 arquivadas + 100 na lixeira + Lista arquivada): 49.205 registros em ~7 s, 22 MB de texto (Tarefas 11,8 MB, Atividade 10,3 MB).
- `npm run espaco:tamanho -w @n1/api -- --workspace=<id> [--json]`: cinco consultas numa transação `read only`, relatório em pt-BR só com números e ids de Lista. Rodada contra o Espaço grande local, imprimiu registros por coleção, Tarefas por ciclo de vida, Tarefas e KB por Lista e a Atividade de Tarefa (99,9% do total). Sem `--workspace=` sai 2.
- `escritores-de-registros.test.ts` lê `apps/api/src` e acusa, com `arquivo:linha`, qualquer escrita em `plataforma.registros` fora de `ESCRITORES_PERMITIDOS`. A varredura real não achou nenhum escritor fora dos três previstos (`persistencia/repositorio.ts`, `testes/banco-crm.ts`, `migracao-crm/guardar.ts`).

## Task Commits

1. **Task 1 (tracer): Espaço grande semeado num Postgres local e medido pela CLI só-leitura** - `8a69a0c` (feat)
2. **Task 2: forma do Espaço grande sem banco e guarda dos escritores de `plataforma.registros`** - `75a0ff9` (test)
3. **Task 3: CONTEXT de observabilidade e testes** - `1064a4e` (docs)

**Plan metadata:** commit `docs(18-01): complete ...` (SUMMARY, STATE, ROADMAP).

## Files Created/Modified

- `apps/api/src/testes/espaco-grande.ts` - gerador do Espaço sintético, `semearEspacoGrande` (recusa banco não local), `limparEspacoGrande`
- `apps/api/src/testes/espaco-grande.test.ts` - forma do Espaço, sem banco (contagens, Atividade, ids, determinismo, peso médio, recusa de banco remoto)
- `apps/api/src/observabilidade/tamanho-do-espaco.ts` - `medirComposicao`, `formatarComposicao`, `lerArgumentosDoTamanho`, `ArgumentoInvalido`
- `apps/api/src/observabilidade/tamanho-do-espaco.cli.ts` - a CLI (saída 0/2/1)
- `apps/api/src/observabilidade/tamanho-do-espaco.test.ts` - argumentos, CLI como processo (sem banco) e composição contra Postgres local
- `apps/api/src/persistencia/escritores-de-registros.test.ts` - a guarda
- `apps/api/package.json` - script `espaco:tamanho`
- `apps/api/src/observabilidade/CONTEXT.md`, `apps/api/src/testes/CONTEXT.md` - seções novas

## Decisions Made

- A Lista Solicitações de pagamento não existe no seed (nasce por `solicitacoes:configurar`): o gerador a clona da de Contas a pagar com o id fixo e as Tarefas dela usam moldes de Contas a pagar. É o único id novo fora do padrão `prefixo_xxxxxx`, por ser endereçado por id no código.
- Lista comum escolhida: `lst_ativacao` (a de mais Tarefas fora de `fld_financeiro`, que é a Pasta de Contas a pagar e Contas a receber).
- `medirComposicao(workspaceId, cliente?)` aceita um cliente para os testes gravarem as instruções; `medirTamanho` segue em conexão própria (já é só-leitura, com teste próprio).
- Os argumentos são lidos por uma função pura antes de `carregarEnv()`, então `sai 2 antes de qualquer conexão` vale também para o ambiente: nem o `.env` é lido.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Comentário de cabeçalho quebrava o critério de aceite**
- **Found during:** Task 1 (critério `grep -cE "Math\.random|Date\.now"` = 0)
- **Issue:** o cabeçalho de `espaco-grande.ts` citava `Math.random` por extenso, e a contagem dava 1.
- **Fix:** reescrito sem os nomes ("nenhum sorteio, nenhum relógio").
- **Files modified:** apps/api/src/testes/espaco-grande.ts
- **Verification:** contagem 0; verify da Task 1 reexecutado e verde depois.
- **Committed in:** `8a69a0c`

### Desvios de processo (não de código)

- **TDD:** as três tarefas levam `tdd="true"`/tracer, mas o plano é `type: execute` e os testes foram escritos junto com (e logo depois de) a implementação, no mesmo commit da tarefa, sem commit RED separado e sem evidência de RED. Cada teste passou de primeira; a guarda de escritores tem o caso "plantado" que prova que ela morde, e o teste que cria um escritor permitido sumido protege a lista contra apodrecer. Não há `## TDD Gate Compliance` porque o plano não é `type: tdd`.
- **Lint:** `apps/api` não tem configuração de ESLint (o `check` do workspace é `tsc --noEmit` + testes); só o `tsc` foi rodado (limpo).

---

**Total deviations:** 1 auto-fixed (1 bug de texto em comentário) + 2 desvios de processo registrados
**Impact on plan:** nenhum no escopo; o código e os testes são os do plano.

## Issues Encountered

- Um comando meu de inspeção do seed ficou preso lendo o stdin (um `cat > arquivo` sem entrada) e foi encerrado; nada foi alterado no repositório por ele. O arquivo temporário de inspeção do seed foi apagado antes de qualquer commit.
- `espaco-grande.ts` e `tamanho-do-espaco.ts` foram alterados em disco por fora entre as minhas leituras (os avisos do ambiente); considerei o estado em disco como o atual e os verifies finais rodaram sobre ele.

## Achados para os próximos planos

- A guarda dos escritores não achou nenhum escritor de produção fora da lista prevista no plano (nada a registrar além dos três). O 18-04 deve invalidar o cache em `semear` (já consta no motivo registrado) e os testes que escrevem direto no SQL precisam de `CACHE_DO_ESPACO=off` (18-03).
- A hipótese A2 (distribuição por Lista) continua hipótese até o dono rodar `espaco:tamanho` em produção; se divergir, ajustar `ESPACO_GRANDE_PADRAO`.

## Known Stubs

None - nenhum stub; o Espaço grande é dado sintético intencional, só para testes, e `semearEspacoGrande` recusa qualquer banco que não seja local.

## Threat Flags

None - sem superfície nova de rede, auth ou schema. T-18-01 (CLI só lê: `read only` + teste das instruções e do `25006` do Postgres), T-18-02 (só números e ids de Lista: teste procura títulos na saída) e T-18-03 (`semearEspacoGrande` recusa host não local, inclusive `?host=`) estão mitigados e provados por teste; T-18-SC: nenhum pacote instalado.

## User Setup Required

None - nenhuma configuração externa. (O dono roda `espaco:tamanho` em produção quando quiser; o comando literal está em `apps/api/src/observabilidade/CONTEXT.md`.)

## Next Phase Readiness

- Pronto para o 18-02 e os demais da onda 1: o Espaço grande e a guarda existem; `npm run espaco:tamanho` espera o dono para trocar a hipótese A2 por dado.
- Nada bloqueando.

## Verification

- Task 1: `docker run crm-n1-pg-1801` (porta 55801, postgres:16) + `migrar` + `vitest run src/observabilidade/tamanho-do-espaco.test.ts` + `tsc --noEmit`: 9/9, bloco de banco executado (não pulado), exit 0; container removido.
- Task 2: `DATABASE_URL= DATABASE_URL_MIGRACAO= vitest run src/testes/espaco-grande.test.ts src/persistencia/escritores-de-registros.test.ts` + `tsc --noEmit`: 16/16, exit 0.
- Task 3: `grep -c "espaco:tamanho"` (observabilidade/CONTEXT.md) = 2 e `grep -c "montarEspacoGrande"` (testes/CONTEXT.md) = 1.
- Nenhum comando tocou o `.env` nem o banco de produção.

## Self-Check: PASSED

---
*Phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar*
*Completed: 2026-11-27*
