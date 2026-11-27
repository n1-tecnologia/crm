# Fase 18 — Provas

O que foi medido, onde e com que honestidade. Este arquivo cresce por degrau: o que o assistente mediu num banco local
(sintético) e, separado, o que o dono mediu em produção. Uma medida de Docker nunca vira promessa de tempo de tela.

## Degrau 1 — gate local (Docker)

**Plano:** 18-07, Task 1. **Data:** 2026-11-27.

### Ambiente

- Postgres 16 num contêiner próprio (`crm-n1-pg-1807`, porta 55807), migrado do zero (`npm run migrar -w @n1/api`, 001 a 017).
  Sem rede, sem Supabase, sem o `.env` (a `DATABASE_URL` e a `DATABASE_URL_MIGRACAO` foram exportadas para o contêiner).
- Node 24.14.0, vitest 5.0.1, macOS (Darwin 25.5.0), notebook do desenvolvedor: **o Postgres está na mesma máquina**, então
  `sqlMs` e as idas ao banco são muito mais baratas que as de produção (a VM fala com o pooler remoto). Valem a razão e a
  contagem; os milissegundos não se transportam.
- O Espaço é o sintético de `montarEspacoGrande({ arquivadas: 300, naLixeira: 100, listaArquivada: true })`: o seed mais
  6.504 Tarefas ativas (2.861 Contas a pagar / 1.700 Solicitações / 1.500 Contas a receber / 443 de uma Lista comum), 300
  arquivadas, 100 na lixeira e uma Lista arquivada com 30 Tarefas dentro, ~6 Atividades por Tarefa: **49.205 registros**. A
  distribuição por Lista é a hipótese A2 da pesquisa até o dono rodar `espaco:tamanho` em produção.
- Cache ligado (`CACHE_DO_ESPACO=on`); sem `CACHE_DO_ESPACO_CONGELAR`, para não medir a custória de testes. Cenário:
  `apps/api/src/e2e/escala-degrau-1.test.ts`, Proprietário do seed, `app.inject()` (sem socket, sem rede, sem nginx, sem gzip).

### Linhas `MEDIDA` (uma execução, `--reporter=verbose --disableConsoleIntercept`)

```
MEDIDA semear.ms 2009
MEDIDA semear.registros 49205
MEDIDA estado.miss.totalMs 442.6
MEDIDA estado.miss.sqlMs 152.3
MEDIDA estado.miss.hidratarMs 131.8
MEDIDA estado.miss.visibilidadeMs 67.8
MEDIDA estado.miss.serializarMs 77.7
MEDIDA estado.miss.linhasLidas 49205
MEDIDA estado.hit.totalMs 77.2
MEDIDA estado.hit.serializarMs 61.9
MEDIDA estado.hit.visibilidadeMs 0
MEDIDA estado.hit.linhasLidas 0
MEDIDA estado.bytes.comCorte 20887573
MEDIDA estado.bytes.semCorte 21230884
MEDIDA estado.bytes.cortados 343311
MEDIDA estado.bytes.razao 0.984
MEDIDA visibilidadePara.estadoInteiro.ms 11.9
MEDIDA inativos.tudo.bytes 657862
MEDIDA inativos.tudo.totalMs 7
MEDIDA inativos.tudo.serializarMs 0.9
MEDIDA gravar.updateTask.ms 349.5
MEDIDA gravar.hidratarMs 97.8
MEDIDA gravar.gravarMs 173.8
MEDIDA gravar.recorteMs 31.9
MEDIDA gravar.linhasLidas 0
MEDIDA gravar.linhasGravadas 2
MEDIDA gravar.idasEVoltas 2
MEDIDA gravar.cache hit
MEDIDA gravar.totalMs 347.8
MEDIDA estado.depoisDaGravacao.totalMs 145.7
```

