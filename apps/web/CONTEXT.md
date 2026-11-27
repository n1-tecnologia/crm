# Web — a interface

Ler primeiro: [`../../CONTEXT.md`](../../CONTEXT.md)

## O que entra

`@n1/dominio` — tipos, operações e leituras derivadas. E mais nada de outra
camada: `apps/api/` não é importado daqui.

## O que sai

As telas. Next.js 16 com App Router, tudo sob `src/app/(shell)/`.

## Como está organizada

| Pasta | O que é |
|---|---|
| `src/app/` | Rotas. Uma pasta por segmento de URL. |
| `src/features/` | Os blocos de cada área do produto (crm, estrutura, ia, configuracoes, shell). |
| `src/dados/` | O adaptador entre o domínio e o React: o store zustand e os hooks de leitura. |
| `src/design/` | Tokens e primitivas visuais. |
| `src/estilos/` | CSS global. `tokens.css` é a fonte canônica de cor. |
| `scripts/` | `verificar-tokens.mjs`, que barra cor crua fora do arquivo canônico. |

## A fronteira que importa

`src/dados/store.ts` é o único ponto onde o domínio vira estado de tela. Ele
guarda a sessão e dois `DataState` — `confirmado` e `data` — e expõe `run()`,
que executa uma operação do domínio e incrementa a revisão para os assinantes
recalcularem.

A troca da memória por chamadas ao backend aconteceu nesse arquivo — e só
nele: nenhum componente mudou. `store.ts` hidrata do `apps/api` (`GET
/estado`, chamado no Server Component da casca por `dados/estado-inicial.ts`)
e grava por `POST /operacoes/:nome` (`dados/transporte.ts`). `NEXT_PUBLIC_API_URL`
é a única configuração nova que a tela precisa. As rotas públicas
(`/f/<segredo>`, `/p/<segredo>`) continuam em memória, com o seed do produto,
até OQ-PF-01 decidir em nome de quem uma resposta anônima age.

**Os dois estados (Fase 12, D-13).** `confirmado` é o que o servidor já
devolveu: só ele recebe as diferenças (`aplicarDiferenca`) e é dono das
`ordens`. `data` é o que a tela mostra: o `confirmado` com, por cima, as
gravações que o servidor ainda não respondeu. `run()` é híbrido (D-05): clona
`data`, roda a operação na cópia — uma recusa do domínio aparece na hora, sem
nenhuma requisição — e, se a cópia aceita, ela vira o `data` na hora e a
chamada gravada segue para o servidor. Sem nenhuma gravação a caminho, `data` e
`confirmado` são o MESMO objeto (nenhuma cópia a mais); o clone extra só
existe enquanto sobra gravação na fila. Uma cópia que aceita sem registrar
chamada alguma não vira `data` (seria mostrar uma mudança que nunca vai ao
servidor).

**O que espera o servidor (D-13).** `src/dados/operacoes-que-esperam.ts` lista,
com o motivo de cada uma, as operações cujo resultado local não é o que o
servidor grava: segredo de link, JID, link de convite e chave pública (valor
aleatório ou de contador gerado na operação), `inviteMember` (resolução só do
servidor) e as rotinas que o agendador também roda. Um gesto com QUALQUER
chamada da lista não vira `data` na hora e só aparece quando a diferença volta,
com o valor do servidor; o resto aparece na hora. A lista é regra de tela (por
isso mora aqui, não no domínio), é um conjunto fechado por teste e tem o
levantamento em `.planning/phases/12-*/12-PROVAS.md`. Operação nova que gere um
valor desse tipo entra na lista junto com o teste.

**Um pedido por vez (D-16).** As gravações de um store saem em fila, na ordem
do clique: o primeiro pedido sai na hora, os seguintes esperam a resposta do
anterior e levam a revisão que ela devolveu. Cada resposta é aplicada em
`confirmado`; as gravações que ainda esperam são refeitas por cima, pelo
registro `OPERACOES` do domínio, para dar o novo `data`. `rehidratar()`, quando
chamado de fora (`useRehidratar`, `verificarRevisao`), entra na mesma fila:
espera o pedido em voo responder antes de buscar `GET /estado`, para não refazer
o que o servidor já gravou. `pendentes` conta as gravações na fila, e
`verificarRevisao` não pergunta nada enquanto houver uma.

**Quando o servidor diz não (D-14).** Recusa, falha, conflito (409) e erro de
corpo tiram a gravação: `data` volta a ser o `confirmado` mais o que sobrou na
fila, e o erro aparece pelo canal de sempre, `lastResult`, com a mensagem do
servidor — sem botão "Tentar de novo". Uma gravação que depende da recusada (renomear
a Lista que não chegou a existir) falha ao ser refeita, sai com o erro e nunca é
enviada. Revisão defasada ou conflito re-hidratam por `GET /estado` em vez de
aplicar diferença parcial (D-06, D-12). Quem navega para um registro recém-criado
usa o resultado de `runConfirmado(...).confirmado`, não `local.value`: o `local`
é um objeto vivo dentro do `data` e fica velho depois da reconstrução.

**Pendente, "salvando" e a guarda (D-15).** O que aparece antes de gravado tem um
id que o servidor ainda não confirmou, e esse id pode não ser o que ele vai dar.
"Pendente" é DERIVADO, nunca guardado: o id que está em `data` e ainda não está em
`confirmado` (`idsNaoConfirmados`; com `data === confirmado` é o conjunto vazio,
sem varrer nada; `useIdsNaoConfirmados` é a versão para componente). Nenhum lugar
leva a um id pendente: a árvore desenha o Espaço, a Pasta e a Lista novos como
linha "salvando" (sem link, `aria-busy`, sem "+", "⋯" nem arrastar), `openTask`
ignora id pendente, a linha da Tarefa e a Subtarefa novas não abrem, e o diálogo
de criação só navega pelo id que `runConfirmado` devolve. Para o resto das telas,
sem editar nenhuma, a **guarda de navegação** (`dados/guarda-de-navegacao.ts`,
instalada por `StoreProvider`) cancela, na captura do `document`, o clique, o
clique do meio, o cmd/ctrl+clique e o Enter numa âncora cujo endereço carrega um
id pendente — por igualdade inteira de segmento ou de valor de parâmetro, só na
mesma origem —, marca a âncora com `aria-busy` e a solta quando o id é
confirmado. Fora dessa janela ela não toca em nada. Um `router.push` direto para
um id recém-criado não passa por ela: ele precisa usar o id de `runConfirmado`.
E o que espera o servidor (`dados/operacoes-que-esperam.ts`, acima) nem aparece
antes de confirmado, então não chega a ser pendente.

**Fechar a aba com gravação pendente.** Com `pendentes > 0`, o `beforeunload`
(`deveAvisarAoSair`) pede confirmação ao fechar a aba, recarregar ou sair para
outro site; sem pendentes a aba fecha sem perguntar. Navegar dentro do app pelo
App Router não descarrega a página e não dispara o aviso.

Componente nenhum fala com o domínio por fora de `store.ts`; manter isso
verdadeiro é o que tornou a migração um arquivo em vez de cem.

**A segunda fronteira (Fase 7): o CRM não passa por `store.ts`.** Contatos,
Empresas, Funis e Negócios têm tabelas próprias na api e não entram no
`DataState` nem em `GET /estado`. `src/dados/crm/` é o adaptador deles:
`cliente-crm.ts` (`chamarCrm`, o `fetch` com o JWT do Supabase contra as
rotas REST de `NEXT_PUBLIC_API_URL`; `ErroDeApi` com `status`, `codigo`,
`campo` e `bloqueios`; `invalidarCrm`) e um módulo por recurso
(`contatos.ts`, `empresas.ts`, `funis.ts`, `negocios.ts`) com os hooks de
leitura por SWR (`useContatos`/`useContato`…, chave = o caminho da rota com
a query) e as mutações (`criarContato`, `moverNegocio`…). Depois de cada
escrita bem-sucedida a mutação **invalida por prefixo de chave**
(`invalidarCrm("/negocios")` revalida toda chave que começa por
`/negocios`; mover Negócio invalida também `/funis`, migrar Funil invalida
`/negocios`); uma recusa não invalida nada. Não há `run()` nem revisão
otimista aqui: a api é a autoridade, e a tela reage ao 409 com a frase e os
`bloqueios` que ele traz. O store continua sendo a fonte de **Membros e
Papéis**: `src/dados/crm/sessao.ts` (`useMembrosAtivos`, `useNomeDoMembro`,
`usePodeNoCrm`) lê `state.members`/`state.roles` do `DataState` para
nomear o Proprietário e para esconder o que o Papel não alcança — a mesma
`podeNoCrm` de `@n1/dominio/crm/permissoes` que o backend aplica.

**A ficha nova de Contato (Fase 14).** `features/crm/ficha-de-contato.tsx` ganhou
as seções Notas (`notas-do-contato.tsx`, de `GET`/`POST /contatos/:id/notas`) e
Consentimentos (`consentimentos-do-contato.tsx`, de `.../consentimentos`), cada
uma com o cliente próprio em `dados/crm/` (`notas.ts`, `consentimentos.ts`) e a
chave SWR `/contatos/<id>/notas` ou `/consentimentos`, revalidada só para aquele
Contato. O vigente por finalidade e tipo de Canal a tela calcula com
`consentimentoVigente` do domínio sobre o histórico que a api devolve (o
histórico é só inserção: revogar é registrar um `revogado`); as finalidades do
formulário são os itens `finalidadeConsentimento` do Catálogo, a única leitura
do store nessas seções (o Catálogo continua em `registros`, OQ7). "Mesclar com…"
(`mesclar-contato-dialog.tsx`, `mesclarContatos(sobrevivente, absorvido)`: o
Contato da ficha é o sobrevivente) e "Transferir" por Identificador
(`transferir-identificador-dialog.tsx`) são as versões sobre a api dos diálogos
antigos, que leem o store antigo e ficam para a ficha antiga até o corte; a
recusa 409 da api aparece dentro do diálogo, que continua aberto, e as duas
ações ficam desligadas pelo Papel (`usePodeNoCrm`) e, a mesclagem, também pela
lixeira. Nenhuma tela antiga muda: a ficha nova é a única tela da Fase 14 (OQ8).

