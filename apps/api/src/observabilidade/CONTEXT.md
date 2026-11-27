# observabilidade

Ler primeiro: [`../../CONTEXT.md`](../../CONTEXT.md) e [`../CONTEXT.md`](../CONTEXT.md)

O instrumento do ensaio de duas semanas (Plan 02-27, ROADMAP critério 4): as métricas
mínimas de `02-RESEARCH.md` e a reconciliação diária por origem que prova — ou não —
que o Omie nunca recebeu a mesma obrigação duas vezes.

## O que é medido

- `metricas.ts` (`coletarMetricas`) — outbox (`pending`/idade da mais antiga/`failed`/tentativas
  de entrega), aprovações por clique/comentário e a razão (D-10, reaproveita `metricaDeOrigem`
  de `../servicos/janela-de-fallback.ts`), importação histórica (`lidos`/`importados`/`rejeitados`/
  `avisados`, do ledger do Plan 02-25) e latência local p50/p95/p99 (`select 1` repetido).
- `reconciliacao.ts` (`reconciliarDia`) — agrupa por origem (`plataforma`/`clickup`) entradas,
  aprovações, RESUMOs publicados, tentativas e resultados Omie; cruza `codigo_lancamento_integracao`
  entre as duas coortes e afirma **zero interseção** (D-27, T-02-23); soma falhas não tratadas
  (outbox `failed` local + comandos `failed` do adapter).

## Por que nada aqui carrega payload

`EVENTOS` (`../persistencia/outbox.ts`) já mantém o payload do outbox pobre por desenho — só ids e
metadados. Este módulo herda a mesma disciplina no sentido inverso: as saídas de `coletarMetricas`/
`reconciliarDia`/`reconciliacao.cli.ts` nunca incluem valor monetário, documento, chave Pix, nome de
fornecedor, título de Tarefa ou trecho de comentário/RESUMO — só contagens, idades em segundos, uma
razão, e (a única lista de valores que existe) `codigosDuplicados`, que são
`codigo_lancamento_integracao` — já um id técnico, nunca dado financeiro (T-02-14). O caso (d) de
`reconciliacao.test.ts` varre a saída do CLI contra uma fixture com nome/documento/valor para provar
isso, não só declarar.

## Por que `automation`/`porOrigem` do financeiro-tria chegam por parâmetro, não por leitura

Decisão do Plan 02-27 (Task 2): os comandos do adapter, os runs e as tentativas/resultados Omie por
origem vivem inteiramente no Supabase do `financeiro-tria` — e nenhuma tabela de lá persiste hoje um
histórico consultável dessas contagens por dia (`solicitacoes_pagamentos` guarda o estado ATUAL da
Solicitação, não uma linha por tentativa; não existe uma tabela de runs/comandos agregável). Escrever
uma leitura SQL contra um schema que este módulo não pode verificar em produção arriscaria devolver
um número ERRADO com aparência de medido — pior que declarar a lacuna. Por isso:

- `coletarMetricas`/`reconciliarDia` aceitam `deps.amostra`/`opcoes.amostra` — quando presente
  (teste, ou o CLI com `--resumo=<json>`), essas contagens entram de verdade.
- Ausente, as métricas do `automation/` saem **zero** (métricas) ou a chave **nem aparece**
  (`Metricas.automation` fica `undefined`, nunca um objeto de zeros que pareça medição real) — e o
  CLI imprime um aviso explícito, nunca um silêncio que parece sucesso.
- O que É deste processo (outbox local, aprovações via `hidratar()`, ledger de importação) é sempre
  lido de verdade, sem depender de `amostra`.

Quem operar o ensaio de duas semanas (Task 3, `docs/08-migracao-financeiro/06-ensaio-e-coortes.md`)
precisa decidir como produzir o `--resumo=<json>` diário — não é código deste plano.

## Replay

Nenhum caminho de replay novo nasce nesta pasta (Plan 02-17/02-20 já têm `reenfileirar`). A regra
vale igual aqui: a interface de replay usa **ids e resumo mascarado**, e toda repetição registra
**quem/quando/motivo** — nunca o payload original solto num log ou numa tela.

## Log sem segredo (Fase 9)

