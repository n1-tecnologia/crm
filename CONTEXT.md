# Mapa das camadas

**Leia este arquivo antes de abrir o `CONTEXT.md` de qualquer camada.** Ele diz
o que existe, quem pode depender de quem, e onde uma mudança deve nascer.

## As três camadas

| Pasta | O que é | Depende de |
|---|---|---|
| `packages/dominio/` | O contrato: tipos, operações, leituras derivadas e seed. As regras de negócio. | nada |
| `apps/web/` | A interface. Next.js 16, App Router. | `@n1/dominio` |
| `apps/api/` | O backend. Fastify sobre `@n1/dominio`, persistência no Postgres da plataforma. | `@n1/dominio` |

## A regra de dependência

O domínio não conhece ninguém. A interface e o backend conhecem o domínio, e
**nunca um ao outro**. Uma seta de `web` para `api`, ou de `dominio` para
qualquer um dos dois, é um erro de arquitetura, não um atalho.

O motivo é o que torna a separação útil: as mesmas regras precisam valer nos
dois lados. Se a validação de um Negócio mora no domínio, a tela e o endpoint
aplicam a mesma, e não duas que divergem na primeira mudança.

## Onde uma mudança nasce

- Mudou **o que a coisa é** (um campo novo, uma regra, um status) → `packages/dominio/`
- Mudou **como aparece** (layout, texto, navegação) → `apps/web/`
- Mudou **como se guarda ou se serve** (persistência, endpoint, auth) → `apps/api/`

Quando a resposta for "as três", comece pelo domínio e desça. O contrário custa
retrabalho: a tela feita antes do tipo é a tela refeita depois dele.

## Estado atual

A partir da Fase 1, `apps/api` é um servidor Fastify de verdade: sobe em
processo próprio, verifica o JWT do Supabase em `Authorization: Bearer` e
resolve o Membro por `userId` dentro do Espaço de Trabalho — o backend
aplica a regra de acesso, não só a tela. `apps/web/src/dados/store.ts`
ainda monta o seed e hidrata em memória (isso muda no Plan 01-07): a partir
dele, o store passa a hidratar do `apps/api` por `GET /estado` e gravar por
`POST /operacoes/:nome`.

`apps/api/` existe para que o backend tenha onde nascer sem que a interface
precise ser reescrita: o domínio já está fora do frontend, num pacote que os
dois lados importam.

A partir da Fase 7, o CRM (Contatos, Empresas, Funis com Etapas e Negócios)
é o primeiro módulo com tabelas próprias — `apps/api/migracoes/007-crm.sql`,
uma tabela por entidade, fora de `plataforma.registros` — e com rotas REST
por recurso em `apps/api` (`/contatos`, `/empresas`, `/funis`, `/negocios`),
fora de `POST /operacoes/:nome` e de `GET /estado`. As telas de
`apps/web/src/app/(shell)/crm/` falam com essas rotas por HTTP
(`src/dados/crm/`), enquanto o resto do app continua hidratando o Espaço
inteiro por `GET /estado`. O modelo antigo do CRM em inglês (`Contact`,
`Company`, `Deal`, `Pipeline`) conviveu ao lado até a Fase 15, a de
unificação, que o tirou do código (ver "A partir da Fase 15"). Antes de aplicar a 007 num banco, `npm run migrar -w @n1/api --
--seco` lista o que `migrar` faria sem escrever nada.

A partir da Fase 8, o que faltava da Caixa de Entrada ganha tabelas próprias:
`apps/api/migracoes/008-canais-conversas-mensagens.sql` dá a Canal, Conversa
e Mensagem as tabelas `plataforma.canais`, `plataforma.conversas` e
`plataforma.mensagens`, com rotas REST `/canais`, `/conversas` e `/mensagens`
ao lado das do CRM. O Canal passa a ter `provedor` (WhatsApp oficial e não
oficial, Instagram, E-mail — a tabela está em
`@n1/dominio/provedores-de-canal`), e o que um Canal pode fazer (janela de
24 h, modelo, envio livre) é lido por (tipo, provedor) em `capacidadesDoCanal`,
não só pelo tipo. O Canal criado pela página nova de conexão
(`/crm/caixa-de-entrada/configuracoes/canais/conectar`) nasce `desconectada`
e conecta pelo provedor real (QR code no WhatsApp não oficial, login no
Instagram); "Simular conexão", sempre marcada, só existe onde
`PERMITIR_CONEXAO_SIMULADA=true` (Sessão 4: desenvolvimento, testes e
homologação, nunca produção); o popup de adicionar Canal das Listas deixou de criar Canal (Fase 15,
D-15-12): só escolhe entre os Canais de `plataforma.canais` e leva à página de
conectar, o único caminho que cria Canal. A projeção que levava os Canais da tabela ao modelo
antigo — em `GET /estado` e em `executar()` — saiu na Fase 15 (plano 15-33): o
Canal só existe em `plataforma.canais` e se lê por `GET /canais` (ver
`apps/api/src/persistencia/CONTEXT.md`). O fio da Conversa tem
uma aba por Canal e "Responder por"; o seed continua, marcado como demo. A 008
já está aplicada no banco da plataforma e é imutável: qualquer ajuste de
schema daqui em diante é uma migração nova, depois da última aplicada.