**A Tarefa conversacional sobre as tabelas (Fase 14, 14-15 e 14-16, só no deploy da
Fase 15).** `dados/crm/tarefas-conversacionais.ts` fala com
`/tarefas-conversacionais` em duas metades. Leitura: `useResumoDasTarefas`,
`ProvedorDoResumoDasTarefas` e `useResumoDaTarefa` pedem Contato, Canal, última
Mensagem e Negócio de toda a Lista numa chamada só (lotes de 200); a chave SWR é
um array com os ids de cada Tarefa, então `invalidarCrm` não a alcança. Escrita:
`criarTarefaConversacional`, `trocarCanalDaTarefa`, `vincularNegocioATarefa`,
`criarNegocioDaTarefa` e `conversaAbertaDoPar` (com o hook
`useConversaAbertaDoPar`), que mandam só ids e a primeira Mensagem. A tela chama
`rehidratar()` do store DEPOIS de cada sucesso (A5): o `GET /estado` traz a Tarefa
nova ou alterada e nada é aplicado à mão no store; a recusa da api sobe como
`ErroDeApi` e fica dentro do diálogo. D-07: o campo "Primeira Mensagem" do
diálogo de nova Tarefa e do diálogo de trocar o Canal só aparece quando o Contato
não tem Conversa aberta no Canal. Os chamadores são o diálogo da Lista
(`nova-tarefa-conversacional-dialog.tsx`), o botão "Criar Tarefa" do fio
(`conversation-thread.tsx`) e os três gestos da ficha (`tarefa-completa.tsx`);
nenhum chama mais as operações antigas. O fio lê o CRM novo (15-20, mais abaixo) e o layout de
três colunas da ficha também (15-25, mais abaixo). Como
as Tarefas e as Conversas de hoje ainda apontam para ids antigos, estas telas só
vão ao ar junto com o script de migração da Fase 15. A prévia da remoção de um
Membro (`dados/crm/sucessao.ts`, `useSucessaoNoCrm`) lê Contatos, Empresas,
Negócios e Conversas de `GET /membros/:id/sucessao-no-crm`, com o tipo
`SucessaoNoCrm` de `@n1/dominio/crm/sucessao` (a web não declara a forma por
conta própria). Desde a D-15-08 as Conversas que ele atendia não são liberadas:
`conversasPassadas` passa ao Sucessor como Atribuído, e a contagem fica no grupo
"Passa ao Sucessor" do diálogo. Agentes, Automações e o resto continuam de
`previewSuccession`; o que fica sem Responsável são só Tarefas e itens de
Checklist. A linha do tempo do CRM novo (15-37, D-15-09) é lida por
`dados/crm/atividades.ts`: `useAtividades({ tipo, id })` junta `state.activity` do
objeto (modelo antigo, já hidratado) com `GET /atividades` e ordena por `at`
decrescente, sem repetir id (com `alvo` indefinido não lê nada e devolve lista vazia, para ficar
antes de um retorno antecipado); `useAtividadesDoCrm(filtro)` lê só a rota, sem
objeto, para a Auditoria. A Reunião (`crm/reunioes/[reuniao]`, 15-15) acha o Negócio pelo
Vínculo da Tarefa em `state.links` e lê o lead por HTTP (`useNegocio`, que já traz Funil e
Etapa, `useContato`, `useEmpresa`); a nota da call vai para `contato_notas`
(`adicionarNotaAoContato`) e "Tudo que já aconteceu" junta `state.activity` da Tarefa com
`useAtividades` do Negócio e do Contato. Diagnóstico, Roteiro, Temperatura e os perfis de
LinkedIn e TikTok saíram: o modelo novo não os guarda. A Auditoria (15-09) soma `state.activity` e as páginas lidas
de `useAtividadesDoCrm` (cursor composto `ate` + `ateId` da última linha da página), mistura
por `at` e aplica os mesmos filtros às duas fontes. Só leitura: quem grava a Atividade é cada
gesto, no servidor. O nome de um id do CRM novo (Contato, Empresa, Negócio, Conversa, Funil
ou Canal) sem carregar a lista vem de `dados/crm/nomes.ts` (15-10): `useNomesDoCrm(alvos)` junta
os alvos da tela em UMA chamada a `POST /crm/nomes` (lotes de 200), com chave estável (alvos
únicos e ordenados, então a mesma lista em outra ordem compartilha a chamada e o cache SWR), e
`nomeDe(resultado, tipo, id)` devolve o texto, `null` (a api respondeu sem nome: id fora do
Espaço, desconhecido ou tipo que o Papel não lê) ou `undefined` (a resposta ainda não chegou).
Contas a receber (15-19) não lê o cliente do store: `clienteDe(state, task)` devolve só `{ tipo, id }` do
Vínculo "cliente", e o nome vem de `useNomesDosClientes(state, tasks)`
(`features/estrutura/financeiro/use-nomes-dos-clientes.ts`, em cima de `useNomesDoCrm`), que a página da Lista
chama UMA vez para as contas da Lista inteira (digitar na busca não refaz a chamada) e passa a `FinanceTable`,
`FinanceCards` e à busca da lente; `counterpart(state, task, nomes)` mostra "Cliente" quando o nome não veio,
nunca o id. O cartão de Tarefa financeiro faz uma chamada por cartão visível. O diálogo da série escolhe o
cliente entre os Contatos de `useContatos({ q })` e manda o `clientes` só para a execução local: o servidor
descarta isso e confere o Contato em `plataforma.contatos`.
A IA (15-21, 3.4.9) também escolhe e mostra o CRM novo pela api. A Âncora do Chat e do ensaio de Agente lista
Negócios, Contatos e Conversas pelas rotas de lista, com a busca indo como `q` (`features/ia/ancora-do-chat.tsx`,
`agentes/ensaiar-dialog.tsx`), e o nome da Âncora vem de `useNomesDoCrm`: `null` da api é "Registro
indisponível" (`NOME_INDISPONIVEL`), nunca um nome que a api não devolveu. `createChatSession`,
`configureChatSession` e `ensaiarAgente` saem com `nomes` (o nome que a tela tem; `nomesDaEscolha`) no último
argumento e a Âncora sem o nome (`ancoraDaEscolha`): o servidor descarta o `nomes` e relê das tabelas. O escopo
Funil das Automações vem de `GET /funis` (`automacoes/funis-do-escopo.ts`: `useFunisDoEscopo`, ativos e
arquivados) e vai às derivações de escopo (`inoperanteComFunis`, que NÃO acusa "escopo eliminado" enquanto a lista
não chegou) e a `criarAutomacao` (`funis`, descartado no servidor); o Canal da Ação de mensagem vem de
`useCanais` (`CampoSpec.usaCanais`); o total de Conversas que o Agente solta ao sair vem de
`GET /conversas?atribuidoId=` (`agentes/conversas-do-agente.ts`). `features/ia/` não lê mais Negócio, Contato,
Empresa, Funil, Canal nem Conversa do CRM em `state`.
As Ferramentas (15-22, 3.4.8: Grupos, Comunidades e Flows) também leem Canal e Contato do CRM novo.
`features/ferramentas/crm-das-ferramentas.ts` reúne o que as telas dividem: `useCanaisDasFerramentas()` lê
`GET /canais` (ativos e arquivados, para a recusa dizer "arquivado" e não "não encontrado"; `pronto` só vale
depois da lista de ativos), `useSeletorDeContatos(escolhidos)` é o seletor de Contatos
(`useContatos({ comIdentificador: "whatsapp", q })`: um Contato sem WhatsApp nunca aparece; quem foi escolhido e
a busca tirou da página continua nas opções, nomeado por `POST /crm/nomes`) e `montarCrmDasFerramentas` monta o
`crm: CrmDasFerramentas` que toda operação e toda recusa de Ferramentas leva como ÚLTIMO argumento. O servidor
descarta esse `crm` e relê `plataforma.canais` e `plataforma.contatos` (15-07, 15-17): o navegador manda o que
tem só para a execução local não recusar com "Canal não encontrado". O número do WhatsApp do Contato escolhido
não vem na lista (só o telefone principal), então `contatoDaFerramenta` usa o telefone principal ou o id como
número de passagem na execução local; o servidor grava o verdadeiro. As recusas de Canal ficam em silêncio
enquanto `pronto` é falso (`recusaSePronta`). Os eventos do provedor que só a execução local conhece (importar
Grupos, simular Pedido de Entrada, simular entrada por Link de Captação) passam por `crmParaSimular`, que dá a
cada número ainda sem Contato um `ContatoACriar` com id do navegador. Nome de Participante, de solicitante de
Pedido de Entrada, de Criador do Grupo e de quem recebeu um Flow vem de `useNomesDoCrm`; `null` da api mostra o
número da própria Participação ou o título da Conversa, nunca um nome que a api não devolveu. A Conversa do
Grupo, os envios e as respostas de Flow seguem em `state.conversations` (F14-D-05); na Conversa do Grupo, quem
falou numa Mensagem recebida aparece como "Participante" (o Identificador era do Contato do modelo antigo).
`features/ferramentas/` não lê mais Contato nem Canal do store.
Os números do Início do CRM novo vêm de `dados/crm/inicio.ts` (15-18): `usePanoramaDoCrm()`,
`useLeadsAAtender(qualificacoes)` e `useEstatisticasDoCrm(janela, fuso)` leem `GET /crm/inicio/*`, que soma
no servidor (nunca listas paginadas somadas no navegador, `paginaMaxima` é 200). "Meu" é o Membro da sessão:
nenhum hook manda o id do Membro. A chave dos Leads é a das Qualificações únicas e ordenadas; a das
estatísticas leva `desde`, `ate` e `fuso`, então quem chama passa instantes estáveis (arredonde "agora").
O Início (`features/inicio/resumo-do-inicio.tsx`, 15-23) abre sem Contatos, Negócios nem Conversas do store:
Leads a atender é `useLeadsAAtender(qualificacoesDeLead(state))`, Mensagens novas é `useConversas({ naoLidas, atribuidoId })`
(sem o trecho da última Mensagem, que a lista não traz) e as estatísticas pedem DUAS janelas (atual e anterior,
`janelasDeConsultaDoCrm`) porque a api aceita 400 dias por pedido; o robô lê `usePanoramaDoCrm`. O Painel
(`paineis/[painel]`) lê Negócios, Conversas, Contatos e Funis das rotas (200 cada, só dos alvos que algum Widget usa) e
as Etapas pela ficha de cada Funil (`useEtapasDosFunis`); a lista curta vira "Parcial: primeiros 200" no Widget, e é uma
ponte até a Sessão 20 (20.3), quando o servidor soma.
`src/sem-listas-espelho.test.ts`
(D-06) proíbe qualquer arquivo da web de citar as Listas espelho (`funilDaLista`,
`iniciar-conversa`); a lista congelada chegou a zero no plano 15-40.

