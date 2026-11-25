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

<!-- WP6b (pente fino de UI, 2026-11-24): Financeiro e Configurações. Bloco acrescentado no fim; nada acima mudou. -->

## Financeiro e Configurações no pente fino (WP6b, 2026-11-24)

**Contas a pagar com milhares de contas (U-166).** A Lista desenhava as 3.034 contas de uma vez (158 mil nós; cada
clique passava de 8 s e o popup herdava a lentidão). Sem mudar a api nem a página da Lista:

- `FinanceTable` (`features/estrutura/financeiro/contas-view.tsx`) desenha no máximo `PAGINA_DE_CONTAS` (50) linhas por
  grupo, com "Mostrando N de M" e "Mostrar mais" (PADRÕES §15). Um grupo de HISTÓRICO (`GRUPOS_DE_HISTORICO`: pagas,
  negadas, recebidas, descartadas e arquivadas) com mais de uma página nasce recolhido, e "Arquivadas" nasce sempre
  recolhido; o grupo que o cartão escolheu nasce aberto, e a escolha da pessoa (abrir, recolher) vale até sair da tela.
  O seed tem 4 pagas, então nos testes de sempre nada recolhe.
- A ORDEM vem antes do corte (`pagina-de-contas.ts`, puro): a da Visualização quando ela ordena; senão, abertas por
  vencimento crescente e histórico pela quitação (ou pelo vencimento) mais recente primeiro, sem data no fim. Abrir
  "Pagas" mostrava as 50 mais antigas. A página da Lista não entrega o `sortBy` à lente, então `naOrdemDoEstado` decide:
  contas na ordem de `state.tasks` são "sem ordenação" (limite: a ordenação por criação crescente que coincide com a do
  estado é lida assim). Pendente da Estrutura: a página passar o `sortBy` (e as contas já filtradas) à lente.
- AS CONTAS À VISTA (`use-contas-a-vista.ts`): a recém-criada ou recém-mudada (`useRecente`), a não confirmada
  (`useIdsNaoConfirmados`) e a aberta no popup (`?tarefa=`) entram na página mesmo além do corte, no topo do grupo
  (`fatiaDaPagina`), e ficam até a tela sair: o realce apaga em `--dur-realce`, a conta não some junto (PADRÕES §20). Num
  grupo recolhido, fechar o popup leva o foco ao cabeçalho do grupo da conta.
- "Mostrar mais" diz de que grupo é ("Mostrar mais 50 em Pagas", o grupo em `sr-only` com o espaço fora dele) e leva o foco
  à primeira conta que chegou (na última página o botão some, U-206/C7). O mesmo na pilha do celular e na coluna do Quadro.
- `FinanceCards` (o celular, e a tela estreita) põe os grupos na ordem da Lista, os que pedem ação primeiro, cada um na
  ordem da lente, e o histórico grande atrás de "Mostrar o histórico (N)" (`aria-expanded`); sem conta em aberto (o cartão
  Pagas escolhido), o histórico aparece direto. Cada pilha tem a sua página.
- `QuadroDeTarefas` pagina (`CARTOES_POR_COLUNA`, 30), ordena (as colunas de histórico, `statusDeHistorico`, do mais
  recente) e guarda as contas à vista SÓ na Lista financeira: o Quadro das outras Listas operacionais segue como era. É
  arquivo do pacote da Estrutura, e a paginação de todo Quadro fica como pendência dele. A coluna vazia de uma Lista
  financeira diz "Nenhuma conta em".
- Tabela, Calendário e Linha do tempo (`tabela-plana`, `calendario-mensal`, `planning-views`) seguem montando tudo:
  são do pacote da Estrutura.