A partir da Fase 14, o modelo novo do CRM ganha o que só o antigo tinha, sem
trocar nenhuma tela ainda. A `011` (`apps/api/migracoes/011-crm-o-que-faltava.sql`)
acrescenta o estado `mesclado` ao Contato, as tabelas `contato_consentimentos`
e `contato_notas` (só inserção), `conversa_marcacoes` (estrela e leitura por
Membro), `na_lixeira_em` na Conversa e, vazias, `crm_de_para` e
`registros_crm_antigo`, que o script da Fase 15 enche. Está aplicada no banco
de produção desde 2026-11-05 (publicada com a API no commit `49f1b54`, depois de
um backup manual do schema `plataforma`), e daí em diante é imutável como as
outras. Um gesto que grava no CRM e em
`plataforma.registros` no mesmo commit passa por `executarGestoMisto`, que lê
o CRM dentro da transação do Espaço (`lerDoCrm`) e grava nas tabelas pelo
`aoConfirmar` de `executar()` (ver `apps/api/src/persistencia/CONTEXT.md`).
Sobre ele nasceram as rotas por recurso: notas e consentimentos do Contato,
`POST /contatos/:id/mesclar`, transferir Identificador, mover, atribuir, lixeira,
restaurar e marcar a Conversa, `GET /membros/:id/sucessao-no-crm` (a remoção de
um Membro passa os registros do CRM ao Sucessor no mesmo commit e libera as
Conversas dele) e `/tarefas-conversacionais`. A Tarefa conversacional passa a
nascer nas tabelas: criá-la abre a Conversa em `plataforma.conversas`, trocar o
Canal e ligar ou criar o Negócio vão por rota, e o cartão, a tabela e a ficha
leem Contato, Canal, última Mensagem e Negócio de um resumo em lote
(`POST /tarefas-conversacionais/resumo`), não do estado antigo. A única tela
nova da fase é a ficha de Contato (mesclar, transferir, notas e
consentimentos). O que a Fase 14 deixou para depois, a Fase 15 fez (ver adiante).

O plano de deploy da Fase 14 previa cortá-la em dois (decisão de corte de uma
vez, sem ponte entre as duas bases): os planos 14-01 a 14-14 são aditivos; os
14-15 a 14-17, que trocam os chamadores da web e tiram as quatro operações
antigas da Tarefa conversacional de `POST /operacoes/:nome`, só deveriam subir
na Fase 15, junto com o script de migração dos dados. Por decisão do dono, em
2026-11-05 a fase inteira subiu de uma vez (API na VM e `main` do
`n1-tecnologia/crm` em `49f1b54`): em produção, os ids antigos de Tarefa
conversacional respondem 404 e o fio da Conversa e o layout de três colunas da
ficha da Tarefa ainda leem o modelo antigo (até o corte da Fase 15, abaixo). Grupo
e Flow ficam no modelo antigo até as Sessões 6 e 7: o modelo antigo não saiu
por inteiro na Fase 15. A fronteira exata, as suposições adotadas, o que o
corte tira da tela e os itens abertos estão em
`.planning/phases/14-unifica-o-do-crm-o-modelo-novo-ganha-o-que-falta-e-a-tarefa/14-PROVAS.md`.

A partir da Fase 15, o CRM novo é o único no código: as telas do CRM (Caixa de
Entrada e fio, fichas, Funis e Negócios, Busca, Lixeira, Notificações, Início,
Painel, Ferramentas, IA e Contas a receber) leem e gravam só as tabelas, por
HTTP (`apps/web/src/dados/crm/`), e o modelo antigo em inglês saiu do código. O
`DataState` perdeu as oito coleções (`contacts`, `companies`, `deals`,
`funnels`, os três tipos de Vínculo e `channels`); `conversations` ficou,
restrita a `ConversaDeGrupo[]`, porque Grupo e Flow só passam às tabelas nas
Sessões 6 e 7 (F14-D-05) e são os únicos leitores do que sobrou (o Grupo passou
na Sessão 6, ver adiante: hoje só o Flow a lê). Quarenta
operações antigas (Contato, Empresa, Negócio, Conversa 1:1, iniciar conversa,
criar e configurar Canal) saíram de `OPERACOES` e respondem 404 em
`POST /operacoes/:nome`; cinco da Conversa de Grupo seguem lá. A projeção dos
Canais em `GET /estado` e em `executar()` foi apagada: o Canal só chega à tela
por `GET /canais`, e Grupo, Flow e Automação o leem da tabela dentro da
transação. Um Espaço novo nasce com o CRM vazio e sem Funil padrão (D-15-13); a
demonstração do CRM existe só para desenvolvimento, por
`npm run bootstrap:crm-demo -w @n1/api -- --espaco <id>` (recusa banco que não
seja local). "Meus negócios" é o filtro `?meus=1` de `/crm/negocios`; a Pasta
de mesmo nome virou uma Pasta comum.