**Arquivados e lixeira sob demanda (Fase 18, D-18-09).** `GET /estado` deixou de trazer Espaço, Pasta, Lista e
Tarefa arquivados ou na lixeira (pelo ciclo de vida efetivo) e a Atividade deles; o que saiu vem de
`GET /estado/inativos?parte=conteineres|lista|tudo[&lista=<id>]`, que o store pede só quando uma tela precisa:
`carregarInativos(parte, lista?)` entra na MESMA fila das gravações (espera a gravação em voo responder), mescla a
fatia no `confirmado` por `aplicarDiferenca` (`fatiaComoDiferenca`: upsert por id na ordem que o servidor deu), sobe
`sequenciaDoServidor` por `Math.max`, nunca mexe em `revisaoDoServidor` e refaz as pendentes por cima. Uma fatia de
revisão menor que a do servidor é pedida de novo uma vez e, se continuar menor, descartada. `dados/inativos.ts`
`useInativos(parte, lista, ligado)` é o único jeito de uma tela pedir (devolve `{ carregando, erro }` e desregistra ao
desmontar). `observarInativos` conta quem está de olho em cada parte: a re-hidratação troca o `confirmado` por uma
carga SEM inativos e, por isso, `hidratarAgora` pede de novo as partes observadas na mesma passada da fila, antes de
`refazerPendentes` (cobre também as re-hidratações de conflito e de revisão divergente). Quem pede: a Lixeira
(`parte=tudo`, com `EsqueletoDeTela` enquanto não chega: ela só habilita restaurar e eliminar depois da fatia, senão a
cópia recusaria por falta do registro), o "Mostrar arquivados" da barra lateral (`conteineres`), o interruptor
"Mostrar arquivadas" da Lista (`lista`, desligado por padrão; a lixeira nunca aparece na Lista) e a Lista que é ela
mesma inativa (abre pelo endereço, procura nos contêineres inativos e pede a parte dela). As outras telas continuam
lendo o `DataState` da carga normal. **Compatível com a api de antes**: um 404 de `GET /estado/inativos` é `semRota`
("nada a acrescentar", a api velha ainda manda os inativos em `GET /estado`) e o transporte em memória nem tem o
método, então esta parte da web (a do Degrau 1) subiria sem a api. Para a publicação única da Fase 18 vale a ordem do
`CONTEXT.md` da raiz: a api primeiro, porque a Busca do Degrau 2 não tem ramo para a api velha. Um 400 da rota sai sem `codigo` (só `parte=lista` sem `lista`
o traz): a web não depende dele.


**O estado parcial (Fase 18, Degrau 2).** O store tem dois modos (`dados/store.ts`, cabeçalho). `inteiro` é o de sempre:
o `DataState` é o do Espaço todo (`GET /estado`), e é o das rotas públicas em memória e o da api de antes do corte. `fatiado`
é o da casca autenticada: o `DataState` tem o MESMO formato (D-DEC-06) e as operações do domínio não mudam, mas só traz a
estrutura do Espaço (`GET /estado/estrutura`: tudo menos as Tarefas, com as compartilhadas e sem Atividade de Tarefa), as
Tarefas das Listas que a Mary abriu (`GET /listas/:listId/tarefas`) e as **avulsas**, as pedidas por id (`GET /tarefas/:id`,
`POST /tarefas/por-ids`) e as compartilhadas que vieram na estrutura. Nasce fatiado quem monta o `StoreProvider` com
`estadoInicial.fatiado` (quem a monta decide pela rota que usou na carga); um transporte sem `estrutura` re-hidrata por
`GET /estado` e o store volta ao modo inteiro. O servidor continua
operando sobre o Espaço inteiro, então o risco é só a cópia local, e o contrato tem três peças:

- **H1, garantir antes do gesto.** A operação procura o operando por id em `state.tasks` e, não achando, a cópia recusa e
  nada vai à rede (`addDependency`, `createTask` com pai, a conversão de solicitação, os anexos, as Aprovações). Toda tela
  que oferece uma Tarefa por id chama `garantirTarefa(id)` / `garantirTarefas(ids)` ANTES de habilitar o gesto: o store busca
  só o que falta, pela fila, e mescla como avulsa; devolve `pronta`, `naoEncontrada` (404: a tela mostra "não encontrada") ou
  `falha`.
- **H2, o servidor é a autoridade.** O que depende de várias Tarefas (campo ou status "em uso", mover ou arquivar contêiner,
  sucessão de Membro) a cópia pode aceitar ou recusar diferente do servidor; a resposta dele é que vale, e a recusa reverte o
  que a cópia aceitou e mostra o erro (D-14), como hoje. A contagem que alimenta uma decisão vem do servidor, não de `state.tasks`.
- **H3, a diferença filtrada.** Antes de `aplicarDiferenca`, `enviar()` passa a diferença por `diferencaDasFatias`
  (`dados/fatias.ts`): Tarefa gravada só entra se a Lista dela está carregada ou se ela é avulsa; uma Tarefa que o estado tem,
  gravada com `listId` de Lista não carregada (foi movida), SAI do estado com a Atividade dela; Atividade de Tarefa só entra se
  a Tarefa está no estado; o resto entra sempre, e as remoções também. Sem isso uma Lista ficaria "meio carregada" e a tela
  contaria e filtraria errado.

`sequencia` mantém o piso de ids: toda resposta de fatia e de gravação sobe `sequenciaDoServidor` por `Math.max`, então o id que
a cópia gera para uma Tarefa nova é o do servidor quando ninguém gravou no meio, mesmo sem as Listas dos outros.

**Procurar Tarefa é no servidor (Fase 18, 18-14).** A Busca (`/buscar`) e os seletores de Tarefa (Âncora do chat, ensaio do
Agente, candidatas a Dependência) não filtram `state.tasks`: usam `useBuscaDeTarefas(termo, opcoes)` (`dados/tarefas/busca.ts`),
que chama `GET /tarefas?q=` depois de `ATRASO_DA_BUSCA_MS = 250` da última tecla (uma requisição por pausa), com o termo de
2 caracteres no mínimo (menos, nada vai; só `responsavelId`/`tipoId` bastam e o pedido sai na hora) e `data` sempre do
pedido de AGORA (a resposta de um termo antigo cai na chave dela). O servidor recorta o que o Membro vê, então a tela não
confere acesso. Escolher uma Tarefa de um seletor a garante no store (`useGarantirTarefa`) antes de habilitar o gesto
(H1), e quem grava (`addDependency`) chama `garantirTarefa(id)` de novo antes da operação. A Busca só traz o ativo; "Incluir
arquivadas" acrescenta só o arquivado em todos os grupos, e a lixeira nunca aparece nela (fica na tela Lixeira). Na `/buscar`
a pausa é do CAMPO, uma só para todos os grupos: o campo é um rascunho local que a URL nunca sobrescreve, a URL (`?q=`) é
escrita depois da pausa e lida ao abrir, recarregar e quando muda por fora, e cada grupo (Tarefas, Contatos, Empresas,
Negócios, Conversas) faz uma requisição por pausa; por isso a página chama o hook com `semPausa`. O teste é
`src/app/(shell)/buscar/digitacao.test.tsx` (relato de 23/11, item 4).

**O teto (D-18-03).** O `structuredClone` de cada `run()` cresce com o que está guardado (94 ms no Node para o Espaço inteiro
do relato, três a quatro vezes isso no navegador), por isso, além da Lista aberta, o store guarda no máximo
`LISTAS_GUARDADAS_ALEM_DA_ABERTA = 2` Listas e `TETO_DE_TAREFAS_GUARDADAS = 4.000` Tarefas fora da aberta (a menos usada sai,
com as Tarefas e a Atividade dela), e no máximo `TETO_DE_AVULSAS = 500` avulsas pedidas por id (as da estrutura não contam).
Nunca sai a aberta nem uma Lista citada por gravação na fila. O teto é aplicado ao abrir, ao fechar e ao carregar. Uma Lista
guardada `pronta` volta na hora; a `obsoleta` volta com os dados e é relida em silêncio. As constantes moram em
`dados/fatias.ts` e têm teste.

**A re-hidratação recortada (D-18-04).** Com a revisão do servidor à frente (`verificarRevisao`, a cada 5 s, ou o aviso do
tempo real), o modo fatiado relê a estrutura, a Lista aberta e as avulsas, marca as outras Listas guardadas como `obsoleta`
(relidas quando a Mary voltar a elas) e NUNCA chama `GET /estado`. O intervalo e o gatilho não mudam. Uma avulsa que o servidor
já não devolve sai do estado, e uma Lista que a estrutura já não traz sai com as Tarefas dela (menos a aberta).

**A revisão por fatia.** Toda fatia responde com a `revisao` do Espaço em que foi lida. Menor que `revisaoDoServidor` é de antes
de uma gravação própria: é pedida de novo uma vez e descartada se continuar menor. Mais nova sobe `revisaoDoServidor`, marca as
outras fatias como `obsoleta` e marca a estrutura como obsoleta (a próxima pergunta da revisão a relê mesmo com a revisão
igual). Uma diferença aplicada sem salto de revisão atualiza a revisão de toda Lista `pronta`. A fila serializa a mescla das
fatias com as gravações: a fatia espera a gravação em voo responder.

