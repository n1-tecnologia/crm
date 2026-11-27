---
phase: 18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar
plan: 10
subsystem: api
tags: [fastify, zod, cache-por-revisao, busca, digesto, paridade, vitest, postgres]

requires:
  - phase: 18-08
    provides: "buscarTarefas, validarFiltroDaBusca, usosDaConfiguracao, atividadeDeTarefas, digestoDoMembro, minhasTarefas, tarefasConcluidasDoMembro (as contas do domínio, com paridade já provada)"
  - phase: 18-09
    provides: "rotasDeTarefas, criarLeituraDeTarefas e o padrão cliente, lerEspacoParaMembro, responderComMedida"
provides:
  - "GET /tarefas: a Busca de Tarefas no servidor (q de 2 a 100, limite de 1 a 50, incluirArquivadas, responsavelId, tipoId, abertas)"
  - "GET /tarefas/digesto: o DigestoDoMembro (selo, barra global, Notificações, Início), lembrado por Membro, revisão e minuto"
  - "GET /tarefas/minhas e GET /tarefas/estatisticas: Minhas Tarefas paginadas com as seis contagens, e os instantes concluídos das duas janelas do período"
  - "GET /tarefas/usos, GET /tarefas/sucessao e GET /tarefas/atividade: as telas raras sob demanda (D-18-07)"
  - "criarConsultasDeTarefas (apps/api/src/servicos/tarefas/consultas.ts) e opcoes.tarefas.consultas"
  - "apps/api/src/testes/perfis-de-tarefas.ts: os sete perfis (inclui concessão direta e Campo Pessoa) para os testes de consulta"
affects: [18-14, 18-16, 18-17, 18-18, 18-20]

actuals:
  tokens: 18700
  tasks: 3
  commits: 6

tech-stack:
  added: []
  patterns:
    - "consulta de várias Listas: cliente -> lerEspacoParaMembro -> função pura do domínio sobre o estado recortado -> { corpo, medicao }; validação de tamanho no serviço (400 VALOR_INVALIDO com a frase do domínio), de forma no zod .strict()"
    - "o instante vem de um Relogio injetado (relogioDoSistema em produção), nunca de new Date(); o digesto é memoizado por Membro + revisão + minuto"
    - "prova de memo espiando a função do domínio com vi.mock + vi.fn(original): conta quantas vezes ela rodou"
    - "paridade por sete perfis contra a função do domínio sobre visibilidadePara do estado inteiro, com o cache desligado e ligado"

key-files:
  created:
    - apps/api/src/servicos/tarefas/consultas.ts
    - apps/api/src/testes/perfis-de-tarefas.ts
    - apps/api/src/rotas/tarefas-busca.test.ts
    - apps/api/src/rotas/tarefas-digestos.test.ts
    - apps/api/src/rotas/tarefas-usos.test.ts
  modified:
    - apps/api/src/rotas/tarefas.ts
    - apps/api/src/rotas/CONTEXT.md

key-decisions:
  - "GET /tarefas/minhas tem recorte padrão minhas (a primeira aba), e a tela do digesto/minhas/estatisticas não aceita parâmetro de Membro: o Membro é sempre o da sessão (T-18-33)"
  - "A Busca procura no estado ATIVO sem incluirArquivadas e no visível COM os inativos com ele; o domínio ainda tira a lixeira, que só sai por GET /estado/inativos (D-18-10)"
  - "O digesto, Minhas Tarefas, estatísticas, usos, prévia e Atividade partem do estado visível COM os inativos: as contas do domínio já descartam o que está na lixeira pelo ciclo efetivo"
  - "q em branco ('?q=' ou só espaços) é 400, e a Busca sem q, sem responsavelId e sem tipoId também é 400 (nada para procurar)"
  - "O helper dos sete perfis foi para testes/perfis-de-tarefas.ts em vez de ser copiado nos três testes novos"

patterns-established:
  - "Rota de consulta: querystring .strict() em zod, serviço devolve { corpo, medicao } ou ResultadoCrm de recusa, a rota só chama responderComMedida ou responder"
  - "Membro alvo que não está no estado de quem pergunta responde o mesmo 404 para qualquer perfil"

requirements-completed: [D-18-05, D-18-07, D-18-10, D-18-01]

duration: 10min
completed: 2026-11-27
plan_head_before: 0a2808930edfa49fd849b62577b8cb018f96c9c6
plan_head_after: 9e734e3963abfe2964db78af58bb464bbe3f5bfd
commits: 6
status: complete