A migração `012` (`apps/api/migracoes/012-atividade-do-crm.sql`) acrescenta
`plataforma.crm_atividades`, o Registro de Atividade do CRM novo (só inserção,
gravado no mesmo commit do gesto); `GET /atividades` e a Auditoria juntam essa
linha do tempo com a de `state.activity`. A `012` entrou em produção no corte de
2026-11-07 (abaixo). O script de dados é
`npm run migrar:crm-antigo -w @n1/api -- --espaco <id> --seco|--guardar|--migrar|--verificar`
(`apps/api/src/migracao-crm/CONTEXT.md`): copia o CRM antigo de um Espaço para
`plataforma.registros_crm_antigo`, confere e só então o apaga de `registros`,
e com `--migrar` leva o que cabe às tabelas novas com os ids antigos
preservados. É temporário, e quem publica deve rodá-lo **antes** de subir esta
versão: uma linha antiga que sobra em `registros` volta como chave desconhecida
em `GET /estado` até ser apagada.

**O corte em produção foi feito em 2026-11-07** e verificado: backup do schema
`plataforma`, `--seco` nos 19 Espaços, `migrar` (a `012`), `--guardar` nos 17
Espaços de teste e no vazio, `--migrar --funil=guardar` no `ws_n1`, `--verificar`
(19 de 19 iguais), `publicar.sh` (API no SHA `20b4d01`) e push da web. Quem rodou
foi o assistente, por pedido escrito do dono. O que ele **não** provou: nenhuma tela
foi aberta num navegador autenticado e o 404 das operações antigas só está provado
nos testes. O roteiro literal está em
`.planning/phases/15-unifica-o-do-crm-telas-no-modelo-novo-e-remo-o-do-modelo-ant/15-CORTE.md`;
o relato do corte, as suposições e o que o dono ainda decide, em `15-PROVAS.md` da
mesma pasta (seção "Corte em produção"). Não existe script de desfazer: voltar é
restaurar o backup do corte.

A partir da Fase 16, a mensageria do CRM nasce em `apps/api/src/mensageria/`,
sobre o domínio, e dá ao Canal o caminho de entrada e o de saída de uma Mensagem
de verdade. A migração `013` (`apps/api/migracoes/013-mensageria.sql`) cria
`plataforma.webhooks_recebidos`, a fila de entrada, e o índice único do
`mensagem.enviar.v1` no outbox. A mensagem recebida entra por
`POST /webhooks/mensageria/:canalId` (rota pública, um endereço por Canal, segredo
do Canal no cabeçalho `x-n1-webhook-segredo`, a mesma 401 para toda recusa) e pelo
**processador de entrada**, que cria Contato, Conversa e Mensagem por
`receberMensagem` (o gesto `registrarRecebida` saiu) e também trata o status de
entrega e o evento de conexão. A resposta escrita na Caixa nasce `pendente`, grava
`mensagem.enviar.v1` no mesmo commit e sai pelo **worker de saída**, que entrega pelo
provedor do Canal; resposta ambígua nunca é reenviada sozinha e "Tentar de novo" é
`POST /mensagens/:id/reenviar`. Os dois workers sobem pela mesma flag,
`MENSAGERIA_WORKER_ATIVO=true`, e a unidade de produção a fixa em `false`. O tempo
real é `GET /eventos`, um fluxo SSE do próprio `apps/api` alimentado por
`LISTEN/NOTIFY` do Postgres (D-16-01): cada aba só recebe o que o Membro pode ler, e
a tela soma o fluxo à releitura por revisão de 5 s, que continua de reserva. O
anexo da Mensagem aponta para um arquivo no bucket (áudio, vídeo, documento e
imagem, com assinatura conferida; a mídia recebida é baixada e guardada em
`entrada/`) e uma coleta diária apaga os órfãos (`COLETA_DE_ORFAOS_ATIVA`). O
provedor de teste só vale para Canal simulado, com segredo próprio no cofre
(D-16-03). Um adaptador mínimo da Evolution (`provedores/evolution/`, registrado só
com `EVOLUTION_URL`) recebe e envia texto e mídia de um Canal real, e quem liga o
Canal a uma instância é `npm run canal:ligar-evolution -w @n1/api -- --canal <id>
--instancia <nome>`, que recusa a instância `numeropvmarcos` (é do `automation/`).
Ficaram para a Sessão 4 o QR code e o botão "Conectar" (feitos, ver abaixo), a
mensagem que a pessoa digita no celular, o nono dígito, o tique, a Reação, a Mensagem
apagada e a editada, e a citação nos dois sentidos (feitos, ver abaixo). Ver `apps/api/src/mensageria/CONTEXT.md`.