**Leitura do domínio fora das fatias.** Nenhuma tela chama leitura do domínio sobre uma Tarefa que não está nas fatias:
`effectiveLifecycleOfTask` devolve `naLixeira` para uma Tarefa ausente, e `isBlocked`, `taskLevel`, `subtaskProgress` e
`executionChainOf` dão "não bloqueada", nível 0 e cadeia curta quando a Tarefa que elas procuram está em outra Lista. A fatia
de uma Lista leva também as relacionadas (dependências, pai e raiz) justamente para essas leituras darem o mesmo resultado.

**A casca não espera o estado (D-18-01, D-18-02).** O layout da casca (`app/(shell)/layout.tsx`) aguarda só `usuarioAtual()`
(valida o token, `redirect` HTTP de verdade) e chama `carregarEstadoInicial()` SEM `await`: a `Promise` vai ao `SessaoProvider`
(`dados/sessao-provider.tsx`), que a desembrulha com `use()` dentro do `<Suspense fallback={<EsqueletoDaCasca />}>` do layout, então
o esqueleto da casca aparece antes do dado. Os desfechos `semSessao` (`redirect("/entrar")` no cliente), `semAcesso` e `indisponivel`
moram no provider. `carregarEstadoInicial` lê `GET /estado/estrutura` (`no-store`); um 404 (a api de antes do corte) cai para
`GET /estado` e o store nasce inteiro (a carga cai sozinha; só a Busca de Tarefas, `useBuscaDeTarefas`, não tem ramo para a api velha,
então na publicação a api sobe primeiro). A página da Lista (`useEstadoDaLista`) mostra
título, abas e barra da estrutura na hora e o `EsqueletoDeTela` no lugar das linhas até a fatia chegar; a Lista guardada volta sem
esqueleto. **Pré-carga pelo endereço** (`dados/pre-carga-da-lista.ts`): quem abre o CRM direto em `/estrutura/listas/<id>` tem a fatia
pedida no mesmo instante da estrutura (o `SessaoProvider` chama `preCarregarListaDoEndereco` antes do `use()`, uma vez por
carregamento) e `carregarLista` a consome em vez de pedir de novo; uma pré-carga que falhou é ignorada e a Lista é pedida outra vez.

**A largura da barra lateral é da pessoa (quick 261127-kc0, relato de 23/11).** A borda direita do painel do assunto tem uma alça
(`features/shell/alca-do-painel.tsx`, `role="separator"`): arrastar com o mouse ou o toque (pointer events) alarga e estreita a barra
entre 192 e 480 px; pelo teclado, Tab chega à alça, as setas mudam 16 px, Home vai ao mínimo, End ao máximo, e o duplo clique volta
à largura padrão. A escolha fica em `localStorage` na chave `n1:largura-do-menu` (o mesmo escopo de `n1:menu-recolhido`: este
navegador) e vale de novo ao reabrir. O token `--painel-nav-w` continua sendo a fonte da largura: `features/shell/largura-do-painel.ts`
só o sobrescreve no `style` do `<html>`, e por isso o `<aside>` da casca e o esqueleto (`EsqueletoDaCasca`) leem o mesmo valor e nunca
divergem. Quem nunca arrastou não tem nada escrito no `<html>` e vê o padrão de sempre por faixa de tela. Para o esqueleto já nascer
na largura escolhida, o layout raiz (`app/layout.tsx`) põe um `<script>` inline no `<head>` (`SCRIPT_DA_LARGURA_DO_PAINEL`) que lê a
chave, limita o número e escreve o token antes da primeira pintura; o `<html>` leva `suppressHydrationWarning` (só os atributos dele
mudam antes de o React hidratar) e a alça reaplica a escolha no `useLayoutEffect`, por causa do Strict Mode. É o padrão "Themes" do
guia `preventing-flash-before-hydration` do Next desta versão; um CSP futuro sem `'unsafe-inline'` vai pedir nonce ou hash para esse
script. A largura não é estado do React: arrastar não re-renderiza a casca (só a alça). Nas linhas da árvore (`linha-da-arvore.tsx`)
e em Compartilhadas comigo o nome completo vai no `title`, para ler o que a barra corta com reticências; a linha "salvando" não muda.
Teste: `src/features/shell/largura-do-painel.test.tsx`.

**Para tela nova** (`dados/tarefas/fatias.ts`): uma Tarefa por id → `useGarantirTarefa(id)` (várias, `useGarantirTarefas(ids)`,
um pedido por conjunto de ids); as Tarefas de uma Lista → `useEstadoDaLista(listId)` (`carregando`, `atualizando`, `pronta`
ou `erro`; abre a Lista ao montar e a larga ao desmontar); várias Listas → uma rota do servidor, nunca `state.tasks`. No
modo inteiro os três respondem `pronta` na hora, sem rede.

**A guarda dos leitores de Tarefa (18-20, T-18-59).** `dados/leitores-de-tarefas.test.ts` lê o código-fonte de `apps/web/src` e
falha, com `arquivo:linha`, para todo arquivo de produção que lê `.tasks` (comentário e spread `...tasks` não contam) ou chama uma
leitura do domínio que varre todas as Tarefas (`tarefasAbertasDoMembro`, `notificacoesDoMembro`, `recortesDeTarefas`,
`gruposDeTarefas`, `estatisticasDoMembro`, `previewSuccession`, `tarefasConversacionaisDoContato`, `pendingMentions`,
`digestoDoMembro`, `minhasTarefas`, `contagensPorLista`, `atividadeDeTarefas`, `tarefasCompartilhadasCom`, `usosDaConfiguracao`) e não
está em `LEITORES_DE_TAREFAS`. **Para registrar um leitor novo**: acrescente o caminho (relativo a `apps/web/src`) com o `escopo` que ele
de fato garante (`lista`, `lista-por-prop`, `tarefa-por-id`, `contagem`, `busca`, `digesto`, `sob-demanda`, `estrutura` ou
`modo-inteiro`) e um `motivo` verificado no código; o teste confere que o hook ou a rota do escopo está no arquivo (`tarefa-por-id`
sem `useGarantirTarefa`, `useGarantirTarefas`, `useTarefaCompleta` ou `garantirTarefa` não passa) e que a entrada não ficou morta.
Antes de registrar, tente o hook certo (a lista acima, "Para tela nova"): a entrada é para o que de fato já garante o que lê.

**A ficha da Tarefa por id (18-15, D-18-08).** `TarefaCompleta` (a página `/estrutura/tarefas/[tarefa]` e o popup `?tarefa=`)
usa `useTarefaCompleta(taskId)`: pede SEMPRE `GET /tarefas/:taskId` (Subtarefas, ancestrais, relacionadas e a Atividade
inteira), sem a Lista dela, porque a fatia da Lista leva só a Atividade "Status alterado" e `garantirTarefa` devolve `pronta`
sem rede para uma Tarefa que já está no estado. Enquanto a ficha está montada a Tarefa é "completa" no store
(`abrirTarefaCompleta`): a re-hidratação recortada a relê por id depois da Lista aberta, `mesclarFatiaDaLista` não apaga a
Atividade dela e o teto de memória não tira a Tarefa, os ancestrais nem as Subtarefas (`tarefasDaFicha`). Uma Tarefa que já
está no estado abre na hora e a linha do tempo completa chega por cima; uma ausente mostra `EsqueletoDeTela forma="registro"`
até o servidor responder, e o 404 (inexistente ou oculta, igual) cai na tela de "não encontrada" de sempre. A gaveta da Conta
e o diálogo de mover usam `useGarantirTarefa`: esqueleto (ou "Conferindo a Tarefa…") até a Tarefa chegar, sem recusa falsa.

**Quem cita uma Tarefa por id garante a Tarefa (18-16, D-18-07, D-18-08).** As Aprovações da IA pedem as Tarefas das origens
`processTask` (pendentes e decididas) num único `POST /tarefas/por-ids` com `useGarantirTarefas`: cada cartão é um esqueleto
(`aria-busy`) até a Tarefa chegar, e a que o servidor não devolve (oculta ou apagada) fica sem cartão, como antes; a Conferência
do Resumo só entra na fila depois que a conta chega e `memberSeesTaskRecord` a alcança. A Reunião (`/crm/reunioes/[reuniao]`) abre
por `useTarefaCompleta` e lê as "próximas" do Proprietário do Negócio de `GET /tarefas?responsavelId=&abertas=1&limite=50`
(`useBuscaDeTarefas`, ordenadas por vencimento na tela, sem a própria Reunião). `useResumoDaTarefa` garante a Tarefa por id antes
de pedir o resumo; o fio da Conversa garante as Tarefas ligadas por Vínculo aos Negócios do Contato antes de procurar a Reunião;
`TarefasDoContato` garante as Tarefas dos Vínculos `task → contact` e mostra esqueleto até chegarem. Os ids saem sempre de
`state.links` e `state.approvals`, que ficam na estrutura. O store muda as coleções NO LUGAR: um índice `Map` das Tarefas montado
com `useMemo` sobre `state.tasks` (ou sobre `state`) fica velho quando a Tarefa chega; monte-o a cada renderização.

**O que olha as Tarefas de todas as Listas é o digesto (18-17, D-18-01).** O selo do trilho, o sino e "Minhas Tarefas" da
barra global, a página de Notificações, o panorama do robô, o Início e Minhas Tarefas não leem `state.tasks`: usam
`dados/tarefas/digesto.ts`. `useDigestoDoMembro()` (`GET /tarefas/digesto`: abertas, vencidas, Notificações sem as Conversas,
agenda de hoje, as listas cortadas em 50 com o total exato ao lado), `useMinhasTarefas(recorte, limite, deslocamento)`
(`GET /tarefas/minhas`: uma página de um dos seis recortes e as seis contagens) e `useConcluidasDoPeriodo(periodo)`
(`GET /tarefas/estatisticas`: os instantes concluídos, que `estatisticasComConcluidas` transforma nas métricas). A chave do
SWR é uma tupla com `revisaoDoServidor` (o digesto é relido a cada revisão, e a revisão não vai na URL) e `keepPreviousData`
só vale para o MESMO pedido. Enquanto a resposta não chega o hook devolve `undefined` e a tela mostra só a forma (esqueleto), nunca
um 0: o selo fica sem número. `useNotificacoesDoMembro()` soma `digesto.notificacoes.total` com o `total` das Conversas e devolve
`totais` (o tamanho inteiro de cada lista), `digestoPronto` e a forma de sempre. As seções de Notificações dizem "Mostrando N de M."
quando cortadas; o Início monta a fila de "Suas Tarefas" com `filaDoInicio` sobre as 50 primeiras abertas (a ordem de
`gruposDeTarefas`); Minhas Tarefas pede 50 por vez (`RecordList` com `aoMostrarMais`: "Mostrar mais" acrescenta, trocar de aba volta
ao começo). Em modo `inteiro` os três hooks calculam com as mesmas funções do domínio sobre o store, sem rede. Uma tela
nova que precise de "todas as Tarefas do Membro" pede uma destas rotas, nunca soma `state.tasks`.