coverage:
  - id: D1
    description: "GET /tarefas?q= devolve, para os sete perfis, os mesmos ids e o mesmo total que buscarTarefas sobre o estado recortado sem os inativos; quem não vê Contas a pagar recebe total 0; cada Tarefa chega como recortarRegistro daria (segredo do link público vazio a quem não administra)"
    requirement: "D-18-05"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/tarefas-busca.test.ts#achar uma conta a pagar devolve o que o predicado da tela acharia no estado recortado (sete perfis, cache desligado e ligado)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Sem incluirArquivadas só vem o ciclo efetivo ativo; com incluirArquivadas=1 ativo e arquivado; a Tarefa na lixeira nunca vem; %, _ e .* casam como texto"
    requirement: "D-18-10"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/tarefas-busca.test.ts#a arquivada e a da lixeira com o mesmo termo / `%`, `_` e `.*` casam como texto"
        status: pass
    human_judgment: false
  - id: D3
    description: "q de 1 e de 101 caracteres, limite 0 e 51, chave desconhecida, q em branco e Busca sem o que procurar são 400; responsavelId + tipoId + abertas sem q é 200 (as próximas Reuniões)"
    requirement: "D-18-05"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/tarefas-busca.test.ts#recusas e #sem q, responsavelId + tipoId + abertas=1 lista as próximas Reuniões"
        status: pass
    human_judgment: false
  - id: D4
    description: "GET /tarefas/digesto, para os sete perfis e com o relógio e o TZ fixos, é digestoDoMembro sobre o estado recortado: notificacoes.total igual ao de notificacoesDoMembro, contagens iguais a recortesDeTarefas, Tarefas citadas recortadas"
    requirement: "D-18-01"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/tarefas-digestos.test.ts#o digesto tem o total das Notificações e as contagens que o estado recortado dá"
        status: pass
    human_judgment: false
  - id: D5
    description: "GET /tarefas/minhas pagina cada um dos seis recortes na ordem de recortesDeTarefas com as seis contagens exatas, e GET /tarefas/estatisticas devolve os instantes de tarefasConcluidasDoMembro das duas janelas de cada período; limite 201, recorte e período inválidos são 400"
    requirement: "D-18-01"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/tarefas-digestos.test.ts#Minhas Tarefas pagina cada recorte / as estatísticas devolvem os instantes concluídos / recusas"
        status: pass
    human_judgment: false
  - id: D6
    description: "O digesto é lembrado por Membro, revisão e minuto: duas chamadas no mesmo minuto calculam uma vez, e o minuto seguinte, outro Membro e uma revisão nova calculam de novo (espiando digestoDoMembro)"
    requirement: "D-18-01"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/tarefas-digestos.test.ts#o digesto é lembrado por Membro, revisão e minuto (cache ligado)"
        status: pass
    human_judgment: false
  - id: D7
    description: "GET /tarefas/usos, /tarefas/sucessao e /tarefas/atividade dão o que o domínio daria sobre o estado recortado de quem pergunta: B não recebe uso contado em Tarefa oculta, nem o nome dela na prévia de A, nem a Atividade dela; membroId inexistente é 404 de corpo igual para todo perfil; o cursor (at, id) não repete nem pula linha do mesmo instante"
    requirement: "D-18-07"
    verification:
      - kind: integration
        ref: "apps/api/src/rotas/tarefas-usos.test.ts (os usos, a prévia e a Atividade por sete perfis, B e a Tarefa oculta, o 404, o cursor composto, as recusas)"
        status: pass
    human_judgment: false
  - id: D8
    description: "As sete rotas passam pelo inventário de rotas (401/403) sem edição e a regressão de rotas, seguranca e plugins segue verde"
    requirement: "D-18-01"
    verification:
      - kind: integration
        ref: "apps/api/src/seguranca/inventario-de-rotas.test.ts e a regressão npx vitest run src/rotas src/seguranca src/plugins (1413 testes)"
        status: pass
    human_judgment: false
  - id: D9
    description: "O tempo e o tamanho das respostas contra um Espaço grande (digesto, busca) e o custo de um digesto por minuto por Membro"
    verification: []
    human_judgment: true
    rationale: "Nenhum teste deste plano mede tempo; a medição fica para o gate 18-20, que lê a linha leitura medida contra o Espaço grande."
---

# Phase 18 Plan 10: As rotas por recurso das Tarefas, parte 2 Summary

**Sete rotas de leitura para o que olha Tarefas de várias Listas (Busca, digesto do Membro, Minhas Tarefas, estatísticas, usos, prévia de sucessão e Atividade de Tarefa), servidas do mesmo cache de `GET /estado` e provadas por sete perfis contra o que o domínio daria sobre o estado recortado.**

## Performance

- **Duration:** 10 min
- **Started:** 2026-11-27T11:56:00Z
- **Completed:** 2026-11-27T12:06:00Z
- **Tasks:** 3 (um traçador e duas automáticas, todas com TDD)
- **Files modified:** 7 (5 criados, 2 alterados)

