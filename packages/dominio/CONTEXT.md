# Domínio — o contrato

Ler primeiro: [`../../CONTEXT.md`](../../CONTEXT.md)

## O que entra

Nada. Esta camada não importa de ninguém — nem React, nem Next, nem driver de
banco, nem `fetch`. A única dependência é `zod`, para descrever formatos.

Se um `import` daqui precisar apontar para fora do pacote, a regra em questão
provavelmente não é de domínio, ou o que ela precisa deveria ter descido para cá.

## O que sai

Pela porta da frente, `@n1/dominio`:

| Subcaminho | O que entrega |
|---|---|
| `@n1/dominio` | Barril: tipos, estado, rótulos, `diferenca`, mais `operations` e `derive` como espaços de nome |
| `@n1/dominio/types` | As entidades da ontologia |
| `@n1/dominio/state` | `DataState`, `OperationResult`, `Session` |
| `@n1/dominio/operations` | O que **grava**: uma função por caso de uso |
| `@n1/dominio/operations/registro` | `OPERACOES` (a allowlist que `POST /operacoes/:nome` despacha) e o gravador de chamadas (`gravarChamadas`/`instrumentar`) que o `run()` do web usa para saber o que mandar ao servidor |
| `@n1/dominio/diferenca` | A forma do diff que a persistência devolve (`RegistroGravado`/`RegistroRemovido`) e `aplicarDiferenca`, que o cliente usa para aplicá-lo respeitando a `ordem` fracionária |
| `@n1/dominio/derive` | O que **recompõe**: leituras que nunca são armazenadas |
| `@n1/dominio/fatias-do-estado` | O corte por ciclo de vida efetivo da carga recortada (`semInativos`, `inativosDe`, `cicloDeVidaIndexado`, `ordensDaFatia`) e as cargas do Degrau 2: `estruturaDoEstado`, `fatiaDaLista`, `fatiaDaTarefa`, `fatiaPorIds`, `contagensPorLista`, `tarefasCompartilhadasCom` (Fase 18) |
| `@n1/dominio/consultas-de-tarefas` | As consultas de Tarefa que o servidor responde: `buscarTarefas`, `usosDaConfiguracao`, `atividadeDeTarefas` e os validadores dos filtros (Fase 18) |
| `@n1/dominio/digesto-do-membro` | O que o selo, o sino, a barra e o Início leem: `digestoDoMembro`, `minhasTarefas` por recorte (Fase 18) |
| `@n1/dominio/seed*` | Os dados fictícios do protótipo |
| `@n1/dominio/bootstrap-gestao` | `buildGestaoBootstrap()` — o estado inicial de produção do Espaço "Gestão": a configuração do Financeiro, sem fixtures |

`operations` e `derive` são separados de propósito. `derive` recalcula a partir
do estado gravado toda vez, porque a ontologia exige (B36, B45, B100, RN-CRM-16):
nada derivado é persistido. Misturar os dois faria um valor derivado virar um
valor guardado sem ninguém perceber.

`operations/index.ts` reexporta cada operação **instrumentada** (embrulhada por
`instrumentar`, não a versão crua do módulo): é o que faz `gravarChamadas`
observar nome e argumentos de uma chamada sem que `apps/web` precise mudar
como chama — o closure continua o mesmo, só a exportação por baixo mudou.

**Fatias do estado (Fase 18).** `fatias-do-estado.ts` (`@n1/dominio/fatias-do-estado`) é onde a regra da carga recortada
nasce, para a api e a tela concordarem (D-18-09): `cicloDeVidaIndexado(state)` lê o ciclo de vida EFETIVO de Tarefa, Lista,
Pasta e Espaço de mapas por id (o mesmo resultado de `effectiveLifecycleOf*`, sem um `find` por registro);
`semInativos(estado)` devolve o estado sem Espaço, Pasta, Lista e Tarefa arquivados ou na lixeira, nem a Atividade deles, e o
conjunto `fora` dos ids que saíram; `inativosDe(estado, "conteineres" | "lista" | "tudo", listaId?)` devolve o que saiu, na
parte pedida; `ordensDaFatia(ordens, colecoes)` leva só as ordens dos ids da fatia. As duas partes somam o Espaço
inteiro, sem repetir registro. Todas recebem SEMPRE o estado já recortado por `visibilidadePara`: o corte de ciclo de vida
nunca substitui o de acesso. O formato do `DataState` não muda e nenhuma operação muda (D-DEC-06): são leituras derivadas.
**As cargas do Degrau 2 (Fase 18, plano 18-08).** A tela deixa de baixar o Espaço inteiro, e cada carga recortada tem uma
definição pura aqui, que a api usa para responder e os testes usam para provar paridade com o que a tela calculava.
`estruturaDoEstado(ativo, memberId)` devolve o `DataState` ativo sem Tarefas (menos `tarefasCompartilhadasCom`, que mudou
da barra lateral para cá com a mesma regra e a mesma ordem) e sem Atividade de Tarefa (`objectType === "task"`, que
carrega conteúdo); `fatiaDaLista(ativo, listId)` traz as Tarefas da Lista (raízes e Subtarefas), as relacionadas de
fora que elas citam (`dependencies[].taskId`, `parentTaskId`, `rootTaskId`, uma vez só) e a Atividade `"Status alterado"`
das Tarefas dela (`ACAO_DA_FATIA_DA_LISTA`, o que a Lente do Financeiro lê para o `pagoEm`); as duas somam, sem sobrar
nem faltar, as Tarefas de `ativo`, e `isBlocked` e `subtaskProgress` dão sobre `estrutura + fatia` o que dariam sobre
`ativo`. `fatiaDaTarefa(visivel, taskId)` traz a Tarefa, as descendentes, os ancestrais, as relacionadas e a Atividade
COMPLETA da Tarefa e das descendentes (`undefined` se ela não está em `visivel`: a rota responde 404 igual para "não existe"
e "não pode ver"); `fatiaPorIds` traz as pedidas que existem, sem Atividade. `contagensPorLista(visivel)` dá `{ total,
abertas, todas }` por Lista, com `abertas` igual à conta literal de `abertasEm` das páginas de Espaço, Pasta e Sprint.
`consultas-de-tarefas.ts` tem a busca (substring literal sem caixa, nunca regex; termo de 2 a 100 caracteres, `limite` de 1 a
50, ciclo EFETIVO `ativo` e, com `incluirArquivadas`, `arquivado`, nunca `naLixeira`), os usos de configuração (Tags, Campos,
Tipos, Status por Lista, Agentes) e a Atividade de Tarefa com cursor composto `(at, id)`. `digesto-do-membro.ts` tem o
digesto (as listas cortadas em `LIMITE_DO_DIGESTO = 50` e o total exato ao lado; o `total` das notificações NÃO inclui as
Conversas, que a tela soma de `GET /conversas`) e Minhas Tarefas por recorte; ele chama as funções de sempre uma vez
cada, sem regra nova. `derive-resumo.ts` separou `estatisticasDoMembro` em `tarefasConcluidasDoMembro` (os instantes, que o
servidor devolve) e `estatisticasComConcluidas`; a assinatura e a saída de `estatisticasDoMembro` não mudaram.
`cicloDeVidaIndexado` mora em `ciclo-de-vida.ts` (reexportado por `fatias-do-estado`) para `derive.ts` o usar sem importação
circular: `pendingMentions`, `comentariosObservados`, `tarefasAbertasDoMembro` e `recortesDeTarefas` deixaram de procurar a
Tarefa no array a cada Tarefa, com a mesma saída (o digesto roda no servidor a cada revisão).

**Suposição do planejador, a confirmar pelo dono:** nenhuma decisão D-18 nomeia a Atividade, que é a maior parte do peso medido.
Adotada a recomendação da pesquisa: a Atividade de Tarefa viaja com a Tarefa (na Lista só `"Status alterado"`, na Tarefa a
completa) e fica fora da estrutura. `links` e `files` ficam na estrutura (A8); se pesarem, entram por Tarefa num plano futuro.

**Regra das fatias:** toda função de fatia, consulta e digesto recebe o estado JÁ recortado por `visibilidadePara`; a api
nunca passa o estado inteiro (aplicada ao inteiro, devolveria o que o Membro não pode ler, T-18-23).

Junto, `visibilidadePara` ficou O(N) (`memberSeesTaskRecord` em `derive.ts`, a decisão de `memberSeesTask` para quem já tem a
Tarefa na mão, mais um índice Arquivo → Tarefas montado uma vez), com a mesma saída de antes.

## O que não mora aqui

- **Estado reativo.** O store zustand é adaptador de interface e vive em `apps/web/src/dados/`.
- **Persistência.** Hoje não existe; quando existir, é de `apps/api/`.
- **Texto de tela.** Com uma exceção: `rotulos.ts`, que `derive` precisa para
  nomear o Ator de um Registro. A interface reexporta de lá, para haver uma
  fonte só.

**O seed não cria o CRM antigo (Fase 15, 15-31, 3.5.3, UCR-11, D-15-13).** `buildSeed()` nasce sem Contato, Empresa,
Vínculo, Funil, Negócio, Canal e Conversa (só as duas Conversas de Grupo, F14-D-05) e sem a Pasta "Meus negócios" e as
Listas espelho dos Funis; a demonstração do CRM é `npm run bootstrap:crm-demo -w @n1/api`, que carrega as mesmas linhas nas
tabelas novas com os mesmos ids. O que o seed guarda em `registros` para ids do CRM continua, apontando para o demo:
os Vínculos de Tarefa (`lnk_*`, `lnk_cr_*`, `lnk_tsk_pv_*`), a Proveniência (com o nome do Contato escrito na Tarefa de
Pós-venda), o cliente das Contas a receber (`cnt_cr_*`), as Participações dos Grupos (id do Contato e número de WhatsApp
calculado, Canal participante `chn_wpp` com o identificador `+5511987654321`) e as âncoras/escopos de Funil das
Automações. O atalho "Caixa de entrada" do Comercial também fica. O que o seed antigo fazia SOBRE esses registros saiu com
eles: a Tag "Em grupo de alunos" nos Contatos, os Grupos habilitados no Canal e os Envios de Flow nas Conversas do CRM.
O construtor antigo (`seed-crm-antigo.ts`, `semearCrmAntigo`) foi apagado no 15-43, com o caso temporário de
`seed-sem-crm-antigo.test.ts` que o chamava.

**Fase 15, plano 32 (UCR-12): as operações do CRM antigo saíram de `OPERACOES`.** Os módulos
`operations/{contacts,conversations,deals,iniciar-conversa,crm-antigo}.ts` foram apagados, e `criarCanal`
e `configurarCanal` saíram de `operations/canais.ts`: 40 nomes (deals 12, Conversa 6, Contato e Empresa 19,
`iniciarConversa` 1, Canal 2) respondem 404 em `POST /operacoes/:nome` (285 -> 245 operações). Dois destinos
para o que ainda se usa:

- `ChannelType`, `ProvedorDeCanal`, `ChannelCapabilities`, `CHANNEL_CAPABILITIES` e `capacidadesDoCanal`
  moram em `crm/capacidades.ts` (o que um Canal pode fazer, por Tipo e provedor). `types/crm.ts` os reexporta
  para quem importa de `@n1/dominio/types` (a web e a api).
- Grupo, Flow e Automação (F14-D-05) ainda chamam `startConversation`, `sendMessage`,
  `sendMessageSemConferencia` e `receiveMessage`, e a Conversa de grupo na Caixa ainda resolve, reabre,
  atribui, estrela e manda para a lixeira pelo store. Isso ficou em `operations/ferramentas/conversa-de-grupo.ts`
  (com `recusaDeEscritaNoCrmAntigo`): só `resolveConversation`, `reopenConversation`, `assignConversation`,
  `trashConversation` e `toggleConversationStar` continuam em `OPERACOES` e no barril; o resto é composição
  interna, sem rota. `canonicalIdentifier` (comparar números de WhatsApp) foi para `ferramentas/permissoes.ts`.
  Tudo isso sai com Grupo e Flow (Sessões 6 e 7); linha `deviation` aberta em `.planning/WINDOWS.md`.
- Os testes de leitura do CRM antigo e de Mensageria que moraram em `operations/sobre-o-crm-antigo.test.ts` foram
  reescritos no 15-42 (ver abaixo).

**Fase 15, plano 42 (UCR-12): o domínio deixou de ler o CRM antigo.** Nenhum arquivo de produção do domínio lê as oito
coleções (`contacts`, `companies`, `contactCompanyLinks`, `companyCompanyLinks`, `distinctFromLinks`, `funnels`,
`deals`, `channels`); `conversations` fica só em Grupo e Flow. O `DataState` perdeu as coleções no 15-43 (ver abaixo):

- **Derivações apagadas.** `derive.ts` sem `contactDisplayRole`, `principalCompanyId`, `effectiveProbability`,
  `weightedValue`, `lastInteraction`, `marketingConsentMissing` e `duplicateSuspicions`; `derive-conversacional.ts`
  sem `contatoDaTarefa`, `conversaDaTarefa`, `canalDaTarefa`, `negocioDaTarefa`, `canaisQueAlcancam`, `canaisDaLista*`,
  `listaSemCanais`, `canaisDoFio`, `canaisDeResposta`, `canalPadraoDe*` e `canalDaAbaInicial` (ficam as por ids e as
  `...NasTabelas`); `derive-ferramentas.ts` sem `contatosComWhatsApp`. `responseWindowOpenUntil(conversa, canal,
  capacidades)` recebe o Canal em vez de procurá-lo no estado (o Flow passa o de `plataforma.canais`).
- **Operações.** `removeMember`/`previewSuccession` só tocam o que mora em `registros` (a sucessão do CRM é de
  `GET /membros/:id/sucessao-no-crm`; a Conversa de Grupo continua passando ao Sucessor, D-15-08); `createTask` só aceita
  o Vínculo de nascimento marcado `alvoConferido` (`VINCULO_NAO_CONFERIDO`); o Canal de atendimento da Lista só vale se
  está em `canais` (`plataforma.canais`), sem recuo ao estado.
