---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 03
subsystem: api
tags: [cache, revisao, leitura-condicional, medicao, vitest, postgres]

requires:
  - phase: 18-01
    provides: "Guarda de escritores de plataforma.registros (escritores-de-registros.test.ts) que justifica o TTL de 60 s"
  - phase: 18-02
    provides: "visibilidadePara em O(N): o recorte por Membro que o cache lembra"
provides:
  - "cache-do-espaco.ts: criarCacheDoEspaco/cacheDoEspaco() com LRU por registros, validade de 60 s, um voo só, memo por Membro e congelamento de teste"
  - "leitura-do-espaco.ts: sqlDeHidratarSeMudou, lerEspaco, lerEspacoParaMembro (uma ida ao banco, 0 linhas quando a revisão é a guardada)"
  - "rotas/leitura-medida.ts: responderComMedida e a linha de log leitura medida (D-18-13)"
  - "GET /estado e GET /anexos/:fileId/url leem pelo cache; CACHE_DO_ESPACO=off desliga"
affects: [18-04, 18-05]

actuals:
  tokens: 13200
  tasks: 3
  commits: 6

tech-stack:
  added: []
  patterns:
    - "leitura condicional por revisão: where w.revisao <> <guardada> na mesma ida, 0 linhas = hit"
    - "memo por Membro dentro da entrada do cache (chave memberId, no máximo 64, a menos usada sai)"
    - "linha de medição por leitura, irmã da gravacao medida: só números e o motivo do cache"

key-files:
  created:
    - apps/api/src/persistencia/cache-do-espaco.ts
    - apps/api/src/persistencia/cache-do-espaco.test.ts
    - apps/api/src/persistencia/leitura-do-espaco.ts
    - apps/api/src/rotas/leitura-medida.ts
    - apps/api/src/rotas/estado-cache.test.ts
  modified:
    - apps/api/src/rotas/estado.ts
    - apps/api/src/testes/ambiente-de-teste.ts
    - apps/api/src/persistencia/CONTEXT.md
    - apps/api/src/rotas/CONTEXT.md

key-decisions:
  - "guardar devolve undefined quando a entrada não ficou (revisão menor que a guardada, ou maior que o teto): quem leu usa o estado que acabou de ler, sem memo, em vez de uma entrada que não é a dele."
  - "Uma entrada nova do mesmo Espaço sempre tira a anterior antes de checar o teto: a antiga é de uma revisão que já passou e não deve ocupar memória só porque a nova é grande demais."
  - "responderComMedida serializa com JSON.stringify e envia a string com o content-type padrão do Fastify (application/json; charset=utf-8): o corpo é byte a byte o mesmo de antes, provado por comparação com o cache desligado."
  - "O congelamento profundo só cobre objetos e arrays; os Map de original e ordem ficam como estão (a gravação do 18-04 os copia)."

patterns-established:
  - "Todo leitor do Espaço passa por lerEspaco/lerEspacoParaMembro; o estado devolvido é do cache e não pode ser mutado (18-04 recebe cópia)."

requirements-completed: [D-18-11, D-18-13]

duration: 13min
completed: 2026-11-27
plan_head_before: 226eb4addd0e673db0407d5a4e19cbc5ea167b82
plan_head_after: 738ce1e5b517905bcce18e92585ddd82a4feff20
commits: 6
status: complete