**As telas raras pedem quando abrem (18-18, D-18-07).** O que olhava as Tarefas de várias Listas só para CONTAR ou LISTAR
vem de `dados/tarefas/consultas-raras.ts`, no mesmo molde (chave de SWR em tupla com a revisão, `undefined` até a resposta,
modo inteiro pelo domínio sem rede): `useUsosDaConfiguracao()` (`GET /tarefas/usos`: Tags e Campos em Configurações, os
editores de Conjunto de Status, Campo e Tipo, e o Agente; o gesto que depende do número, como arquivar um Campo ou remover um
Tipo, fica desligado com "Conferindo o uso…" até ele chegar, e a coluna mostra esqueleto, nunca um 0), `useAtividadeDeTarefas`
(`GET /tarefas/atividade`: a Auditoria e a ficha do Membro, com o cursor composto `(at, id)`; a rota devolve só o array,
então a tela pede `limite + 1` e a linha a mais é o aviso de que há mais) e `useSucessaoNasTarefas` (`GET /tarefas/sucessao`:
a prévia da remoção, na ficha e na lista de Membros; o diálogo de remover só abre com ela). A Auditoria junta três fontes por
id (a estrutura em `state.activity`, as Tarefas e o CRM) e o "Mostrar mais" avança o cursor de cada fonte que ainda tem mais.
Compartilhadas comigo não tem mais cópia da regra: `compartilhadas-comigo.tsx` reexporta `tarefasCompartilhadasCom` de
`@n1/dominio/fatias-do-estado`, a mesma que monta a estrutura no servidor.

**As tabelas grandes desenham 200 linhas por grupo (18-19, D-18-12, OQ-1).** A `FinanceTable` (Contas a pagar e a receber) e a
`TabelaDeTarefas` (a Lista comum, os Solicitações, a cópia do Funil) passam as linhas de cada grupo por `LinhasDoGrupo`
(`features/estrutura/linhas-do-grupo.tsx`, sobre `useLinhasPorVez` de `linhas-por-vez.ts`): desenham `LINHAS_POR_VEZ = 200` e,
quando sobra, uma faixa "Mostrar mais (N restantes)" que soma outras 200 (trocar o grupo zera o que foi expandido). SÓ o
desenho corta: filtro, busca, contagem e subtotal do grupo, "todas do grupo" e a seleção em lote seguem sobre todas as Tarefas
filtradas (T-18-56). Foi o dono quem escolheu o teto, em 2026-11-27, sem perfil do Chrome (a publicação do Degrau 1 foi adiada);
o 18-20 mede e, se o clique em Contas a pagar ainda passar de 1 s por causa do desenho, volta como plano de lacuna. Desfazer é
subir a constante. Ctrl+F do navegador não acha a linha que ainda não foi desenhada; a busca da Lista acha. O `FinanceCards`
(a versão estreita, `sm:hidden`, que fica no DOM em qualquer largura) tem o mesmo teto: 200 cartões e um item "Mostrar mais
(N restantes)" (`<li data-faixa>`), com a chave `Lista:total` (trocar a Lista ou o filtro volta a 200).

## Quem vê o quê na tela

`GET /estado` hidrata o Espaço de Trabalho **inteiro**, sem filtro de
visibilidade — o navegador de um Convidado recebe tudo, inclusive o que a
tela não deve mostrar. Não é otimização: **toda tela que enumere uma coleção
do estado tem que perguntar antes de desenhar**, porque o dado já está no
cliente de qualquer forma.

| Superfície | Pergunta a `@n1/dominio/derive` |
|---|---|
| Página da Lista (`estrutura/listas/[lista]`) | `memberReachesContainer` — alcance do contêiner |
| Página e popup da Tarefa | `memberSeesTask` |
| "Compartilhadas comigo" (trilho, `shell/compartilhadas-comigo.tsx`) | `memberSeesTask && !memberReachesContainer` — só o que a árvore não dá |
| Busca global (`/buscar`) | Tarefas vêm de `GET /tarefas?q=` (o servidor recorta, 18-14); `memberReachesContainer` nas Listas; Contatos, Empresas, Negócios e Conversas vêm da api (`?q=`, 15-14) |
| "Minhas Tarefas" / "Todas que eu vejo" (`estrutura/tarefas`) | `memberSeesTask`, no servidor: `GET /tarefas/minhas` (18-17) |

A visibilidade da Tarefa é **derivada**, nunca lida de `state.grants` à mão
por um componente: `List.sharedWithDefinitionIds` declara, como dado na
Lista, quais Campos do tipo `person` nomeiam quem enxerga (03-05) — é assim
que a Pessoa de uma conta a pagar vê a própria conta sem que ninguém tenha
escrito uma Grant. Um componente que filtra `state.grants` diretamente
reintroduz o bug que 03-15 fechou: a regra muda no domínio e a tela para de
saber, em silêncio.

**O CRM é filtrado no servidor, não no cliente (Fase 7, D-10/D-14).** As
telas de `app/(shell)/crm/{contatos,empresas,funis,negocios}` nunca
enumeram uma coleção do `DataState`: cada lista e cada ficha vem de uma
chamada à api, que já aplicou o Espaço de Trabalho (o `workspace_id` da
sessão, resolvido do JWT — um registro de outro Espaço é 404) e a
permissão do Papel (403). `usePodeNoCrm` só decide o que **mostrar** —
botões desabilitados com o motivo, nunca escondidos de quem lê; a recusa
de verdade é a do backend. O escopo "próprios" (vendedor vê só os seus
Negócios) e a visibilidade de Funil privado ficaram para uma fase futura:
`privado` é gravado e exibido, mas nenhuma regra o consulta.

**O modelo antigo do CRM saiu da tela (Fase 15, D-15; antes, "limitação aceita").** Nenhuma tela lê Contato,
Empresa, Negócio, Funil ou Canal do `DataState`: as oito coleções saíram dele no 15-43 e a Caixa de Entrada, o fio,
as fichas, o Início, o Painel, as Ferramentas, a IA e Contas a receber falam com a api por `src/dados/crm/`. O que
resta do modelo antigo é só a Conversa de Grupo e o Flow (F14-D-05, até as Sessões 6 e 7; ver o fim desta seção).
"Meus negócios" é o filtro `?meus=1` de `/crm/negocios`, não uma Pasta nem uma rota. A Busca global (`/buscar`), a
Lixeira (`/configuracoes/lixeira`) e as Notificações (inclusive o selo da barra e do trilho) saíram primeiro, no plano
15-14 (UCR-07): Contatos, Empresas, Negócios e Conversas vêm das rotas REST
(`useContatos`/`useEmpresas`/`useNegocios`/`useConversas`, com `?q=` na Busca e
`estado=na_lixeira` na Lixeira; restaurar é `POST /<recurso>/:id/restaurar`), e o
hook `features/shell/use-notificacoes.ts` (`useNotificacoesDoMembro`) soma o
`total` de `GET /conversas?atribuidoId=<Membro>&situacao=aberta|pendente` ao que
`notificacoesDoMembro` deriva do store. A Busca de Conversa é pelo título (a rota
não olha o texto das Mensagens). As fichas de Contato
(`/crm/contatos/[contato]`), Empresa (`/crm/empresas/[empresa]`) e Negócio
(`/crm/negocios/[negocio]`) **não têm mais recuo** (Fase 15, plano 15-13,
UCR-06): um 404 da api mostra "Contato/Empresa/Negócio não encontrado(a)." mesmo
quando o id existe no `DataState`, e não há ponte de id antigo para id novo. Com
a migração, que preserva os ids, o mesmo endereço passa a abrir a ficha nova.
`features/crm/legado/` deixou de existir, e `deal-screen.tsx` saiu no plano 15-40.

**A página da Lista não tem mais o espelho de Negócios (Fase 15, plano 15-40,
UCR-06, F14-D-06).** `deal-card.tsx`, `iniciar-conversa-dialog.tsx` e
`deal-screen.tsx` foram apagados, e `quadro-negocios.tsx` virou
`features/estrutura/quadro-conversacional.tsx`: o quadro da Lista conversacional
(cartão conversacional ou de Tarefa), sem o card de Negócio nem o subtotal em dinheiro.
`estrutura/listas/[lista]/page.tsx` não tem a lente `espelhoComercial`, `dealOfTask`
nem a barra «Iniciar conversa». Os Canais de atendimento da Lista conversacional
(o selo "Atende por…" de `DetalhesDaLista` e o aviso de Lista sem Canal, que recusa
criar Tarefa) vêm de `useCanais` (`GET /canais`, só os ativos) com
`canaisDaListaNasTabelas`/`listaSemCanaisNasTabelas`; enquanto a api não responde a
página não afirma "sem canais" (o servidor é quem barra).

