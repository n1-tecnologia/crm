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
| Busca global (`/buscar`) | `memberSeesTask` nas Tarefas, `memberReachesContainer` nas Listas; Contatos, Empresas, Negócios e Conversas vêm da api (`?q=`, 15-14) |
| "Minhas Tarefas" / "Todas que eu vejo" (`estrutura/tarefas`) | `memberSeesTask` |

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

**Menus e popups na camada do topo (WP1).** `ActionMenu`, `Select`, `MultiSelect` e `StatusPicker` abrem o
flutuante com `popover="manual"` e `showPopover()` (`design/posicao-flutuante.ts`, `useFlutuanteAncorado`). O nó
continua DENTRO do componente, logo depois do gatilho, e nunca vai para um portal: foco, Tab, `useDismiss`, o Esc em
camadas, a `LinhaDeProp`, o `within(linha)` dos testes, o `aria-modal` do hospedeiro e o vídeo do Financeiro dependem
da árvore. A caixa é desenhada acima de todo `overflow`, `transform`, `filter` e `z-index` de ancestral.

A posição é `calcularPosicao` (pura, testada em node):

- fica no lado pedido se couber; vira para o outro se lá couber; senão fica no maior, com `max-height`, escrito só
  quando aperta, para não soltar o `max-h-*` de quem chama;
- com menos de `--flutuante-altura-min` dos dois lados, cobre o gatilho;
- na horizontal, apoia na borda pedida, vira para a outra e limita a `--flutuante-margem` da área visível
  (`visualViewport`).

O gancho segue o gatilho na rolagem (captura), no redimensionamento, no `ResizeObserver`, no `MutationObserver` do
`body` e no fim de animação ou transição de um ancestral, tudo num `requestAnimationFrame`. Fecha quando o gatilho sai
da vista (`IntersectionObserver`) ou quando o foco vai para fora. Onde não há `showPopover` (jsdom, iOS 16) é o desenho
de antes (`absolute`), sem ouvinte: a suíte roda esse caminho, e a camada do topo é provada por
`flutuante-ancorado.test.tsx`, com dublês (a remedida, o `scrollTop` devolvido, a leitura dos tokens em rem e a remoção
dos ouvintes inclusive), e no navegador.

O menu (`.flutuante-ancorado[role="menu"]`) tem `width: min-content`: na reserva o `absolute` encolhia contra uma raiz
de uns 32 px e o `min-w-48` vencia (rótulo, detalhe e motivo longos quebram linha em 12rem); o `fixed` iria ao
max-content (541 px com um motivo de 80 caracteres, medido no Chrome 158). Uma largura de quem chama (`menuClassName`,
em utilities) continua vencendo. A opção ativa só rola à vista pelas SETAS (`useListKeys` chama `aoNavegar` no próprio
manipulador de tecla); o `onMouseEnter` troca a ativa sem rolar, senão a lista andaria sob o ponteiro.

Regras:

1. `autoFocus` não funciona dentro do popover, porque o filho foca antes de o pai mostrar: use `focoInicialRef`.
2. Um elemento com `popover` sem `.flutuante-ancorado` recebe a folha do navegador: centralizado, `padding` de 0,25em,
   texto preto, rolagem.
3. `display` num flutuante, só com `:popover-open`.
4. `top`, `left`, `max-height`, `max-width` e `width` do flutuante são do gancho, nunca de um `style` do chamador.
5. Peça que se mede dentro de um flutuante mede por `ResizeObserver` ou no `pointerenter`, nunca só no layout effect
   da montagem (o popover ainda está escondido).
6. Os parâmetros do gancho terminam em `Ref`: o lint do React Compiler acusa a mutação de argumento.

Fora de camada, em `controles.css`, `:has([data-flutuante="menu"])` deixa parada a peça que levanta no hover
(`.item-solto`, `.flutua`, `.tabela tbody tr`, sem `transform` na transição) e mantém à vista quem só aparece no hover
(`.opacity-0`, `.invisible`). Na camada do topo, o `:hover` não sobe do menu para a linha (medido no Chrome 158, em
2026-11-24). O ⋯ padrão (`.btn-icone.btn-icone-nu`) não sobe mais no hover: a regra antiga perdia por especificidade
para a do `.btn-icone` e o ⋯ subia 2 px, o que fazia o menu saltar no `transitionend`. O gatilho que ainda sobe (o
"Mais ações" da Pasta é `gatilhoClassName="btn-icone"`, e um `.btn` pode ser gatilho) fica parado enquanto o popup
está aberto: `:is(.btn-icone, .btn)[aria-expanded="true"]` tira o `transform` e o tira da transição, então o menu é
medido com o gatilho parado e não salta quando o ponteiro passa para ele (medido: 2 px sem a regra, 0 com ela).