Depois da verificação da fase (`16-VERIFICATION.md`), um plano de lacunas (16-17
a 16-22) fechou o que ela achou: "Simular conexão" recusa o Canal já ligado a um
provedor real e a ficha esconde o botão (CR-01); o `SIGTERM` encerra a api sozinho,
com teto de 15 s (T-16-28); a saída nunca reenvia sozinha uma Mensagem que pode ter
saído (trava vencida, aceite não gravado, volta do Canal) e responde pelo número por
onde o Contato escreveu; e a aba reconecta quando o fluxo de eventos fica 60 s mudo.
**Essas correções só valem em produção depois da publicação do dono**: o 16-22 as
prova juntas e roda o gate no Postgres local, e entrega o roteiro de publicação e do
que conferir depois (`apps/api/deploy/CONTEXT.md`).

**A `013` está em produção desde 2026-11-10**, aplicada pelo `publicar.sh` sem backup
manual do schema `plataforma`, por decisão do dono (R-16-04 em `16-SECURITY.md`); voltar
a API é possível, voltar a `013` seria uma `014`. A prova ao vivo (`16-PROVAS.md`)
mostrou o pooler de produção entregando `LISTEN/NOTIFY` (A9), a Evolution real
recebendo texto, áudio e imagem do celular e a resposta de texto e de imagem chegando
ao aparelho. **O que segue sem prova** (`16-VERIFICATION.md`, verificação humana): o
cronômetro dos 2 s nas duas abas pelo SSE, o `/eventos` atrás do nginx, o áudio no
Safari e o Supabase Storage real; e a rotação da chave global da Evolution (T-16-55)
é do dono.

Na Sessão 8, o Instagram é o segundo provedor real da mensageria: o Canal
conecta pelo login do Instagram (OAuth), e o Direct entra pela fila de entrada
(`webhooks_recebidos`, por `receberMensagem`) e sai pelo outbox, como a
Evolution. Está em `apps/api/src/mensageria/provedores/instagram/` (ver o
`CONTEXT.md` de lá), com a migração `014-instagram.sql`. A interface ganhou um
passo opcional, `resolverRemetente`, porque o webhook do Instagram só traz o
IGSID, nunca o @. A regra da janela virou `foraDaJanela` (`livre`, `soModelo`,
`bloqueado`) em `@n1/dominio/crm/capacidades`. Sem `MENSAGERIA_WORKER_ATIVO=true`
nada entra nem sai, como para a Evolution.

A Sessão 4 (4.2 e 4.3) liga o "Conectar" do WhatsApp não
oficial pelo CRM. `POST /canais/:id/conectar` cria a instância na Evolution
(`n1-<espaço>-<canal>`), guarda o token dela e o segredo do webhook no cofre e
devolve o QR code; ele nunca grava `conectada`: quem diz que conectou é o
`connection.update` da Evolution, e o processador de entrada **confere na fonte**
(instância aberta e número do Canal) antes de gravar. Desconectar e arquivar tiram
o aparelho da sessão antes da transação, e a Evolution fora do ar deixa tudo como
estava (502). Uma conferência de 5 min (`EVOLUTION_CONFERENCIA_ATIVA`) corrige o
banco quando um webhook se perdeu. A api passa a ter a chave global da Evolution
(`EVOLUTION_API_KEY`, só no `api.env`), que cria e apaga qualquer instância: o CRM
só mexe em instância `n1-...` e nunca na `numeropvmarcos` do Financeiro. A
Evolution 2.4.0 já está instalada na VM (4.1.2) e, em 2026-11-11, a fumaça
(`npm run evolution:fumaca`, `apps/api/deploy/CONTEXT.md`) confirmou contra ela, com
a `EVOLUTION_API_KEY` já no `api.env`, o formato do `create` (com QR), do
`fetchInstances` (com `token`), do `connectionState`, do `connect`, do logout e do
delete. O primeiro "Conectar" com um celular foi do dono, em 2026-11-11, e funcionou: o
Canal conectou, o envio pelo painel chegou e a mensagem digitada no aparelho apareceu na
Caixa. **Segue sem prova real** o corpo exato do `connection.update`, o `statusReason`, a
queda do celular e os eventos novos da 4.4.5 (tique, apagada, editada, Reação e a citação do
texto), cujos formatos vêm do código da Evolution, não de uma captura.