## Accomplishments

- `GET /tarefas` é a Busca no servidor: `q` de 2 a 100 caracteres, `limite` até 50, texto literal, arquivadas só com `incluirArquivadas=1` e lixeira nunca. Para os sete perfis (Proprietário, Administrador, A, B, Convidado, concessão direta e nomeado por Campo Pessoa) devolve os mesmos ids e o mesmo `total` que `buscarTarefas` sobre o estado recortado sem os inativos; quem não vê Contas a pagar recebe `total` 0. Sem `q`, `responsavelId` + `tipoId` + `abertas=1` lista as próximas Reuniões de alguém.
- `GET /tarefas/digesto` entrega o `DigestoDoMembro` calculado no servidor (selo, barra, Notificações, Início) com o `agora` de um `Relogio` e `TZ=America/Sao_Paulo`: `notificacoes.total` e as contagens são os de `notificacoesDoMembro` e `recortesDeTarefas`. É lembrado por Membro, revisão e minuto (provado espiando `digestoDoMembro`).
- `GET /tarefas/minhas` pagina os seis recortes (inclusive "Todas que eu vejo") com as seis contagens exatas, e `GET /tarefas/estatisticas` devolve os instantes concluídos das duas janelas de cada período.
- `GET /tarefas/usos`, `GET /tarefas/sucessao` e `GET /tarefas/atividade` tiram as telas raras do estado inteiro (D-18-07): B não recebe uso contado em Tarefa oculta, nome de Tarefa oculta na prévia de A, nem Atividade dela; o cursor `(at, id)` não repete nem pula linha do mesmo instante.
- As sete rotas passam pelo inventário de rotas sem edição, escrevem a linha `leitura medida`, e `apps/api/src/rotas/CONTEXT.md` documenta as sete, o `agora` do servidor, o corte do digesto em 50 com totais exatos e que `naLixeira` só sai por `/estado/inativos`.

## Task Commits

Cada tarefa seguiu RED, GREEN:

1. **Task 1 (tracer): a Busca de Tarefas no servidor, com paridade por perfil**
   - `a8342bc` (test) — 24 de 26 casos falhando (404: a rota não existia)
   - `12157ca` (feat) — `criarConsultasDeTarefas.buscar` e `GET /tarefas`
2. **Task 2: o digesto do Membro, Minhas Tarefas paginadas e as concluídas do Início**
   - `16bd8b0` (test) — 50 de 52 casos falhando
   - `9b8694c` (feat) — `digesto`, `minhas`, `estatisticas` e as três rotas
3. **Task 3: as telas raras sob demanda**
   - `5921526` (test) — 52 de 54 casos falhando
   - `9e734e3` (feat) — `usos`, `sucessao`, `atividade`, as três rotas e o CONTEXT das rotas

**Plan metadata:** commits `docs(18-10)` seguintes a este arquivo (SUMMARY, STATE e ROADMAP).

## Files Created/Modified

- `apps/api/src/servicos/tarefas/consultas.ts` - `criarConsultasDeTarefas`: buscar, digesto, minhas, estatisticas, usos, sucessao, atividade
- `apps/api/src/rotas/tarefas.ts` - as sete rotas novas, `opcoes.consultas`, zod `.strict()`
- `apps/api/src/rotas/CONTEXT.md` - a seção "As consultas de várias Listas (Fase 18, 18-10)" e a lista de arquivos
- `apps/api/src/testes/perfis-de-tarefas.ts` - os sete perfis e o app com os sete tokens
- `apps/api/src/rotas/tarefas-busca.test.ts`, `tarefas-digestos.test.ts`, `tarefas-usos.test.ts` - paridade, 404, recusas, memo e cursor

## Decisions Made

- `GET /tarefas/minhas` tem `recorte=minhas` por padrão (a primeira aba) e limite padrão 50; nenhuma rota do próprio Membro aceita parâmetro de Membro (T-18-33).
- A Busca parte do estado ativo sem `incluirArquivadas` e do visível com os inativos com ele; o domínio ainda exclui a lixeira. As demais consultas partem do visível com os inativos, porque as contas do domínio já descartam a lixeira pelo ciclo efetivo.
- `q` em branco é 400 (como `q` de 1 caractere) e a Busca sem `q`, `responsavelId` e `tipoId` é 400 `VALOR_INVALIDO` com a frase "Informe o que procurar...".
- Só o digesto (por minuto) e os usos são memoizados por Membro; Minhas Tarefas, estatísticas, prévia e Atividade são calculadas na hora, porque variam com os parâmetros.
- O teste do digesto exige `TZ=America/Sao_Paulo` no `beforeAll` (falha cedo com a causa), e não no topo do arquivo, para que `npm test` sem banco continue só pulando o arquivo.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Helper compartilhado dos sete perfis em `testes/perfis-de-tarefas.ts`**
- **Found during:** Task 1
- **Issue:** os três testes novos precisam dos mesmos sete perfis (os dois extras, concessão direta e Campo Pessoa, só existiam copiados dentro de `estado-estrutura.test.ts`); copiar três vezes divergiria na primeira mudança. O arquivo não estava em `files_modified`.
- **Fix:** `prepararPerfisExtras`, `membroDoPerfil` e `appDosPerfis` num arquivo só de teste, sem tocar em `TOKENS_DE_VAZAMENTO` nem em `estado-estrutura.test.ts`.
- **Files modified:** `apps/api/src/testes/perfis-de-tarefas.ts`
- **Verification:** os três testes novos passam por ele
- **Committed in:** `a8342bc`

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** nenhum no contrato das rotas; só um arquivo de teste a mais.