O botão de ícone desligado sem `disabled` nativo fica apagado a 0,4 por `.btn-icone:where([aria-disabled="true"])`,
com a especificidade do próprio `.btn-icone`: a regra de cada peça vence (o "Enviar a pergunta" do Início fica na
opacidade 0,35 da `.caixa-do-assistente-enviar`), e `.btn-icone-enviar[aria-disabled="true"]` tem o mesmo 0,35 do
`:disabled` dele.

Popup novo: ref no gatilho e no flutuante, o gancho, `data-flutuante="menu"`, a classe `.flutuante-ancorado` na camada
do topo e as classes de hoje na reserva. COMPONENTES.md ("São fixed sem portal") e a Lei 2 de DIRECAO-VISUAL continuam
valendo para `SidePanel` e `ConfirmDialog`, e ficam por atualizar para os menus.

**As peças novas do WP1** (todas no barril; nenhuma tela as usa ainda):

- `Dica` (`design/dica.tsx`): o balão de um gatilho, no mesmo gancho (`data-flutuante="dica"`, `lado` "cima",
  `alinhar` "centro"). Envolve UM elemento num `span` `display: contents` com `role="none"` (sem caixa, sem papel):
  espaçamento entre irmãos por `gap`, não `space-x-*`. O texto vai ao `aria-describedby` por um nó escondido presente
  desde o servidor (com `textoEhONome`, só o `detalhe`); o balão é `aria-hidden`. O filho tem de repassar a prop (um
  `<button>`, um `<a>`, o `Button` do sistema, que agora aceita `aria-describedby` e o soma ao motivo, e o `BotaoLink`,
  que o repassa ao `<a>`): prop com hífen escapa da checagem do JSX, então em desenvolvimento a Dica avisa no console
  quando o gatilho a engole. Abre no hover (nunca no toque) e no foco que não veio de clique, depois de `--dur-dica`
  (lido com `medidor`: não zera no movimento reduzido); com outra aberta há pouco, na hora. Fecha ao sair, no clique,
  no Esc e na rolagem que move o gatilho (a
  da página ou a de um ancestral; a de um vizinho, como o fio que rola sozinho, não). O Esc é dela primeiro só com o
  foco no gatilho (Esc em camadas); aberta só pelo ponteiro, o Esc a fecha e segue para quem tem o foco (o campo que
  cancela a edição, a lista de menções). Sem camada do topo, não desenha nem abre (sem espera, sem ouvinte de Esc ou
  de rolagem: um Esc engolido por uma dica invisível): põe `title` no gatilho por efeito, nunca no HTML do servidor, e,
  quando o texto já é o nome e não há detalhe, só onde o ponteiro paira (`(hover: hover)`; no toque o `title` só
  repetiria o `aria-label` como descrição). Quem adota tira o `title` do gatilho.
- `BotaoDeIcone`: quadrado (`.btn-icone.btn-icone-nu`, "xs" com `.btn-icone-xs`), ícone centrado, `rotulo` obrigatório
  (o `aria-label` e a Dica), `desligadoPor` vira `aria-disabled` com o motivo na Dica e na descrição, sem `title`. Com
  `href`, é um link (nunca desligado). `atalho` é a tecla em `<kbd>` na Dica, só visual; `teclas`, a mesma tecla na
  sintaxe do `aria-keyshortcuts` ("/", "Control+K"), vai ao gatilho para o leitor de tela (declare as duas juntas, e só
  se a tecla aciona ou foca aquele controle). O atalho do `AcoesDoCabecalho` repassa as duas.