- **Grupo, Flow e Automação (WINDOWS #37).** `startConversation`, `sendMessage` e `receiveMessage`
  (`ferramentas/conversa-de-grupo.ts`, que NÃO saiu com o 15-43) tomam o Canal de `crm.canais` e o Contato de
  `crm.contatos`; o Contato é o `ContatoDaFerramenta` (id, nome, estado, WhatsApp). Não conferem mais o consentimento de
  marketing do Contato antigo (o Canal da tabela não tem Mensagens de modelo) nem restauram Contato arquivado ao receber
  Mensagem (RN-CON-13 é do CRM novo).
- **Automações de Contas a receber (WINDOWS #35).** `OpcoesDaAgenda.clientes` (`ClientesLidos`) leva o nome e o dono dos
  clientes lidos de `plataforma.contatos`; o `scheduler-worker` os lê na transação da volta
  (`automacoes/clientes-da-lista.ts`). Sem eles, R4/R5 dizem "o cliente" e não mencionam o dono. A Execução disparada
  por evento (não pela agenda) ainda não recebe o dado.
- **Testes.** `testes/crm-de-teste.ts` (Canal, Contato e Conversa mínimos, `colecaoPelaChave`) e
  `testes/crm-das-ferramentas.ts` (o recorte do demo antigo que Grupo, Comunidade e Flow usam) substituem o
  `semearCrmAntigo` nos testes. `sobre-o-crm-antigo.test.ts` virou `painel-barra-e-modelo-da-lista.test.ts`; a Mensageria
  e o Rascunho foram para `ferramentas/conversa-de-grupo.test.ts`.

**Fase 15, plano 43 (UCR-12): o `DataState` não tem mais o CRM antigo.** `contacts`, `companies`, `deals`, `funnels`,
`contactCompanyLinks`, `companyCompanyLinks`, `distinctFromLinks` e `channels` saíram de `DataState` e de `TODAS`
(`colecoes.ts`), e com eles os tipos `Contact`, `Company`, `Deal`, `Funnel`, `Stage`, `Channel`, `MessageTemplate` e os
Vínculos de `types/crm.ts` (ficam `ContactIdentifierType`, `Queue`, `BusinessHours`, `Inbox` e o reexport de
`ChannelType`/`ProvedorDeCanal`/`ChannelCapabilities`). `conversations` fica no `DataState`, agora `ConversaDeGrupo[]`
(`types/conversa-de-grupo.ts`, com `MensagemDeGrupo`, `Draft`, `Participant`, `Snooze` e `DeletionMark`): é o que Grupo,
Flow e as composições das Automações ainda leem (F14-D-05), e `conversa-de-grupo.ts` continua. `hidratar()` da api segue
carregando toda coleção que achar em `registros`: uma linha antiga que sobrou volta como chave desconhecida até o
`migrar:crm-antigo` apagá-la (`apps/api/src/persistencia/hidratar-crm-antigo.test.ts` prova as duas metades).
`responseWindowOpenUntil` e `rotuloDoCanal` recebem o Canal pelo recorte `{ channelType, provider }` (o `Canal` de
`plataforma.canais` serve), não pelo `Channel` antigo.

`seed-financeiro.ts`/`seed-contas-a-receber.ts` aceitam `{ fixtures: false }`
(padrão `true`): monta só a configuração do processo, sem os Membros e as
Tarefas fictícias que reproduzem o histórico do ClickUp — é o que
`bootstrap-gestao.ts` usa.

## Quando mexer

Campo novo, regra nova, status novo, caso de uso novo. Toda mudança aqui é
sentida pelos dois consumidores — é o preço de ser o contrato, e a razão de os
testes (`npm run test -w @n1/dominio`) serem a rede de segurança mais importante
do repositório.

## Quem pode (1.2.4)

Uma linha por chave de `OPERACOES` (`operations/registro.ts`): a operação, o módulo onde ela mora, a recusa que ela chama antes de gravar e, quando vale dizer, o porquê. `src/quem-pode.test.ts` lê esta tabela e deixa o `npm run check` vermelho se faltar uma operação, sobrar uma, repetir uma, ficar uma "Conferência" vazia ou pendente, ou se uma linha disser "sem conferência" sem justificar. **Operação nova precisa de linha aqui.**

Duas coisas valem para a tabela inteira. O 403 de Membro `suspenso` (`recusaDeSuspenso`, na rota `POST /operacoes/:nome`, 1.2.1) vale para toda operação antes de qualquer recusa abaixo: o domínio só repete a barreira onde a linha diz. E as variantes `…SemConferencia` (09-03, como `sendMessageSemConferencia`) não são operações registradas: ficam fora do registro e, por isso, fora da tabela. O mesmo vale para as quatro operações `…NasTabelas` de `operations/tarefa-conversacional-nas-tabelas.ts` (Fase 14, plano 14-02: `criarTarefaConversacionalNasTabelas`, `trocarCanalDaTarefaNasTabelas`, `vincularNegocioATarefaNasTabelas`, `ligarNegocioNovoATarefaNasTabelas`): recebem Contato, Canal, Conversa e Negócio já conferidos nas tabelas do CRM, então só as rotas `/tarefas-conversacionais` da api as chamam, dentro da transação, e `POST /operacoes/:nome` não as alcança. Desde o 14-17 isso é tudo o que existe da Tarefa conversacional: ela é criada e alterada só pelas rotas `/tarefas-conversacionais`, e as quatro operações antigas (`criarTarefaConversacional` e as outras três), que conferiam Contato, Canal e Negócio no estado do navegador, saíram do registro e desta tabela; ficam `alterarModeloDaLista` e `definirCanaisDaLista`, do modelo da Lista.

O que cada nome de recusa quer dizer, em uma linha:

- `taskWriteRefusal` (`derive.ts`): Membro ativo, não Convidado, que vê a Tarefa e, se só chega a ela por concessão, tem `editar`, `excluir` ou `administrar`. `mayWriteTask`, `mayWriteTaskStatus` e `mayWriteFieldOrComment` a embrulham; as duas últimas abrem a exceção do Agente do pipeline (só Status, §9) e da Pessoa da conta (só os Campos liberados da Lista).
- `taskCommentRefusal` / `commentEditRefusal`: a anterior, mais `comentar`; a segunda ainda exige ser o autor do Comentário ou administrar a Lista.
- `listWriteRefusal` (`tasks.ts`): Membro ativo, não Convidado, que alcança a Lista (criar Tarefa).
- `containerAdminRefusal` (`derive.ts`): Administrador ou Proprietário que alcança o contêiner, ou concessão `administrar` nele ou acima. `mayConfigure` e `sprintFolder` a embrulham. `containerTrashRefusal` (`structure.ts`) aceita também a concessão `excluir`.
- `mayBuild` (`structure.ts`): criar contêiner. Membro ativo, não Convidado, que alcança o pai.
- `recusaDeEditarDoc` / `recusaDoCicloDoDoc` (`docs.ts`, Fase 19): `mayBuild` no pai do Documento (A1: quem constrói no pai também manda à lixeira e restaura); a primeira acrescenta que o Documento esteja efetivamente ativo. Documento que o ator não alcança responde "Documento não encontrado.", a mesma frase de inexistente.
- `templateAdminRefusal` / `recusaDeGerirTags`: Administrador ou Proprietário ativo (catálogo de Templates), ou quem administra o Espaço (Tags). `recusaDeGerirCanais` saiu na 15-32 com `criarCanal` e `configurarCanal`: o Canal grava pelas rotas `/canais`.
- `mayEditView`: o dono da Visão pessoal, ou `containerAdminRefusal` na compartilhada.
- `recusaDeEscritaNoCrmAntigo` (`operations/ferramentas/conversa-de-grupo.ts`, 09-03; era `crm-antigo.ts`): Membro ativo de Papel base diferente de Convidado. Só as cinco operações da Conversa de grupo na Caixa a usam depois da 15-32.
- `recusaDeMembroAtivo`: em `ferramentas/` (`ferramentas/permissoes.ts`) exige Membro ativo e não Convidado; em `ia/` (`ia/permissoes-ia.ts`) exige só Membro ativo, e o Convidado é barrado por outra recusa da mesma linha quando existe. `recusaDeAdministracao` (Ferramentas): Proprietário ou Administrador.
- `crm?: CrmDasFerramentas` (`types/ferramentas.ts`, Fase 15, 15-07): o ÚLTIMO parâmetro, opcional, das operações de Grupo, Comunidade e Flow e das recusas de `ferramentas/permissoes.ts` que conferem Canal ou Contato. O servidor o lê de `plataforma.canais` e `plataforma.contatos` na transação e o navegador não o decide; ausente vale `{ canais: [], contatos: [] }` (a recusa diz "Canal não encontrado."). `state` continua na primeira posição. A Conversa de Grupo e o envio de Flow ficam em `state.conversations` (F14-D-05).
- `resolverOuCriarContato(state, numero, detalhe, crm)` (`ferramentas/participacoes.ts`, Fase 15, 15-17): o Contato de um número de WhatsApp vem de `crm.contatos` (já resolvido ao sobrevivente se mesclado) ou do `ContatoACriar` do mesmo número em `crm.contatosACriar`, com o id que o servidor gerou; sem nenhum dos dois devolve `{ erro }` ("Contato do participante não resolvido.") e a operação recusa — nunca inventa id nem escreve em `state.contacts`. `numerosAResolver(nome, state, args, crm)` é a fonte única dos números que a operação e a leitura do servidor resolvem; `padroesDoContatoCriado` dá o Proprietário (Canal → Fila → Caixa → Espaço) e a Origem do Contato criado, para o `aoConfirmar`.
- `nomes?: NomesDasAncoras` (`types/ai.ts`, Fase 15, 15-08): o ÚLTIMO parâmetro, opcional, de `createChatSession`, `configureChatSession` e `ensaiarAgente`; o nome do Negócio, Contato, Empresa ou Conversa que a Âncora cita, por id, lido pelo servidor das tabelas do CRM novo (o navegador não o decide). Ausente vale `{}`: no Chat a Âncora no CRM é recusada ("O registro da Âncora não foi encontrado.") e o ensaio nomeia pelo id. Tarefa, Documento, Espaço, Pasta e Lista seguem lidos de `state`.
- `funis?: FunisDoEscopo` (`operations/ia/automacoes-catalogo.ts`, Fase 15, 15-39): o último parâmetro, opcional, de `criarAutomacao`, `escopoExiste` e `inoperante` (`derive-ia.ts`); os Funis do Espaço (`id` e `estado`) lidos pelo servidor de `plataforma.funis`. O escopo Funil existe se o Funil está na lista e não está na lixeira (ativo e arquivado valem). Ausente vale `[]`: o Funil é desconhecido, a criação recusa ("O escopo indicado não existe.") e `inoperante` diz "escopo eliminado (Funil)". `state.funnels` não é mais lido nesses arquivos; a tela da IA passa os Funis no 15-21.
- `recusaDeConvidado`, `recusaDeGovernarAgente`, `recusaDeGovernarHabilidade`, `recusaDeAdministrarAutomacao`, `recusaDeAdministrarIntegracao`, `recusaNaColecao`, `recusaNoDocumento` (`ia/permissoes-ia.ts`): a IA por objeto. Convidado nunca cria nem edita; editar é do dono ou criador do objeto ou de quem administra o Espaço.
- `mayDecideApproval` (`ai.ts`): o aprovador designado, o dono do Agente (só na Aprovação de Agente) ou um Administrador ou Proprietário ativo.
- `dono do registro` e `recusa embutida (…)`: não há função de recusa nomeada; a conferência está no corpo da operação e a coluna Observação diz qual é.
- `sem conferência`: a operação não confere quem chama, e a Observação diz por quê. Quando a justificativa honesta não existe, a Observação começa por **LACUNA**: a operação é um achado para a suíte adversarial (09-12 e 09-15) e para a passada exploratória (09-21), e não uma decisão aceita.

| Operação | Arquivo | Conferência | Observação |
|---|---|---|---|
| `createTask` | `operations/tasks.ts` | `listWriteRefusal` | `vinculoRefusal` confere o alcance dos vínculos da Tarefa nova |
| `changeTaskStatus` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTaskStatus` (exceção do Agente do pipeline, §9); `entryRefusal` confere quem entra no Status (RN-CP-04) |
| `assignTask` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask`; quem recebe a responsabilidade também precisa ver a Tarefa (RN-TAR-06) |
| `unassignTask` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `moveTask` | `operations/tasks.ts` | `taskWriteRefusal`, `listWriteRefusal` | via `mayWriteTask` na Tarefa; `listWriteRefusal` confere a Lista de destino |
| `convertChecklistItem` | `operations/tasks.ts` | `taskWriteRefusal`, `listWriteRefusal` | via `conversaoDeItemRecusada` (`derive.ts`), que embrulha `taskWriteRefusal` e recusa Tarefa inativa, Lista sem Subtarefas e Tarefa no último nível; a Tarefa nova nasce por `createTask`, sempre sob a Tarefa do Checklist |
| `trashTask` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `restoreTask` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `purgeTask` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `purgeExpiredTasks` | `operations/tasks.ts` | `containerAdminRefusal` | administrar a Lista; Membro ativo |
| `restoreList` | `operations/tasks.ts` | `containerTrashRefusal` | alcance (`memberReachesContainer`) e excluir ou administrar a Lista, como `restoreContainer` (09-03) |
| `addChecklist` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `addChecklistItem` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `setChecklistItemDone` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `removeChecklist` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `removeChecklistItem` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `startMeeting` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `endMeeting` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `updateTask` | `operations/tasks.ts` | `taskWriteRefusal` | recusa menção a Membro inexistente em `descriptionMentions`; grava antes/depois da descrição cortados em 2.000 (D-10) |
| `setTaskFieldValue` | `operations/tasks.ts` | `taskWriteRefusal` | via `escritaDeCampo` e `mayWriteFieldOrComment`; a Pessoa da conta (Convidado) só preenche os Campos que a Lista liberou |
| `addTaskComment` | `operations/tasks.ts` | `taskCommentRefusal` | `comentar` basta; a Pessoa da conta (Convidado, `guestFieldWriter`) também comenta |
| `editTaskComment` | `operations/tasks.ts` | `commentEditRefusal` | `taskCommentRefusal` e ser o autor do Comentário ou administrar a Lista |
| `deleteTaskComment` | `operations/tasks.ts` | `commentEditRefusal` | `taskCommentRefusal` e ser o autor do Comentário ou administrar a Lista |
| `resolveTaskComment` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask`; resolver o fio de outra pessoa exige ser Administrador ou Proprietário (`isWorkspaceAdmin`) ou, no fio do Resumo, o aprovador ou revisor da Conferência vigente |
| `setTaskTags` | `operations/tasks.ts` | `taskWriteRefusal` | via `mayWriteTask` |
| `watchTask` | `operations/tasks.ts` | `memberSeesTask`, `taskWriteRefusal` | observar a si mesmo exige ver a Tarefa; pôr outro Membro como Observador exige `mayWriteTask` |
| `resolveConversation` | `operations/ferramentas/conversa-de-grupo.ts` | `recusaDeEscritaNoCrmAntigo` | a Conversa de grupo na Caixa (F14-D-05); sai com ela |
| `reopenConversation` | `operations/ferramentas/conversa-de-grupo.ts` | `recusaDeEscritaNoCrmAntigo` | a Conversa de grupo na Caixa (F14-D-05); sai com ela |
| `assignConversation` | `operations/ferramentas/conversa-de-grupo.ts` | `recusaDeEscritaNoCrmAntigo` | a Conversa de grupo na Caixa (F14-D-05); sai com ela |
| `trashConversation` | `operations/ferramentas/conversa-de-grupo.ts` | `recusaDeEscritaNoCrmAntigo` | a Conversa de grupo na Caixa (F14-D-05); sai com ela |
| `toggleConversationStar` | `operations/ferramentas/conversa-de-grupo.ts` | `recusaDeEscritaNoCrmAntigo` | a Conversa de grupo na Caixa (F14-D-05); sai com ela |
| `decideApproval` | `operations/ai.ts` | `mayDecideApproval` | o aprovador designado, o dono do Agente ou um Administrador ou Proprietário ativo |
| `decideProcessApproval` | `operations/ai.ts` | `mayDecideApproval` | o aprovador designado ou um Administrador ou Proprietário ativo; o alcance da Tarefa vem da resposta no fio (`addTaskComment`) |
| `solicitarAprovacao` | `operations/ai.ts` | `taskWriteRefusal` | o ator é conferido ao mover a Tarefa para 'em aprovação' (`changeTaskStatus`, via `mayWriteTaskStatus`), antes de qualquer gravação |
| `publishAutomation` | `operations/ai.ts` | `recusaDeAdministrarAutomacao` |  |
| `restoreAgent` | `operations/ai.ts` | `recusaDeRestaurarAgente` |  |
| `restoreAutomation` | `operations/ai.ts` | `recusaDeRestaurarAutomacao` |  |
| `createChatSession` | `operations/ai.ts` | recusa embutida (Membro ativo) | a Sessão nasce do próprio Membro (dono); `recusaDeTrocarModelo` confere o Modelo, não o ator |
| `configureChatSession` | `operations/ai.ts` | dono do registro | só o dono da Sessão a ajusta (`session.ownerMemberId`); nem Administrador nem Proprietário alteram a Sessão de outro |
| `sendChatMessage` | `operations/ai.ts` | dono do registro | só o dono da Sessão escreve nela (`session.ownerMemberId`); o compartilhamento dá leitura |
| `createChatFolder` | `operations/chat-folders.ts` | recusa embutida (Membro ativo) | a pasta nasce do próprio Membro (dono) |
| `renameChatFolder` | `operations/chat-folders.ts` | dono do registro | só o dono da pasta (`folder.ownerMemberId`) |
| `deleteChatFolder` | `operations/chat-folders.ts` | dono do registro | só o dono da pasta (`folder.ownerMemberId`) |
| `moveChatSessionToFolder` | `operations/chat-folders.ts` | dono do registro | só o dono da Sessão, e a pasta de destino também tem de ser dele |
| `createAgent` | `operations/agent-builder.ts` | recusa embutida (Membro ativo, não Convidado) | `validate`: Membro ativo e Papel base diferente de Convidado; o Agente nasce com o Membro como dono |
| `publishAgentVersion` | `operations/agent-builder.ts` | recusa embutida (dono do Agente ou quem administra o Espaço) | `validate` (Membro ativo, não Convidado) e depois dono do Agente, Administrador ou Proprietário |
| `createFieldDefinition` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `updateFieldDefinition` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `archiveFieldDefinition` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `restoreFieldDefinition` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `createTag` | `operations/configuration.ts` | `recusaDeGerirTags` |  |
| `updateTag` | `operations/configuration.ts` | `recusaDeGerirTags` |  |
| `archiveTag` | `operations/configuration.ts` | `recusaDeGerirTags` |  |
| `restoreTag` | `operations/configuration.ts` | `recusaDeGerirTags` |  |
| `addStatus` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `updateStatus` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `reorderStatuses` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `removeStatus` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `overrideStatusSet` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `inheritStatusSet` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `createTaskType` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `updateTaskType` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `removeTaskType` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `setContainerFeature` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `setContainerDefaultViews` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure`; contêiner que o ator não alcança devolve "não encontrado", como id inexistente (RN-ESP-15, 10-REVIEW MEDIUM-04); recusa sob `blockedAbove(…, "defaultViews")` |
| `setContainerBlock` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure`; contêiner que o ator não alcança devolve "não encontrado", como id inexistente (RN-ESP-15, 10-REVIEW MEDIUM-04); só Espaço e Pasta (a Lista não bloqueia, D-15); bloquear Status, Funcionalidades ou Visualizações padrão é recusado enquanto um descendente sobrescreve (`sobrescritasAbaixo`) |
| `usarCampoHerdado` | `operations/configuration.ts` | `containerAdminRefusal` | via `mayConfigure` |
| `addDependency` | `operations/collaboration.ts` | `taskWriteRefusal` | via `activeTask`, nas duas Tarefas da Dependência |
| `removeDependency` | `operations/collaboration.ts` | `taskWriteRefusal` |  |
| `addTimeEntry` | `operations/collaboration.ts` | `taskWriteRefusal` | via `activeTask` |
| `startTimer` | `operations/collaboration.ts` | `taskWriteRefusal` | via `activeTask` |
| `stopTimer` | `operations/collaboration.ts` | dono do registro | só fecha o cronômetro aberto do próprio Membro (`entry.memberId === actingMemberId`); não confere Papel nem estado do Membro |
| `attachFile` | `operations/collaboration.ts` | `taskWriteRefusal` | via `activeTask` |
| `removeAttachment` | `operations/collaboration.ts` | `taskWriteRefusal` | via `activeTask` |
| `setRecurrence` | `operations/collaboration.ts` | `taskWriteRefusal` | via `activeTask` |
| `spawnNextOccurrence` | `operations/collaboration.ts` | sem conferência | LACUNA — ver 09-09-SUMMARY: não olha quem chama nem o alcance da Tarefa; `POST /operacoes/spawnNextOccurrence` cria a próxima ocorrência de qualquer Tarefa recorrente já concluída, para qualquer Membro, Convidado incluído (a tela chega aqui por `changeTaskStatus`, que confere) |
| `spawnCalendarOccurrence` | `operations/collaboration.ts` | `taskWriteRefusal` | via `activeTask` |
| `runCalendarRecurrences` | `operations/collaboration.ts` | `containerAdminRefusal` |  |
| `enableSprints` | `operations/planning.ts` | `containerAdminRefusal` | via `sprintFolder` |
| `disableSprints` | `operations/planning.ts` | `containerAdminRefusal` | via `sprintFolder` |
| `createNextSprint` | `operations/planning.ts` | `containerAdminRefusal`, `mayBuild` | via `sprintFolder` (administrar a Pasta); a Lista da sprint nasce por `createList` |
| `closeSprint` | `operations/planning.ts` | `containerAdminRefusal`, `memberReachesContainer` | via `sprintFolder` (administrar a Pasta); as Tarefas abertas passam à próxima sprint por `moveTask` |
| `saveListAsTemplate` | `operations/planning.ts` | `containerAdminRefusal` |  |
| `saveTaskAsTemplate` | `operations/planning.ts` | `containerAdminRefusal` |  |
| `instantiateTaskTemplate` | `operations/planning.ts` | `listWriteRefusal` | via `createTask`, que confere antes de criar |
| `instantiateListTemplate` | `operations/planning.ts` | `mayBuild`, `containerAdminRefusal` | sempre exige alcançar o contêiner (`memberReachesContainer`) e criar por `createList`; `containerAdminRefusal` entra quando o modelo define Status, Campos ou Tipos |
| `renameTemplate` | `operations/planning.ts` | `templateAdminRefusal` |  |
| `setTemplateArchived` | `operations/planning.ts` | `templateAdminRefusal` |  |
| `saveView` | `operations/scale.ts` | recusa embutida (Membro ativo), `containerAdminRefusal` | a Visão pessoal exige Membro ativo que alcance a Lista; compartilhar com a Lista exige `containerAdminRefusal` |
| `deleteView` | `operations/scale.ts` | `mayEditView` | o dono da Visão pessoal, ou administrar a Lista na compartilhada |
| `setDefaultView` | `operations/scale.ts` | `mayEditView` | só Visão compartilhada; administrar a Lista |
| `createForm` | `operations/scale.ts` | `containerAdminRefusal` |  |
| `updateForm` | `operations/scale.ts` | `containerAdminRefusal` |  |
| `archiveForm` | `operations/scale.ts` | `containerAdminRefusal` |  |
| `unarchiveForm` | `operations/scale.ts` | `containerAdminRefusal` |  |
| `rotateFormSecret` | `operations/scale.ts` | `containerAdminRefusal` |  |
| `shareTaskPublicly` | `operations/scale.ts` | `containerAdminRefusal`, `memberSeesTask` | ver a Tarefa e administrar a Lista (RN-TAR-21) |
| `revokePublicShare` | `operations/scale.ts` | `containerAdminRefusal`, `memberSeesTask` | ver a Tarefa e administrar a Lista |
| `runScheduledAutomations` | `operations/automations.ts` | `containerAdminRefusal` | Membro ativo que administra a Lista; só percorre as Tarefas que ele vê (`memberSeesTask`) |
| `runLancamentoAgent` | `operations/financeiro.ts` | `memberSeesTask` | conferência fraca, ver 09-09-SUMMARY: exige só alcançar a Tarefa e a concessão do Agente (`agentSeesTask`); não recusa Convidado nem Membro não ativo; o pedido ao Financeiro passa por `addTaskComment` (`taskCommentRefusal`) |
| `createReceivableSeries` | `operations/financeiro.ts` | `listWriteRefusal` |  |
| `converterSolicitacaoEmContaAPagar` | `operations/conversao-de-solicitacao.ts` | `memberSeesTask`, `listWriteRefusal` | a Solicitação precisa ser vista por quem converte (T-3-12) e a Conta nasce por `createTask`; as Tags passam por `setTaskTags` |
| `alterarStatusEmLote` | `operations/lote.ts` | `taskWriteRefusal` | por item, via `changeTaskStatus` (`mayWriteTaskStatus`) depois de `memberSeesTask`; a recusa de um item vira `recusada` no relatório, sem derrubar o lote |
| `alterarEmailDoConvite` | `operations/members.ts` | recusa embutida (Administrador ou Proprietário) | confere o Papel base de quem chama, não o estado do Membro: um suspenso só é barrado pelo 403 da rota |
| `alterarPapelDoMembro` | `operations/members.ts` | recusa embutida (Administrador ou Proprietário) | confere o Papel base de quem chama, não o estado do Membro: um suspenso só é barrado pelo 403 da rota |
| `renomearMembro` | `operations/members.ts` | `recusaDeGovernanca` (Administrador ou Proprietário ativo) | muda só o `displayName` (e-mail, Papel e estado não); quem governa renomeia qualquer Membro não removido, inclusive o Proprietário e a si mesmo; quem não governa não renomeia nem a si mesmo (sem regra de nome único, seria se passar por outra pessoa na Atividade e em "Criada por"); o teto do nome é o do aceite do convite (80) |
| `removeMember` | `operations/members.ts` | recusa embutida (Administrador ou Proprietário ativo) | fechada em 09-21 (era a LACUNA do 09-09-SUMMARY): confere o Papel base e o estado `ativo` de quem chama — as vizinhas conferem só o Papel base, e o suspenso também é barrado pelo 403 da rota; quem remove escolhe o Sucessor, então Convidado e Membro comum não removem; o Proprietário nunca é removido (transfere-se a propriedade antes) |
| `transferWorkspaceOwnership` | `operations/members.ts` | recusa embutida (Proprietário do Espaço) | só quem é `workspace.ownerMemberId`; o destinatário precisa ser Membro ativo |
| `inviteMember` | `operations/members.ts` | recusa embutida (Administrador ou Proprietário) | confere o Papel base de quem chama, não o estado do Membro: um suspenso só é barrado pelo 403 da rota |
| `deleteRole` | `operations/members.ts` | recusa embutida (Administrador ou Proprietário) | confere o Papel base de quem chama, não o estado do Membro: um suspenso só é barrado pelo 403 da rota |
| `grantGovernanceAccess` | `operations/members.ts` | recusa embutida (Administrador ou Proprietário) | ato de governança com motivo obrigatório; confere o Papel base, não o estado do Membro: um suspenso só é barrado pelo 403 da rota |
| `createRole` | `operations/papeis.ts` | `recusaDeGovernanca` (Administrador ou Proprietário ativo) | base Proprietário recusada; o Papel nasce com módulos e sem lista de permissões (12.1.4) |
| `updateRole` | `operations/papeis.ts` | `recusaDeGovernanca` (Administrador ou Proprietário ativo) | Papel de sistema recusa edição; muda nome e módulos, nunca a base |
| `createTeam` | `operations/equipes.ts` | `recusaDeGovernanca` (Administrador ou Proprietário ativo) | nome único no Espaço de Trabalho |
| `updateTeam` | `operations/equipes.ts` | `recusaDeGovernanca` (Administrador ou Proprietário ativo) | nome e descrição |
| `addMemberToTeam` | `operations/equipes.ts` | `recusaDeGovernanca` (Administrador ou Proprietário ativo) | RN-ET-12: só Membro ativo ou suspenso entra |
| `removeMemberFromTeam` | `operations/equipes.ts` | `recusaDeGovernanca` (Administrador ou Proprietário ativo) |  |
| `deleteTeam` | `operations/equipes.ts` | `recusaDeGovernanca` (Administrador ou Proprietário ativo) | recusa enquanto a Equipe tiver Concessão, com a contagem |
| `concederAcesso` | `operations/acessos.ts` | `containerAdminRefusal` | Membro, Equipe ou Papel; escopo subárvore, origem concessaoDireta |
| `revogarAcesso` | `operations/acessos.ts` | `containerAdminRefusal` | recusa tirar a última concessão administrar que alcança um contêiner privado (B38a) |
| `aceitarConvite` | `operations/ciclo-do-membro.ts` | recusa embutida (o próprio Membro pendente com Usuário) | o hook da api só deixa um pendente chegar aqui por `POST /convites/aceitar` |
| `suspenderMembro` | `operations/ciclo-do-membro.ts` | `recusaDeGovernanca` (Administrador ou Proprietário ativo) | nunca o Proprietário nem quem suspende; só um Membro ativo |
| `reativarMembro` | `operations/ciclo-do-membro.ts` | `recusaDeGovernanca` (Administrador ou Proprietário ativo) | só um Membro suspenso |
| `createSpace` | `operations/structure.ts` | `mayBuild` |  |
| `createFolder` | `operations/structure.ts` | `mayBuild` |  |
| `createList` | `operations/structure.ts` | `mayBuild` |  |
| `updateContainer` | `operations/structure.ts` | `containerAdminRefusal` |  |
| `moveContainer` | `operations/structure.ts` | `containerAdminRefusal`, `mayBuild` | administrar o movido e alcançar/criar no destino (`recusaDeMover`, a fonte única das recusas); destino que o ator não alcança devolve "não encontrado" (RN-ESP-15); Pasta com descendente que o ator não alcança é recusada com frase que só conta, sem nome nem id (10-REVIEW MEDIUM-02); estruturas fixas (só as Listas Contas a pagar, Contas a receber e Solicitações de pagamento desde o 15-41; a Pasta "Meus negócios" é uma Pasta comum) recusadas em 10-18 |
| `reorderContainers` | `operations/structure.ts` | `mayBuild` | Pastas e Listas: alcançar e criar no pai (`recusaDeReordenar`, a mesma frase que desliga Subir/Descer); Espaços: Administrador ou Proprietário (Papel de quem cria Espaço); a ordem é por grupo (D-08) e por fatia (A3): recebe os ids que o Membro vê e deixa os escondidos na vaga; devolve só os ids que o ator alcança (10-REVIEW MEDIUM-03); registra "Ordem alterada" no pai |
| `archiveContainer` | `operations/structure.ts` | `containerAdminRefusal` |  |
| `unarchiveContainer` | `operations/structure.ts` | `containerAdminRefusal` |  |
| `trashContainer` | `operations/structure.ts` | `containerTrashRefusal` |  |
| `restoreContainer` | `operations/structure.ts` | `containerTrashRefusal` |  |
| `createDoc` | `operations/docs.ts` | `mayBuild` (pai) | Documento de Espaço ou Pasta (Fase 19); o pai precisa estar efetivamente ativo; título aparado, até 120 e único entre os Docs do pai fora da lixeira (D-19-02); id `dcm_`; o corpo não nasce aqui |
| `updateDoc` | `operations/docs.ts` | `mayBuild` (pai) | via `recusaDeEditarDoc`; `baseUpdatedAt` obrigatório com `body` e recusa SEM EFEITO quando difere do `updatedAt` do Doc (D-19-07); corpo até 100.000 caracteres (D-19-04); salvar o corpo não registra Atividade e só ele muda `updatedAt` (D-19-13); renomear registra "Documento renomeado"; nunca devolve o corpo |
| `moveDoc` | `operations/docs.ts` | `mayBuild` (pai) | a origem por `recusaDeEditarDoc` e o destino por `recusaDeMoverDoc`: destino que o ator não alcança responde "não encontrado", a mesma frase de inexistente (RN-ESP-15); o destino precisa estar efetivamente ativo; título único no destino; vai ao fim do grupo de Docs do destino; registra "Documento movido" e não muda `updatedAt` |
| `reorderDocs` | `operations/docs.ts` | `mayBuild` (pai) | via `recusaDeReordenarDocs`, a mesma frase que desliga Subir/Descer; terceiro grupo de ordem, depois de Pastas e Listas (D-19-10); recebe os ids que o Membro vê, deixa os outros na vaga e renumera o grupo de 0 a n-1; devolve só os ids que o ator alcança; sem Atividade (D-19-13) |
| `archiveDoc` | `operations/docs.ts` | `mayBuild` (pai) | via `recusaDoCicloDoDoc`; vale sob pai arquivado; Doc na lixeira recusa; registra "Documento arquivado" |
| `trashDoc` | `operations/docs.ts` | `mayBuild` (pai) | via `recusaDoCicloDoDoc`; A1: quem constrói no pai manda à lixeira (o contêiner exige `excluir`), decisão do planejador que o dono pode trocar; guarda `lifecycleBeforeTrash` e `trashedAt`; registra "Documento enviado à lixeira" |
| `restoreDoc` | `operations/docs.ts` | `mayBuild` (pai) | via `recusaDoCicloDoDoc`; A2: também desarquiva (não há `unarchiveDoc`); da lixeira volta ao ciclo anterior; pai na lixeira por estado próprio e título repetido recusam; registra "Documento restaurado" |
| `adicionarNotaNoAtivo` | `operations/ferramentas/notas.ts` | `recusaDeMembroAtivo` |  |
| `criarLinkDeCaptacao` | `operations/ferramentas/captacao.ts` | `recusaDeMembroAtivo` |  |
| `editarLinkDeCaptacao` | `operations/ferramentas/captacao.ts` | `recusaDeMembroAtivo` |  |
| `enviarLinkALixeira` | `operations/ferramentas/captacao.ts` | `recusaDeMembroAtivo` |  |
| `restaurarLinkDaLixeira` | `operations/ferramentas/captacao.ts` | `recusaDeMembroAtivo` |  |
| `criarGrupo` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | `recusaDoCanal` olha o Canal (ativo, conectado, Capacidade); `recusaExternaNaComunidade` olha o Papel do Canal na Comunidade, não o do Membro |
| `importarGruposDoCanal` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | `recusaDoCanal` olha o Canal (ativo, conectado, Capacidade) |
| `sincronizarGrupo` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` |  |
| `editarGrupo` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | `recusaExternaNoGrupo` olha o Papel do Canal no Grupo, não o do Membro |
| `definirCanalDoGrupo` | `operations/ferramentas/grupos.ts` | `recusaDeAdministracao` |  |
| `editarCaptacaoDoGrupo` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` |  |
| `ativarCaptacao` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | via `editarCaptacaoDoGrupo` |
| `inativarCaptacao` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | via `editarCaptacaoDoGrupo` |
| `zerarCliques` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` |  |
| `regenerarLinkDeConvite` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | `recusaExternaNoGrupo` olha o Papel do Canal no Grupo, não o do Membro |
| `enviarLinkDeConvite` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | `recusaDoCanal` olha o Canal (ativo, conectado, Capacidade) |
| `adicionarParticipantes` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | `recusaExternaNoGrupo` olha o Papel do Canal no Grupo, não o do Membro |
| `removerParticipante` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | `recusaExternaNoGrupo` olha o Papel do Canal no Grupo, não o do Membro |
| `promoverParticipante` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | via `mudarPapel` |
| `rebaixarParticipante` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | via `mudarPapel` |
| `sairDoGrupo` | `operations/ferramentas/grupos.ts` | `recusaDeAdministracao` | `recusaExternaNoGrupo` olha o Papel do Canal no Grupo, não o do Membro |
| `arquivarGrupo` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` |  |
| `restaurarGrupo` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` |  |
| `enviarGrupoALixeira` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` |  |
| `restaurarGrupoDaLixeira` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` |  |
| `aprovarPedidoDeEntrada` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | `recusaExternaNoGrupo` olha o Papel do Canal no Grupo, não o do Membro |
| `recusarPedidoDeEntrada` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | `recusaExternaNoGrupo` olha o Papel do Canal no Grupo, não o do Membro |
| `enviarMensagemAoGrupo` | `operations/ferramentas/grupos.ts` | `recusaDeMembroAtivo` | `recusaDeEnvioAoGrupo` olha o estado do Grupo e do Canal |
| `criarFlow` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` |  |
| `editarFlow` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo`, `recusaDeAdministracao` | `recusaDeAdministracao` só entra quando a edição troca o Canal de um Flow com Versão publicada |
| `definirPontoDeTrocaDeDados` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `regenerarChavesDoPonto` | `operations/ferramentas/flows.ts` | `recusaDeAdministracao` |  |
| `removerPontoDeTrocaDeDados` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `adicionarTela` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `editarTela` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `reordenarTela` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `duplicarTela` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `removerTela` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `adicionarComponente` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `editarComponente` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `moverComponente` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `duplicarComponente` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `removerComponente` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | via `rascunhoEditavel` |
| `publicarVersao` | `operations/ferramentas/flows.ts` | `recusaDeAdministracao` | `recusaDePublicacao` olha o estado do Flow e do Canal |
| `despublicarFlow` | `operations/ferramentas/flows.ts` | `recusaDeAdministracao` |  |
| `descartarRascunho` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` |  |
| `criarRascunhoAPartirDe` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` |  |
| `copiarFlow` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` |  |
| `arquivarFlow` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` |  |
| `restaurarFlow` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` |  |
| `enviarFlowALixeira` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` |  |
| `restaurarFlowDaLixeira` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` |  |
| `sincronizarFlow` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | `recusaDoCanal` olha o Canal (ativo, conectado, Capacidade) |
| `enviarFlow` | `operations/ferramentas/flows.ts` | `recusaDeMembroAtivo` | `recusaDeEnvioDeFlow` olha o estado do Flow e do Canal |
| `criarComunidade` | `operations/ferramentas/comunidades.ts` | `recusaDeMembroAtivo` | `recusaDoCanal` olha o Canal (ativo, conectado, Capacidade) |
| `sincronizarComunidade` | `operations/ferramentas/comunidades.ts` | `recusaDeMembroAtivo` |  |
| `editarComunidade` | `operations/ferramentas/comunidades.ts` | `recusaDeMembroAtivo` | `recusaExternaNaComunidade` olha o Papel do Canal na Comunidade, não o do Membro |
| `alterarConfiguracoesDaComunidade` | `operations/ferramentas/comunidades.ts` | `recusaDeMembroAtivo` | `recusaExternaNaComunidade` olha o Papel do Canal na Comunidade, não o do Membro |
| `vincularGrupoAComunidade` | `operations/ferramentas/comunidades.ts` | `recusaDeAdministracao` | `recusaExternaNaComunidade` olha o Papel do Canal na Comunidade, não o do Membro; `recusaExternaNoGrupo` olha o Papel do Canal no Grupo, não o do Membro; `recusaDeVinculo` olha o par Grupo-Comunidade |
| `desvincularGrupoDaComunidade` | `operations/ferramentas/comunidades.ts` | `recusaDeAdministracao` | `recusaExternaNaComunidade` olha o Papel do Canal na Comunidade, não o do Membro |
| `enviarMensagemAComunidade` | `operations/ferramentas/comunidades.ts` | `recusaDeMembroAtivo` |  |
| `sairDaComunidade` | `operations/ferramentas/comunidades.ts` | `recusaDeAdministracao` | `recusaExternaNaComunidade` olha o Papel do Canal na Comunidade, não o do Membro |
| `arquivarComunidade` | `operations/ferramentas/comunidades.ts` | `recusaDeMembroAtivo` |  |
| `restaurarComunidade` | `operations/ferramentas/comunidades.ts` | `recusaDeMembroAtivo` |  |
| `enviarComunidadeALixeira` | `operations/ferramentas/comunidades.ts` | `recusaDeMembroAtivo` |  |
| `restaurarComunidadeDaLixeira` | `operations/ferramentas/comunidades.ts` | `recusaDeMembroAtivo` |  |
| `alterarModeloDaLista` | `operations/tarefas-conversacionais.ts` | `containerAdminRefusal` |  |
| `definirCanaisDaLista` | `operations/tarefas-conversacionais.ts` | `containerAdminRefusal` |  |
| `ativarAgente` | `operations/ia/agentes.ts` | `recusaDeGovernarAgente` |  |
| `pausarAgente` | `operations/ia/agentes.ts` | `recusaDeGovernarAgente` |  |
| `arquivarAgente` | `operations/ia/agentes.ts` | `recusaDeGovernarAgente` |  |
| `enviarAgenteALixeira` | `operations/ia/agentes.ts` | `recusaDeGovernarAgente` |  |
| `transferirAgente` | `operations/ia/agentes.ts` | `recusaDeGovernarAgente` |  |
| `ensaiarAgente` | `operations/ia/agentes.ts` | `recusaDeGovernarAgente` |  |
| `cancelarExecucao` | `operations/ia/agentes.ts` | `recusaDeGovernarAgente`, `recusaDeMembroAtivo` | administrar o Agente ou ser o delegante da Execução (RN-AGE-21); `recusaDeMembroAtivo` aqui é a da IA (só Membro ativo) |
| `apagarItemDeMemoria` | `operations/ia/agentes.ts` | `recusaDeGovernarAgente` | via `recusaDeEditarConfiguracao` (`editar` o Agente; Agente arquivado ou na lixeira não se edita) |
| `criarAutomacao` | `operations/ia/automacoes-editor.ts` | `recusaDeConvidado`, `blockedAbove` | Membro ativo e Papel base diferente de Convidado; escopo em Pasta ou Lista respeita o bloqueio de Automações |
| `editarAutomacao` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `automacaoEditavel`: editar exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `duplicarAutomacao` | `operations/ia/automacoes-editor.ts` | `recusaDeConvidado` | Membro ativo e Papel base diferente de Convidado |
| `criarRascunhoDaAutomacao` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `automacaoEditavel`: editar exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `descartarRascunhoDaAutomacao` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `rascunhoEditavel` e `automacaoEditavel`: editar o rascunho exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `definirGatilho` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `rascunhoEditavel` e `automacaoEditavel`: editar o rascunho exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `adicionarCondicao` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `rascunhoEditavel` e `automacaoEditavel`: editar o rascunho exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `editarCondicao` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `rascunhoEditavel` e `automacaoEditavel`: editar o rascunho exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `removerCondicao` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `rascunhoEditavel` e `automacaoEditavel`: editar o rascunho exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `adicionarAcao` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `rascunhoEditavel` e `automacaoEditavel`: editar o rascunho exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `editarAcao` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `rascunhoEditavel` e `automacaoEditavel`: editar o rascunho exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `moverAcao` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `rascunhoEditavel` e `automacaoEditavel`: editar o rascunho exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `removerAcao` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `rascunhoEditavel` e `automacaoEditavel`: editar o rascunho exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `definirPoliticaDeErro` | `operations/ia/automacoes-editor.ts` | `recusaDeMembroAtivo`, `recusaDeAdministrarAutomacao` | via `rascunhoEditavel` e `automacaoEditavel`: editar o rascunho exige administrar a Automação (dono, criador, Administrador ou Proprietário) |
| `pausarAutomacao` | `operations/ia/automacoes-editor.ts` | `recusaDeAdministrarAutomacao` |  |
| `retomarAutomacao` | `operations/ia/automacoes-editor.ts` | `recusaDeAdministrarAutomacao` |  |
| `arquivarAutomacao` | `operations/ia/automacoes-editor.ts` | `recusaDeAdministrarAutomacao` |  |
| `enviarAutomacaoALixeira` | `operations/ia/automacoes-editor.ts` | `recusaDeAdministrarAutomacao` |  |
| `criarColecao` | `operations/ia/conhecimento.ts` | `recusaDeConvidado` |  |
| `editarColecao` | `operations/ia/conhecimento.ts` | `recusaNaColecao` |  |
| `adicionarFonte` | `operations/ia/conhecimento.ts` | `recusaNaColecao` |  |
| `arquivarColecao` | `operations/ia/conhecimento.ts` | `recusaNaColecao` |  |
| `restaurarColecao` | `operations/ia/conhecimento.ts` | `recusaNaColecao` |  |
| `adicionarDocumento` | `operations/ia/conhecimento.ts` | `recusaNaColecao` |  |
| `novaVersaoDoDocumento` | `operations/ia/conhecimento.ts` | `recusaNoDocumento` |  |
| `restaurarVersaoDoDocumento` | `operations/ia/conhecimento.ts` | `recusaNoDocumento` |  |
| `editarDocumento` | `operations/ia/conhecimento.ts` | `recusaNoDocumento` |  |
| `moverDocumento` | `operations/ia/conhecimento.ts` | `recusaNoDocumento`, `recusaNaColecao` |  |
| `comentarDocumento` | `operations/ia/conhecimento.ts` | `recusaNoDocumento` |  |
| `arquivarDocumento` | `operations/ia/conhecimento.ts` | `recusaNoDocumento` |  |
| `enviarDocumentoALixeira` | `operations/ia/conhecimento.ts` | `recusaNoDocumento` |  |
| `restaurarDocumento` | `operations/ia/conhecimento.ts` | `recusaNoDocumento` |  |
| `concederColecao` | `operations/ia/conhecimento.ts` | `recusaNaColecao` |  |
| `revogarColecao` | `operations/ia/conhecimento.ts` | `recusaNaColecao` |  |
| `criarHabilidade` | `operations/ia/habilidades.ts` | `recusaDeConvidado` |  |
| `copiarHabilidadeDaPlataforma` | `operations/ia/habilidades.ts` | `recusaDeConvidado` |  |
| `editarHabilidade` | `operations/ia/habilidades.ts` | `recusaDeGovernarHabilidade` |  |
| `criarRascunhoDaHabilidade` | `operations/ia/habilidades.ts` | `recusaDeGovernarHabilidade` |  |
| `editarRascunhoDaHabilidade` | `operations/ia/habilidades.ts` | `recusaDeGovernarHabilidade` |  |
| `descartarRascunhoDaHabilidade` | `operations/ia/habilidades.ts` | `recusaDeGovernarHabilidade` |  |
| `publicarVersaoDaHabilidade` | `operations/ia/habilidades.ts` | `recusaDeGovernarHabilidade` |  |
| `obsoletarVersaoDaHabilidade` | `operations/ia/habilidades.ts` | `recusaDeGovernarHabilidade` |  |
| `arquivarHabilidade` | `operations/ia/habilidades.ts` | `recusaDeGovernarHabilidade` |  |
| `restaurarHabilidade` | `operations/ia/habilidades.ts` | `recusaDeGovernarHabilidade` |  |
| `concederHabilidade` | `operations/ia/habilidades.ts` | `recusaDeGovernarAgente`, `recusaDeMembroAtivo` | `editar` o Agente que recebe a Concessão; `recusaDeMembroAtivo` aqui é a da IA (só Membro ativo) |
| `fixarVersaoDaConcessao` | `operations/ia/habilidades.ts` | `recusaDeGovernarAgente`, `recusaDeMembroAtivo` | `editar` o Agente da Concessão; `recusaDeMembroAtivo` aqui é a da IA (só Membro ativo) |
| `revogarHabilidade` | `operations/ia/habilidades.ts` | `recusaDeGovernarAgente`, `recusaDeMembroAtivo` | `editar` o Agente da Concessão; `recusaDeMembroAtivo` aqui é a da IA (só Membro ativo) |
| `conectarIntegracao` | `operations/ia/integracoes.ts` | `recusaDeAdministrarIntegracao` |  |
| `desconectarIntegracao` | `operations/ia/integracoes.ts` | `recusaDeAdministrarIntegracao` |  |

## Aprovação: duas origens, uma decisão por origem (D-06/D-09/D-11)

`ApprovalRequest.origin` (`types/ai.ts`) é uma união discriminada por `kind`,
o mesmo padrão de `ExecutionStep.kind`: `agentExecution` (o passo de uma
`AgentExecution`, com `deadline`) ou `processTask` (uma decisão de processo
ligada a uma Tarefa, sem `AgentExecution`). Cada origem tem a sua operação de
decisão — `decideApproval` só aceita `agentExecution`, `decideProcessApproval`
só aceita `processTask` — porque as regras não se misturam: uma expira, a
outra **não expira**; uma mexe numa `AgentExecution`, a outra publica
Comentário e muda o Status de uma Tarefa.

A aprovação de processo não tem `deadline` porque o campo não existe no ramo
`processTask` de `ApprovalOrigin` — não é uma checagem em tempo de execução,
é o tipo impedindo o estado inválido. O timeout de Execução de Agente nunca
alcança uma aprovação financeira.

## O de-para do lançamento: o domínio recebe, nunca busca (D3-02/D3-03)

O banco de categorias do Omie não precisa ser construído: ele já existe e está
em produção (`conciliador_contas_pagar_tria`, D3-02). Vive em outro projeto
Supabase (DEC-08/OQ-SYN-03), então é alcançado por HTTP e nunca por JOIN —
gerar um segundo de-para aqui criaria uma cópia que diverge no dia em que
alguém mexer no plano de contas do Omie.

Por isso `buildResumoDePagamento` e `runLancamentoAgent`
(`src/operations/financeiro.ts`) **recebem** um `DeParaDeLancamento` e jamais o
buscam: esta camada continua sem `fetch`, sem cliente de banco e sem variável
de ambiente. Essa é exatamente a forma que a rota nova do `automation/` (03-07)
devolve e que a ponte do `apps/api` (03-11) injeta. Um dicionário de uma
entrada é um dicionário válido — o caso normal é resolver só a Categoria da
Tarefa em questão, em vez de despejar o plano de contas inteiro a cada
lançamento.

`origem` é obrigatório porque `DE_PARA_DO_PROTOTIPO` existe e é o padrão de
quem não passa nada. As tabelas fictícias do protótipo continuam ali para o
seed funcionar; o que não pode acontecer é um lançamento real feito com elas
passar despercebido. Por isso a origem é gravada no passo de raciocínio da
`AgentExecution`: fica legível, não silenciosa.

`veredito: "revisar"` é como o de-para diz "não tenho confiança suficiente"
(abaixo de `CATEGORY_MIN_SIMILARITY`, no `automation/`). Quem formata tolera e
renderiza o melhor palpite — o RESUMO é documento para o humano ler; quem
executa recusa: `runLancamentoAgent` devolve `fail`, o laço de ações da
Automação para e a conta vai para revisão humana em vez de entrar no Omie com
a categoria errada. Uma chave que o de-para nem trouxe (`"ausente"`) recusa
pelo mesmo caminho: não é licença para lançar "A classificar".

`rehearsal` não é invenção desta fase — é campo antigo de `AgentExecution`
(B82), até aqui escrito como `false` fixo. Com ele ligado, nenhuma escrita
acontece na Tarefa: nenhum Comentário, nenhum Status, nenhum Registro de
Atividade, só a Execução de sombra. E o que ela guarda é a tripla
conta/categoria/código — nunca o texto do RESUMO, que carrega chave Pix e
código de barras, e é a tripla que o relatório compara com o que o humano
lançou.

Daí a linha que 03-11 precisa obedecer: **o Ensaio não deve encadear A8**. Uma
Tarefa em Ensaio não muda de Status, e INV-CP-01 não é violado porque nenhum
RESUMO foi publicado.

## A conferência do Ensaio: o humano responde antes de ver a resposta do Agente (D3-03)

O que conta como acerto é regra de negócio, e por isso mora aqui
(`compararEnsaio`, `src/operations/financeiro.ts`) e não em `apps/api`: os
dois lados da comparação — o Ensaio do Agente e o lançamento do Financeiro —
passam pela MESMA função, nunca por duas que possam divergir na primeira
mudança.

1. **Onde o lado humano mora, e por que não em outro lugar.** O Agente, em
   Ensaio, deixa rastro estruturado (a `AgentExecution` de sombra, acima). O
   humano lança à mão dentro do Omie e não deixa rastro nenhum — a menos que
   diga. Dois lugares óbvios foram recusados: os Campos da própria Tarefa são
   circulares (são a ENTRADA do Agente, não o resultado do de-para real); e
   ler o Omie de volta exigiria junção por (fornecedor, vencimento, valor),
   porque um lançamento manual não carrega `codigo_lancamento_integracao` — e
   um relatório que decide sobre dinheiro não se apoia numa junção
   aproximada. O que sobra, e o que foi escolhido, é o próprio Financeiro
   registrando no instante em que lança: um Comentário de prefixo fixo
   (`PREFIXO_LANCAMENTO_HUMANO`), no molde exato de
   `PREFIXO_MOTIVO_FLUXO_MANUAL` (`fluxo-manual-dialog.tsx`), lido de volta
   por `lancamentoHumanoDe` e escrito por `textoDoLancamentoHumano` — um
   escritor, um leitor, nenhuma string duplicada entre `apps/web` (escreve) e
   `apps/api` (lê). A junção com a Tarefa é sempre pelo id dela.
2. **A captura é no ato, por causa do viés de assentimento.** Se a pergunta
   viesse depois, mostrando o que o Agente teria lançado, a resposta do
   Financeiro viria contaminada — e o erro entraria na direção otimista,
   exatamente a direção em que esta medição não pode errar. É por isso que o
   diálogo que captura o registro (`apps/web`) não tem lista de categorias
   nem sugestão nenhuma: mostrar a resposta do Agente antes da do humano
   destruiria a independência da medição.
3. **`REVISAR` é recusa correta, nunca erro.** Um Ensaio que terminou
   `falhou` (o de-para abaixo do corte de confiança) vira
   `veredito: "recusa_correta"` em `compararEnsaio` — mesmo havendo registro
   humano, e antes de qualquer comparação. Sai do denominador das taxas de
   acerto e tem taxa própria: dobrá-la em "erros" subestimaria o Agente
   exatamente onde ele acertou ao se calar.
4. **`semTagDeConta` marca o palpite sem evidência.** Quando `buildResumoDePagamento`
   não encontra Tag `conta *`, ele resolve a conta de pagamento por palpite
   (o Centro de Custo, ou `"A DEFINIR"`) e segue adiante — é o modo de falha
   mais caro do processo, porque conta errada é dinheiro saindo do banco
   errado. `compararEnsaio` marca esses casos (`semTagDeConta: true`) em vez
   de escondê-los ou de inventar um veredito próprio: o palpite acertado é
   `confere`, o errado é `diverge_conta`, e o relatório de `apps/api` tem um
   portão duro só para eles.
5. **`LIMIAR_DA_CANETA` é anterior aos dados por desenho.** A constante — com
   os cinco números e o motivo de cada um comentado ao lado da declaração —
   existe para que o limiar da decisão seja declarado ANTES de a semana de
   Ensaio existir. Medir primeiro e decidir depois o que conta como bom é
   racionalizar; o `git blame` desta constante é o que torna um afrouxamento
   posterior visível.

## Importação histórica de Contas a pagar (Fase 3)

`importarContaAPagarHistorica` (`src/operations/importacao-contas-a-pagar.ts`)
**não está em `OPERACOES`** e sai crua do barril, como
`importarSolicitacaoHistorica`: quem importa não é um Membro usando a
interface, é o CLI do `apps/api` (Plan 03-10), que a chama direto.

Importação histórica de uma Lista **com** Automações nunca pode passar por
`changeTaskStatus`. A Lista de Contas a pagar tem sete Automações ativas e a
própria Tarefa carrega a Regra de Recorrência A1: replayar o histórico por
mudança de Status faria A1 parir uma ocorrência fantasma por conta paga,
A5/A6 cobrarem nota fiscal em conta fechada há um ano e A2/A3/A4
reescreverem Responsável — em silêncio. Por isso a Tarefa nasce **já no
Status final**, dado a `createTask` com `runAutomations: false`. O precedente
de Solicitações pode usar `changeTaskStatus` porque aquela Lista não tem
Automação nenhuma; a autorização está escrita lá e não se estende a esta.

A costura que preserva a data original (D3-04) é `recordActivity`, que aceita
`at` (`src/operations/activity.ts`). Cada transição do `status_history` vira
um Registro "Status alterado" com o instante daquela transição — é dessa
trilha, e só dela, que "tempo em 'para pagar'" é calculável depois.
`changeTaskStatus` não aceita `at` nem `runAutomations`, então não serviria
nem com as Automações desligadas.

`ORIGEM_CONTAS_A_PAGAR` (`clickup:901107637383`) é o mesmo valor gravado em
`plataforma.importacao_ledger.origem` pelo Plan 03-10 — não há ledger novo, e
não há campo `origem` na entrada, para que os dois lados não possam divergir.

## Recorrência de Contas a pagar: o que está travado (D3-05/D3-06/D3-07)

A regra é **por Tarefa** (`RecurrenceRule`, em `types/structure.ts`), não por
Lista: o Aluguel e uma assinatura podem divergir de frequência, de dia útil e
de Responsável padrão sem que ninguém precise abrir exceção no código.

O vencimento **satura no último dia do mês de destino** (D3-07): 31/01 + 1 mês
é 28/02, nunca 03/03. A consequência aceita, que vale saber antes de estranhar,
é que a série não volta ao dia original — ela é calculada a partir do vencimento
anterior, então 31 → 28 → 28. Com o dia útil anterior, que é a regra real do
Financeiro, o recuo acumula e uma conta "todo dia 31" chega ao dia 26 em cinco
meses. Reverter isso exigiria guardar o dia âncora da série; é mudança de
comportamento, não conserto de bug.

**Feriado é dia útil comum** (D3-06). A Recorrência desloca por sábado e
domingo e por mais nada. Nenhuma tabela de feriados e nenhuma dependência de
datas entra nesta camada — `dependencies` é `zod` e só.

A ocorrência nasce **uma vez por fechamento** (D3-05/RN-CP-06) porque a regra é
transferida à Tarefa nova e apagada da concluída: reabrir e fechar de novo não
tem o que gerar, e a série continua a partir da ocorrência, não da origem.

As quatro afirmações são provadas por
`src/operations/recorrencia-contas-a-pagar.test.ts`, em pares de data exatos —
quem mudar qualquer uma delas quebra aquele arquivo, e é ali que a decisão está
escrita por extenso.

## Solicitação aprovada → Conta a pagar: conversão, não quinto Status (D3-08)

Hoje quem cria a Conta quando uma Solicitação é aprovada é o `automation/`,
escrevendo uma Tarefa nova na Lista ClickUp `901107637383`. O critério 1 da
Fase 3 arquiva aquela Lista. Sem um caminho próprio, a primeira Solicitação
aprovada depois do corte não viraria conta nenhuma, e o Financeiro reabriria o
ClickUp na mesma semana em que deveria ter parado. `importarContaAPagarHistorica`
resolve o **histórico** (PAG-01, as 2.861 Tarefas que já existiam);
`converterSolicitacaoEmContaAPagar` (`src/operations/conversao-de-solicitacao.ts`)
resolve o **fluxo dali para frente**. São as duas metades do mesmo critério.

**`convertida` nunca esteve no catálogo.** D-01 sobrepôs a enumeração
preliminar de CON-04 depois que PREP-03 leu a Lista real `901109104938`: os
quatro Status de `solicitacao-de-pagamento.ts` são os únicos que o processo
tem, e `convertida` aparece ali só em comentário. O que D-14 prometeu à Fase 3
foi, literalmente, *a Conta a pagar **e o Vínculo estruturado*** — e é
exatamente isso que nasce aqui: um `Link` `task→task` com
`role: "conta a pagar gerada"` mais `provenance.kind = "task"` na Conta. A
pergunta do Financeiro — "qual conta veio desta solicitação?" — é respondida
pelo Vínculo nos dois sentidos, e a inversa pela procedência. Um Status não
responderia nem uma nem outra.

O preço de um quinto Status, conferido e não estimado, para quem um dia quiser
revisitar a decisão: `solicitacao-de-pagamento.test.ts` asserta os quatro nomes
**e** varre a lista de proibidos, `convertida` incluído;
`solicitacao-de-pagamento-evolver.test.ts` asserta `definitions.length === 4` e
soma o total do catálogo; e `apps/api/src/servicos/dto-solicitacao.ts` é
exaustivo sobre a união `PaymentRequestDtoV1["status"]` — um Status novo é
mudança de **contrato versionado**, do outro lado da fronteira.

**A conversão é o espelho invertido da importação histórica.**
`importarContaAPagarHistorica` não pode acordar Automação nenhuma; esta
**precisa** acordar A9. Por isso a Conta nasce com `runAutomations: false` e o
evento `tarefaCriada` é disparado à mão no fim, depois dos Campos e das Tags:
A9 só alcança a Pessoa da conta por `fromFieldDefinitionId`, e disparar antes a
deixaria de fora dos Observadores da própria conta.

**O que a Lista destino não representa vira lacuna, não rollback.** Os 25
Campos da Solicitação são 21 pares + 3 sem equivalente + 1 vencimento nativo, e
a soma é travada por teste — um Campo novo na origem quebra o teste em vez de
sumir na conversão. Quando o valor não cabe no catálogo de destino (a Forma de
pagamento tem quatro opções na origem e três no destino), a Conta nasce com o
Campo vazio e um Registro `Lacuna de conversão` nomeando o **Campo**, nunca o
valor (D-25); RN-CP-02 então segura a conta em `para pagar` até alguém decidir.
Qualquer outra recusa — Campo arquivado, Campo fora da Lista — é rollback: não
fica meia Conta no estado.

A operação está registrada em `OPERACOES` e alcançável por
`POST /operacoes/converterSolicitacaoEmContaAPagar`, mas **nada a dispara
sozinha**. Ligar o gatilho ao `aprovado` mora em `operations/tasks.ts` ou num
tipo de ação novo de Automação, e é trabalho de quem for dono daqueles
arquivos.

## Mudança de Status em lote: uma transação por gesto, recusa por item (PAG-05)

`alterarStatusEmLote` (`src/operations/lote.ts`) existe porque CON-CP-11 é um
fato datado — em 2026-09-08 11:58:06, 61 Tarefas com vencimento 2026-09-04
foram fechadas no mesmo segundo — e não uma conveniência de tela. A origem
real desse "lote de 61" é uma recorrência mensal fechando junto, não uma
varredura arbitrária; por isso a operação recebe **ids**, nunca um filtro, e
o recorte (dia de vencimento, Tag, Status) é trabalho da tela, que já sabe
fazê-lo.

**Não reimplementa permissão nem regra de Status.** A operação chama
`changeTaskStatus` item a item, e é de lá que vêm RN-CP-02 (requisitos de
saída), RN-CP-04 (`entryAllowedMemberIds`), a visibilidade (`memberSeesTask`)
e A1 (`spawnNextOccurrence`, a Regra de Recorrência da própria Tarefa — não
um dos nove `Automation` da Lista). Quem "otimizar" isso para uma checagem
única por conjunto abre exatamente o furo de permissão que um endpoint de
lote costuma abrir (T-3-45): uma checagem feita uma vez para o conjunto deixa
passar o que uma checagem por item pega.

**A forma da transação, em duas linhas.** Uma hidratação (~19 mil linhas no
Espaço depois da importação de 03-10) atende 61 fechamentos em memória, contra
61 hidratações se cada fechamento abrisse sua própria transação — 61 < 250, a
constante que 03-10 justificou para a importação histórica, não é uma segunda
decisão, é a mesma regra aplicada a um N menor. `LIMITE_DO_LOTE = 200` é o que
mantém "uma transação" uma decisão e não um acidente: acima dele, o argumento
de 03-10 (picotar) volta a valer, e quem pica é quem chama, não esta função.

**Falha parcial é valor, não exceção.** Cada item volta um de quatro
resultados (`alterada`, `jaEstava`, `recusada`, `parcial`), com a aritmética
`solicitadas === alteradas + jaEstavam + recusadas + parciais` sempre
verificável — porque os 61 fatos são independentes (ao contrário da Tarefa e
da sua linha de ledger em 03-10, onde a atomicidade é entre duas metades do
MESMO fato). Uma conta que se recusa a fechar não derruba as outras 60.

**`jaEstava` é curto-circuitado ANTES de `changeTaskStatus` (T-3-46).** Uma
Tarefa já no Status alvo não é reprocessada: com `before.id === target.id`,
`changeTaskStatus` pula as guardas de saída/entrada mas ainda regrava
`statusId`, escreve um Registro com `before === after` e **redispara**
`runListAutomations` — sem o curto-circuito, reexecutar o mesmo lote
(duplo clique, F5, retry de rede) rodaria as Automações de entrada em Status
de novo a cada tentativa.

A operação está registrada em `OPERACOES` e alcançável por
`POST /operacoes/alterarStatusEmLote`, devolvendo `RelatorioDeLote` dentro do
envelope de sempre — **nenhuma rota nova foi criada e `app.ts` não foi
tocado**.

## Conferência do Resumo (Fase 6): o Resumo antes do lançamento, conferido por dado

Os Fluxos 5, 6 e 7 do módulo TRIA, como o `financeiro-tria/automation` faz no
ClickUp (`.planning/phases/06-conferencia-do-resumo-e-anexos/06-CONTEXT.md`).
Tudo em `operations/financeiro.ts` (e a decisão em `operations/ai.ts`), puro.
O plano 06-11 fechou no domínio os achados do review (`06-REVIEW.md`:
crm:CR-03, WR-03, WR-04, WR-08, WR-10, WR-12, IN-02, IN-03):

| Símbolo | O que faz |
|---|---|
| `operations/financeiro-base.ts` (06-11) | O módulo-folha: `CP`, `fieldValue`, `ConferenciaDoResumo`, `conferenciaVigente`, `impressaoDeLancamento`, `revisoresDoResumo`, `FORMA_DO_CODIGO_DE_CATEGORIA` e `lancamentoSemCodigo`. Só `import type`, e por isso `./ai` (a decisão) e `./tasks` (resolver o fio) o importam sem o ciclo com `./financeiro`, que reexporta o que já era público lá (crm:WR-08). |
| `publicarResumoParaConferencia(state, ator, taskId, { dePara, pedidoDeRevisao?, pedidoPor?, motivo?, impressaoEsperada?, conferenciaRejeitadaId? })` | O Agente publica o `📋 RESUMO DE PAGAMENTO` (byte a byte, CON-CP-08) seguido da chamada ao Financeiro — raiz na primeira vez, resposta no MESMO fio nas seguintes —, SEM resolver o fio, e abre a Conferência (`solicitarConferenciaDoResumo`, que cancela a pendente anterior: "Conferência superada"). Idempotente para a mesma impressão; tudo ou nada. 06-11 (crm:WR-12): `impressaoEsperada` diferente da atual e `conferenciaRejeitadaId` que não é a vigente `rejeitada` recusam SEM efeito — o Resumo não sai sobre dados que mudaram, nem em dobro. |
| `decideProcessApproval` (ramo `processStep: "resumo"`) | Clique e resposta no fio convergem: resposta canônica no fio, decisão/fonte/motivo gravados, fio resolvido na aprovação; `rejeitada` exige motivo. **Nunca muda o Status.** 06-11: duas recusas SEM efeito — a impressão atual não é a da Conferência (`recusaDesatualizada`, as duas decisões, crm:WR-08) e APROVAR um Resumo sem código de Categoria (`lancamentoSemCodigo`: `ausente` ou fora de `d.dd.dd`/`d.dd.dd.dd` ⇒ `recusaSemCodigo`, crm:WR-03). Pedir ajuste continua aberto. |
| `registrarLancamentoNoOmie(state, ator, taskId, { payableId, reaproveitado, anexos, anexosPedidos? })` | Só com a conta em "em lançamento omie" e Conferência `conferida` para a impressão ATUAL: confirma no fio, resolve o fio, grava a `AgentExecution` com o título real e move para "lançado omie" — tudo ou nada. `anexosPedidos` (06-11) vai ao texto da confirmação. |
| `registrarFalhaDoLancamento(state, ator, taskId, { motivo, code }, { avisarId?, superarConferencia? })` | Comenta o motivo no fio com Menção ao Financeiro e volta a conta para "para pagar" (a partir de "em lançamento omie"). O Registro guarda só o `code`. 06-11 (crm:WR-10): tudo ou nada, com `guardasDoAgente` — o aviso sai ANTES do Status; se a volta for recusada, o aviso é trocado pelo que diz que a conta NÃO voltou; uma recusa não deixa Comentário, Status nem Registro. 06-12 (crm:WR-09): `superarConferencia: true` cancela a Conferência vigente `aprovada` ("Conferência superada", `before: "aprovada"`, `after: "cancelada"`, com o `code`) antes do Registro da falha — a saída depois do 422 `CONTA_DIVERGENTE`: a Conferência afirmou uma conta corrente que o Omie não usaria mais, e só um Resumo novo pode ser conferido. O 422 `TITULO_EXISTENTE_DIVERGENTE` NÃO supera: a Conferência continua certa; o título no Omie é que se corrige ou se exclui. |
| `conferenciaDoResumo(state, task)` | `sem-resumo` \| `pendente` \| `conferida` \| `ajuste-pedido` \| `desatualizada`, mais a Conferência vigente e a impressão atual. `desatualizada` vence qualquer decisão. A vigente (`conferenciaVigente`, 06-12) é a Conferência MAIS RECENTE da Tarefa; se ela está `cancelada` ou `expirada`, nenhuma (`sem-resumo`) — uma Conferência antiga, rejeitada ou aprovada, nunca volta a valer. Antes de 06-12 era "a mais recente não cancelada"; como o único cancelamento de antes era o das pendentes mais antigas, todo fluxo anterior dá o mesmo resultado. |
| `respostasDeConferenciaPendentes` / `classificarRespostaDeConferencia` | As respostas de revisores ainda não decididas — excluídas as do processo pela autoria (Agente) e pela forma exata (`FORMAS_CANONICAS_DO_FIO`), nunca pelo emoji inicial (06-11, crm:WR-04) — e o que cada uma quer dizer (`aprovacao` \| `ajuste` \| `ignorar`), sem IA. Classificador **estrito: só a mensagem inteira aprova** (06-11, crm:CR-03): toda palavra no conjunto de aprovação, no máximo 6, sem dígito/símbolo/emoji além de 👍/✅, com um sinal de aprovação; "nada casou" é `ajuste` (Fluxo 6). |
| `decisaoDasRespostasPendentes(state, task, { aprovacaoPorComentario })` | 06-11 (crm:WR-04): percorre TODAS as respostas pendentes em ordem; o primeiro `ajuste` vence qualquer `aprovacao` do lote; sem ajuste, a primeira `aprovacao` só com `aprovacaoPorComentario` (D6-02). Devolve a resposta que decide e `ultimaLida`. Não decide nada: quem chama `decideProcessApproval` é a ponte. |
| `impressaoDeLancamento(state, task)` | JSON canônico (chaves ordenadas) de tudo o que vai ao Omie: Centro, Empresa, Categoria, fornecedor (tipo, documento, nome), forma, dado de pagamento, Valor, vencimento, Data de Emissão, Tag `conta *`, título e descrição. Anexo, Boleto, QR Code e Comentários NÃO entram. |
| `revisoresDoResumo(state)` | O Financeiro (quando Membro ativo) e os Membros ativos Administrador/Proprietário (D6-09). |
| `movidaDepoisDaImportacao(state, task)` | G1: a conta entra na ponte do Agente — nasceu na plataforma, ou foi importada do ClickUp e o último movimento de Status é posterior a `provenance.at`. A ponte (`apps/api`) não varre a importada parada, e a tela não mostra "Aguardando Resumo" para ela: a mesma régua nos dois lados. |
| `avisadoDaConferencia(state, ator, avisarId?)` | Quem os atos da Conferência mencionam: `avisarId` quando é Membro ativo, senão `avisadoDoLancamento`. É a opção aditiva `avisarId` de `publicarResumoParaConferencia` (Menção, chamada e aprovador) e de `registrarFalhaDoLancamento` (5º parâmetro) — a porta G3 da ponte para ambiente de teste (06-03). Não muda `revisoresDoResumo`. |
| `TEXTOS_DA_CONFERENCIA` | Os textos canônicos, em `operations/financeiro-textos.ts` (fora de `financeiro.ts` para não criar o ciclo `ai` ↔ `financeiro`) e reexportados por `financeiro.ts`: domínio, ponte e tela usam as mesmas strings. 06-11: `lancado` descreve os anexos pelo status real (`anexos n de m`, `k já estavam no título`, `anexos do primeiro envio`; nunca `sem anexos` com anexos pedidos, crm:IN-03); `recusaDesatualizada` e `recusaSemCodigo`; `tituloDivergente(payableId, campos)` e `contaDivergente(conferida, resolvida)`, o `motivo` de `registrarFalhaDoLancamento` para os 422 da v1.2 — só id do título, nomes de campo e rótulos de conta, nenhum valor. |

As três regras com dono (`06-CONTEXT.md`):

- **D6-10 — a tripla é DADO.** Conta · categoria · código e a impressão ficam
  em `ApprovalRequest.origin` (ramo `resumo`: `resumoCommentId`, `impressao`,
  `lancamento`). Nenhuma função lê a tripla do TEXTO de um Comentário — o
  texto do RESUMO é saída, e reparseá-lo é a fragilidade do legado. O
  `/lancar` recebe o código confirmado da Conferência.
- **D6-02 — "ok" no fio vale como conferência**, em nome de quem respondeu;
  qualquer outra resposta de revisor é pedido de ajuste; pergunta,
  "aguardando" e "vou verificar" são ignoradas. Quem transforma a resposta em
  decisão é a ponte (06-03), com `classificarRespostaDeConferencia` e
  `decideProcessApproval(..., { source: "comment" })`.
- **D6-03 — falha permanente volta para "para pagar"**, com o motivo no fio.
  A alternativa (ficar em "em lançamento omie") é tirar uma chamada a
  `changeTaskStatus` em `registrarFalhaDoLancamento`.

`runLancamentoAgent` não muda: continua sendo o caminho do Ensaio (D3-03) e da
A7 legada. O fio do Resumo pode ser resolvido à mão por quem o confere:
`resolveTaskComment` aceita, além do autor e do Administrador, o aprovador da
Conferência VIGENTE daquele fio ou um Membro de `revisoresDoResumo` — só para
RESOLVER (06-11, crm:IN-02). O aprovador de uma Conferência cancelada não
resolve, e ninguém reabre pela exceção: reabrir o fio não reabre a
Conferência, cuja decisão fica.

**06-18 — a dispensa só enquanto "Manual", e quem confere pelo fio = pelo
clique** (`06-REVIEW-2.md`):

- **A dispensa é dado (crm2:CR-01).** A dispensa D6-04 (`sem-conferencia`)
  grava `ApprovalRequest.decisionWaiver = "integracaoManual"` e só vale
  enquanto o Campo "Integração manual" da conta é "Manual":
  `dispensaSemManual(task, c)` (em `financeiro-base.ts`, com
  `dispensaDaConferencia` e `MOTIVO_DA_DISPENSA`, que saiu da ponte) faz
  `conferenciaDoResumo` devolver `desatualizada` — e com isso
  `registrarLancamentoNoOmie` recusa, a ponte publica um Resumo novo para uma
  pessoa e a tela mostra a conta como a conferir. Leitura de compatibilidade,
  fail-closed, para registros de antes de 06-18: aprovada sem o campo, com o
  motivo exato `MOTIVO_DA_DISPENSA` e decisor = aprovador (a forma que só a
  ponte gravava) também é dispensa.
- **`dispensarConferenciaDoResumo(state, ator, conferenciaId, opcoes?)`** — fora
  de `OPERACOES` e da rota (só a ponte chama): decide sobre o estado RECEBIDO
  (dentro da Unidade de Trabalho, o da gravação), recusa sem efeito com
  `recusaDispensaSemManual` se a conta não é mais "Manual", aplica
  `decideProcessApproval` (as guardas de impressão e de código valem) e só
  então marca `decisionWaiver`. `opcoes?.aprovacaoPorComentario` (padrão
  `true`) governa a checagem de resposta pendente no fio — ver 06-22 abaixo.
- **`podeDecidirAConferencia(state, memberId, conferencia)` (em `ai.ts`,
  crm2:WR-03)** é a régua única de quem confere: alcança a conta e é o
  aprovador designado ou Administrador/Proprietário ativo. Filtra as
  respostas do fio (`respostasDeConferenciaPendentes`, que antes usava
  `revisoresDoResumo`) e os botões da tela. `revisoresDoResumo` (D6-09)
  continua valendo para RESOLVER o fio.
- **`respostaSemEfeitoNoFio(state, task, { aprovacaoPorComentario })`** — o
  "ok" que não confere e o texto que o Agente responde:
  `okDeQuemNaoConfere(<aprovador>)` a quem não pode decidir;
  `okPeloFioDesligado` a quem decide, com a decisão por comentário desligada
  e nenhum ajuste no lote. O fio é a memória: uma resposta já respondida pelo
  Agente, com o mesmo texto, depois dela, é descartada.
- **`aprovacaoPorComentario: false`** em `publicarResumoParaConferencia`
  troca o pedido do "ok" pelo do botão (`chamada`, `revisado`,
  `dadosMudaram`, `superada`) e grava `origin.aprovacaoPeloFio = false`, que
  o card e a doca leem (D6-10: dado, não configuração). Sem a opção, o texto
  é o de sempre, byte a byte.
- **O fio único (crm2:IN-01).** O fio do Resumo é o da Conferência MAIS
  RECENTE (`conferenciaMaisRecente`), mesmo cancelada: depois de
  `superarConferencia`, o Resumo novo responde no fio de antes, com o sufixo
  `superada`, e a conta continua com um fio só de Resumo.

**06-19 — o lançamento em curso e a porta G3 estrita** (`06-REVIEW-2.md`):

- **A marca "Lançamento no Omie em curso" (crm2:WR-01).** Antes de cada
  `/lancar`, a ponte grava `marcarLancamentoEmCurso(state, ator, taskId)`
  (fora de `OPERACOES` e da rota; guardas do Agente, conta em "em lançamento
  omie", Conferência `conferida`, nenhuma marca vigente de outro Membro): um
  Registro de Atividade do Agente em nome do Membro de serviço. A marca é
  Atividade, não campo da Tarefa — já é hidratada, é do Agente (não conta como
  mudança humana na ponte), fica no histórico e não entra na chave da ponte.
  `lancamentoEmCursoDe(state, task, agora?)` (em `financeiro-base.ts`, pura)
  olha o mais recente dos quatro Registros do lançamento (`at`, depois a
  sequência do id): a marca vale até "Lançado no Omie"
  (`registrarLancamentoNoOmie`), "Lançamento no Omie falhou"
  (`registrarFalhaDoLancamento`), "Lançamento no Omie interrompido"
  (`encerrarLancamentoEmCurso`, com o código no `detail`) ou
  `PRAZO_DO_LANCAMENTO_EM_CURSO_MS` (5 min — a conta se destrava sozinha se a
  ponte morrer no meio). Os nomes dos Registros são constantes
  (`REGISTRO_*`), e `PREFIXO_LANCAMENTO_HUMANO` mudou para a base
  (`financeiro.ts` reexporta tudo).
- **As duas recusas moram em `tasks.ts`**, para que a tela e o endpoint
  apliquem a mesma regra: `changeTaskStatus` recusa a OUTRO Membro mudar o
  Status da conta em lançamento (`RECUSA_LANCAMENTO_EM_CURSO`; o lote herda
  por item), e `addTaskComment` recusa o registro humano do lançamento (o
  texto com `PREFIXO_LANCAMENTO_HUMANO`, de Membro). Quem marcou passa — é
  ele quem move no registro e na falha. Os Campos NÃO travam: uma edição no
  meio do `/lancar` cai na reconferência de `registrarLancamentoNoOmie`.
- **A porta G3 estrita (crm2:WR-04).** `avisarEstrito: true` em
  `publicarResumoParaConferencia` e em `registrarFalhaDoLancamento`: com um
  `avisarId` que não é Membro ativo, recusa sem efeito com
  `TEXTOS_DA_CONFERENCIA.recusaAvisarInativo` (antes de qualquer escrita e da
  idempotência), em vez de cair em silêncio na Maryane. A ponte passa a opção
  sempre que tem `avisarId`; sem ela, `avisadoDaConferencia` segue a regra de
  sempre.

**06-21 — a dispensa nunca engole uma resposta humana pendente** (`06-REVIEW-3.md`, Crítico, resíduo de crm2:CR-01):

- **`dispensarConferenciaDoResumo`** recusa com
  `TEXTOS_DA_CONFERENCIA.recusaDispensaComRespostaPendente` quando há, no fio
  da Conferência vigente, uma resposta de Membro ainda não processada
  (`decisaoDasRespostasPendentes(state, task, { aprovacaoPorComentario: true
  }).sentido !== "nenhum"` — `true` fixo, a leitura mais permissiva que ainda
  bloqueia todo `ajuste`, calculado logo depois da checagem de "Manual" e
  ANTES de `decideProcessApproval`). O caminho que o review achou: dispensa →
  desmarcar "Manual" → Resumo novo no mesmo fio → um humano responde (ajuste
  OU aprovação) → remarcar "Manual" antes do próximo ciclo — a Conferência com
  a resposta pendente não se dispensa nunca mais; ela é lida, e a decisão vira
  do Membro humano, não do de serviço.

**06-22 — a checagem de resposta pendente respeita a política real de conferência por comentário** (`06-REVIEW-4.md`, Aviso, regressão do próprio 06-21):

- **`dispensarConferenciaDoResumo` ganha um 4º parâmetro opcional**
  `opcoes?: { aprovacaoPorComentario?: boolean }` (padrão `true`, preserva
  06-21 sem edição em nenhum chamador existente). O `true` fixo de 06-21
  travava a dispensa `sem-conferencia` (D6-04) para sempre quando o espaço de
  trabalho desliga `conferenciaPorComentario` (D6-02): um "ok" trivial no fio
  — que o próprio domínio já trata como sem peso
  (`TEXTOS_DA_CONFERENCIA.okPeloFioDesligado`) — passava a bloquear a dispensa
  do mesmo jeito que um ajuste de verdade, só que sem nunca se resolver
  (`decisaoDasRespostasPendentes` não tem noção de "já respondido"). A ponte
  agora passa `{ aprovacaoPorComentario: decisoes.conferenciaPorComentario }`
  (a política real) nos dois pontos que chamam `dispensarConferenciaDoResumo`
  e na pré-checagem `pendenteNoFio`; o ramo `ajuste` continua bloqueando em
  qualquer política (a opção não o afeta).

## CRM relacional (Fase 7): o modelo novo em português, ao lado do antigo

`src/crm/` é o domínio do CRM sobre `apps/api/migracoes/007-crm.sql`,
exposto como `@n1/dominio/crm/<modulo>` — **sem barril**: `comum`,
`contatos`, `empresas`, `funis`, `negocios`, `normalizacao`, `permissoes`.
O `export "./*"` de `package.json` já resolve o subcaminho; nada entrou no
barril `@n1/dominio` nem no `DataState`, porque o CRM novo não é hidratado
por `GET /estado`.

**Tipos em português espelhando a 007 (D-01).** `Contato`, `Empresa`,
`Funil`, `Etapa`, `Negocio`, os Identificadores e o vínculo
Contato-Empresa, com os estados de ciclo de vida da 007
(`ativo`/`arquivado`/`na_lixeira`) e a situação do Negócio
(`aberto`/`ganho`/`perdido`). `date` e `numeric` são texto (`"AAAA-MM-DD"`,
`"1234.50"`), como saem do banco.

**Regras puras, usadas pela api e pela tela.** `validarContato`
(INV-CON-01), `validarEmpresa`, `validarRetiradaDeAdmin` (D-08),
`validarNovoFunil`, `validarMudancaDeEstado`, `deveNascerPadrao` (D-13),
`validarMigracao` (D-07), `validarNovoNegocio`, `validarMovimento`,
`validarGanho`/`validarPerda` (as Regras de encerramento do Funil, D-05),
`validarReabertura`, `probabilidadeEfetiva`, as frases de bloqueio
(`fraseDeContatoBloqueado`, `fraseFunilComNegocios`…) e a normalização de
Identificadores (`normalizacao.ts`: e-mail, telefone, WhatsApp, Instagram,
domínio, documento). `permissoes.ts` é a matriz de D-14 (`podeNoCrm`,
`ehAdministracao`): a api a aplica no serviço, a tela a consulta para
esconder — a regra mora aqui para os dois lados dizerem a mesma coisa.
Mesma forma de `operations`: `OperationResult`, sem exceção pela
fronteira.

**O modelo antigo saiu (Fase 15), salvo Grupo e Flow.** `types/crm.ts` não tem mais `Contact`, `Company`, `Deal`,
`Funnel` nem `Channel`; `operations/{contacts,deals,iniciar-conversa,crm-antigo}.ts` foram apagados no 15-32 e o
`DataState` perdeu as oito coleções no 15-43. O que resta do modelo antigo é só o necessário a Grupo, Comunidade e Flow
(F14-D-05, até as Sessões 6 e 7): `ConversaDeGrupo` e `operations/ferramentas/conversa-de-grupo.ts`. Busca global,
Lixeira, Notificações, Caixa, fichas, Início e Painel leem as tabelas por HTTP e entregam ao domínio, como argumento,
o que ele precisa (`notificacoesDoMembro(state, membro, agora, conversasAtribuidas)` recebe as Conversas atribuídas e
não resolvidas da api — `{ itens, total }`, e é o `total` que entra no selo). Nenhum módulo de `src/crm/` importa o
antigo nem vice-versa. A convivência dos dois modelos, prevista até a fase de unificação (D-01, D-15), acabou; o que
sobra dela em produção é o dado em `plataforma.registros`, que o `migrar:crm-antigo` retira no corte
(`15-CORTE.md`).

**Gestos da Conversa nova (Fase 14).** `crm/conversas.ts` ganhou as regras
de dois gestos, para a tela pré-validar e o endpoint aplicar as mesmas.
`validarMover` (3.2.5) recusa Conversa na lixeira (está parada, INV-CXE-13),
o mesmo Contato e destino que não é `ativo` — arquivado, na lixeira e
mesclado não recebem Conversa — com o campo `contatoId`;
`participantesComContato` reescreve só o Participante do tipo contato que
apontava para a origem, mantendo `principal`. O Canal e as Mensagens nunca
mudam (INV-CXE-04). A colisão com a Conversa aberta do destino não é do
domínio: depende de ler o banco, e fica com o serviço (o índice único só
cobre aberta e pendente, então mover uma resolvida nunca colide).
`validarAtribuicao` (3.2.6, parte 1) só recusa a Conversa na lixeira; que
o Membro seja ativo e o Agente exista neste Espaço também depende do banco.
`Atribuicao` é o tipo da coluna dupla `atribuido_tipo/atribuido_id`.


**Lixeira, restaurar e marcação da Conversa (Fase 14, 14-07).** `Conversa`
ganhou `naLixeiraEm` (a coluna `na_lixeira_em` da 011: só tem valor com
`estado = "na_lixeira"`). `validarLixeira` recusa a Conversa que já está na
lixeira e a que não está `resolvida` (`conversas_lixeira_ck`);
`validarRestauracao` recusa a Conversa fora da lixeira e o Contato na lixeira
(frase do modelo antigo: "Restaure o Contato antes"). Contato arquivado ou
mesclado não impede a restauração. A estrela e a leitura são do Membro, não da
Conversa: `MarcacaoDaConversa` (`estrela`, `lidaAte`) mora em
`conversa_marcacoes`, `EdicaoDeMarcacao` traz só os campos que mudam e
`validarMarcacao` exige ao menos um e `lidaAte` em ISO 8601 com hora. De quem é
a marcação nunca é campo: é o Membro da sessão. `ConversaNaLista` é a Conversa
mais `contatoNome` (derivado a cada leitura), `estrela` e `naoLidas`, e
`FiltroDeConversas` ganhou `atribuidoId`, `filaId`, `comEstrela` e `q` (trecho
literal do título); na Fase 15 (15-06), `naoLidas` (do Membro da sessão). Na
Fase 15 (15-11), `ConversaNaLista.ultimaRecebidaEm` é o `criadoEm` da Mensagem
`recebida` mais recente (ou `null`): a Caixa mede a janela de resposta do Canal
(RN-CXE-19) com ele, sem uma ida por linha.

**Notas do Contato e a transferência de Identificador (Fase 14, 14-06).**
`crm/notas.ts` é o módulo novo: `NotaDoContato` (a linha de
`contato_notas`), `NovaNota` (só `conteudo`: o autor é o Membro da sessão e
não um campo de quem escreve), `validarNovaNota` (aparada, não vazia, até
`LIMITES_CRM.textoLongo`, sempre com o campo `conteudo`) e
`recusaDeNotaNoContato` (o `mesclado` é somente leitura, RN-CON-14, e o da
lixeira está parado; `arquivado` aceita). D-04: a nota é só texto; os anexos
e as menções da nota do modelo antigo não vêm para cá.
`validarTransferenciaDeIdentificador` (`crm/contatos.ts`, 3.2.3, DO-CON-12)
recusa a origem `mesclado`, o mesmo Contato, o destino `mesclado` (a frase
manda para o Contato que ficou) ou na lixeira, com o campo `paraContatoId`, e
a origem que ficaria sem Nome e sem Identificador (INV-CON-01, reusa
`validarContato` sobre `restantesDaOrigem`). O que depende do banco fica com o
serviço: se o Identificador é da origem, se o destino existe neste Espaço, o
teto de Identificadores do destino e qual dos dois fica principal (INV-CON-03).
A transferência muda só a resolução futura: as Conversas passadas continuam
com o Contato de origem.

**Consentimento do Contato (Fase 14, 14-08, 3.2.4).** `crm/consentimentos.ts`
é o módulo novo: `ConsentimentoDoContato` (a linha de
`contato_consentimentos`), `NovoConsentimento` (sem `registradoPor`: quem
registra é o Membro da sessão), `validarNovoConsentimento` (vocabulários da 011,
finalidade preenchida e `em` que não esteja no futuro, com o campo `em`) e as
duas regras que a tela e a api aplicam iguais. O consentimento é só inserção:
revogar é registrar um `revogado`, e o vigente é DERIVADO por
`consentimentoVigente` (o mais recente por `em` da finalidade para o tipo do
Canal ou para `todos`, e no empate o registrado depois). Quem aplica a recusa é
o envio de Mensagem: `recusaPorFaltaDeConsentimento` diz se o modelo de
marketing barra o envio (a conta de `marketingConsentMissing`, sobre as linhas
novas). O que depende do banco fica com o serviço: se a finalidade existe no
Catálogo do Espaço e se a Mensagem de evidência é de uma Conversa do Contato.

**Mesclar Contatos no modelo novo (Fase 14, 14-09, 3.2.2).** `crm/mesclagem.ts`
é o módulo novo: `validarMesclagem` (RN-CON-14) recusa o mesmo Contato e
qualquer lado na lixeira ou já `mesclado` (por isso o sobrevivente nunca é
`mesclado`: sem cadeia), e diz em que estado o sobrevivente termina (`ativo` se
qualquer dos dois era). `conversasQueResolvemNaColisao` (RN-CXE-10) escolhe,
entre as Conversas abertas ou pendentes dos dois no mesmo Canal, as que viram
`resolvida`: fica a de Mensagem mais recente (sem Mensagem, `criadoEm`; empate
pelo id). Move tudo para o sobrevivente: Identificadores, Conversas, Negócios,
vínculos com Empresa, Endereços (sem principal) e notas; os consentimentos são
COPIADOS, porque o histórico de cada Contato é só inserção. O banco é com o
serviço da api. A troca dos Vínculos em `registros` é a mesma função da
mesclagem antiga: `reapontarContatoNosVinculos` (`operations/vinculos-da-mesclagem.ts`)
serve à `mergeContacts` e a `mesclarContatoNoEspaco`, e dois Vínculos que ficam
iguais se fundem, ficando o mais antigo (INV-CON-07). `mesclarContatoNoEspaco`
está FORA de `OPERACOES`: os dois Contatos chegam em `referencias`, lidos pelo
servidor, e a operação não os procura em `state.contacts`.

**Canais da Lista conversacional conferidos nas tabelas (Fase 14, 14-12, 3.3.7).**
`validarCanaisDeAtendimento`, `nomesDosCanais`, `definirCanaisDaLista` e
`createList` aceitam `canais?: readonly Canal[]` como último argumento
(`Canal` de `crm/canais`, a linha de `plataforma.canais`). Um id que está
em `canais` vale pelo Canal da tabela (`estado` `ativo`, tipo de atendimento) e
o nome na Atividade vem dele; sem `canais`, ou para um id que não está nele, a
regra recusa o id (o ramo de `state.channels` saiu no 15-33, junto com o CRM antigo).
Quem preenche `canais` é o servidor, dentro da transação (`lerDoCrm`, em
`POST /operacoes`): o que o navegador manda nesse argumento é descartado.

**Um Canal atende em uma Lista conversacional só (Sessão 5, 5.1.2, decisão A do plano).**
`validarCanaisDeAtendimento(state, ids, canais, listaAtual?)` recusa o Canal que outra Lista conversacional ATIVA já atende
(`listaConversacionalQueAtendePeloCanal`, `canalJaAtendidoEmOutraLista`): a mensagem que chega cria a Tarefa na Lista do Canal,
e dois destinos duplicariam o atendimento. A Lista arquivada ou na lixeira não segura o Canal; a que já o atende pode salvá-lo
de novo. Dado de antes da regra, com um Canal em duas Listas, não é consertado: `tarefaDaRecebida` usa a primeira do estado.

**A Tarefa que a Mensagem recebida cria ou reabre (Sessão 5, 5.1.1 a 5.1.4).** `tarefaDaRecebida(state, { canalId, contatoId,
conversaId })` (em `operations/tarefa-conversacional-nas-tabelas.ts`) devolve `nada`, `criar` ou `reabrir`, pura e idempotente:
Canal fora de Lista conversacional ativa, ou Contato com Tarefa aberta na Lista: nada; Contato sem Tarefa: cria (A); só há Tarefas
encerradas e uma é a da Conversa da Mensagem: reabre essa, no Status inicial da Lista; nenhuma é (Conversa nova): cria outra e
deixa a concluída como histórico (C). Não recebe "a Conversa nasceu/reabriu agora" de propósito: o Vínculo "conversa da Tarefa"
diz o mesmo e sobrevive à segunda passada do mesmo webhook. A Tarefa encerrada da MESMA Conversa também reabre quando a Conversa
nunca foi resolvida: a Tarefa segue a Conversa. `aplicarTarefaDaRecebida` executa a decisão pelas operações de sempre
(`criarTarefaConversacionalNasTabelas`, `changeTaskStatus`) e troca o Ator do que gravou por `atorDaMensagemRecebida(canalId)`;
`autorizadorDaTarefaDaRecebida` escolhe o Membro que autoriza a escrita. Nenhuma das três está em `OPERACOES`.

**Nomes do CRM novo em lote (Fase 15, 15-10, 3.4.9 e 3.4.10, UCR-08).** `crm/nomes.ts` (sem
barril, subcaminho `@n1/dominio/crm/nomes`) tem só os tipos e o teto: `AlvoDoCrm` (`tipo` de
`TIPOS_DE_OBJETO_DO_CRM` e `id`), `NomeDoAlvo` (o alvo com `nome: string | null`) e
`NOMES_MAXIMO` (200 alvos por chamada). `nome: null` quer dizer "sem nome para mostrar" (id
desconhecido, de outro Espaço ou tipo que o Papel não lê) sem distinguir a causa. A regra de
quem pode ler é a de sempre, `podeNoCrm`; a consulta é da api (`POST /crm/nomes`).

**Agregado do Início do CRM novo (Fase 15, 15-18, 3.4.7, UCR-07).** `crm/inicio.ts` (sem barril,
subcaminho `@n1/dominio/crm/inicio`) tem os tipos do que o Início soma no servidor (`PanoramaDoCrm`,
`LeadAAtenderDoCrm`, `EstatisticasDoCrm`), os limites (`CONTATOS_RECENTES_DO_PANORAMA` 5, `LIMITE_DE_LEADS`
50, `QUALIFICACOES_MAXIMAS` 20, `JANELA_MAXIMA_DE_ESTATISTICAS_DIAS` 400) e a conferência de forma da janela
(`conferirJanelaDeEstatisticas`, `fusoValido`) que a rota e o serviço aplicam igual. Nenhum tipo carrega o id
do Membro nem o do Espaço: "meu" é o Membro da sessão. Um bloco ou série `null` quer dizer que o Papel não lê
o recurso dele. A consulta do modelo novo é da api.

**Início e Painel sem o CRM antigo (Fase 15, 15-23, 3.4.7, UCR-07).** `derive-resumo` não lê mais Contato,
Negócio nem Conversa do store: `qualificacoesDeLead(state)` devolve os ids das Qualificações "Lead" do Catálogo
(a única parte que a tela ainda lê do store; os Leads saem de `GET /crm/inicio/leads-a-atender`),
`mensagensNovasDasConversas(itens, total)` soma as linhas de `GET /conversas?naoLidas=true` e diz `parcial` quando o
`total` passa do que veio, e `estatisticasDoMembro(state, membro, periodo, agora, crm)` recebe as contagens por dia
(`EstatisticasDoCrm`) e só mantém as Tarefas concluídas do store; sem `crm` (carregando) ou com série `null`, o CRM vale
zero. A api aceita 400 dias por pedido e o "ano" com o anterior passa de 700: `janelasDeConsultaDoCrm` dá a janela
atual e a anterior em separado, estáveis o dia inteiro (chave do SWR), e `juntarEstatisticasDoCrm` as une. O dia do
CRM é um ponto no início do dia civil do fuso do Espaço. `naoLidas` e `ultimaAtividade` seguem, sobre `ConversaDeGrupo`,
porque a Caixa de Grupo ainda as usa. `widgetReading(state, widget, membro, agora, crm)` recebe
`LeituraDoCrmParaPainel` (Negócios, Conversas, Contatos, Funis e Etapas das rotas, mais `parcial`): a leitura de
Widget cuja Fonte é do CRM sai marcada `parcial` quando o total passa do lido, e a Tarefa nunca é parcial. Origem e
Motivo de Perda são texto livre no Negócio novo e a lista resumida não os traz: essas duas dimensões ficam sem linhas
até virem na lista.

**Abas e Canal de resposta do fio sobre as tabelas (Fase 15, 15-20, 3.4.2, UCR-05).**
`crm/canais-de-resposta.ts` (sem barril, subcaminho `@n1/dominio/crm/canais-de-resposta`) leva as
regras de abas e de Canal de resposta de `derive-conversacional` (D-13, D-14, D-15) para `Canal`,
`IdentificadorDeContato` e `ConversaNaLista`, que a tela lê por HTTP e entrega como argumento:
nenhuma função toca `DataState`. `canaisDoFioNasTabelas` (uma aba por Canal ativo, ordem fixa
tipo/criação/id, `alcancavel: false` para o Canal que o Contato não alcança),
`canaisDeRespostaNasTabelas` (só `conectada` e alcançável), `canalPadraoDeRespostaNasTabelas` (o Canal
da última recebida; se não serve, o primeiro do mesmo tipo; senão o primeiro), `canalDaAbaInicialNasTabelas`,
`canalPadraoDoTipoNasTabelas` e `canaisQueAlcancamNasTabelas`, mais `rotuloDoCanalNasTabelas` e
`textoDoSeparadorNasTabelas`. O alcance é do TIPO do Canal (`TIPO_DE_IDENTIFICADOR_DO_CANAL`);
`identificadores` indefinido quer dizer "Contato ainda não lido" e todo Canal alcança. A lista de
Conversas não traz a última Mensagem de qualquer direção, só `ultimaRecebidaEm`: "a Conversa mais
recente" é a de maior entre `ultimaRecebidaEm` e `atualizadoEm`, e Conversa na lixeira não conta. As
funções antigas saíram de `derive-conversacional.ts` no 15-42.

**A mensageria no domínio (Fase 16).** Três módulos novos de `src/crm/` (sem barril) levam para o domínio o que a
`apps/api` e a tela leem igual, e um acréscimo em `crm/canais.ts`:

- `crm/conversas.ts`, `identificadorDeResposta(identificadores, canal, idDeQuemEscreveu?)` (WR-04, 16-21): para onde a
  resposta de uma Conversa sai. Devolve o Identificador de quem escreveu quando ele está entre os do tipo do Canal;
  senão o principal do tipo, senão o primeiro, senão `undefined`. O chamador passa a lista que leu do Contato DA
  Conversa (o id só escolhe dentro dela); sem o id é a regra de abrir Conversa. O entregador da saída e
  `identificadorDoCanal` da api usam a mesma função.
- `crm/recebimento.ts` (`@n1/dominio/crm/recebimento`): `RecebidaDoProvedor` (o evento de mensagem que o provedor
  entrega: remetente, conteúdo, anexos, `idExterno`, `criadoEm`; sem `workspaceId`, o Espaço vem do Canal) e as duas
  decisões puras de `receberMensagem`: `destinoDaRecebida` (RN-CXE-09: usa a aberta ou pendente, reabre a última
  resolvida dentro da janela do Espaço, `JANELA_DE_REABERTURA_PADRAO_HORAS = 72`, ou abre outra; a lixeira nunca
  reabre) e `contatoDaRecebida` (RN-CON-13: arquivado e na lixeira reativam, o mesclado é recusado).
- `crm/eventos.ts` (`@n1/dominio/crm/eventos`): `EventoDoCrm` (`mensagem.nova`, `mensagem.status`, `conversa.mudou` e, desde a
  Sessão 4, `canal.mudou`: a conexão ou o estado de um Canal mudou, com só o `canalId`; só ids, nunca texto, nome nem
  telefone) e `EventoParaATela` (sem `workspaceId`), com `lerEventoDoCrm` e
  `lerEventoParaATela`, que recusam campo a mais, id vazio e id com mais de 64 caracteres: a api (que escreve o
  NOTIFY e o fluxo SSE) e a web (que lê o fluxo) usam a mesma forma.
  `BATIDA_DO_FLUXO_MS` (25 s) e `SILENCIO_MAXIMO_DO_FLUXO_MS` (60 s, mais que duas batidas) são o contrato do fluxo
  entre a api (quem manda o `: batida`) e a web (quem dá a conexão por morta depois de tanto tempo sem nenhum byte).
- `crm/midia.ts` (`@n1/dominio/crm/midia`): `TIPOS_ACEITOS_NA_MENSAGEM` (17 tipos; só da Mensagem, o Formulário
  mantém a lista dele), `normalizarTipoDeMidia` (`audio/ogg; codecs=opus` vira `audio/ogg`), `categoriaDaMidia`,
  `tiposAceitosParaOCanal(sendableMediaTypes)` (o seletor de arquivo da tela e a recusa da api), `tetoDaMidia` (16 MiB
  áudio e vídeo, 25 MiB o resto) e `ehDocumento`. O anexo da Mensagem ganhou `objectKey`, `tamanhoBytes` e `baixado`;
  `validarNovaMensagem` aceita texto OU um anexo (no máximo um) e `validarAnexosDoEnvio` recusa a categoria que o
  Canal não declara. A assinatura do conteúdo é conferida na api, não aqui.
- `crm/canais.ts`: `AcaoDeConexao` ganhou `conexao_confirmada` (leva a `conectada` com `conexaoSimulada: false`,
  aceita o Canal que já está conectado e recusa o arquivado) e `conferirNumeroConectado(canal, numeroDoProvedor)`
  (o número que o provedor informa é o do Canal, tolerando o nono dígito brasileiro; recusa outro número mostrando só
  os finais). Sessão 4 (4.2.1): `conectar` (a pessoa pede o QR; NÃO muda a conexão, recusa o arquivado e o já conectado) e
  `conexao_perdida` (o provedor avisou que a sessão caiu: leva a `com_erro`, e num Canal já `desconectada` não há conexão a
  perder); `conectaPorQrCode`/`podeConectarPorQrCode` decidem o botão da ficha, `CanalNaFicha.simulacaoPermitida` e
  `podeSimularConexao` o da simulação, e `ConexaoPorQrCode` é o contrato de `POST /canais/:id/conectar`. Juntar Contatos
  com e sem o nono dígito é de `variantesDoNumeroBrasileiro` (4.4.3, em `crm/normalizacao.ts`: `[com o 9, sem o 9]` do celular
  brasileiro, e só dele; o fixo e o número de fora têm uma forma) e `numeroParaResponderNoWhatsapp` (o número por onde a pessoa
  escreveu, só se for o mesmo celular do Identificador). O status de entrega só avança: `proximoStatusDeEntrega` (em `crm/mensagens.ts`) nunca deixa `lida` voltar a
  `entregue`. Sessão 4 (4.4.5), em `crm/mensagens.ts`: `Reacao` (`autor` `contato` ou `canal`, `emoji`, `em`), `MarcacaoDeExclusao`
  (`porQuem`: `remetente_externo`, `celular_do_canal` ou `interno`) e `EdicaoExterna` (`conteudoAnterior`, `em`) tipam o que antes
  era `unknown` na `Mensagem`; `proximasReacoes` (registro de acréscimo, a repetida e a mais velha não mudam nada),
  `reacoesVigentes` (a última de cada autor, sem as removidas), `proximaMarcacaoDeExclusao` (terminal) e `proximaEdicaoExterna`
  (só a `recebida` ainda não apagada; o conteúdo anterior vai ao histórico) são as regras; `leReacoes`, `leMarcacaoDeExclusao` e
  `leEdicoesExternas` leem o JSON do banco tolerando o formato antigo da migração do CRM antigo.
  `proximaConexao` ganhou o terceiro argumento `FatosDaConexao` (CR-01, 16-17): `simular_conexao` recusa o Canal
  ligado a um provedor real (`ligadoAoProvedor`, `FRASE_DO_CANAL_REAL`) e recusa quando o fato não vem (falha
  fechada, `FRASE_SEM_FATOS_DA_CONEXAO`); `desconectar` e `conexao_confirmada` o ignoram. `CanalNaFicha` é o `Canal`
  mais `ligadoAoProvedor` (só na leitura da ficha, não é coluna) e `podeSimularConexao(canal)` é a mesma regra para a
  tela.


**As Mensagens de modelo do WhatsApp oficial (Sessão 7, 7.3).** `crm/modelos.ts` (sem barril, subcaminho
`@n1/dominio/crm/modelos`) é a regra pura sobre o modelo no formato da Meta (`componentes`: `HEADER`, `BODY`, `FOOTER`, `BUTTONS`),
que a `apps/api` e a tela leem igual: `variaveisDoTexto` e `quantidadeDeVariaveis` (as `{{1}}`, `{{2}}`… do corpo),
`motivoDeNaoEnviavel` e `modeloEnviavel` (só se ENVIA corpo com variáveis de texto, cabeçalho de texto sem variável, rodapé e
botões fixos; cabeçalho de mídia, variável em botão ou no cabeçalho, autenticação e formatos novos ficam na lista com o
motivo), `validarVariaveis` (a quantidade certa, nenhuma vazia, sem quebra de linha nem tabulação, até `MAX_DA_VARIAVEL`),
`textoDoModelo` (o texto que o Contato recebe: cabeçalho, corpo preenchido e rodapé, que vira o `conteudo` da Mensagem) e
`modeloNaLista` (o modelo mais `enviavel` e `motivoDeNaoEnviavel`, o que a lista da tela recebe). Em `crm/mensagens.ts`,
`NovaMensagem` ganhou `modeloId` e `variaveis` (a Mensagem de modelo só é `enviada` e sem arquivo; o `conteudo` pode ficar vazio),
`Mensagem.modeloUsado` guarda também o idioma e as variáveis, e `validarEnvio` com `soModelo` agora exige modelo TAMBÉM antes da
primeira mensagem do Contato (7.2.6, `FRASE_SO_MODELO_PRIMEIRO`). `NovaConversa.mensagem` aceita o mesmo `modeloId` e `variaveis`.

## Documento (Fase 19)

O Documento é o `Doc` (`types/structure.ts`; "Documento" na tela): uma folha de texto pendurada num Espaço ou numa Pasta,
ao lado das Listas, **distinta do Documento de Conhecimento** (`KnowledgeDocument`, coleção `documents`). Os nomes
`Documento`, `documents` e `document` ficam do Conhecimento (D-19-01); o `Doc` não estende `TipoDeConteiner`, então não passa
por `ROTULO`, `findContainer` nem `siblingsOf`. As operações são `createDoc`, `updateDoc`, `moveDoc`, `reorderDocs`,
`archiveDoc`, `trashDoc` e `restoreDoc` (`operations/docs.ts`); as sete estão na tabela "Quem pode" acima.

- **Duas coleções, sem migração (D-19-03).** `docs` leva os metadados (título de 1 a 120 caracteres, `parentType`, `parentId`,
  `order`, `lifecycle`, `updatedAt`, `updatedByMemberId`) e `corposDeDoc` leva o texto (`CorpoDeDoc`, o MESMO id, até 100.000
  caracteres, D-19-04). `estruturaDoEstado`, `semInativos` e `inativosDe` (`fatias-do-estado.ts`) zeram `corposDeDoc`, e
  `visibilidadePara` o recorta pelo alcance do pai: o corpo nunca entra numa carga do Membro. O corpo não nasce em `createDoc`:
  o registro aparece na primeira gravação, e a leitura devolve texto vazio enquanto isso. Uma tabela própria só entra, com
  a migração `018`, se a medida em produção mostrar que o salvamento pesa (Deferred).
- **Ordem (D-19-10).** `docsOrdenados` (`derive.ts`) é o TERCEIRO grupo de `order` do pai, depois de Pastas e Listas; não entra
  em `irmaosOrdenados` nem em `reorderContainers`. `proximaOrdem` põe o novo no fim do grupo.
- **Ciclo de vida pelo pai (D-19-11).** `effectiveLifecycleOfDoc` é o mais restritivo entre o ciclo próprio e o do pai
  (`effectiveLifecycleOfContainer`); `CicloDeVidaIndexado.doDoc` (`ciclo-de-vida.ts`) o dá indexado, e `descendantsOf` devolve
  os `docs` na cascata de arquivar, Lixeira e restaurar. Doc de pai ausente vale `naLixeira`.
- **Acesso herdado (D-19-08).** Quem alcança o pai (`memberReachesContainer`) lê; quem constrói nele (`mayBuild`) cria, edita,
  move, arquiva e manda à lixeira. Documento que o ator não alcança responde "Documento não encontrado.", a mesma frase de
  inexistente (RN-ESP-15).
- **A primeira operação com versão-base (D-19-07).** `updateDoc` com `body` EXIGE `baseUpdatedAt` e recusa SEM EFEITO quando ele
  difere do `updatedAt` do Doc (`FRASE_DE_CONFLITO_DO_DOC`). Toda conferência vem antes de qualquer mutação, então uma recusa
  deixa o estado idêntico. O `updatedAt` do corpo é estritamente crescente: se o relógio não passou do anterior, soma 1 ms.
  Nenhuma outra operação do domínio recusa por versão desatualizada.
- **Atividade (D-19-13).** Só "Documento criado, renomeado, movido, arquivado, enviado à Lixeira e restaurado"; salvar o corpo
  não registra nada e só ele muda `updatedAt` e `updatedByMemberId`.
- **`linkSeguro`** (`link-seguro.ts`) valida o `href` que alguém escreveu no corpo: só `http:`, `https:`, `mailto:` e `tel:`, até
  2.000 caracteres, sem caractere de controle, e devolve o `url.href` validado ou `null`. **Não é `url-segura.ts`**, que tira
  segredo de URL antes de ela ir a um log. Toda tela que renderiza o corpo passa o link por ele.
- **Três decisões do planejador que o dono pode trocar:** A1, `trashDoc` e `restoreDoc` valem para quem constrói no pai (o
  contêiner exige `excluir`); A2, `restoreDoc` também desarquiva (não há `unarchiveDoc`); A3, `updatedAt` e `updatedByMemberId`
  carimbam só o corpo (renomear, mover e arquivar não os mudam). O rótulo da Auditoria é "Documento da equipe" (`rotulos.ts`), para não repetir o "Documento" do Conhecimento.
