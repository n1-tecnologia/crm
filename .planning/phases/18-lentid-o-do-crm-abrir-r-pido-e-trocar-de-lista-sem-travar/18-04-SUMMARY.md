---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 04
subsystem: api
tags: [cache, gravacao, revisao, leitura-condicional, medicao, vitest, postgres]

requires:
  - phase: 18-03
    provides: "cache-do-espaco.ts (consultar/guardar/invalidar, TTL, teto, congelamento), sqlDeHidratarSeMudou e a linha leitura medida"
  - phase: 13
    provides: "executar() em DUAS idas ao banco (lote de entrada e lote de saída)"
provides:
  - "executar() no regime travado usa o Espaço em cache: 3ª instrução do lote de entrada é sqlDeHidratarSeMudou, 0 linhas = a operação roda sobre structuredClone do estado guardado (2 idas, sem estadoDasLinhas)"
  - "cache-do-espaco.ts: aplicarGravacao avança a entrada para a revisão nova depois do commit, aplicando o PlanoDeGravacao ao estado imaculado"
  - "MedicaoDaExecucao.cache (hit, miss, ttl, desligado) na linha gravacao medida; gravacao:medir imprime acerto do cache"
  - "semear() invalida a entrada do Espaço"
affects: [18-05]

actuals:
  tokens: 15000
  tasks: 2
  commits: 4

tech-stack:
  added: []
  patterns:
    - "leitura condicional na mesma mensagem da trava: a revisão comparada é a da linha travada, então ninguém muda o Espaço entre a trava e a leitura"
    - "a entrada nunca é mutada: a operação recebe um clone, e a entrada nova nasce de cópias das coleções tocadas"
    - "depois do commit nada lança: aplicarGravacao dentro de try, e a falha vira invalidar"

key-files:
  created:
    - apps/api/src/persistencia/unidade-de-trabalho-cache.test.ts
  modified:
    - apps/api/src/persistencia/unidade-de-trabalho.ts
    - apps/api/src/persistencia/cache-do-espaco.ts
    - apps/api/src/persistencia/repositorio.ts
    - apps/api/src/persistencia/unidade-de-trabalho.test.ts
    - apps/api/src/persistencia/CONTEXT.md
    - apps/api/src/rotas/operacoes-medicao.test.ts
    - apps/api/src/rotas/CONTEXT.md
    - apps/api/src/observabilidade/medicao-da-gravacao.ts
    - apps/api/src/observabilidade/medicao-da-gravacao.test.ts
    - apps/api/src/observabilidade/CONTEXT.md

key-decisions:
  - "aplicarGravacao constrói a entrada nova SEM mutar a capturada, mesmo sem congelamento: copia o objeto de estado, as coleções tocadas e os Map delas, e compartilha o resto. Mutar em lugar economizaria a cópia, mas a entrada antiga pode estar nas mãos de um leitor em voo (GET /estado), e a cópia custa só o tamanho das coleções tocadas."
  - "guardadaEm NÃO é renovado pela gravação: a validade de 60 s protege de quem escreve por fora de executar(), e uma gravação nossa não diz nada sobre eles."
  - "Remover uma entidade única (workspace, inbox) invalida em vez de aplicar: o que hidratar() deixaria no estado é um detalhe de COLECOES que não vale replicar."
  - "A gravação nunca cria a entrada, e quando há entrada mas a leitura condicional traz linhas (revisão mudou por fora) o motivo é miss e a entrada é invalidada depois do commit."
  - "acc.cache vale desde a consulta ao cache, não só depois da leitura: um conflito de trava ou uma exceção na entrada também dizem o que o cache tinha."

patterns-established:
  - "Toda gravação confirmada do lote de saída chama depoisDoCommit: aplica com a entrada capturada, ou invalida sem ela."

requirements-completed: [D-18-11, D-18-13]

duration: 10min
completed: 2026-11-27
plan_head_before: 98131fae8d375a0fe90270507963329e884af14b
plan_head_after: 5717880d0309af1dc2d3818cdd9f8244d187b9fa
commits: 4
status: complete