- `TextoTruncado` (`design/texto-truncado.tsx`): o `title` com o texto inteiro só quando corta de fato (medido no
  layout effect, no `ResizeObserver` e em `document.fonts.ready`); `linhas` corta em N linhas. Só texto dentro. Numa
  linha, `scrollWidth > clientWidth` é o atalho; no empate dos inteiros, desempata em frações (a largura do texto por um
  Range contra a caixa de conteúdo), porque o texto que passa por menos de um pixel ganha as reticências com os dois
  inteiros iguais (medido no Chrome 158). Sem medida em frações (o jsdom), o empate é "cabe".
- `AcoesDoCabecalho` (`design/acoes-do-cabecalho.tsx`): atalhos de ícone, secundária(s), UMA primária sólida e o ⋯
  (`ActionMenu`, nome "Ações" por padrão), com as destrutivas no fim depois de um separador (`ItemDeMenu.separador`, o
  hairline sem título), em vermelho. Só gatilhos: o diálogo que um item abre mora FORA do `PageHeader` (sticky com
  z-index cria contexto de empilhamento e o robô pinta sobre o véu). **A ordem é a do plano do pente fino e DIVERGE do
  PADRÕES-TRANSVERSAIS §1**, que desenha `[primária] [secundária] [⋯]`: aqui a primária encosta no ⋯ (como na Lista do
  Financeiro, "Nova série de parcelas" e depois "Nova conta a receber"). Pendente de veto do dono; desfazer é trocar de
  lugar os blocos das secundárias e da primária no componente e o AC1 do teste.
- `BotaoLink` e `Button variant="link"` (`.btn.btn-link`): link com cara de botão e botão com cara de link. O sublinhado
  fica à vista em repouso (`--linha-acento-forte`, 3,1:1 ou mais sobre a página, o cartão e o `#2a2a2a`) e acende na cor
  do texto no hover: o acento contra o texto vizinho fica abaixo de 3:1, e só a cor não separaria o link (WCAG 1.4.1).
- `Abas`: `transbordo` (as que não cabem vão para "Mais", a ativa sempre à vista; a conta em
  `design/transbordo-de-abas.ts`, a mesma na medida e no recorte do `ResizeObserver`), `densidade="compacta"`,
  `ativacao="manual"` e `Aba.desligadoPor`/`Aba.marca`. Sem elas, nada muda. Os itens do "Mais" são os do último corte
  também durante a passada de medida, e levam a chave da aba (`ItemDeMenu.chave`, a chave estável do item; sem ela vale
  a posição e o rótulo): um contador que muda com o "Mais" aberto não esvazia o menu nem tira o foco do item. Escolher
  no "Mais" leva o foco à aba só se ele ainda está no "Mais" ou caiu no `<body>` (um `ativa` que chega atrasado não puxa
  o foco de onde a pessoa já foi).