coverage:
  - id: D1
    description: "A 1ª leitura é miss, a 2ª sem gravação é hit com 0 linhas e o mesmo objeto, e depois de a revisão subir no SQL a 3ª é miss com o estado relido"
    requirement: "D-18-11"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado-cache.test.ts#miss na primeira leitura, hit na segunda (0 linhas, o mesmo objeto) e miss de novo depois de a revisão subir"
        status: pass
    human_judgment: false
  - id: D2
    description: "GET /estado devolve o mesmo corpo (string) com o cache ligado (miss e hit) e desligado, para Proprietário, A e B; B nunca recebe o que só A vê; dois Espaços alternados não trocam estado"
    requirement: "D-18-11"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado-cache.test.ts (corpo igual, B nunca recebe o que só A vê, dois Espaços lidos alternadamente)"
        status: pass
    human_judgment: false
  - id: D3
    description: "GET /anexos/:fileId/url passa pelo cache e continua 404 para quem não vê a Tarefa e 409 para quem vê um anexo de protótipo"
    requirement: "D-18-11"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado-cache.test.ts#GET /anexos/:fileId/url passa pelo cache e segue com 404 para quem não vê a Tarefa"
        status: pass
      - kind: integration
        ref: "apps/api/src/rotas/estado.test.ts (casos antigos de POSC-08 e FUND-07, sem edição)"
        status: pass
    human_judgment: false
  - id: D4
    description: "O cache é seguro: teto por registros com o menos usado saindo, entrada grande demais não entra, validade de 60 s, revisão que não regride, um voo só (inclusive na falha), no máximo 64 memos, CACHE_DO_ESPACO=off e estado congelado nos testes"
    requirement: "D-18-11"
    verification:
      - kind: unit
        ref: "apps/api/src/persistencia/cache-do-espaco.test.ts (16 casos: teto, validade, um voo só, memoDoMembro, desligado, congelado)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Toda leitura de GET /estado escreve UMA linha leitura medida com as nove medidas, bytes igual ao corpo, hit com 0 linhas e visibilidadeMs 0; nada vai ao corpo nem a cabeçalho; a linha não tem título, nome nem frase privada"
    requirement: "D-18-13"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/estado-cache.test.ts#a linha leitura medida (D-18-13) (4 casos)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Quanto o cache tira do tempo de abrir o CRM em produção (a pesquisa estima 0,6 a 0,9 s de CPU e a releitura de ~25 MB por requisição) e se o teto de 150.000 registros cabe nos 1536 MB"
    requirement: "D-18-11"
    verification: []
    human_judgment: true
    rationale: "Nada foi publicado nem medido contra o banco de produção; o número real é o que o dono lê na linha leitura medida do journalctl depois da publicação. Sem promessa de ganho (Risco 3 da pesquisa)."
---

# Phase 18 Plan 03: Cache do Espaço por revisão na leitura Summary

**`GET /estado` e `GET /anexos/:fileId/url` leem o Espaço por uma consulta condicional (`where w.revisao <> <guardada>`, uma ida): com a revisão igual a api usa o `EstadoHidratado` guardado e o recorte do Membro já calculado, e cada leitura deixa no log a linha `leitura medida` com o motivo do cache e os tempos.**

## Performance

- **Duration:** ~13 min
- **Started:** 2026-11-27T09:08Z (aprox.)
- **Completed:** 2026-11-27T09:21Z
- **Tasks:** 3
- **Files modified:** 9 (5 criados, 4 alterados)

## Accomplishments

- `cache-do-espaco.ts`: um mapa em ordem de uso (LRU) por Espaço, com o teto somando os registros de `original` (padrão 150.000, `CACHE_DO_ESPACO_MAX_REGISTROS`), validade de 60 s conferida na consulta (sem temporizador), `guardar` que nunca regride a revisão, `unicoVoo` (uma promessa por Espaço, solta ao terminar ou falhar), `memoDoMembro` (no máximo 64 chaves por entrada) e congelamento profundo iterativo sob `CACHE_DO_ESPACO_CONGELAR=1`. O relógio é injetável e o teste usa `relogioFixo`.
- `leitura-do-espaco.ts`: `sqlDeHidratarSeMudou` (igual a `sqlDeHidratar` sem revisão; com ela acrescenta ` and w.revisao <> N` com o número truncado), `lerEspaco` (desligado, `hit`, `miss`, `ttl`) e `lerEspacoParaMembro`, que guarda o recorte de `visibilidadePara` por `memberId` na entrada. `visibilidadeMs` é 0 quando o recorte veio do memo.
- `GET /estado` e `GET /anexos/:fileId/url` passaram a usar essas funções; `GET /estado/revisao` não mudou. `ambiente-de-teste.ts` faz `process.env.CACHE_DO_ESPACO ??= "off"` com o porquê (43 arquivos escrevem em `plataforma.registros` no SQL, sem subir a revisão); os testes do cache o ligam com `vi.stubEnv`.
- `leitura-medida.ts`: `responderComMedida` serializa, mede, conta os bytes e escreve `"leitura medida"` com `{ rota, medicao }`. O corpo sai idêntico (comparado string a string com o cache desligado).
- `persistencia/CONTEXT.md` ganhou "Cache por revisão (Fase 18)" (o que guarda, a leitura condicional, os quatro motivos, o TTL e o porquê, o teto e a memória, `CACHE_DO_ESPACO=off`, o padrão desligado nos testes e o `journalctl` literal) e uma linha na tabela de arquivos; `rotas/CONTEXT.md` ganhou o parágrafo irmão da linha de gravação.