## Issues Encountered

- O primeiro seed da Reunião do Thiago no teste da Busca pegou uma Reunião já concluída e `abertas=1` a excluía; o teste passou a escolher uma ativa e aberta. Era erro do teste, não da rota.
- Uma rodada de verificação sem `DATABASE_URL` exportada no mesmo comando foi barrada pelo classificador de permissões (a configuração do dono apontaria para produção); repeti com o container local e as variáveis exportadas no mesmo comando, e nada tocou banco remoto.
- Nenhuma falha dos conhecidos (outbox-worker h-k, colunas-geradas, lote-contas-a-pagar d, whatsapp-cloud 503) apareceu na regressão.

## Verification

Banco de teste: container próprio `crm-n1-pg-1810` (postgres:16, porta 55810), migrado com `npm run migrar`, removido no fim; `TZ=America/Sao_Paulo` e `DATABASE_URL` exportados no mesmo comando.

- Task 1: `tarefas-busca.test.ts` e `inventario-de-rotas.test.ts` — 36 testes passam; `tsc --noEmit` limpo.
- Task 2: `tarefas-digestos.test.ts` — 52 testes passam.
- Task 3: os cinco arquivos do plano (`tarefas-usos`, `tarefas-busca`, `tarefas-digestos`, `tarefas-por-id`, `inventario-de-rotas`) — 159 testes passam; `tsc --noEmit` limpo.
- Regressão: `npx vitest run src/rotas src/seguranca src/plugins` — 93 arquivos, 1413 testes passam, 2 esperados falhar, 1 pulado.
- Critérios de aceitação: `"/tarefas"` e `max(50)` em `rotas/tarefas.ts` presentes; `pool().query|cliente.query|plataforma.` em `rotas/tarefas.ts` = 0; `"/tarefas/(digesto|minhas|estatisticas)"` = 3 e `"/tarefas/(usos|sucessao|atividade)"` = 3; `new Date()` em `consultas.ts` = 0; `/tarefas/digesto` no CONTEXT das rotas = 3.

## Threat Model

T-18-31 a T-18-35 mitigadas e provadas: a Busca só vê o estado recortado e a lixeira nunca vem (paridade por sete perfis); `q` de 2 a 100, `limite` até 50 e substring literal (T-18-32); nenhuma rota do próprio Membro tem parâmetro de Membro e a query é `.strict()` (T-18-33); a prévia de sucessão parte do estado recortado de quem pergunta, com o teste de B perguntando por A (T-18-34); a Atividade parte do estado recortado e a de Tarefa oculta não chega a B (T-18-35). T-18-SC: nenhum pacote novo.

## Threat Flags

Nenhum: as sete rotas só leem, pelo mesmo cache e pelo mesmo recorte de `GET /estado`, sem escrita nem superfície nova de rede além dos caminhos previstos no `<threat_model>`.

## Known Stubs

Nenhum.

## Next Phase Readiness

Pronto para a web do Degrau 2 (18-14, 18-16, 18-17, 18-18), que consome os envelopes de `<interfaces>`. Para a tela: a Atividade devolve só o array (peça `limite + 1` para saber se há mais), `ate` sozinho é exclusivo e `ate` + `ateId` é o cursor, o 400 de forma do zod sai do tratador global sem `codigo`, e o `total` das Notificações do digesto não inclui as Conversas. O desempenho real das rotas novas só se mede no gate 18-20.

## Self-Check: PASSED

- Arquivos criados conferidos com `[ -f ]`: `consultas.ts`, `perfis-de-tarefas.ts` e os três testes existem.
- Commits conferidos com `git merge-base --is-ancestor`: `a8342bc`, `12157ca`, `16bd8b0`, `9b8694c`, `5921526` e `9e734e3` estão no HEAD.
- `commits: 6` medido de `plan_head_before` até `plan_head_after`.