(Saíram também `gravar.conexaoMs`, `inicioMs`, `travaMs`, `operacaoMs`, `atualizaMs`, `eventosMs`, `commitMs`, todos abaixo de
4 ms, e `tentativas 1`.)

### O que o cenário afirma (e passou: 3 testes)

Só contagem e razão, nunca milissegundo absoluto:

1. 1º `GET /estado`: `cache: "miss"`, `idasEVoltas: 1`, 49.205 linhas lidas. 2º: `cache: "hit"`, **`linhasLidas: 0`**,
   `visibilidadeMs: 0`, `idasEVoltas: 1`, corpo byte a byte igual ao do 1º.
2. Nenhuma das 400 Tarefas inativas sintéticas (nem as 6 inativas que o seed já traz, nem as 30 da Lista arquivada) está no
   corpo de `GET /estado`; `GET /estado/inativos?parte=tudo` traz todas, e responde com `cache: "hit"` e `linhasLidas: 0`.
3. Bytes da carga normal (20.887.573) menores que os do mesmo Espaço sem o corte (21.230.884).
4. `POST /operacoes/updateTask` numa Tarefa de Contas a pagar: uma linha `gravacao medida` com **`cache: "hit"` e
   `idasEVoltas: 2`**; o 3º `GET /estado` acerta o cache de novo (`linhasLidas: 0`, a gravação própria avançou a entrada) e traz o
   título novo.

### Leitura honesta dos números

- **O corte de inativos, nesta composição, tira só 1,6 % dos bytes** (343 KB de ~21 MB): as 430 inativas são 6 % das Tarefas e
  não carregam a Atividade que as ativas carregam. O corte vale por correção (a Lixeira e os arquivados saem da carga), não como
  ganho de tamanho. O corpo continua com ~21 MB: **a carga ainda embute o `DataState` inteiro das Tarefas ativas**, o que é o que
  o Degrau 2 ataca. O "sem o corte" foi calculado sobre o estado em memória (`visibilidadePara` do Espaço montado, no mesmo
  envelope, com `revisao`/`sequencia` zerados), não relido do banco: é uma conta de ordem de grandeza, não um segundo `GET`.
- **Onde o Degrau 1 ganha**: o 2º `GET /estado` não lê nenhuma linha e não recalcula a visibilidade (`visibilidadeMs 0`). O
  que sobra é a serialização de ~21 MB (`serializarMs ~62 ms`, quase todo o `totalMs ~77 ms` do acerto), que roda a cada
  pedido por Membro e só cai com o Degrau 2 (menos bytes) ou com gzip no nginx (menos bytes na rede, não menos CPU).
- A gravação com acerto fez 2 idas ao banco e **0 linhas lidas**, mas o `hidratarMs` dela ficou em 97,8 ms: com o cache acertando,
  essa etapa é a cópia do estado guardado que quem grava recebe (18-04), não leitura de banco (não decomposta aqui). `gravarMs`
  173,8 ms para 2 linhas gravadas é o `update` do Espaço mais o `upsert` de uma Tarefa de ~1,5 KB num Postgres local: não é
  representativo de produção.
- Os tempos mudam de execução para execução (e do 1º para o 2º arquivo de teste); a execução do `check` completo, que reexecutou
  o cenário, também passou. Os números acima são de UMA execução.

### `npm run check` (raiz, mesmo contêiner)

`typecheck` (api, web, dominio), `lint` (0 erros, 2 avisos antigos em `apps/web/src/features/ia/conhecimento/rotulos.ts` e
`apps/web/src/features/shell/app-shell.tsx`, fora desta fase), `verificar:tokens` e `verificar:contratos` passaram. Testes:

| Workspace | Arquivos | Testes | Resultado |
|---|---|---|---|
| `@n1/api` | 286 passaram, 1 falhou, 2 pulados (289) | 4.125 passaram, 1 falhou, 22 pulados, 2 `expected fail`, 1 `todo` | **1 falha de baseline** |
| `@n1/web` | 152 passaram | 1.660 passaram | verde |
| `@n1/dominio` | 142 passaram | 2.736 passaram | verde |