A Sessão 5 liga a Lista conversacional à mensageria: a Mensagem recebida cria a Tarefa do Contato na Lista que atende pelo
Canal (ou reabre a concluída da mesma Conversa), e um Canal atende em uma Lista conversacional só. A decisão é do domínio
(`tarefaDaRecebida`), o passo roda no processador de entrada (`apps/api/src/servicos/crm/tarefa-da-mensagem.ts`) e a tela
confere a revisão ao receber `mensagem.nova` ou `conversa.mudou`. A ficha da Tarefa fica presa à Conversa dela: o "Responder
por" oferece só os Canais da Lista. Sem migração. As três decisões da 5.1 foram as recomendadas pelo plano (A, A e C), e a
Tarefa encerrada da mesma Conversa também reabre enquanto a Conversa não foi resolvida. Ainda não passou por um celular
(5.3.1) nem por uma Evolution de homologação (5.2.2, o teste existe e é pulado sem as variáveis).

A Sessão 6 (em andamento, branch `sessao-6/grupos-reais`) troca os Grupos simulados por grupos reais do WhatsApp, só pelo
número não oficial (a Evolution): o WhatsApp oficial não administra grupos e o Canal dele recusa ("Este número não administra
grupos."). O domínio decide o que o grupo vira a partir do que o WhatsApp respondeu (`doProvedor`), e as 17 operações que mexem no
grupo de verdade saíram de `POST /operacoes/:nome` (respondem 404): os gestos de Grupo são rotas REST em `apps/api`
(`/ferramentas/grupos…`, ver `apps/api/src/rotas/CONTEXT.md`) que conferem a regra, chamam a Evolution com o token da instância do
Canal e só então gravam. Importar é escolher: a tela lista os grupos do número e só entram os escolhidos. Comunidade, Pedido de
Entrada e "administradores aprovam a entrada" ficam escondidos até a Evolution os ter (6.1.2, opção A). A tela de Grupos
chama essas rotas (`apps/web/src/dados/ferramentas.ts`), e Comunidades e Flows saíram do menu de Ferramentas. O que muda no
celular chega pelos avisos de grupo da Evolution (`GROUPS_UPSERT`, `GROUP_UPDATE`, `GROUP_PARTICIPANTS_UPDATE`, pela fila de entrada):
a api relê o grupo na fonte e o espelha, e o grupo que o próprio número criou entra sozinho (ver `apps/api/src/mensageria/CONTEXT.md`,
"Avisos de grupo"); a instância já ligada precisa de `canal:atualizar-webhook-evolution` depois de publicar. A conferência diária
(`GRUPOS_CONFERENCIA_ATIVA=true`) corrige o aviso que se perdeu. O Link de Captação tem endereço de verdade: `/l/<slug>` da web leva a
`GET /v1/public/captacao/:slug` da api, que grava o clique e redireciona ao convite do grupo. A Conversa de um Grupo saiu do
modelo antigo (6.6.5, opção A, e 6.6.6): é uma linha de `plataforma.conversas` com `grupo_id` e sem Contato (migração `018`), a
mesma da Caixa (lista, fio, tempo real, resolver, atribuir, lixeira), e `DataState.conversations` não guarda mais nenhuma. A
Mensagem escrita num grupo importado entra pela fila de entrada sem criar Contato (quem escreveu fica pelo número), a de um grupo
que não foi importado é ignorada antes de baixar mídia, e a Mensagem ao Grupo sai por `POST /ferramentas/grupos/:id/mensagens` e
pela fila de saída até o grupo (ver `apps/api/src/mensageria/CONTEXT.md`, "A Mensagem do grupo"). A `018` copia as Conversas de
grupo antigas para `plataforma.registros_crm_antigo`, leva às tabelas as que ainda têm Canal e Grupo e as apaga de `registros`;
**só o `publicar.sh` do dono a aplica, depois de backup do schema `plataforma`** (ver `apps/api/deploy/CONTEXT.md`). Os botões de simular
saíram das Ferramentas (com `simularEntradaPorClique`), e as frases do domínio de Ferramentas não levam mais código de regra
nem número de seção (6.7; dois testes guardam isso, um no domínio e um na web). A tabela gesto → chamada da Evolution está em
`apps/api/src/mensageria/CONTEXT.md` ("Os Grupos na Evolution"). Nada foi publicado e nenhum celular foi usado: a api foi provada
contra um Postgres local e uma Evolution falsa. O andamento de cada item está em `docs/09-planejamento/TAREFAS-POR-SESSAO.md`.

A Sessão 7 (em andamento) liga o WhatsApp oficial, a Cloud API da Meta, como terceiro provedor real da mensageria
(`apps/api/src/mensageria/provedores/whatsapp-cloud/`, ver o `CONTEXT.md` de lá), no desenho do Instagram: o webhook da Meta
(`/webhooks/meta/whatsapp`) entra pela fila de entrada e pelo processador, achando o Canal pelo `phone_number_id`
(`plataforma.whatsapp_cloud_numeros`, migração `015`), e a resposta sai pelo outbox. O Canal conecta por TOKEN colado na ficha
(`POST /canais/:id/whatsapp-oficial/conectar`: ID do número, ID da conta e token, que só passa pelo corpo e vai ao cofre), não
por QR code. Só com `META_APP_SECRET` no `api.env` (opcional `META_GRAPH_VERSAO`, padrão `v24.0`). A regra do WhatsApp oficial
(só Mensagem de modelo fora das 24 h e antes da primeira mensagem do Contato) vale em `validarEnvio` e em abrir Conversa pela
plataforma, escolhendo um modelo aprovado do Canal (7.3): os modelos são criados e aprovados na Meta e o CRM os **sincroniza**
(`plataforma.modelos_de_mensagem`, migração `016`; ao conectar, pelo botão da ficha, quando a Meta avisa e, ligado por
`WHATSAPP_MODELOS_SINCRONIZACAO_ATIVA=true`, de hora em hora). Só se envia o que o CRM sabe preencher (corpo com variáveis de
texto); os outros aparecem na lista com o motivo. O webhook da Meta deixou de gravar o corpo no log. **Só as leituras falaram com a Meta real** (a fumaça de 2026-11-13, contra o número de teste: o número e a lista de modelos vieram no formato esperado; o envio, o webhook e a mídia seguem sem prova) e os Flows (7.4) dependem
da Sessão 6, em andamento.

A Sessão 9 (Fase 17) liga o e-mail como quarto provedor real da mensageria (`apps/api/src/mensageria/provedores/email/`, ver o
`CONTEXT.md` de lá): a api LÊ a caixa por IMAP e ENVIA por SMTP, e o Canal conecta por três caminhos pela ficha (senha de app, Entrar
com o Google, Entrar com a Microsoft). Ele busca em vez de ser chamado (`semWebhook` no contrato): um leitor em IDLE, uma sessão por
Canal, põe cada e-mail na fila de entrada, e o fio vem de `In-Reply-To` e `References` (uma troca de e-mails fica numa Conversa só).
As rotas por recurso são `POST /canais/:id/email/conectar`, `POST /canais/:id/email/oauth/:servico/autorizar`,
`POST /canais/email/oauth/concluir`, `GET /canais/:id/email/conta` e `GET /mensagens/:id/corpo-html`; a tela traz o assunto, as
cópias e até 10 arquivos (20 MB) na resposta e o e-mail formatado numa moldura `<iframe sandbox>`. A migração `017`
(`apps/api/migracoes/017-email.sql`: `plataforma.email_contas`, `plataforma.cursores_de_canal` e `plataforma.mensagens.corpo_html`)
**só é aplicada pelo `publicar.sh` do dono, depois de backup do schema `plataforma`** (ver "E-mail (Fase 17)" em
`apps/api/deploy/CONTEXT.md`); nada foi publicado nem aplicado fora de um Postgres de teste. **`EMAIL_LEITOR_ATIVO`** nasce `false` na
unidade de produção e só liga como drop-in do dono, DEPOIS de `MENSAGERIA_WORKER_ATIVO=true`: sem ela, nada entra por e-mail (conectar
e enviar funcionam). As variáveis novas (só os nomes: `EMAIL_LEITOR_ATIVO`, `EMAIL_OAUTH_REDIRECT_URI`, `GOOGLE_OAUTH_CLIENT_ID`,
`GOOGLE_OAUTH_CLIENT_SECRET`, `MICROSOFT_OAUTH_CLIENT_ID`, `MICROSOFT_OAUTH_CLIENT_SECRET`) ficam no `api.env`. **Tudo foi provado contra
dublês de IMAP, SMTP e login; nenhuma caixa real foi tocada.** O que só a prova real decide (roteiro em
`.planning/phases/17-e-mail-conectar-a-caixa-receber-e-enviar-sess-o-9/17-PROVA-REAL.md`, do dono): a cópia em Enviados no Gmail e no
Microsoft 365 (A4 e A5), o IDLE e a trava atrás do pooler de produção, o login do Google em modo de teste (a conexão cai a cada 7 dias
até o Google verificar o app), a Microsoft (autoridade `common`, revogação, retirada do login básico no SMTP, alias diferente do
endereço principal), se o bucket real aceita `text/html` e o e-mail formatado num navegador de verdade. **O que não faz:** começar um
e-mail novo pela plataforma com assunto e cópias (`POST /conversas` não os leva; só a resposta os leva); um e-mail que chega com o
Canal caído não é importado na reconexão (D-17-08); o e-mail só com assunto ou HTML grava o assunto, ou `(sem texto)`, em `conteudo`;
links dentro do e-mail formatado não abrem. As decisões automáticas D-17-07 (guarda de rede), D-17-08, D-17-10 e D-17-15 aguardam o
dono.

A partir da Fase 18 (Degrau 1), o `apps/api` deixa de reler o Espaço inteiro a cada pedido: `GET /estado` guarda o Espaço
hidratado em processo, por revisão, e só vai ao banco para conferir um número (com a revisão igual, 0 linhas lidas); a gravação
de `POST /operacoes/:nome` também usa o estado guardado e avança a entrada pelo próprio plano, em 2 idas ao banco em vez de 3
(`CACHE_DO_ESPACO=off` desliga tudo e volta à leitura direta; a entrada vence em 60 s mesmo com a revisão igual, para o escritor
que não sobe a revisão). `GET /estado` deixou de levar o que está arquivado ou na lixeira, e quem precisa disso (a Lixeira, "Mostrar
arquivados", "Mostrar arquivadas") pede `GET /estado/inativos?parte=conteineres|lista|tudo`. Toda leitura e toda gravação deixam no
log do servidor uma linha `leitura medida` / `gravacao medida`, com o campo `cache`, e `npm run espaco:tamanho -w @n1/api --
--workspace=<id>` mede só-leitura a composição de um Espaço. Nada disso tem migração. O Degrau 1 foi provado num Postgres local na
escala do relato (6.504 Tarefas ativas mais as inativas, `apps/api/src/e2e/escala-degrau-1.test.ts`); os números e o que o Degrau 1
sozinho NÃO promete (tempo de tela) estão em
`.planning/phases/18-lentid-o-do-crm-abrir-r-pido-e-trocar-de-lista-sem-travar/18-PROVAS.md`. O modelo do nginx ganhou o gzip de
JSON (`apps/api/deploy/CONTEXT.md`), que o dono aplica à mão se quiser.

A partir da Fase 18 (Degrau 2), a casca do CRM não espera o estado inteiro: o layout da web chama `GET /estado/estrutura` (o
`DataState` sem Tarefas, com as compartilhadas e sem Atividade de Tarefa) sem `await`, então o esqueleto aparece antes do dado, e as
Tarefas chegam por onde a tela as usa: as de uma Lista (`GET /listas/:listId/tarefas`), as por id (`GET /tarefas/:taskId`,
`POST /tarefas/por-ids`) e as consultas do servidor (a busca `GET /tarefas?q=`, o digesto do selo e do sino, Minhas Tarefas, as
contagens por Lista, os usos de Tags e Campos, a sucessão de um Membro e a Atividade de Tarefa), todas lendo o MESMO cache por
revisão de `GET /estado` e recortando por `visibilidadePara` antes de fatiar. O store da web fica em modo `fatiado` (a estrutura mais
a Lista aberta, até duas guardadas e as Tarefas avulsas pedidas por id); `GET /estado` continua no ar e igual (menos os inativos) para
o modo `inteiro` das rotas públicas e da api de antes. As tabelas grandes (Contas a pagar, Contas a receber, Tarefas) desenham no
máximo 200 linhas por grupo, com "Mostrar mais". Sem migração. A guarda `apps/web/src/dados/leitores-de-tarefas.test.ts` impede uma
tela nova de supor o Espaço inteiro na memória (ver `apps/web/CONTEXT.md`). O Degrau 2 foi provado num Postgres local na mesma escala
(`apps/api/src/e2e/escala-degrau-2.test.ts` e `apps/web/src/dados/escala.test.ts`: a estrutura pesa ~1 % de `GET /estado` e o filtro
da página, ~0,3 do custo sobre o estado inteiro), mas **o fechamento da fase é a medida do dono em produção** (D-18-12: abrir em até
3 s e trocar de Lista em menos de 1 s, em Contas a pagar, Solicitações de pagamento, Contas a receber e Backlog), e até ela ser feita
nenhum tempo de tela é prometido.

**A ordem de publicação da Fase 18 (uma só, Degrau 1 e Degrau 2 juntos): a api primeiro, depois a web, com a web logo em seguida.**
Os dois lados degradam diferente, e foi isso que decidiu a ordem: a web NOVA contra a api VELHA cai sozinha para o modo inteiro (a
estrutura responde 404 e a carga vira `GET /estado`; `GET /estado/inativos` responde 404 e é lido como "nada a acrescentar"), e
todo hook de Tarefa tem o ramo do modo inteiro, **menos a Busca de Tarefas**, que sempre pede `GET /tarefas?q=` (a Busca, as
próximas Reuniões, os seletores de Tarefa das dependências, da Âncora do chat e do ensaio de Agente) e daria erro até a api subir. A
web VELHA contra a api NOVA continua carregando por `GET /estado`, mas `GET /estado` já não leva o que está arquivado ou na lixeira e
a web velha não conhece `GET /estado/inativos`: a Lixeira e os interruptores de arquivados ficam vazios até a web nova subir.
O contrato de gravação não mudou na fase (`POST /operacoes/:nome` e `gravarUma` ficaram como estavam), então escrever não depende da
ordem. A api primeiro troca erro visível por lista incompleta durante os minutos entre uma publicação e a outra, e é a ordem em
que a api pode ser conferida (journal) antes de a web depender dela. Abas abertas com a web velha precisam de F5.

A partir da Fase 19, o Documento (`Doc` no domínio, "Documento" na tela) é uma folha de texto pendurada num Espaço ou numa
Pasta, ao lado das Listas, distinta do Documento de Conhecimento (`KnowledgeDocument`). Mora em duas coleções de
`plataforma.registros`, **sem migração**: `docs` (título, pai, ordem, ciclo de vida, `updatedAt`) e `corposDeDoc` (o texto, de
até 100.000 caracteres, com o mesmo id). **O corpo nunca viaja em `GET /estado` nem em `GET /estado/estrutura`**, nem na
resposta de uma gravação nem nas ordens: sai só por `GET /docs/:docId/corpo`, que lê do mesmo cache por revisão e responde o
mesmo 404 para o Documento que a pessoa não alcança e para o que não existe. Grava por `POST /operacoes/updateDoc` 2 s depois
de a pessoa parar de digitar (e ao sair do campo), levando a versão que a tela viu (`baseUpdatedAt`): se outra pessoa gravou
antes, a operação recusa sem efeito ("Este Documento foi alterado por outra pessoa. Recarregue para continuar."), em vez de
sobrescrever. O acesso é herdado do pai (`memberReachesContainer` lê; `mayBuild` cria, edita, move e manda à lixeira), e o
Documento entra na cascata de arquivar, Lixeira e restaurar do pai. A página é `/estrutura/documentos/[documento]`, com um
editor de fonte em Markdown (barra de botões e leitura própria, sem HTML bruto, links só por `linkSeguro`), **sem dependência
nova**. Ficaram para depois (Deferred): ligar o Documento a Tarefas, editor visual (Tiptap ou Lexical), tabela própria com a
migração `018` (só se a medida em produção pedir), importar os Docs do ClickUp, link público, histórico de versões, ordem
unificada entre Pasta, Lista e Documento e arrastar na árvore. Provado contra um Postgres local (`apps/api/src/rotas/operacoes-docs.test.ts`)
e medido (`custo-do-corpo-do-doc.test.ts`); **nenhuma tela foi aberta num navegador autenticado**, e o roteiro do dono, a ordem
de publicação (junto da Fase 18, api primeiro, sem migração) e as decisões que ele ainda pode trocar estão em
`.planning/phases/19-documento-nos-espa-os-e-pastas/19-PROVAS.md`.

## Comandos

Todos rodam da raiz:

| Comando | O que faz |
|---|---|
| `npm run dev` | Sobe web (3001) e api (3002) juntos, com prefixo de log por processo |
| `npm run dev:web` | Só a interface (aceita `-- -p 3001`) |
| `npm run build` | Compila a interface |
| `npm run check` | Tipos, lint, tokens e testes — os três workspaces |
| `npm run test` | Só os testes |

## Material de apoio

`docs/`, `ontologia/` e o `PRD-FRONTEND-NAVEGAVEL.md` ficam na raiz: valem para
todas as camadas e não pertencem a nenhuma.

`ferramentas/video-do-financeiro/` grava a tela real do `apps/web` e monta,
com Remotion, o vídeo que o Guia do Financeiro toca (ver o `CONTEXT.md` de
lá). Fica fora dos workspaces: nenhuma camada a importa e o CI não a instala.

O plano de migração do Financeiro Tria para cá — inventário do sistema atual,
comparativo e fases — está em `docs/08-migracao-financeiro/`. É o roteiro do
primeiro módulo que `apps/api` vai receber.