**O fio da ficha da Tarefa fica preso à Conversa dela (Sessão 5, 5.2.1).** A ficha passa ao `ConversationThread`
`conversaFixaId` (o Vínculo "conversa da Tarefa"), `canaisDaListaIds` e `aoTrocarCanalDaTarefa`. Com elas o fio segue só aquela
Conversa e a fileira mostra só a aba do Canal dela; o "Responder por" oferece só os Canais da Lista (a regra D-15 de alcance
e conexão continua valendo, `SeletorDeCanalDeResposta` ganhou `apenas`); e escolher outro Canal não troca de aba: chama o
callback, que abre o mesmo diálogo "Trocar o Canal da Tarefa" do seletor "Canal" da ficha, que pede a primeira Mensagem se o
par não tem Conversa e troca o Vínculo. Sem `conversaFixaId` (Caixa de Entrada, ficha do Contato) nada muda; se a api não
achar a Conversa, o fio cai no comportamento comum. Os Canais que outra Lista conversacional já atende aparecem desligados,
com o motivo, onde a Lista marca os seus (`motivoDeCanalEmOutraLista`, 5.1.2).

**"Meus negócios" é um filtro, não uma rota (Fase 15, plano 15-26, UCR-06,
F14-D-06).** `/crm/meus-negocios` e `/crm/meus-negocios/[lista]` foram apagadas
(o endereço cai no 404 do app) e o painel do CRM deixou de desenhar a árvore da
Pasta "Meus negócios" — para todos os Espaços (D-15-14). O lugar dos "meus" é o
botão **Meus** do quadro de `/crm/negocios` (a página que desenha o
`QuadroDoFunil`; `/crm/funis/[funil]` é a ficha do Funil e não tem quadro): liga
`?meus=1` na URL, a lista sai pedida com `proprietarioId` = Membro da sessão
(`GET /negocios?proprietarioId=`, que só restringe — Papel e Espaço seguem
valendo na api) e a página soma os totais do cabeçalho com a MESMA chave de SWR
do quadro. Ligar e desligar mexe só na URL e volta à mesma chave. O atalho
"Meus negócios" do menu do CRM é `/crm/negocios?meus=1`
(`Tela.comParametro`/`semParametro` fazem só um dos dois acender). No plano
15-41 (D-15-14) a Pasta deixou de ser especial também na árvore da *Estrutura*:
o menu "⋯" (Subir, Descer, Mover para…), o gesto de arrastar, a página da Pasta
e a da Lista a tratam como qualquer Pasta, e o domínio já não recusa mover nem
receber Pastas nela. Espaços de teste com Tarefas espelho ainda a têm, e ali ela
é uma Pasta comum. No 15-43 saiu o último caso especial: a Lista dessa Pasta já não
esconde as Tarefas com proveniência de Negócio (o filtro `pastaDeNegocios` da página
da Lista, WINDOWS #69), e a constante do id da Pasta deixou de existir no domínio.

**A terceira fronteira (Fase 8): o Canal relacional também fala REST.** Na Fase 8 o
chat — Caixa de Entrada, fio da Conversa, Listas — seguia no store (D-11) e só
a conexão e a ficha do Canal falavam REST; a Caixa, as Listas e o fio saíram dele na
Fase 15 (parágrafos abaixo). `src/dados/crm/canais.ts` é o cliente
HTTP de Canais (mesmo `chamarCrm` da Fase 7: `/canais`, simular conexão,
desconectar, arquivar, configurar). O Canal novo nasce `desconectada` pela
página `conectar/page.tsx` (os quatro cartões de provedor) e
`conectar/[provedor]/page.tsx`, um Server Component que só valida o slug do
provedor e entrega a `features/crm/conectar-provedor.tsx` (orientação passo a
passo, espaço reservado do QR/token e o formulário real). A ficha do Canal
grava por REST quando o Canal é relacional (vem de `GET /estado` com
`relational: true`) e pela operação antiga quando é do seed (demo); o botão
"Simular conexão" só aparece para quem administra, só em Canal que nunca foi ligado a um provedor real e só se o servidor
a permite (`podeSimularConexao`, com `ligadoAoProvedor` e `simulacaoPermitida` vindos de `GET /canais/:id`; CR-01 e 4.3.4);
no Canal ligado a ficha mostra a frase de como reconectar. No WhatsApp não oficial desconectado ou com erro a ficha
oferece "Conectar" ("Reconectar" em `com_erro`, `podeConectarPorQrCode`), que abre o `painel-do-qrcode.tsx`: pede o QR com
`conectarCanal`, o renova a cada ~25 s, relê o Canal a cada ~3 s e fecha em "Conectado"; criar o Canal leva à ficha com
`?conectar=1` e o painel abre sozinho. O QR tem fundo claro próprio (`--papel-do-qrcode`): a câmera não lê QR claro sobre
fundo escuro. Três peças visuais novas
em `features/crm/`: `selo-do-provedor.tsx` (oficial/não oficial/cadastrado/
demo/conexão simulada), `seletor-de-canal.tsx` ("Responder por", que troca a
aba sem mover uma Conversa existente de Canal) e `separador-de-canal.tsx` (o
"via …"). `ConversationThread` tem uma aba por Canal ativo, não por tipo, e a
lista da Caixa de Entrada mostra ícone e nome do Canal em cada item, com o
filtro `?canal=` pelo rótulo "nome · provedor". Nenhum componente do chat ou
das páginas de Canal renderiza HTML cru.

**A lista da Caixa pelo CRM novo (Fase 15, 15-11).** `InboxColumns` não lê mais
Contato nem Canal do `DataState`: a lista vem de `useConversas`
(`GET /conversas`, `plataforma.conversas`) e o Canal de `useCanais`. O escopo
Minhas é `atribuidoId` do Membro; a aba Não lidos é `naoLidas=true` e
Marcados `comEstrela=true`; estado, Canal e Fila viram `situacao`, `canalId` e
`filaId`. Sem Atribuído, Sem Fila e Adiadas a api ainda não filtra: a tela pede
a página inteira (200) e recorta (o total desses recortes é o da página). Os
contadores são o `total` da api. A estrela é `marcarConversa`
(`PUT /conversas/:id/marcacao`), uma gravação por vez por Conversa, e a recusa
desfaz o que a tela mostrava. A janela de resposta sai de
`capacidadesDoCanal` e de `ConversaNaLista.ultimaRecebidaEm`. A Conversa de
Grupo segue em `state.conversations` (F14-D-05): entra na lista e na contagem
do topo, e a estrela dela ainda é a operação antiga.

## Documento (Fase 19)

O Documento (`Doc`; "Documento" na tela) é uma folha de texto num Espaço ou numa Pasta. A regra está em `@n1/dominio`
(`operations/docs.ts`, `link-seguro.ts`); aqui mora só a tela e o que ela faz com o texto.

- **O corpo fica fora do store.** A estrutura e `GET /estado` não o levam (`corposDeDoc` chega sempre vazio), e o texto vem de
  `GET /docs/:docId/corpo` por `useCorpoDoDoc` (`dados/docs.ts`). `semCorposDeDoc` (`dados/fatias.ts`) tira o registro do
  corpo de toda diferença que o store aplica, e `COLECOES_QUE_NAO_PENDEM` (`dados/store.ts`) o deixa de fora das gravações
  pendentes: o texto nunca entra no estado confirmado nem no otimista.
- **A chave do SWR do corpo é `[caminho, docId]`, SEM a revisão.** Se a revisão do servidor entrasse na chave, a gravação de
  QUALQUER pessoa (cada salvamento sobe a revisão do Espaço) relia o corpo por baixo de quem digita e apagava o rascunho. A
  leitura não relê por foco nem reconexão e nunca entrega o dado de uma visita anterior: abrir sempre confirma na rede, e
  `corpo` só aparece com a resposta fresca, porque a versão-base (`updatedAt`) tem de ser a do texto mostrado. O editor é
  montado com `key` pelo Doc.
- **Autosave de uma gravação por vez.** `useAutosaveDoDoc` grava 2 s depois da última tecla (`ESPERA_DO_AUTOSAVE_MS`), ao sair
  do campo e ao sair da página (`beforeunload`), por `updateDoc` com `baseUpdatedAt`. A situação é `salvo`, `alterado`,
  `salvando`, `conflito` ou `erro`, e a tela diz "Salvando…" e "Salvo". Depois de uma recusa a gravação não sai sozinha:
  o conflito dura até recarregar (a tela oferece "Copiar meu texto" e "Recarregar") e o erro, até a próxima tecla.
- **Onde fica.** A página é `app/(shell)/estrutura/documentos/[documento]/page.tsx`, que monta `features/documento/pagina-do-documento.tsx`
  (título editável, selo de arquivado, "Documento não encontrado." idêntico para oculto e inexistente); o editor é
  `editor-do-documento.tsx` (modos "Ler" e "Escrever"), a barra é `barra-do-editor.tsx` com as inserções em `formatar.ts`, e a
  leitura é `markdown.ts` e `leitura-do-markdown.tsx`, que estendem o `Rico` da timeline sem HTML bruto (todo link passa por
  `linkSeguro`). Os diálogos de criar, renomear, mover e arquivar são `features/estrutura/documento-dialogs.tsx`, a linha da
  árvore e da seção "Documentos" das páginas de Espaço e Pasta é `linha-de-documento.tsx`, e o Documento na Lixeira é a
  seção de `app/(shell)/configuracoes/lixeira/page.tsx`. A página do Documento abre os inativos por `GET /estado/inativos`
  e prende o pedido, para o Documento arquivado não sumir na próxima re-hidratação.
- **Quem vê o quê.** A árvore esconde o Documento arquivado salvo com "Mostrar arquivados" (que o mostra com o selo) e o da
  lixeira sempre; o arquivado só oferece Restaurar e Enviar à Lixeira. O servidor já recortou o que a pessoa não alcança: a
  tela não decide acesso.

## Monitoramento de erros (Fase 9)

`@sentry/nextjs` (versão exata, a mesma do `@sentry/node` da api) registra o
erro de render e de servidor, e só ele. `src/instrumentation.ts` inicia o SDK
no servidor do Next (`register()`, só no ramo `nodejs`, só com `SENTRY_DSN`) e
entrega `onRequestError`; `src/instrumentation-client.ts` faz o mesmo no
navegador (só com `NEXT_PUBLIC_SENTRY_DSN`); `src/app/global-error.tsx` é a
fronteira de erro do root layout e captura o erro uma vez. Sem DSN o SDK nem
inicia e a web roda como sempre rodou.

Tudo que o Sentry recebe passa por `features/observabilidade/limpar-evento.ts`:
nada de corpo, cabeçalho (nem `Referer`), cookie, query nem e-mail do usuário, e
o segredo de `/f/<segredo>` e `/p/<segredo>` vira `***` com
`mascararSegredoDeUrl` do domínio (a mesma regra do log e do Sentry da api,
que não se importam). Sem tracing, sem Session Replay. O `next.config.ts` usa
`withSentryConfig` de `@sentry/nextjs/config` com `telemetry: false` e
`sourcemaps: { disable: true }`: o build não usa rede nem token; ligar source
maps é outro passo, com `SENTRY_AUTH_TOKEN` na Vercel.

## Regras de estilo

Cor só sai de `src/estilos/tokens.css`. `npm run verificar:tokens` falha se
alguém escrever um hex direto no componente, com poucas exceções já registradas
no próprio script.

**Configurações da Caixa, Fila, Canal e o popup das Listas pelo CRM novo (Fase 15,
15-12).** A ficha do Canal (`configuracoes/canais/[canal]`) lê `GET /canais/:id`
por `useCanal` e salva por `PATCH /canais/:id` (`editarCanal`); um id que a api
não conhece (404) é "Canal não encontrado.", e o Canal do seed (demo) já não tem
ficha nem a operação antiga `configurarCanal`. A seção "Mensagens de modelo" da
ficha fica sempre vazia: a tabela `plataforma.canais` não guarda modelos
(só o seed os tinha). O número de Conversas do Canal é o `total` de
`GET /conversas?canalId=`. A página da Fila lista as Conversas por
`useConversas({ filaId })` e mostra o `total`, nunca o tamanho da página; a carga
de cada Membro elegível é `useConversas({ filaId, atribuidoId, situacao: "aberta",
limite: 1 })`; os Canais da Fila são os de `useCanais` com `filaPadraoId` igual.
As Configurações da Caixa listam Canais ativos e arquivados de `GET /canais` e
contam as Conversas de cada Fila pelo `total`. A Caixa e a Fila (elegíveis,
distribuição, horário) seguem no store: são configuração do Espaço. O popup
"Adicionar Canal" das Listas conversacionais (`features/crm/adicionar-canal-dialog.tsx`)
não cria Canal (D-15-12): lista os Canais ativos de `useCanais` que a Lista ainda
não usa, devolve o id escolhido em `onEscolher` e tem o link "Conectar um Canal
novo" para a página de conectar, o único caminho que cria Canal (nasce
`desconectada`); a seção de Canais de atendimento (`canais-de-atendimento.tsx`)
também lê `useCanais`.