coverage:
  - id: D1
    description: "Com o Espaço em cache, executar() faz 2 idas, mede cache hit e linhasLidas 0, grava, e a entrada avança para a revisão devolvida pelo update sem tocar a entrada antiga; sem entrada é miss (e a gravação não a cria), com a entrada vencida é ttl"
    requirement: "D-18-11"
    verification:
      - kind: integration
        ref: "apps/api/src/persistencia/unidade-de-trabalho-cache.test.ts#com a entrada guardada: 2 idas, `hit`, 0 linhas lidas, e a entrada avança para a revisão devolvida pelo update"
        status: pass
      - kind: integration
        ref: "apps/api/src/persistencia/unidade-de-trabalho-cache.test.ts#sem entrada: `miss`, 2 idas, e a gravação NÃO cria a entrada; com a entrada vencida: `ttl`"
        status: pass
    human_judgment: false
  - id: D2
    description: "Depois de 20 gravações variadas, todas hit (criar, renomear, comentar, mudar Status, mover de Lista, lixeira, eliminar), o cache é igual ao que hidratar() lê: cada registro por canonico, as ordens e a ordem de cada lista"
    requirement: "D-18-11"
    verification:
      - kind: integration
        ref: "apps/api/src/persistencia/unidade-de-trabalho-cache.test.ts#vinte gravações seguidas, todas `hit`: o cache fica igual ao que hidratar() lê (registro a registro, ordens e listas)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Recusa do domínio (inclusive depois de mutar), exceção e conflito 55P03 não mexem na entrada nem a contaminam; escritor externo (revisão maior) faz a operação rodar sobre o registro novo; otimista, aoConfirmar e semear() invalidam"
    requirement: "D-18-11"
    verification:
      - kind: integration
        ref: "apps/api/src/persistencia/unidade-de-trabalho-cache.test.ts (recusa e exceção, conflito 55P03, escritor de outro processo, otimista, aoConfirmar, semear)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Com CACHE_DO_ESPACO=off a mensagem de entrada é texto por texto a de antes da Fase 18; ligado e com entrada leva a leitura condicional"
    requirement: "D-18-11"
    verification:
      - kind: integration
        ref: "apps/api/src/persistencia/unidade-de-trabalho-cache.test.ts#a mensagem de entrada: com o cache desligado é a de antes da Fase 18; ligado e com entrada leva a leitura condicional"
        status: pass
    human_judgment: false
  - id: D5
    description: "Toda linha gravacao medida (200, recusa, 409, 500) traz medicao.cache, o corpo e os cabeçalhos seguem sem medicao; gravacao:medir lê linhas com e sem o campo e imprime acerto do cache como hits/amostras"
    requirement: "D-18-13"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/operacoes-medicao.test.ts (200, recusa, 409, 500)"
        status: pass
      - kind: unit
        ref: "apps/api/src/observabilidade/medicao-da-gravacao.test.ts#o acerto do cache (Fase 18, D-18-13)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Quanto a gravação ganha em produção (Chicago a Oregon, Espaço de ~25 MB, 1536 MB de memória) e se a taxa de acerto em uso real é alta"
    requirement: "D-18-11"
    verification: []
    human_judgment: true
    rationale: "Nada foi publicado nem medido contra o banco de produção. O número real é o que o dono lê nas linhas gravacao medida do journalctl depois da publicação. A medida local (abaixo) não promete o ganho de produção."
---

# Phase 18 Plan 04: Cache do Espaço na gravação Summary

**`executar()` no regime `travado` continua em duas idas ao banco, mas a 3ª instrução do lote de entrada vira a leitura condicional por revisão: com o Espaço em cache e a revisão travada igual à guardada, a operação roda sobre um `structuredClone` do estado guardado, e depois do `commit` a entrada avança aplicando o plano de gravação, ficando idêntica ao que `hidratar()` leria.**

## Performance

- **Duration:** ~10 min
- **Started:** 2026-11-27T09:25Z
- **Completed:** 2026-11-27T09:36Z
- **Tasks:** 2 (a 1 é o tracer)
- **Files modified:** 11 (1 criado, 10 alterados)

## Accomplishments