A única falha: `whatsapp-cloud.test.ts` > "sem a integração configurada, 503 dizendo o que falta". É o caso conhecido do
baseline: falha só quando `META_APP_SECRET` existe no ambiente carregado (o setup de teste carrega o `.env` do dono para as
variáveis que o gate não definiu). Reexecutado com `META_APP_SECRET=` vazio, o arquivo passa **50 de 50**. Nenhuma das falhas
de baseline do `outbox-worker` (h–k), do `colunas-geradas` nem do `lote-contas-a-pagar (d)` apareceu nesta execução: nenhuma
outra falha, nenhuma regressão.

### O Degrau 1 sozinho não promete tempo de tela

O Degrau 1 sozinho não promete tempo de tela (Risco 3); a medida que vale é a do dono, abaixo.

## Gzip de JSON no modelo do nginx (prova local, Docker)

**Plano:** 18-07, Task 2. `bash apps/api/deploy/provar-nginx.sh` (nginx `stable-alpine` e `node:24-alpine` de upstream, sem tocar
a VPS): as cinco provas passaram.

```
ok - prova 1 (POST): 39 de 50 respostas 429, o primeiro na chamada 12
ok - prova 2 (GET): 50 respostas sem nenhum 429
ok - prova 3 (logs): nenhum log guarda o segredo e o acesso mostra /v1/public/forms/***
ok - prova 4 (SSE): primeiro quadro em 108 ms com X-Accel-Buffering: no (informativo, sem o cabeçalho: 116 ms)
ok - prova 5 (gzip): Content-Encoding: gzip no JSON (244901 -> 5955 bytes), cru sem Accept-Encoding e nenhum Content-Encoding no fluxo SSE
```

A prova 5 mostra que o **bloco** funciona no nginx do contêiner; o JSON de prova é repetitivo (comprime 41x) e o de produção
não será: o ganho real só o `curl` do dono, na VPS, mede. Se o nginx da VPS já comprime, o bloco é redundante e não se aplica.

## Degrau 1 — produção (dono)

**Adiado por decisão do dono. Sem nenhuma medida de produção.**

Em 2026-11-27, ao receber o ponto de parada da Task 3 do 18-07 (publicar a api e a web e medir em produção), o dono respondeu:
"prefiro fazer tudo e depois publicar tudo de uma unica vez". A fase inteira será executada e publicada uma só vez, no fim
(plano 18-20, Task 3). Por isso, **nada da Task 3 foi feito** e nada abaixo foi medido:

- `espaco:tamanho` em produção (a composição real do Espaço, que decide a hipótese A2 da pesquisa): **não rodou**.
- Tempos do Chrome no `GET /estado` de produção: **não medidos**.
- O perfil de Performance do Chrome no clique de Contas a pagar: **não existe**.
- As linhas `leitura medida` e `gravacao medida` do journal da VM: **não coletadas**.
- A conferência na tela da Lixeira e dos dois interruptores (`Mostrar arquivados` e `Mostrar arquivadas`): **não feita**.
- O gzip no nginx real da VPS: **não aplicado nem conferido**. Só o bloco do modelo foi provado no nginx de um contêiner
  (prova 5, acima), o que não diz nada sobre a VPS.

Os passos 5 a 8 da Task 3 passam para a publicação única do 18-20 (Task 3). O Degrau 1 segue sem prova de produção; os
números de cima são só do Docker local e o que vale para tempo de tela continua sendo a medida do dono.

**Consequência para o 18-19:** o perfil do Chrome do clique de Contas a pagar, que a Task 1 do 18-19 usa para decidir o OQ-1,
não existirá antes do 18-19. A Task 1 do 18-19 vai pedir esse dado ao dono como ponto de decisão, em vez de supô-lo.