- `ConfirmDialog focoInicial="confirmar"`: Enter confirma (só sem campo; com o confirmar desligado, vale o padrão).
- Tokens: `--dica-max-w`, `--dur-dica`, `--z-dica`, `--botao-icone-xs` (nos degraus), `--caixa-lista-w`,
  `--coluna-lateral-w` e `--coluna-quadro-w` (este já no quadro e no esqueleto do quadro). A `Pilula` mora em
  `design/pilula.tsx` (o grafo de `design/` não tem ciclo).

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
`conversaId?`, `contatoId`, `canalPreferidoId?`, `tarefaId?` (declarado e não lido: a nota é uma Mensagem `interna` da
Conversa e o "Criar Tarefa" nasce da Lista escolhida), mais `canalSelecionado`/`onCanalChange` (a aba controlada pela ficha),
`onConversaAberta?` e, desde o WP3, `aoCriarTarefa?` (a tela com o diálogo completo de Nova Tarefa: o botão do fio o abre),
`motivoSemTarefa?` (o mesmo motivo que a tela dá aos outros gatilhos da Tarefa), `pedidoDeFoco?` (um número que, ao mudar, leva o
foco ao campo de escrever) e `avisoAoAbrir?` (o aviso que atravessa a navegação, ver "WP3 · Caixa de Entrada", no fim) — e
lê tudo pela api: `useContato` (nome e Identificadores), `useCanais`
(as abas), `useConversas({ contatoId })` (as Conversas do Contato, com `ultimaRecebidaEm`),
`useConversa` (a Conversa que a tela pediu, mesmo fora da lista) e `useMensagens` (as 200 últimas
do fio). Nada do fio lê Conversa, Contato nem Canal do `DataState`; o estado guarda só Listas,
Tarefas, Membros e Agentes ("Criar Tarefa" e a Reunião). As abas e o Canal padrão de resposta
são `crm/canais-de-resposta` do domínio (WP3: a tela desenha só as dos Canais em que o Contato tem Conversa, mais a
atual, e abrir o fio marca a Conversa como lida; ver "WP3 · Caixa de Entrada", no fim); a aba que abre é, em ordem, a de `canalSelecionado`, a que a
pessoa clicou, a Conversa pedida, `canalPreferidoId` e o Canal da última recebida. Responder é
`enviarMensagem` (`POST /mensagens`, uma linha em `plataforma.mensagens`); sem Conversa no Canal da
aba o campo vira "Primeira Mensagem" e Enviar é `abrirConversa` (`POST /conversas`, a Conversa nasce
COM a Mensagem, F14-D-07), com `onConversaAberta(id, primeiraMensagemId)` para a tela trocar a URL (a Conversa nova já
está no cache quando a chamada chega, `useGuardarConversaNoCache`: a página não passa pelo "Carregando"). O envio liga um `ref`
e desliga o botão em voo (duas vezes Enviar mandam uma só); a recusa da api (janela fechada,
consentimento, Canal arquivado) aparece no fio com a frase dela e o texto fica no campo. O modelo
novo não tem Rascunho de IA (D-15-11) nem Mensagem de modelo (`plataforma.canais` não guarda modelos):
fora da janela de 24 h do WhatsApp oficial o envio fica desligado dizendo por quê. O botão Reunião (WP3: só quando
há uma; era a aba Meet) acha as Reuniões pelos Vínculos com os Negócios de `useNegocios({ contatoId })`. `seletor-de-canal`,
`separador-de-canal` e `selo-do-provedor` tipam com `Canal` de `@n1/dominio/crm/canais`.

**Nota e consentimento do fio, e a ficha da Tarefa por Vínculos (Fase 15, 15-25).** A nota do fio é,
desde o WP3, o modo "Nota interna" do compositor (não mais uma aba) e grava uma Mensagem `interna` da
Conversa (`enviarMensagem`, `POST /mensagens` com `direcao: "interna"`, autor da sessão), que aparece no
fio, do lado de quem atende, e que a api nunca põe na fila de envio (`servicos/crm/mensagens.ts`: só a
`enviada` é enfileirada): `validarNovaMensagem` do domínio confere ANTES de ir à api, um `ref` e o botão
desligado em voo seguram o duplo clique, e a recusa da api aparece no compositor com o texto no campo. Sem
Conversa no Canal da aba não há nota (ela é da Conversa). A nota do Contato (`adicionarNotaAoContato`,
`contato_notas`) segue só na ficha do Contato. O aviso de consentimento de marketing é a conta do CRM novo:
`consentimentoVigente` sobre `useConsentimentosDoContato`, para a finalidade "Marketing" do Catálogo e o
tipo do Canal da aba, e (WP3) só no Canal que tem Mensagem de modelo (o WhatsApp oficial,
`foraDaJanela: "soModelo"`) e com um modelo enviável para escolher (sem modelo não há marketing a guardar); vigente que não
seja `concedido` (ou nenhum registro) mostra o aviso, que NÃO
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

<!-- ── WP3 · Caixa de Entrada (pente fino de UI) ─────────────────────────────────────────────────────────────── -->

**WP3 · Caixa de Entrada (pente fino de UI).** A lista, a página da Conversa e o fio foram enxugados a partir da auditoria
(o exemplo ruim do dono) e acertados depois da revisão do pacote. Só front: nenhuma rota nova, nenhum contrato mudou. O que vale
daqui em diante (e o que mudou em 15-11, 15-20, 15-24 e 15-25):