- `abrirTravado` captura a entrada do cache antes do envio e manda `sqlDeHidratarSeMudou(espaco, revisaoGuardada)` como 3ª instrução. Voltou vazia e a trava achou o Espaço: confere `revisao travada === entrada.revisao` (senão lança, invariante quebrado), clona o estado guardado e segue; `acc.cache = "hit"`, `linhasLidas: 0`, `hidratarMs` mede só o clone. Voltou com linhas: o caminho de sempre, `miss`. Com o cache desligado a mensagem é texto por texto a de antes (comparada com a marca sorteada do literal normalizada).
- `aplicarGravacao(ws, { entrada, revisaoNova, plano })` (`cache-do-espaco.ts`): só age se a entrada atual é a capturada e `revisaoNova === revisao + 1`, senão invalida. Aplica `upserts` (`JSON.parse(json)`, `original`, `ordem`, lista reordenada por `ordem` como `hidratar()`) e `removidos` sobre cópias das coleções tocadas. Chamada depois do `commit`, dentro de `try` (nada lança depois de um `commit` confirmado; a falha vira `invalidar`).
- Evento de saída, `aoConfirmar` e `otimista` invalidam depois do `commit`; recusa, exceção, conflito 55P03 e `rollback` não tocam o cache; `semear()` invalida.
- `MedicaoDaExecucao.cache` (`hit`, `miss`, `ttl`, `desligado`) na linha `gravacao medida`, sem conteúdo; `resumirGesto` soma `acertoDoCache` e o relatório de `gravacao:medir` imprime `acerto do cache: <hits>/<amostras>` só quando alguma linha traz o campo.
- Teste de paridade: depois de 20 gravações variadas, todas `hit`, cada registro (`canonico`), as ordens e a ordem de cada lista do cache são iguais às de `hidratar()`.
- CONTEXT: `observabilidade/` (os dois `journalctl` e o que cada campo responde), `persistencia/` (a gravação pelo cache) e `rotas/` (campo na linha).

## Task Commits

1. **Task 1 (tracer), RED:** `7bb5fad` (test) 9 casos contra Postgres, 8 falham; `MedicaoDaExecucao.cache` entra como esqueleto (sempre `desligado`) para os testes carregarem.
2. **Task 1 (tracer), GREEN:** `3389f5f` (feat) leitura condicional na entrada, `aplicarGravacao`, invalidações, `semear`.
3. **Task 2, RED:** `c535496` (test) os casos de `acertoDoCache` falham; os da linha de rota já passam (o campo flui por `...medicao`).
4. **Task 2, GREEN:** `5717880` (feat) `acertoDoCache`, o relatório, `acc.cache` desde a consulta e os três CONTEXT.

**Plan metadata:** commit `docs(18-04): complete ...` (SUMMARY, STATE, ROADMAP).

## Decisions Made

Ver `key-decisions`. A pedido do plano, a decisão "copiar ou mutar em lugar" ficou registrada: copiar. A medida local (Postgres 16 em Docker, Espaço do tamanho da pesquisa: 46 mil registros; 5 gravações de uma Tarefa): **2068 ms com o cache desligado contra 1392 ms ligado** (~135 ms a menos por gravação). `inicioMs` foi de ~120 para ~2 ms e `hidratarMs` de ~127 para ~88 ms (agora é o clone). O `aplicarGravacao` está dentro do total e não alterou o resultado de forma visível. Sem promessa de ganho em produção.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Teste antigo lista as chaves de `MedicaoDaExecucao`**
- **Found during:** Task 1 (regressão de `src/persistencia`)
- **Issue:** `unidade-de-trabalho.test.ts` ("o tempo de lerDoCrm soma em hidratarMs...") compara as chaves da medição com uma lista fixa; o campo novo `cache` do plano a quebrava.
- **Fix:** `"cache"` entrou na lista e o título diz que o campo é da Fase 18; o que o teste protege (lerDoCrm não ganha campo) continua.
- **Files modified:** `apps/api/src/persistencia/unidade-de-trabalho.test.ts`
- **Commit:** `3389f5f`

### Arquivos fora de `files_modified`

- `apps/api/src/persistencia/CONTEXT.md`: o parágrafo do 18-03 dizia "esta fase só LÊ pelo cache"; passou a apontar para a subseção nova "A gravação pelo cache (Fase 18, 18-04)".
- `apps/api/src/rotas/CONTEXT.md`: o campo `cache` entra na lista da linha `gravacao medida`.
- `apps/api/src/persistencia/unidade-de-trabalho.test.ts`: acima.

### Desvios de processo (não de código)

- **TDD tracer (Task 1) e TDD (Task 2):** o RED da Task 1 roda sobre o esqueleto do campo `cache`; o RED da Task 2 deixa o `tsc` falhando em `acertoDoCache` (o tipo ainda não existe), e só o campo opcional `cache` de `MedicaoLida` foi adiantado. Os casos da linha de rota da Task 2 nascem passando (caracterização: o campo já flui pelo spread de `operacoes.ts` desde a Task 1). O classificador `gsd_run check tdd-red-evidence` não foi usado: o plano é `type: execute`.
- **Lint:** `apps/api` não tem ESLint próprio; só `tsc --noEmit` (limpo).