## Task Commits

1. **Task 1 (tracer), RED:** `67075c3` (test) `sqlDeHidratarSeMudou`, miss/hit/miss, corpo igual, recorte por Membro, dois Espaços e anexos; 3 de 7 casos falham em asserção sobre um esqueleto neutro.
2. **Task 1 (tracer), GREEN:** `defc675` (feat) a leitura condicional, o cache mínimo, a rota e o padrão desligado nos testes.
3. **Task 2, RED:** `a5c35cd` (test) 8 de 16 casos do cache falham (teto, validade, revisão que regride, 65ª chave, congelamento).
4. **Task 2, GREEN:** `de89eaa` (feat) o cache completo.
5. **Task 3, RED:** `292f17e` (test) 3 de 4 casos da linha falham (a linha não existe).
6. **Task 3, GREEN:** `738ce1e` (feat) `responderComMedida`, `GET /estado` por ela e os dois CONTEXT.

**Plan metadata:** commit `docs(18-03): complete ...` (SUMMARY, STATE, ROADMAP).

## Decisions Made

Ver `key-decisions` no cabeçalho. Em resumo: `guardar` devolve `undefined` quando a entrada não ficou; a entrada anterior do mesmo Espaço sai antes do teste do teto; o corpo é serializado por `JSON.stringify` e enviado como string; o congelamento não cobre os `Map`.

## Deviations from Plan

### Auto-fixed Issues

None - o plano foi executado como escrito.

### Desvios de processo (não de código)

- **TDD tracer (Task 1) e TDD (Tasks 2 e 3):** o RED de cada tarefa foi feito sobre um esqueleto neutro (Task 1: módulos que lêem sem cache; Task 2: o cache mínimo da Task 1; Task 3: a ausência da linha) para os testes carregarem; as falhas são asserções do comportamento planejado (`expected 'desligado' to be 'miss'`, `expected [] to have a length of 1`, `expected function to throw an error`). Casos que já passavam sobre o esqueleto (corpo idêntico, `unicoVoo`, `memoDoMembro` básico) provam que a referência é a de antes. O classificador `gsd_run check tdd-red-evidence` não foi usado: o plano é `type: execute`, não `type: tdd`.
- **Task 1 (`<files>`):** `estado-cache.test.ts` e os dois módulos entraram já no RED (esqueleto), como no 18-02.
- **Arquivo fora de `files_modified`:** `apps/api/src/rotas/CONTEXT.md` ganhou um parágrafo (a linha `"leitura medida"` é contrato de rota, e o CONTEXT da camada o descreve para a linha de gravação).
- **Lint:** `apps/api` não tem ESLint próprio; só `tsc --noEmit` (limpo).

---

**Total deviations:** 0 de código, 4 de processo registrados.
**Impact on plan:** nenhum no escopo; o código e os testes são os do plano.

## Issues Encountered

- O `echo =====` do shell (zsh) falhou duas vezes ao imprimir separadores sem aspas; sem efeito no repositório.
- `timeout` não existe no macOS: o lote de testes de rotas, segurança e e2e foi rodado direto (ver Verification).

## Achados para os próximos planos