- O JAVASCRIPT de cada render também caiu. A nota "neste mês" chamava `pagoEm` por conta paga, e cada chamada varria a
  Atividade inteira; `quitacoesDaLista` monta, numa passada, `id da conta → última entrada no Status quitado`, e `pagoEm`
  recebe o índice. O `groupOf` de Contas a pagar não resolve mais a configuração da Lista para as pagas e negadas (o
  Status basta; `isOverdue` já ignora a categoria terminal). Medido com a lente (vite-node, 3.034 contas, 2.902 pagas,
  19 mil registros de Atividade): os cartões de 1.597 ms para 3,6 ms por render, a mesma soma; o `groupOf` de todas as
  contas de 12,1 para 0,8 ms; ordenar e cortar as 2.902 pagas, 3,3 ms. Sem cache entre renders, de propósito: o store
  aplica a diferença do servidor no lugar (`aplicarDiferenca`), e um cache pela referência do estado ficaria velho.
- A conta ARQUIVADA (o ciclo de vida próprio dela) cai no grupo "Arquivadas" (`groupOf` da lente), fora dos cartões e de
  "A pagar", com o selo na linha; as ações rápidas, o ⋯ e o rodapé do popup dizem `MOTIVO_DA_CONTA_ARQUIVADA`, não o Campo
  que falta (U-177). O motivo diz só o fato ("o Status não muda enquanto ela estiver arquivada"), e o "+" de Arquivadas
  recusa com "Uma conta não nasce arquivada.": nenhuma tela arquiva nem desarquiva uma conta (o domínio não tem a
  operação), então nenhum dos dois aponta esse caminho. O total do cabeçalho ("3034 contas") é da página e ainda as conta.

**Os cartões do topo seguem a barra (U-174).** A página entrega a `FinanceIndicators` a Lista inteira, e os filtros só à
barra. A `FinanceToolbar` publica busca, Empresa, período e quantos filtros do painel estão ligados em
`filtros-da-barra.ts` (por Lista, `useSyncExternalStore`), e os cartões aplicam os três primeiros: o número do cartão
volta a ser o subtotal do grupo na tabela. Com filtro do painel ligado, uma linha diz que os cartões não o aplicam. É um
ponto de encontro de duas peças da mesma lente: quando a página passar aos cartões as contas já filtradas, o módulo sai.
Cada cartão tem duas linhas (rótulo e quantidade; valor e nota), a mesma altura nos quatro (U-213), a quantidade junto do
valor (U-196) e um `aria-label` com tudo ("A pagar: 45 contas, R$ …"). "Em cobrança" conta as vencidas na nota. A busca
pelo cliente (Contas a receber) pede os nomes com o MESMO conjunto de alvos da página (as contas da Lista inteira), porque
a chave de `useNomesDoCrm` é o conjunto: outro conjunto seria outro `POST /crm/nomes`. O popup faz o mesmo.

**A tabela.** O fornecedor é a Pessoa ou o Nome do fornecedor, com o CNPJ ou CPF embaixo (`fornecedorDaConta`, U-168: o
Campo "Fornecedor" guarda o tipo do documento); o número nunca corta (U-173) e o nome corta com `title`. Toda data
passada de conta não quitada fica vermelha, inclusive em cobrança (U-196); "Sem prioridade" não se escreve (U-212). As
ações rápidas são `BotaoDeIcone` com desenhos distintos (escudo para autorizar, cédula para pagar, U-190) e o nome diz de
quem são, com o vencimento, porque títulos se repetem todo mês ("Marcar Aluguel, vence 05/12/2026, como paga",
`rotuloDaAcaoNaLinha` e `nomeDaContaNaLinha`, U-185); o ⋯ é "Mais opções de {conta}, vence {data}", e o item que leva à
página da conta se chama "Abrir em página cheia", como no popup e na Lista de Tarefas. A busca acha a conta também pelo
CNPJ ou CPF que a linha mostra (só dígitos dos dois lados, quando a busca é só de números e pontuação). Fechar o popup
devolve o foco ao título da conta que estava aberta (U-206), e cancelar o compositor de um grupo, ao "+" dele (U-191). O
`ConfirmDialog` da tabela saiu de dentro do `@container` (Lei 2). Na barra: "Todas as Empresas" é opção de verdade
(U-179), "Só vencidas" saiu do período (é o cartão, U-193) e "Automatizar" virou o link "Automações" (U-192).