`log.ts` (`opcoesDoLogger`) é o que `index.ts` entrega ao Fastify no boot
(`buildApp({ logger: opcoesDoLogger() })`, antes `logger: true`). Testes seguem
com `logger: false`; `log.test.ts` usa o segundo argumento (`destino`) para ler
as linhas num array, sem banco e sem `.env`.

- **URL mascarada.** O serializador de `req` troca por `***` o segmento depois
  de `/v1/public/forms/` e `/v1/public/tasks/` (D-18). Sem isto a linha de
  entrada de `GET /v1/public/forms/<segredo>` gravava o segredo de link no
  journald.
- **Onde mora a regra.** `mascararSegredoDeUrl` em `@n1/dominio/url-segura`,
  não aqui: o Sentry da api (09-13) e o da web (09-16) usam a mesma, e api e
  web não podem se importar. Cobre também `/f/<s>` e `/p/<s>`, os caminhos que
  a web serve. O `access_log` do nginx tem a sua própria máscara (09-06), que
  espelha o trecho `/v1/public/` à mão: mudou a regra, mude os dois.
- **Campos censurados** com `"[oculto]"`: `req.headers.authorization`,
  `req.headers.cookie` e os campos `segredo`, `secret`, `token`, `senha` — no
  topo do objeto logado e um nível abaixo (o curinga `*.token` do pino não casa
  o topo, por isso cada campo entra duas vezes).
- **`LOG_LEVEL`** passa a ser lido (padrão `info`); antes o nível era fixo.
- Continua valendo a regra do módulo: nenhuma rota loga corpo, valor ou nome
  de fornecedor. O `redact` é a segunda barreira, não a primeira.

## Sentry (Fase 9)

`sentry.ts` leva o erro inesperado da `apps/api` ao Sentry (D-13, SEG-10) e
nada além dele. O pacote é `@sentry/node` em versão exata (`10.76.2`, escolhida
pelo dono em 2026-10-23 no portão de legitimidade; a web, no 09-16, instala a
MESMA).

- **Onde inicia.** `index.ts` chama `iniciarSentry()` logo depois de
  `carregarEnv()` e antes de `buildApp`; `aoEncerrar(fecharSentry)` espera até
  2 s o envio pendente na desmontagem da recarga e no SIGTERM. Sem `SENTRY_DSN`
  o SDK nem é iniciado e `capturarErroNoSentry` não faz nada. O processo roda por
  `vite-node`, sem `--import`, e o Fastify é o 5: não há auto-instrumentação, o
  erro entra por chamada explícita.
- **O que sai.** Só o ramo 500 do `setErrorHandler` (`app.ts`) chama
  `capturarErro`. O 400 do zod e o 4xx do Fastify (413, 415) não saem: são erro de
  quem chamou e carregam dado de entrada. `tracesSampleRate` é 0: nenhum traço.
- **O que NÃO sai, em duas camadas.** (1) `dataCollection` desliga na origem
  usuário, cookies, cabeçalhos, corpos, query, dado de consulta, variáveis de
  frame, GraphQL e IA; ao informar `dataCollection` todo campo omitido volta a
  LIGADO, por isso todos estão explícitos em `opcoesDoSentry`. (2)
  `limparEvento` e `limparMigalha` (`beforeSend`/`beforeBreadcrumb`) apagam o que
  mesmo assim chegue (`request.headers`, `cookies`, `data`, `query_string`,
  `env`, `user` e `vars` de frame), tiram a query das URLs e mascaram o segredo
  de link com `mascararSegredoDeUrl`, a mesma regra do log. `sentry.test.ts`
  prova o filtro sem rede; e o SDK de verdade, com um transporte falso, foi
  conferido uma vez na execução do 09-13 (nada vazou).
- **Rota de erro de prova.** `GET /diagnostico/erro-de-prova` (1.7.4) só existe
  com `ERRO_DE_PROVA_ATIVO=true`, exige sessão como toda rota não pública e lança
  `Erro de prova do Sentry (SEG-10)`. Serve para o dono provar o alerta em
  homologação (09-19). Nunca em produção; **sai do código em 09-22**.

## O comando `gravacao:medir` (Fase 12, D-01/D-17)