**Configurações do Espaço sem o CRM antigo (Fase 15, 15-16).** O Funil padrão de
`/configuracoes` é o de `useFunis({ estado: "ativo" })` com `padrao = true`
(D-15-13: `Workspace` não tem mais `defaultFunnelId`, e um Espaço novo nasce sem
Funil); sem Funil a linha vira o link "Crie seu primeiro Funil" para `/crm/funis`,
e enquanto a lista não chega mostra "—". O limite de Contatos é o `total` de
`useContatos({ limite: 1 })`. Campos, Tags e Catálogos contam só o uso em Tarefas
(que vive no estado); onde contavam Contato, Empresa, Negócio e Conversa, mostram
"O uso no CRM não aparece aqui." em vez de um zero falso. O diálogo de acesso da
Governança (`resolveResource`) já não reconhece Funil como Recurso: o Funil novo
se governa por `privado` e pelo Papel no servidor.

**O fio da Conversa pelo CRM novo (Fase 15, 15-20).** `ConversationThread` recebe ids —
`conversaId?`, `contatoId`, `canalPreferidoId?`, `tarefaId?` (declarado e não lido: a Nota é do Contato e o
"Criar Tarefa" nasce da Lista escolhida), mais `canalSelecionado`/`onCanalChange` (a aba controlada pela ficha) e
`onConversaAberta?` — e lê tudo pela api: `useContato` (nome e Identificadores), `useCanais`
(as abas), `useConversas({ contatoId })` (as Conversas do Contato, com `ultimaRecebidaEm`),
`useConversa` (a Conversa que a tela pediu, mesmo fora da lista) e `useMensagens` (as 200 últimas
do fio). Nada do fio lê Conversa, Contato nem Canal do `DataState`; o estado guarda só Listas,
Tarefas, Membros e Agentes ("Criar Tarefa" e a aba Meet). As abas e o Canal padrão de resposta
são `crm/canais-de-resposta` do domínio; a aba que abre é, em ordem, a de `canalSelecionado`, a que a
pessoa clicou, a Conversa pedida, `canalPreferidoId` e o Canal da última recebida. Responder é
`enviarMensagem` (`POST /mensagens`, uma linha em `plataforma.mensagens`); sem Conversa no Canal da
aba o campo vira "Primeira Mensagem" e Enviar é `abrirConversa` (`POST /conversas`, a Conversa nasce
COM a Mensagem, F14-D-07), com `onConversaAberta(id)` para a tela trocar a URL. O envio liga um `ref`
e desliga o botão em voo (duas vezes Enviar mandam uma só); a recusa da api (janela fechada,
consentimento, Canal arquivado) aparece no fio com a frase dela e o texto fica no campo. O modelo
novo não tem Rascunho de IA (D-15-11) nem Mensagem de modelo (`plataforma.canais` não guarda modelos):
fora da janela de 24 h do WhatsApp oficial o envio fica desligado dizendo por quê. A aba Meet acha as
Reuniões pelos Vínculos com os Negócios de `useNegocios({ contatoId })`. `seletor-de-canal`,
`separador-de-canal` e `selo-do-provedor` tipam com `Canal` de `@n1/dominio/crm/canais`.

**Nota e consentimento do fio, e a ficha da Tarefa por Vínculos (Fase 15, 15-25).** A aba "Nota
interna" do fio grava por `adicionarNotaAoContato` (`POST /contatos/:id/notas`, uma linha em
`contato_notas`, autor da sessão): `validarNovaNota` e `recusaDeNotaNoContato` do domínio conferem
ANTES de ir à api, um `ref` e o botão desligado em voo seguram o duplo clique, e a recusa da api aparece
no fio com o texto no campo. O aviso de consentimento de marketing é a conta do CRM novo:
`consentimentoVigente` sobre `useConsentimentosDoContato`, para a finalidade "Marketing" do Catálogo e o
tipo do Canal da aba; vigente que não seja `concedido` (ou nenhum registro) mostra o aviso, que NÃO
bloqueia o envio (texto livre dentro da janela não é marketing) e não aparece enquanto a leitura não
chegou. A ficha da Tarefa conversacional (`tarefa-completa.tsx`) não lê mais Contato, Conversa nem Canal
do `DataState`: o Contato do fio é o do resumo (`useResumoDaTarefa`, o sobrevivente se foi mesclado) ou,
até o resumo chegar, o do Vínculo (`vinculosDoCrmDaTarefa`); `resumo.contato === null` volta ao layout
de sempre com o aviso "sem Contato"; o Canal do fio é o do resumo, e sem Vínculo de Conversa o fio
aparece pronto para abrir uma com a primeira Mensagem. Os nomes da lista de Vínculos (Negócio, Contato,
Conversa) vêm de `useNomesDoCrm` (`POST /crm/nomes`): `null` é "Registro indisponível", sem atalho.

**A página da Conversa pelo CRM novo (Fase 15, 15-24).** `crm/caixa-de-entrada/[conversa]/page.tsx`
lê `useConversa(id)` e cada gesto do cabeçalho é uma rota de `/conversas/:id/*`: atribuir
(`atribuirConversa`), resolver, reabrir, mover e enviar à lixeira (`conversaParaLixeira`). Nada passa
por `POST /operacoes` nem pelo store, então `plataforma.registros` não muda. Um gesto por vez (um `ref`
segura o segundo clique) e a recusa da api (resolver o que outra aba já resolveu) vira o aviso da página
e uma releitura de `/conversas`, para o menu voltar a dizer o estado real. O cabeçalho lê a Empresa de
`empresaDoContato` (o vínculo vigente `admin` mais antigo, a regra do resumo da Tarefa do 15-05) e o
Negócio aberto de `useNegocios({ contatoId, situacao: "aberto" })`; a temperatura saiu (D-15-06). A
coluna do Contato é `coluna-do-contato.tsx` (`useContato`, qualificação do Catálogo por
`PATCH /contatos/:id`, ações por Canal pelo fio); o `contact-card.tsx` antigo saiu na 15-32. `TarefasDoContato` recebe o `contatoId` do Contato novo. Mover Conversa
(`move-conversation-dialog.tsx`) busca o destino em `GET /contatos?q=` e chama `moverConversa`; a
Conversa que colide no destino volta no 409 (`CONVERSA_JA_ABERTA`) e a saída é "resolver no mesmo ato".
**Grupo (F14-D-05):** um id que a api não conhece (404) e que o store conhece como Conversa de grupo
abre `conversa-de-grupo-na-caixa.tsx`, a única parte da Caixa que ainda usa as operações antigas de
Conversa (resolver, reabrir, atribuir, lixeira) — sai com as Sessões 6 e 7; qualquer outro 404 é
"Conversa não encontrada.", sem ponte de id.

**15-32 (UCR-12): as operações do CRM antigo saíram de `OPERACOES`.** A web não importa mais nenhuma
operação de Contato, Empresa, Negócio, Canal nem iniciar conversa (`contact-card.tsx` foi apagado, sem
chamador desde o 15-40), e `capacidadesDoCanal`/`CHANNEL_CAPABILITIES` vêm de
`@n1/dominio/crm/capacidades`, não do barril de operações. O que a web ainda chama pelo store do modelo
antigo são as cinco operações da Conversa de GRUPO (`resolveConversation`, `reopenConversation`,
`assignConversation`, `trashConversation`, `toggleConversationStar`, em `conversa-de-grupo-na-caixa.tsx`
e na estrela de `inbox-columns.tsx`): Grupo e Flow ficam no modelo antigo até as Sessões 6 e 7 (F14-D-05),
e estas cinco seguem registradas em `OPERACOES`.