**O popup da conta (U-167, U-169).** `ContaDrawer` abre com o `ResumoDaConta` acima da ficha: Valor (sem o Campo,
"não informado", nunca R$ 0,00: `valorInformado`), Vencimento, quem recebe (com o documento) ou o cliente, a forma com o
dado DELA (`pagamentoDaConta`: com Chave Pix, a chave; com Boleto, o código de barras, U-204; a forma escolhida com o dado
vazio diz "Chave Pix: não informada", em aviso, e nunca mostra o dado de outra forma) e a Empresa. Em Contas a pagar o
item se chama "Quem recebe": o Campo "Fornecedor" da ficha, logo abaixo, guarda o TIPO do documento (CNPJ, CPF), e trocar
o nome dele para "Tipo de documento" é pendência do dado das Listas do Financeiro. Quando a conta importada traz um Campo
de data "Data Vencimento" (ou "Data de Vencimento") com outro dia, ou numa conta sem vencimento (`vencimentoDivergente`
devolve o dia e o nome do Campo), a faixa diz qual vale: o da Lista. O link do rodapé é o `BotaoLink` "Abrir em página
cheia", com dica (U-217). As propriedades e os Campos da ficha são da `TarefaCompleta` (Estrutura) e não mudaram.

**As telas do Financeiro.** `MolduraDeLeitura` aceita `cabecalho`: na falha (e sem acesso) o título, os filtros e os
links ficam e só o corpo vira o cartão (U-170; as sete telas passam o seu, o Plano de contas com os dois filtros por
`CabecalhoDoPlanoDeContas`). `Leitura` `indisponivel` traz o `status`; `TentarDeNovo` diz o motivo em linguagem de quem
usa (`fraseDaFalha`, sem "backend"), não oferece tentar de novo na leitura não configurada (503) nem na que o serviço
recusou (4xx, com a frase da api e "Confira os filtros da tela") e, tentando, fica "Tentando de novo…" (`useTransition`
em volta de `router.refresh()`) e, falhando de novo, diz "A tentativa das HH:MM também falhou." (U-186, U-187). Sem
`status` não houve resposta, e quem não a recebeu foi o SERVIDOR do Next (`lerDoFinanceiro` é server-only): a frase não
manda conferir a internet, pede o time técnico e mostra a causa em pt-BR (`causaDaQueda`, pelo código do Node:
"o serviço recusou a conexão.", "a conexão demorou demais."), nunca o "fetch failed" cru.
Plano de contas: os filtros têm nome (U-033), a Empresa fala com os nomes do N1 achados pelo banco de categorias do
catálogo do domínio e sem "Todas" (U-179), a nota do .csv foi para a dica do botão (U-209; o motivo de desligado é do
`Button`, a dica não o repete) e o campo de arquivo segue o botão (fora do Tab, desligado junto; confirmar sem Empresa e
Tipo diz o que falta, U-178). Extratos: escolher o arquivo não envia; a tela mostra Origem, nome e tamanho, "Enviar
extrato" sobe e o aviso de sucesso fica até a próxima escolha (U-172, U-210); o cabeçalho diz o que a tela faz (U-189).
"Cancelar envio" só vale enquanto o arquivo sobe: pedido antes de a sessão ser lida, o envio nem abre; chegado o arquivo
(`xhr.upload.onload`), vira "Processando no servidor…", sem cancelar (a api lê o corpo inteiro e o repassa mesmo que o
navegador aborte); a conexão que cai depois disso é resultado INCERTO, que pede para conferir na conciliação antes de
reenviar (reenviar duplicaria a importação). A recusa diz a frase do servidor (`motivoDaRecusa`: a da api em 400 e 403,
uma frase própria em 401, 413, 415, 502, 503 e no resto). Os rótulos do menu do Financeiro (`navegacao-financeiro.ts`)
são do pacote da casca.