`npm run gravacao:medir -w @n1/api -- [--repeticoes=10] [--workspace=<id> --confirmar-espaco] [--membro=<id>]`
mede a gravação do jeito que a pessoa a sente. Repete 10 vezes cada um de quatro
gestos — criar Lista (`createList`), renomear Lista (`updateContainer`), enviar à
lixeira um Espaço com Listas (`trashContainer`) e mudar o Status de uma Tarefa
(`changeTaskStatus`) — e imprime, por gesto e por etapa, mediana e pior caso:
as etapas de `executar()`, `recorteMs` e `totalMs` do handler, o `pedidoMs` de
ponta a ponta e as duas sobras (`foraDasEtapasMs`, dentro do handler; `foraDoHandlerMs`,
`pedidoMs − totalMs`: autenticação, serialização, loopback). Mede também `select 1`
(a ida e volta de referência VPS↔banco), `hidratar` direto numa transação só de
leitura (com o limite de 300 ms da sessão C, D-07), `GET /estado` pelo total (D-12)
e o tamanho de `plataforma.registros` por coleção (D-05: `pg_column_size` e bytes do
texto). O MESMO comando, sem mudança, mede o "depois" em 12-10.

- **Por que sobe o próprio Fastify em loopback (D-17).** As etapas só existem na
  linha de log "gravacao medida" (D-03 as tirou da resposta), então o comando monta
  `buildApp` com `opcoesDoLogger(env, destino)` apontando para um array e lê a linha
  de cada pedido. É o mesmo código, o mesmo banco e a mesma rede do serviço, em
  processo à parte: não pega o pool quente do serviço nem o nginx/TLS.
- **O stub de token fica só no `.cli.ts`.** O arquivo do comando não exporta nada,
  ninguém o importa (nem `app.ts`, nem `index.ts`; só o teste o executa), aceita
  apenas o `randomUUID` que o próprio processo gera, escuta só `127.0.0.1` em porta
  efêmera e fecha no `finally`. Não há variável de ambiente que o ligue. Assina como o
  Proprietário (ou `--membro`), pelo `userId` lido de `plataforma.registros`.
- **A lógica fica fora do `.cli.ts`**, no molde de `previa.ts`: `medicao-da-gravacao.ts`
  é pura (ler a linha, mediana, pior caso, texto) e `medir-gravacao.ts` faz os pedidos
  e as consultas. `medir-gravacao.test.ts` as exercita contra Postgres local.
- **Como roda na VPS** (só com ordem do dono):
  `ssh … 'cd /opt/n1-crm/current && PATH=/opt/n1-crm/node/bin:$PATH npm run --silent gravacao:medir -w @n1/api -- --repeticoes=10'`.
  A revisão do código impressa é o `REVISION` da raiz do release.
- **O rastro em produção (D-04, aceito pelo dono).** Grava num Espaço de teste
  `ZZ-MEDICAO-<carimbo>` (e um segundo, `…-lixeira`) dentro de `ws_n1`, toca só ids que
  ele mesmo criou e manda os Espaços para a lixeira num `finally` — nunca apaga. Ficam
  Atividade assinada pelo Proprietário e os Espaços `ZZ-MEDICAO-…` na lixeira.
  `--workspace` diferente de `WORKSPACE_ID` exige `--confirmar-espaco`.
- **A saída não traz nome nem valor**: só nomes de operação e de coleção, contagens,
  bytes e milissegundos (o teste varre contra título de Tarefa e `@`). Se o banco
  recusar a consulta de tamanho (permissão), a saída diz para rodar à mão no `psql`.


## Composição do Espaço (Fase 18, D-18-13)

`npm run espaco:tamanho -w @n1/api -- --workspace=ws_n1 [--json]` diz do que um Espaço de Trabalho é feito, para
saber quanto a carga de `GET /estado` encolhe ao tirar os arquivados dela (D-18-09) antes de prometer o número. O dono o
roda na VM, com o `api.env` (só com ordem dele):
`ssh … 'cd /opt/n1-crm/current && PATH=/opt/n1-crm/node/bin:$PATH npm run --silent espaco:tamanho -w @n1/api -- --workspace=ws_n1'`.