---

**Total deviations:** 1 auto-fixed (Rule 3), 3 arquivos fora da lista, 2 de processo.
**Impact on plan:** nenhum no escopo.

## Issues Encountered

- A marca do literal entre dólares (`$n1_<12 hex>$`) é sorteada a cada uso; o teste da mensagem de entrada normaliza a marca antes de comparar.
- `sed -i` do macOS exige `-i ''`; trocado por edição em Python.

## Achados para os próximos planos

- **18-05:** depois de uma gravação a entrada nova nasce com `porMembro` vazio (os recortes recomeçam); `guardadaEm` é herdado, então uma sequência de gravações não adia a releitura de 60 s.
- O que sobra de grande na gravação é `planejarGravacao` (`canonico` de todos os registros, ~145 ms em `gravarMs` no Espaço de 46 mil registros). Este plano não o toca; com o cache a gravação já guarda o `original` canônico, então uma diferença só dos registros que a operação tocou seria o próximo corte, fora do escopo daqui.
- Uma entrada que o cache descarta por teto de registros no meio de uma gravação faz `aplicarGravacao` invalidar (a entrada atual não é mais a capturada): é um `miss` na gravação seguinte, nunca estado velho.
- `semear()` não sobe a revisão: invalidar a entrada antes do `commit` de quem o chama deixa uma janela em que uma leitura reguarda o estado de antes; a validade de 60 s a fecha. Quem semeia um Espaço que já tem leitores deve esperar isso (bootstrap e importação, não a tela).

## Known Stubs

None.

## Threat Flags

None - sem superfície nova de rede, auth ou schema. T-18-11 (operação sobre estado velho): leitura condicional depois da trava na mesma mensagem, conferência `daTrava.revisao === entrada.revisao`, teste de escritor externo. T-18-12 (recusa, conflito ou exceção contaminando o cache): a operação recebe `structuredClone`, o cache só avança depois de `commit` e a partir da entrada capturada, congelamento nos testes (inclusive recusa que muta e depois recusa). T-18-13 (cache divergente do banco): paridade `canonico` depois de 20 gravações; `otimista`, evento e `aoConfirmar` invalidam em vez de aplicar. T-18-SC: nenhum pacote instalado.

## User Setup Required

None - nada foi publicado. Depois de publicar a API, o dono lê a medida com `sudo journalctl --no-pager -u n1-crm-api.service -n 80 | grep -E "leitura medida|gravacao medida"`.

## Next Phase Readiness

- Pronto para o 18-05 (a carga recortada sobre `lerEspacoParaMembro`/`memoDoMembro`).
- Nada bloqueando.

## Verification

- Task 1 (comando do plano, Postgres 16 próprio `crm-n1-pg-1804`, porta 55804, migrado por `npm run migrar`): `unidade-de-trabalho-cache`, `-em-lote`, `-concorrencia`, `-trava` e `persistencia.test.ts`: 5 arquivos, 51 testes, nenhum pulado; `tsc --noEmit` limpo.
- Task 2 (`DATABASE_URL=` vazio): `operacoes-medicao.test.ts` e `medicao-da-gravacao.test.ts`: 30 testes passam; `tsc --noEmit` limpo.
- Regressão no mesmo Postgres: `src/persistencia`, `src/observabilidade`, `src/rotas`, `src/e2e` e `src/seguranca`: 133 arquivos passam, 2 pulados (já pulavam), 1567 testes passam, 2 esperados a falhar, 19 pulados, 1 todo.
- Critérios de aceite: `sqlDeHidratarSeMudou` em `unidade-de-trabalho.ts` = 3; `aplicarGravacao` = 3; `readonly cache: MotivoDoCache` = 1; `invalidar` em `repositorio.ts` = 1; `acertoDoCache` em `medicao-da-gravacao.ts` = 3; `leitura medida` em `observabilidade/CONTEXT.md` = 2.
- O container `crm-n1-pg-1804` foi removido; nenhum comando tocou `.env`, banco de produção ou serviço remoto. A suíte inteira de `apps/api` (13-17 min) não foi rodada.

## Self-Check: PASSED