- **18-04 (gravação):** quem usa o estado do cache em `executar()` recebe uma CÓPIA de `state` e dos `Map` (`original`, `ordem`); sob `CACHE_DO_ESPACO_CONGELAR=1` uma mutação do objeto guardado lança `TypeError`. O congelamento não cobre os `Map`, então a cópia dos `Map` é obrigação do 18-04, não uma proteção do cache.
- `lerEspacoParaMembro` já devolve `inteiro` (o estado guardado, sem recorte) e a `entrada`, e `memoDoMembro` aceita chaves com sufixo `\u0000<nome>` para as leituras derivadas do 18-05 (a fatia por Lista).
- Dois pedidos simultâneos do mesmo Espaço compartilham a mesma leitura, inclusive a `medicao` (a linha dos dois pedidos mostra os mesmos tempos): é o preço de uma hidratação só.
- O cache nasce ligado em produção, mas só publica quando o dono mandar; `CACHE_DO_ESPACO=off` é o drop-in que desliga. A guarda `escritores-de-registros.test.ts` (18-01) passou junto com este plano.

## Known Stubs

None.

## Threat Flags

None - sem superfície nova de rede, auth ou schema; só leituras e uma linha de log. T-18-06 (cache servindo estado de outro Espaço ou recorte de outro Membro): chave só por `request.membro.workspaceId`, memo por `request.membro.id`, teste com dois Espaços e A/B. T-18-07: validação por revisão a cada leitura, TTL de 60 s e a guarda de 18-01. T-18-08: teto por registros com LRU, entrada grande demais não entra, um voo só, `CACHE_DO_ESPACO=off`. T-18-09: só leitura neste plano, congelamento nos testes. T-18-10: teste procura título de Tarefa, nome de Membro e frases privadas na linha e `medicao` no corpo e nos cabeçalhos. T-18-SC: nenhum pacote instalado.

## User Setup Required

None - nada foi publicado. Depois de publicar a API, o dono lê a medida com `sudo journalctl --no-pager -u n1-crm-api.service -n 80 | grep "leitura medida"`.

## Next Phase Readiness

- Pronto para o 18-04 (a gravação usa o mesmo cache, com cópia) e o 18-05 (a carga recortada sobre `lerEspacoParaMembro`/`memoDoMembro`).
- Nada bloqueando.

## Verification

- Task 1: Postgres 16 próprio (`crm-n1-pg-1803`, porta 55803, migrado por `npm run migrar`) com `vitest run src/rotas/estado-cache.test.ts src/rotas/estado.test.ts` + `tsc --noEmit`: passa (estado-cache executado, nenhum pulado).
- Task 2: `DATABASE_URL= DATABASE_URL_MIGRACAO= vitest run src/persistencia/cache-do-espaco.test.ts` + `tsc --noEmit`: 16 testes passam.
- Task 3: `estado-cache.test.ts`, `estado.test.ts`, `operacoes-medicao.test.ts` no mesmo Postgres: passam (30 testes) + `tsc --noEmit`.
- Conjunto final (mesmo Postgres): `estado-cache`, `estado`, `operacoes-medicao`, `cache-do-espaco`, `escritores-de-registros`: 5 arquivos, 51 testes, passam; `tsc --noEmit` limpo.
- Regressão nos arquivos que chamam `GET /estado`: `convites`, `log`, `operacoes-suspenso`, `membros`, `suspensao`, `seguranca/*`, `e2e/criar-conta`, `e2e/dois-servicos`, `e2e/falhas-injetadas`, `e2e/canais-fluxo`: 18 arquivos passam, 2 pulados (já pulavam), 169 testes passam. `e2e/lote-contas-a-pagar` (baseline de rede conhecida) e a suíte inteira de `apps/api` não foram rodadas.
- Critérios de aceite: `export function sqlDeHidratarSeMudou` = 1; `lerEspacoParaMembro` em `estado.ts` = 2; `CACHE_DO_ESPACO` em `ambiente-de-teste.ts` ≥ 1; `setInterval` em `cache-do-espaco.ts` = 0; `"leitura medida"` em `leitura-medida.ts` ≥ 1; "Cache por revisão (Fase 18)" e "CACHE_DO_ESPACO=off" no `CONTEXT.md` ≥ 1; os casos de `cache-do-espaco.test.ts` têm "teto", "validade", "um voo só", "desligado" e "congelado" no nome.
- O container `crm-n1-pg-1803` foi removido; nenhum comando tocou `.env`, banco de produção ou serviço remoto.

## Self-Check: PASSED