- **A lista no layout da Caixa.** `InboxColumns` mora em `app/(shell)/crm/caixa-de-entrada/layout.tsx`, um layout cliente que entrega
  as `configuracoes/…` como vieram, sem a lista. As páginas (`page.tsx`, `[conversa]/page.tsx`) e `conversa-de-grupo-na-caixa.tsx`
  desenham só a terceira coluna. Antes cada página desenhava a sua lista, e trocar de Conversa trocava a árvore duas vezes (o
  "Carregando a conversa…" e depois a Conversa): a rolagem voltava ao topo, o "Mostrar mais" voltava às 50 primeiras, a estrela em
  voo se perdia e o foco caía no `<body>`. Os caminhos das páginas não mudaram (o guarda `sem-crm-antigo` os lista pelo caminho).
- **Lista (`inbox-columns.tsx`).** O cartão diz o Canal UMA vez: o ícone e o nome na linha de baixo, com "nome · provedor" no
  `title` e no texto do leitor de tela (o disco no rosto saiu). Nome e prévia são `TextoTruncado`. A linha do Canal e a hora usam
  `--texto-3`: sobre o cartão destacado (`--acento-lavado`) o meta ficava abaixo de 4,5:1. A situação só aparece fora de "aberta"
  (`--cor-cxe-*`). A janela de 24 h fechada é "janela expirada" (não "fora do Prazo"), com a regra do Canal no `title` e no
  `aria-describedby` do link (`explicacaoDaJanela`: no oficial, só modelo; no Instagram, só o Contato reabre), e some da Conversa
  resolvida. A estrela é um `BotaoDeIcone` alternador dentro de `.estrela-da-conversa`, com nome FIXO que diz de qual Conversa
  ("Marcar a Conversa com <nome>") e o estado só no `aria-pressed`; some em repouso e aparece no hover, no foco, marcada e sem
  ponteiro que paire (controles.css, bloco do WP3). Saíram a aba "Recentes" (pedia o mesmo que Todos; `abaDoEndereco` abre
  `?aba=recentes` em Todos) e as caixas de seleção sem ação; a linha (`data-resumo-da-lista`) diz "Mostrando N de M" (ou só "N
  Conversas"), a ordem quando não é a padrão ("· mais antigas primeiro") e "Limpar filtros" quando há recorte. Filtros e
  Configurações são `BotaoDeIcone`; Ordenar é um `ActionMenu` com itens de escolha, aceso (`.ordem-escolhida`, o acento lavado do
  Filtros) quando a ordem não é a padrão, e "Maior atraso do Prazo" desligado com o motivo (`MOTIVO_SEM_PRAZO`: "Esta Caixa ainda
  não tem Prazo de resposta."; o Prazo não existe nem nas Configurações). Os Filtros valem ao Aplicar: o diálogo edita um rascunho e
  Cancelar o descarta. Os dois "Limpar filtros" (o da linha e o do vazio) devolvem o foco ao botão Filtros. O vazio diz o porquê por
  aba e, com recorte, oferece "Limpar filtros". `useRecorte` separa a resposta da chave pedida (`carregada`, por
  `useTemRespostaDaChave` de `dados/crm/conversas.ts`) da que o `keepPreviousData` empresta da anterior (`comDados`): a falha de
  uma chave sem resposta própria (a primeira carga, a aba ou o filtro recém-escolhidos) é o estado de erro com "Tentar de novo" e
  sem número nenhum, nunca as Conversas da aba de antes; a faixa "Não foi possível atualizar a lista agora." fica para a releitura
  que falha na MESMA chave, com a lista dela à vista. A largura é `--caixa-lista-w`, que cresce nos três degraus (tokens.css, bloco
  do WP3). O título da tela sem Conversa aberta é um `h1` só para o leitor de tela, e a contagem usa `contagemDeConversas` (nada de
  "Conversa(s)").
- **Página da Conversa (`[conversa]/page.tsx`).** O cabeçalho é a barra de 44 px de toda tela (o rosto pequeno), com a situação
  num selo fora de "aberta", o Atribuído como `Select` pequeno (`--caixa-atribuido-w`) cuja lista abre mais larga
  (`larguraDaLista`, `--caixa-atribuido-lista-w`), o nome que ainda corta com o inteiro no `title`; só o Agente leva marca (B18), um
  ícone (`Bot`) com a palavra "Agente" só para o leitor de tela (`Option.marca`, também no gatilho). O Atribuído que não é mais opção
  (o Membro suspenso, o Agente pausado) entra na lista desligado, com o estado e o motivo, e o gatilho mostra quem atende em vez de
  "Escolher". Depois, `AcoesDoCabecalho`: o atalho "Dados do Contato" (alternador, `ContactRound`) e o ⋯ "Ações da Conversa" com
  Criar Negócio…, Criar Tarefa… ("Com o Contato e o Canal"), Criar Tarefa avulsa… ("Numa Lista operacional"), Resolver ou
  Reabrir, Mover… ("Para outro Contato") e, depois do separador, Enviar à lixeira. Embaixo, UMA linha
  (`data-detalhes-da-conversa`): Empresa · Negócio aberto e valor (+N abertos), ou "Sem Negócio aberto · Criar Negócio"; o "·"
  depois da Empresa só existe quando algo vem depois, e a leitura dos Negócios que falha diz "Negócios indisponíveis agora". Criar
  Negócio abre o `DialogoNovoNegocio` ali, com `valorInicial.contato` = o Contato da Conversa: o diálogo só monta quando o Contato
  chegou da api (chaveado pelo `contatoId`, nunca remonta aberto) e, até lá, o item e o "Criar Negócio" da linha ficam desligados
  com o motivo; ao criar, o aviso traz "Abrir Negócio" e o foco vai para ele (o "Criar Negócio" que abriu o diálogo some).
  **Trocar de Canal** passa por `trocarCanal`, numa ordem em que a página e o fio concordam: o Canal DESTA Conversa (a da URL) volta
  a ela e nunca navega, mesmo depois de um desvio por um Canal sem Conversa; o Canal sem Conversa em que o fio já está fica; outro
  Canal em que o Contato conversa NAVEGA até aquela Conversa (`conversaDoCanal`, a viva do par ou a mais recente; leva a query da
  lista); um sem Conversa fica na página para o fio dizer "Nenhuma Conversa em …". A ação rápida do painel também leva o foco ao
  campo de escrever: aqui, por `pedidoDeFoco` (o fio volta da nota a Mensagem, fecha a Reunião e foca o campo ou o seletor de
  modelo); na página para onde navegou, por `pedirFocoNoFio`. A primeira Mensagem num Canal sem Conversa abre a Conversa e a página
  navega até ela (`onConversaAberta`): o aviso "Conversa aberta e Mensagem enviada." e o realce da Mensagem atravessam a navegação
  (guardados fora da árvore chaveada, lidos uma vez pela página nova, válidos por 10 s) e chegam ao fio por `avisoAoAbrir`. **A
  Tarefa da Conversa**: o botão do fio, o "Criar Tarefa…" do ⋯ e o botão do painel abrem o MESMO
  `NovaTarefaConversacionalDialog`, com o mesmo nome ("Criar Tarefa") e uma regra só: na lixeira, os três ficam desligados com o
  mesmo motivo (`motivoSemTarefa` no fio, `criarDesligadoPor` em `TarefasDoContato`). A Tarefa de Lista operacional, sem Contato
  nem Canal, que o formulário curto do fio criava antes do WP3, nasce pelo "Criar Tarefa avulsa…" (`nova-tarefa-avulsa-dialog.tsx`:
  Lista operacional ao alcance de quem cria, título e Tipo; `createTask` pelo store, com quem cria como Responsável). O painel do
  Contato (`.painel-do-contato-na-caixa`, `--coluna-lateral-w`) continua coluna; abaixo de 96rem, enquanto ele está aberto, a lista
  de Conversas (`.lista-da-caixa`) recolhe por `:has()` e o fio fica com a largura dela (cobrir o fio esconderia o Enviar), só com
  `display`; ali aparece, no começo do cabeçalho e pela mesma regra, o botão "Conversas" (`.voltar-as-conversas`), que fecha o
  painel e traz a lista de volta. Nada de transform nem overflow num ancestral de diálogo. Saíram do painel o Atribuído e a Situação
  (foram para o cabeçalho), as Capacidades do Canal, o texto de permissão e "Participantes" quando só há o Contato. Na coluna
  (`coluna-do-contato.tsx`) saíram a ação rápida "Nota" e a prop `abaixo` (sem chamador), o Instagram tem o ícone dele, e a
  Qualificação sem itens diz `SEM_QUALIFICACAO_NO_CATALOGO`.
- **Fio (`conversation-thread.tsx`).** As abas são `Abas` compactas com transbordo ("Mais") e ativação manual, só dos Canais em
  que o Contato tem Conversa mais a atual (a de uma Conversa que o Contato não alcança mais fica, desligada, dizendo o que falta);
  o teste de domínio que pede todos os Canais continua valendo, o recorte é só da tela. Reunião (só quando há uma; o ponto "ao vivo"
  no canto do ícone, DENTRO do botão, e "Em andamento" na descrição) e "Criar Tarefa" (`ListPlus`; nas fichas, o alternador "Nova
  Tarefa" do formulário curto) são botões de ícone ao lado das abas (`.acoes-do-fio`). O compositor tem dois modos (`Segmentos`
  "Escrever como": Mensagem | Nota interna, só com Conversa). **O que se escreveu e ainda não saiu mora fora do fio**
  (`rascunhos-do-fio.ts`, um `Map` de módulo, memória da aba): a resposta por par Contato × Canal (também a "Primeira Mensagem"), a
  nota, o Assunto editado e Para, Cópia e Cópia oculta por Conversa. Na Caixa, trocar de aba navega e remonta o fio, e o texto volta
  com a aba; enviar apaga o que saiu (o Assunto fica); trocar de modo nunca apaga nem leva texto. As cópias não saem mais ao trocar
  de Canal: ficam guardadas com a Conversa delas, e o "Cc/Cco" abre sozinho quando há endereço. **O foco atravessa a troca de
  Canal** (`pedirFocoNoFio`/`tomarFocoNoFio`, válido por 5 s): a aba ativada pelo teclado continua com ele no fio que monta, e o
  "Responder por" o leva ao campo de escrever. A linha de regra do Canal (`data-regra-do-canal`) só aparece com janela, com o Canal
  fora do ar ou com conexão simulada, e diz só a regra (o Canal está na aba); ela só fica em alerta (`data-em-alerta`) quando nada
  abaixo diz a regra ou o Canal está fora do ar: com o aviso acima do campo ou o seletor de modelo, fica só o horário, sem o "só
  Mensagem de modelo aprovada" (uma mensagem por regra, crm-16 e crm-26). O aviso de consentimento só aparece no WhatsApp oficial
  com um modelo enviável para escolher; nenhum dos dois na nota. A linha "Esta Mensagem sai como modelo aprovado pela Meta" saiu (o
  seletor acima já explica). O que o Canal impede (a janela fechada sem modelo, a regra do Instagram) aparece acima do campo ANTES
  de digitar (`data-aviso-do-compositor`, que também descreve o campo) e é a mesma frase do Enviar desligado. No Canal sem Conversa
  em que a empresa não pode começar (o Instagram; o oficial sem modelo), o vazio diz "A Conversa nasce quando o Contato escrever por
  este Canal." (nunca "com a sua primeira Mensagem"), o campo fica desligado e, no "Responder por", o Instagram em que o Contato
  nunca escreveu fica desligado com `FRASE_SO_RESPONDE` (`motivoDoCanal` do `SeletorDeCanalDeResposta`). O "+" de anexar fica
  `aria-disabled`, focável e com o motivo na Dica (sem Conversa: "Abra a Conversa com uma Mensagem antes de anexar um arquivo."; com
  o envio impedido pelo Canal, a frase do aviso), nunca o `disabled` mudo. A bolha tem `min-w-0` e `overflow-wrap: anywhere` (a URL
  longa quebra). "Responder por" é compacto (`--caixa-responder-por-w`) e some quando a única opção já é o Canal da aba. No e-mail
  o Assunto fica à vista e Para, Cópia e Cópia oculta ficam atrás do "Cc/Cco" (`campos-do-email.tsx`), sempre montados, abertos
  sozinhos com endereço ou erro e presos abertos enquanto houver endereço. A confirmação de envio continua (§12), com
  `focoInicial="confirmar"`: Enter e Enter envia, e a REPETIÇÃO do Enter que abriu a confirmação (a tecla ainda apertada) é cancelada
  pelo `ConfirmDialog`, que só aceita um Enter novo. A Conversa que a primeira Mensagem abre vai ao cache
  (`useGuardarConversaNoCache`) antes de `onConversaAberta(id, primeiraMensagemId)`.
- **Ler ao abrir.** Com o fio à vista (a aba do navegador visível, nenhum painel por cima) e a última página carregada, o fio chama
  `useMarcarComoLida` (`dados/crm/conversas.ts`), uma vez por recebida nova, com `lidaAte` = o `criadoEm` da recebida mais
  recente que ele mostra (nunca o relógio do navegador) e só se a Conversa tem não lidas para o Membro (ou se não se sabe).
  `marcarComoLida` é o `marcarConversa` de sempre e, no cache de quem chama, sem reler as listas: zera o `naoLidas` dela; nas listas
  só de não lidas (a página da aba e o recorte de 200 dos escopos que a tela recorta) desconta-a do `total`, e ela continua na
  página, sob o cursor, sem contar; e relê só as contagens `naoLidas=true&limite=1`. Na aba Não lidos a linha do resumo usa a
  contagem da aba e não conta o cartão que ficou lido, e o recorte feito na tela conta só as que continuam não lidas: os dois
  números do topo dizem o mesmo. A falha é silenciosa (ler é efeito de abrir).
- **`Select` e `ConfirmDialog` (design).** O `Select` corta o rótulo do gatilho e das opções com `TextoTruncado` (o texto inteiro
  no `title` só quando corta), aceita `larguraDaLista` (a largura mínima da lista, nunca menos de 12rem) e `Option.marca` (um ícone
  com o nome só para o leitor de tela). O `ConfirmDialog` com `focoInicial="confirmar"` cancela o Enter com `repeat`.
- **Ícones de Canal (`icone-do-canal.tsx`).** Um desenho por tipo, no traço 1,5: `IconeDoCanal` (tipo + tamanho do token; o
  Lucide pelo `<Icone>`, as marcas de `brand-icons.tsx`, agora no mesmo traço) e `CHANNEL_ICON` (a medida na classe), que
  continua exportado também de `conversation-thread.tsx`. O separador "via …" e a lista usam `IconeDoCanal`.
- **Iniciais.** `ActorAvatar` e `AvatarDoContato` (`iniciaisDoNome`) tiram a inicial da primeira LETRA de cada palavra:
  "Demo (acesso de teste)" é "DA", não "D(".
- **Decisões tomadas, para o dono vetar:** (1) a Tarefa avulsa (de Lista operacional) voltou à Conversa como "Criar Tarefa avulsa…"
  no ⋯, num diálogo próprio; desfazer é tirar o item e o `NovaTarefaAvulsaDialog` (aí a Conversa só cria Tarefa conversacional);
  (2) Para, Cópia e Cópia oculta ficam guardados por Conversa e não saem mais ao trocar de Canal; (3) escolher no "Responder por" leva
  o foco ao campo de escrever; (4) na aba Não lidos, a Conversa aberta continua na lista, lida e sem contar, até a próxima releitura;
  (5) o Canal em que só o Contato começa (o Instagram) e em que ele nunca escreveu fica desligado no "Responder por"; (6) a estrela
  tem nome fixo ("Marcar a Conversa com …"); (7) o Agente do Atribuído é um ícone, e a palavra fica só para o leitor de tela; (8) o
  aviso "Conversa aberta e Mensagem enviada." atravessa a navegação por 10 s, e o pedido de foco, por 5 s.
- **Fica para o backend (só relatado):** ações em lote nas Conversas; a ordenação da lista no servidor (a página é cortada por
  `atualizadoEm`, e qualquer outra ordem vale só para a página carregada); um filtro "Recentes" de verdade; o SLA de Prazo (o
  "Maior atraso do Prazo" segue desligado); o Vínculo Negócio↔Conversa na criação (o Negócio nasce do Contato); a regra das abas no
  domínio; a busca da lista por nome, telefone ou e-mail (a api só busca no título). Nenhuma tela foi aberta num navegador neste
  pacote: a lista que recolhe abaixo de 96rem (e o "Conversas" que a traz de volta), a estrela no hover, o Ordenar aceso, o ponto ao
  vivo da Reunião e o transbordo das abas só foram provados no jsdom e no CSS; o foco que atravessa a navegação, no jsdom, com a
  remontagem simulada.