- **O comando só lê.** Tudo roda numa transação `begin transaction read only` (o Postgres recusa escrita) fechada com
  `rollback`; o teste confere a primeira e a última instrução e que nenhuma casa `insert`, `update` nem `delete`. É a
  diferença para `gravacao:medir`, que GRAVA `ZZ-MEDICAO-*` no Espaço: este não deixa rastro nenhum.
- **O que ele lê, em cinco consultas:** registros e bytes por coleção (`medirTamanho`, o mesmo de `gravacao:medir`);
  Tarefas, Listas, Pastas e Espaços por `lifecycle`; Tarefas e bytes por `list_id`, da mais pesada para a mais leve; a
  Atividade de Tarefa contra o total da Atividade; e o peso de `links` e `files`.
- **O que NÃO imprime:** título, descrição, nome, e-mail nem valor. Só nomes de coleção, ids de Lista, contagens e KB (o dono
  cola a saída na conversa; o teste procura títulos de Tarefa no texto). Se o banco negar a leitura (`42501`), a saída diz
  para rodar as consultas à mão.
- **Argumentos e saída.** `--workspace=<id>` é OBRIGATÓRIO: não existe Espaço padrão. Sem ele, ou com argumento
  desconhecido, sai com 2 antes de ler o ambiente ou abrir conexão. `--json` imprime o objeto em vez do texto. Saída: 0 ok;
  2 argumento inválido; 1 erro. A lógica fica em `tamanho-do-espaco.ts` (`medirComposicao`, `formatarComposicao`,
  `lerArgumentosDoTamanho`) e o `.cli.ts` só liga as pontas, no molde de `medir-gravacao.cli.ts`.

## O que o dono lê no journal da API (Fase 18, D-18-13)

A API escreve duas linhas de medição, irmãs, e só números (nunca título, nome, e-mail nem valor; nada vai ao corpo nem a
cabeçalho). Na VM, o dono as lê com (só com ordem dele):

```
sudo journalctl --no-pager -u n1-crm-api.service -n 80 | grep -E "leitura medida|gravacao medida"
```

- **`"leitura medida"`** (cada `GET /estado`, plano 18-03): `{ rota, medicao: { cache, idasEVoltas, sqlMs, hidratarMs,
  visibilidadeMs, serializarMs, bytes, linhasLidas, totalMs } }`. Responde: o cache acertou (`cache: "hit"`, `linhasLidas: 0`)?
  quanto custou a ida ao banco (`sqlMs`), montar o estado (`hidratarMs`), o recorte do Membro (`visibilidadeMs`, 0 quando veio
  da memória) e serializar (`serializarMs`, `bytes`)?
- **`"gravacao medida"`** (cada `POST /operacoes/:nome`, Fase 12; o campo `cache` entra no 18-04): `{ operacao, medicao: {
  ...as etapas de executar(), idasEVoltas, desfecho, regime, cache, recorteMs?, totalMs } }`. Responde: quantas idas ao banco a
  gravação fez (`idasEVoltas`; 2 no regime `travado` sem evento nem `aoConfirmar`), quanto custou montar o estado a operar
  (`hidratarMs`: com `cache: "hit"` é só o clone do estado guardado, e `linhasLidas` é 0) e se o cache acertou.
- **`cache`** é um de `hit` (a revisão travada era a guardada e a operação rodou sobre o estado guardado), `miss` (sem entrada,
  ou o Espaço mudou por fora desta gravação: relido), `ttl` (a entrada passou de 60 s: relida) e `desligado` (`CACHE_DO_ESPACO=off`,
  o regime `otimista`, ou um ambiente de teste). A linha nova só existe depois da publicação da API; as linhas antigas do journal
  não trazem o campo, e `gravacao:medir` as lê do mesmo jeito.
- **`gravacao:medir`** lê o campo novo e, para cada gesto que tem amostras com `cache`, imprime `acerto do cache: <hits>/<amostras>`
  (amostras sem o campo não entram na conta; sem nenhuma, a linha some). Lembrete para ler o número: só uma LEITURA
  (`GET /estado`) povoa o cache, a gravação nunca o cria; uma gravação num Espaço que ninguém leu desde o início do processo é `miss`.