**Configurações (U-183, U-185, U-201, U-202, U-218, U-222 e vizinhos).** Não há faixa de seções nem `layout.tsx` em
`/configuracoes`: a navegação entre as seções é o painel do assunto Configurações, na casca (WP2), e uma faixa aqui daria
dois menus das mesmas seções na mesma tela. A raiz se chama "Espaço de Trabalho", o nome que o painel e a aba do navegador
dão a ela, com o nome do Espaço ao lado; os cartões leem `SECOES_DAS_CONFIGURACOES` (`secoes-das-configuracoes.tsx`). O
trilho que acende "Trabalho" é da casca. Membros: "Convidar Membro" é a primária e "Transferir propriedade…" mora no fim
do ⋯ (`AcoesDoCabecalho`); a ação da linha é o ícone "Encerrar a participação de {nome}"; a contagem diz "N Membros ·
limite do plano: 25"; os vazios concordam ("Nenhum Membro pendente."). Ficha do Membro: as duas colunas não se invadem
(`grid-cols-1` e `*:min-w-0`, U-176), uma frase só sobre o encerramento, e o "não passa propriedade a ninguém" só com o CRM
contado sem erro (carregando, com erro ou para quem não administra, que nem lê o CRM, a tela não afirma o zero); Papel e
Propriedade numa linha quando iguais, no termo do glossário (o Papel de sistema já se chama "Proprietário do Espaço de
Trabalho"); linhas vazias somem; "Voltar para Membros" é `BotaoLink`; a contagem fala em Registros de Atividade. A
Concessão vira frase (`fraseDaConcessao(state, grant, quemVe)`, `features/membros/concessao.ts`) pelo `resourceType`:
Espaço, Pasta ou Subpasta, Lista, Tarefa, Coleção, Agente, Habilidade, Painel, Equipe e Sessão de Chat pelo nome, só para
quem o vê (a regra do domínio de cada tipo; para os outros, "uma Tarefa que você não vê"), os registros do CRM pelo tipo
("um Negócio"), e o alcance só no que contém algo ("e nas Subtarefas dela", "e em tudo dentro dela" com o verbo que pede
"em"). Os módulos do Papel dizem que ainda não restringem o acesso, uma vez em cada lugar (a frase no diálogo e na ficha,
sem a pílula repetindo; uma vez no topo de Papéis); em Papéis, os módulos aparecem pelo que falta, "imutável" é dito uma
vez e Editar e Excluir moram no ⋯ "Ações do Papel {nome}" (Equipes, no "Ações da Equipe {nome}"). Campos: o alcance é dito
uma vez, os números saem formatados ("N Campos") e a Família filtra a tela (com uma família do CRM some a parte de
Tarefa); a seção de CRM diz sempre, com Campos ou sem, que Campo de CRM ainda não se cria aqui. Tags: a nota do CRM uma
vez, plural certo, e o nome que o domínio recusaria (`nomeDeTagEmUso`: sem caixa, fora da lixeira) desliga "Criar
Tag"/"Gravar" com o motivo; o igual só sem acento é aviso. Templates: o texto longo recolhe em três linhas com as quebras
respeitadas (`texto-recolhivel.tsx`, pela medida, como o `TextoTruncado`, com `aria-expanded`, `aria-controls` e o nome
de qual texto é) e a tela diz de onde um Template nasce (só a Lista e a Tarefa têm "Salvar como modelo"; os de Espaço e de
Pasta ainda não se criam pela tela). Integrações: "Conectar" à vista na fora do ar, com o nome da Integração no botão,
pede confirmação (PADRÕES §12; o "Conectar" do ⋯ de IA › Personalizar segue direto, pendência do pacote da IA) e, conectada,
leva o foco ao ⋯ do cartão; a faixa do topo não manda usar Conectar; identificadores em "Detalhes técnicos". Catálogos: o
cabeçalho diz que os itens ainda não se criam aqui (criar é backend), e o vazio de cada seção não repete. Auditoria: tipos
e valores em português ("Solicitação de Aprovação"; os códigos `naLixeira` e `semPrioridade` só no Registro de ciclo de
vida ou de prioridade, o resto como foi escrito), números com milhar, e o ato de governança num botão do cabeçalho que
escolhe o Recurso pelo nome de agora dos que os Registros citam (U-198).