**Entrega e mídia no fio (Fase 16, 16-11, 3.7.3 e 3.9.5).** O fio da 15-20 ganhou três peças, todas em
`features/crm/`:

- `estado-da-entrega.tsx` (`EstadoDaEntrega`) troca o `· enviada` cru por Enviando…, Enviada, Entregue e Lida; a
  Mensagem `falhou` mostra "Não enviada", o `motivoFalha` e **"Tentar de novo"**, que é `reenviarMensagem`
  (`POST /mensagens/:id/reenviar`, em `dados/crm/mensagens.ts`). O botão fica desligado em "Enviando…" enquanto
  espera, não volta a "Não enviada" antes de a leitura nova chegar, e mostra a frase da api ao lado se ela recusar
  (`NAO_FALHOU`, `CONVERSA_NA_LIXEIRA`, `CANAL_ARQUIVADO`). Recebe a Mensagem inteira (só usa `id`, `direcao`,
  `statusEntrega` e `motivoFalha`): quando o tempo real troca o `statusEntrega` no cache, o rótulo acompanha sozinho.
- `anexo-da-mensagem.tsx` (`AnexoDaMensagemNoFio`) desenha cada anexo abaixo do texto: `<audio controls>`,
  `<video controls>`, `<img alt=nome>` e, para documento e `video/3gpp`, o link "Baixar nome". O endereço vem de
  `useUrlDoAnexo(mensagemId, indice, baixado)` (`GET /mensagens/:id/anexos/:indice`, uma URL assinada nova a cada
  abertura); o erro do player pede a URL de novo uma vez. Anexo `baixado: false` vira "Arquivo indisponível: o
  provedor não entregou este arquivo." sem chamar a rota, nunca some. A chave SWR do anexo começa por `/mensagens`,
  então todo `invalidarCrm("/mensagens")` (envio, tempo real) revalida as URLs dos anexos visíveis, uma chamada por
  anexo.
- O compositor anexa arquivo de verdade: uma barra por categoria que o Canal aceita (Imagem, Áudio, Vídeo,
  Documento), com o `accept` dos tipos de `tiposAceitosParaOCanal` (`@n1/dominio/crm/midia`), tipo e teto (16 MiB áudio
  e vídeo, 25 MiB o resto) conferidos ANTES de subir; depois ticket (`pedirTicketDeAnexo`), `enviarBytesAoBucket`
  (`dados/envio-ao-bucket.ts`) e `POST /mensagens` com `anexos` e `conteudo` vazio. Falha no bucket ou no ticket mantém
  o arquivo escolhido. **Não há microfone nem "Visualização única"** (D-16-10: enviar áudio é anexar um arquivo; gravar
  pelo navegador seria uma decisão nova), e saíram a localização, a figurinha e o Flow do compositor.

**O tempo real na tela (Fase 16, 16-08, 3.8.4, D-16-01 e D-16-02).** `src/dados/tempo-real.ts` abre `GET /eventos`
da api e revalida as chaves SWR certas a cada evento, para a Mensagem que chega pelo webhook aparecer sem recarregar.

- **`fetch` com `Authorization: Bearer`, não `EventSource`**: a API nativa de fluxo de eventos do navegador não manda
  cabeçalho, e a api só aceita o JWT do Supabase assim. O corpo é lido em fluxo (`getReader` + `TextDecoder`) por
  `lerQuadrosSse` (junta o resto e o pedaço, quebra em linha em branco, lê só as linhas `data:`, ignora comentário
  `: aberto`/`: batida`, JSON inválido e campo a mais). O token é pedido a cada tentativa (401 pega o renovado; sem
  sessão não chama `fetch`) e nunca vai para a URL nem para log.
- **Chaves por tipo de evento** (`chavesDoEvento`/`chavesDosEventos`, unidas sem repetir): o evento só revalida listas
  e o fio (as chaves de `/mensagens`, `/conversas` e o resumo das Tarefas conversacionais); `canal.mudou` (Sessão 4: o
  WhatsApp desconectou, caiu ou voltou) revalida `/canais`, a lista e a ficha; sem toast, som nem título
  da aba piscando (D-16-02). O fio da Conversa mostra a faixa "WhatsApp desconectado" (com o link "Reconectar" para a
  ficha do Canal) e bloqueia o envio quando o Canal da aba está `desconectada` ou `com_erro`. Os eventos de 300 ms são agrupados (`JANELA_DE_AGRUPAMENTO_MS`).
- **A Tarefa que a mensagem cria (Sessão 5, 5.1.6).** Um lote com `mensagem.nova` ou `conversa.mudou` também pede
  `verificarRevisao()` do store (`eventoPedeRevisao`, pelo `aoPrecisarDaRevisao` do `AcompanhanteDoTempoReal`), porque a
  Tarefa que o servidor cria ou reabre mora em `registros` e nenhuma chave SWR a traz; `mensagem.status` e `canal.mudou`
  não pedem. O `conversa.mudou` é o que a api manda DEPOIS de criar a Tarefa. Se o pedido chega com a pergunta de revisão
  em voo, o store a repete uma vez ao terminar (`repetirVerificacao`), em vez de perdê-lo.
- **Releitura completa a cada conexão aberta e a cada 5 s enquanto cai** (`INTERVALO_SEM_TEMPO_REAL_MS`): o fluxo não
  entrega o que passou no intervalo e não existe evento "ressincronizar", então a tela relê as chaves de base
  (`CHAVES_DE_BASE`) ao (re)conectar. A reconexão espera `min(1 s × 2^n, 30 s)`; um 503 `TEMPO_REAL_INDISPONIVEL` cai
  na releitura. A api fecha o fluxo em 45 min e a aba reconecta sozinha.
- **O fluxo mudo e a espera que só zera com conexão estável (WR-08, 16-19).** Cada tentativa tem o seu
  `AbortController` e o seu relógio de silêncio: sem **nenhum** byte (o `: batida` de 25 s conta) por
  `SILENCIO_MAXIMO_DO_FLUXO_MS` (60 s, de `@n1/dominio/crm/eventos`, o mesmo contrato da batida do servidor), a aba
  aborta a tentativa e cancela o leitor, e o laço de leitura cai pelo caminho de sempre (`aoCair`, releitura de 5 s,
  nova tentativa): é o notebook que dormiu, a troca de rede ou o NAT que derrubou sem avisar. O mesmo relógio cobre o
  `fetch` que nunca responde. A espera de reconexão só volta a 1 s depois de uma conexão que ficou aberta
  `CONEXAO_ESTAVEL_MS` (30 s); um servidor que abre e fecha na hora gera esperas de 1 s, 2 s, 4 s…, não uma
  reconexão por segundo. Nada disso mexe na tela: sem toast, som nem título (D-16-02), e o token segue só no cabeçalho.
- **`invalidarCrmComArrays(prefixo)`** (`dados/crm/cliente-crm.ts`) alcança também a chave em array do resumo das
  Tarefas; `invalidarCrm` ficou como era e continua sem casar array.
- **`AcompanhanteDoTempoReal`**, montado no `StoreProvider` ao lado do `AcompanhanteDaRevisao`: **soma** à releitura
  por revisão do Espaço e não a substitui (os gestos que a api não avisa, como mesclar, sucessão, marcação, troca de
  Canal e "Simular conexão", só aparecem na outra aba por essa releitura). O padrão de `ativo` é desligado sob o
  Vitest (`NODE_ENV === "test"`): dezenas de testes de tela montam o `StoreProvider` com um `fetch` falso que conta
  pedidos, e um `GET /eventos` a mais quebraria a contagem sem o tempo real ter nada a ver com o que provam.
- **Ainda sem prova ao vivo:** medir as duas abas abaixo de 2 s, derrubar e religar a api, e o `X-Accel-Buffering` atrás
  do nginx são do dono (16-16); o áudio ogg/opus no Safari (pressuposto A5) idem.


**O WhatsApp oficial na tela (Sessão 7).** Dois componentes novos em `features/crm/` e uma camada de dados:

- `painel-do-token.tsx` (7.2.5): na ficha do Canal `whatsapp-cloud`, "Conectar" ("Reconectar" em `com_erro`) abre o painel que pede o ID do
  número, o ID da conta do WhatsApp Business e o token (`conectarWhatsAppOficial`, `POST /canais/:id/whatsapp-oficial/conectar`),
  no lugar do QR code. O token é o único segredo da tela: campo de senha sem `name` (o navegador não oferece guardá-lo), vive só no
  estado do componente, é apagado no sucesso e ao fechar, nunca vai a store, chave de SWR, URL nem mensagem de erro (`semOToken`).
  Depois de conectado, a ficha mostra o número e os dois IDs (`useNumeroDoWhatsAppOficial`), nunca o token.
- `seletor-de-modelo.tsx` (7.3.5): a escolha de uma Mensagem de modelo aprovada, no lugar do texto livre, nos três lugares em que
  o WhatsApp oficial exige modelo (o compositor da Caixa de Entrada fora das 24 h ou antes da primeira mensagem do Contato, "Nova
  Tarefa" e "Trocar o Canal da Tarefa"). Lista só os modelos ENVIÁVEIS do Canal (`useModelosEnviaveis`, de `dados/crm/modelos.ts`),
  mostra a prévia do texto que o Contato recebe, um campo por variável com `{{1}}` já com o primeiro nome do Contato, e valida com
  as mesmas regras do servidor (`validarVariaveis`, `textoDoModelo` do domínio). O texto do modelo entra como texto do React, nunca
  como HTML. A recusa 409 `JANELA_EXPIRADA` traz `modelos` (`ErroDeApi.modelos`); sem modelo enviável, a tela diz para sincronizar
  ou aprovar um na Meta.
- A seção "Mensagens de modelo" da ficha lista todos os modelos do Canal (estado, o motivo da rejeição da Meta e o motivo de um
  aprovado ainda não ser enviável) e o botão "Sincronizar com a Meta" (só para quem pode conectar o Canal, só no oficial conectado
  de verdade). Nenhuma tela foi aberta num navegador, e nada disto falou com a Meta real.
