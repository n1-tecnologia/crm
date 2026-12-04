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
**Sessão 6: os Grupos são grupos reais do WhatsApp.** Criar, importar, sincronizar (um e "Sincronizar tudo"), editar nome,
descrição, imagem e configurações, adicionar, remover, promover e rebaixar participante, regenerar o link e sair do grupo não
passam mais por `run()`: vão às rotas `/ferramentas/…` da api por `src/dados/ferramentas.ts`, e a api muda no WhatsApp (pela
Evolution) antes de gravar. `features/ferramentas/gesto-no-whatsapp.ts` dá o `useGestoNoWhatsapp()` dessas telas: chama a rota,
relê o Espaço (`rehidratar`) e devolve a recusa da api como frase; enquanto a ida ao WhatsApp não volta, o botão mostra "Enviando
ao WhatsApp…" e os outros gestos externos ficam desligados com esse motivo. O que o WhatsApp avisou sem recusar (um administrador
que ele não promoveu, uma mudança de configuração que não pegou) entra no fim da frase (`comAvisos`), e quem ele não adicionou volta
com o motivo. Importar é escolher: a janela pergunta à api os grupos do número (`GET …/grupos-no-whatsapp`), mostra marcados e
desligados os que já estão na plataforma e importa só os escolhidos. Só um WhatsApp não oficial conectado cria e administra grupo
(6.2.1); a aprovação de entrada, a Comunidade e os Pedidos de Entrada saíram da tela porque a Evolution não os tem (6.1.2, opção A),
e Comunidades e Flows saíram do menu de Ferramentas (as rotas ficam, para a Lixeira e as Automações que apontam para elas). Os
gestos que ficam só na plataforma (arquivar, lixeira, restaurar, trocar o Canal do Grupo, o Link de Captação e as notas)
continuam em `run()`. O endereço do Link de Captação que se compartilha é `/l/<slug>` desta web
(`app/(publico)/l/[slug]/route.ts`, "Copiar endereço" no menu do Link): ele só manda o navegador a
`GET /v1/public/captacao/:slug` da api, que grava o clique com o IP de quem clicou e redireciona ao convite. O `proxy.ts` não roda
em `/l/` (fica fora do `matcher`).
A Conversa de grupo (6.6.5 e 6.6.6) não está mais no estado: a Caixa a lista por `GET /conversas` como qualquer Conversa (o nome é
o `grupoNome`, a estrela e os contadores são os da api), e a página `[conversa]` abre `ConversaDeGrupoNaCaixa` quando a Conversa
vem com `grupoId` (resolver, reabrir, atribuir e lixeira pelas rotas de `/conversas/:id/*`). `features/ferramentas/conversa-do-grupo.tsx`
é o fio do Grupo, na ficha do Grupo, na da Comunidade e na Caixa: lê `GET /conversas?grupoId=` e `GET /mensagens`, marca como lida
como o fio do Contato (`features/crm/ler-e-abrir.ts`) e envia por `enviarMensagemAoGrupo` (`POST /ferramentas/grupos/:id/mensagens`),
que invalida as chaves de Conversas e Mensagens. Quem escreveu aparece pelo Contato da Participação que tem o número, ou pelo
número. A Comunidade não envia mais (a Mensagem à Comunidade era do modelo antigo): o compositor fica desligado com o motivo.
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

<!-- WP4 do pente fino (Estrutura): acrescentado no fim, sem mexer no que vem antes. -->

**WP4: a Estrutura no pente fino (Espaço, Pasta, Lista, Tarefa, Minhas Tarefas, Visão geral, Lixeira).**

- **O ciclo de vida de um contêiner mora em `useCicloDeVidaDoConteiner`** (`features/estrutura/ciclo-de-vida-do-conteiner.tsx`):
  devolve a `primaria` do cabeçalho quando o estado PRÓPRIO não é ativo ("Desarquivar" ou "Restaurar", PADRÕES §1; ativo, não
  há), o ⋯ ("Arquivar", só quando ativo: a volta não se repete nele), as destrutivas ("Enviar à lixeira") e os diálogos, que a
  tela renderiza FORA do `PageHeader`. Arquivar um contêiner com algo dentro confirma e diz quanto sai da operação
  (`oQueHaDentro`, `contagemDoQueHaDentro`, com Pastas e Subpastas contadas à parte); vazio, arquiva no clique. O aviso de
  sucesso quantifica a cascata (§13: "Pasta arquivada. 3 Listas e 47 Tarefas ficaram arquivadas.", "... foram junto." na
  lixeira). O contêiner pode chegar indefinido (a página da Lista chama o gancho antes do retorno de "não encontrada"). O
  painel "Ciclo de vida" das Configurações (`identidade-e-ciclo-de-vida.tsx`) usa o mesmo gancho: os dois lugares nunca
  divergem. `itensNaLixeiraSob` conta o que a Lixeira mostra recortada por um contêiner (ele, se está na lixeira, e o que
  mora abaixo dele em qualquer nível, só o que quem olha alcança): é o número do link "Ver N itens deste Espaço (desta
  Pasta) na lixeira", um `BotaoLink variant="link"` para `/configuracoes/lixeira?origem=<id>`.
- **Cabeçalhos de Espaço, Pasta e Lista com `AcoesDoCabecalho`.** "Configurações" é atalho de ícone (o link continua com o
  nome "Configurações"), o "Criar" sólido (menu Lista/Pasta ou Lista/Subpasta; "Nova Lista" na Subpasta), ou a volta quando
  o estado próprio não é ativo, e o ⋯ "Ações": Acessos e o ciclo de vida no Espaço; Acessos, Mover para…, "Habilitar
  sprints…" e o ciclo de vida na Pasta; na Lista, "Copiar link do formulário", "Guia do Financeiro" (como antes), Acessos,
  "Nova Tarefa de modelo" (fora da conversacional), "Salvar como modelo" e, por último, "Mover para…". A Lista arquivada ou
  na lixeira ganha a volta como primária pelo mesmo gancho (`kind: "list"`), mas não ganhou Arquivar/Enviar à lixeira no ⋯
  (o plano só pede Espaço e Pasta). O ⋯ "Ações" segue logo depois do link "Configurações" e "Abrir formulário" é
  secundária: o vídeo do Financeiro continua achando tudo pelos mesmos nomes. "De modelo" saiu da barra de criação.
- **As Listas do Financeiro (a lente) ficam como eram**, porque são de outro pacote do pente fino: "Configurações" (com o
  texto) e "Acessos" à vista entre as secundárias, "De modelo" na barra da conta (`CampoDeCriacao.aoCriarDeModelo`, só a
  lente o passa) e o ⋯ com o link do formulário, o Guia, "Salvar como modelo" e "Mover para…". O popup da Conta
  (`ContaDrawer`) não repete "Abrir em página cheia" no ⋯ da ficha: ele já tem o link no rodapé. O pacote do Financeiro
  (WP6b) entrou sem mexer nesse cabeçalho, e ele continua assim por decisão (ver "A tabela", no bloco do WP6b).
- **O "não encontrado" é um só** (`features/estrutura/nao-encontrado.tsx`): o título diz o que faltou ("Pasta não
  encontrada"), a frase é a mesma ("pode ter sido eliminada de vez, depois do prazo da lixeira, ou você não tem acesso", sem
  distinguir os dois, B38; o que está NA lixeira abre, com o selo e a faixa, e não chega aqui) e há "Visão geral" (ou
  "Minhas Tarefas", pelo `MINHAS_TAREFAS_HREF` do painel e da barra) e "Buscar". Some "Registro" e "Contêiner não encontrado".
- **A página da Lista.** A Visualização aberta vai ao endereço (`?visao=`); o estado local continua desenhando e um `?visao=`
  que muda por fora o reconduz. O `visaoVista` guarda só o que o endereço tinha no desenho anterior, e a troca de aba não o
  mexe: gravar nele a aba escolhida fazia o ajuste do render devolver a aba antiga enquanto o `?visao=` velho seguia no
  endereço (com um `?visao=` já lá, clicar outra Visualização, ou abrir uma salva, não mudava nada até a navegação chegar).
  Os avisos são `Toast` dentro de `AvisosFlutuantes` (desde a fusão com o WP5, ver "Os avisos que não empurram nem cobrem"),
  a camada filha DIRETA do `CorpoDeTela` (o bloco de contenção do sticky é o pai): no fluxo, o aviso de cada arraste no
  Quadro empurrava o quadro inteiro uns 60 px e o devolvia ao expirar. O de sucesso expira, o de erro fica. A recusa que o
  servidor devolve DEPOIS do aviso verde aparece no lugar dele, só para um gesto DESTA tela que ainda espera o servidor (o
  molde do `tentativaAtual` de `painel-aprovacao.tsx`): `espera` é o instante do aviso verde do gesto (-1, para a recusa no
  mesmo milissegundo contar) e acaba quando `usePendentes()` chega a zero sem recusa; o `lastResult` só conta se trouxer a
  marca `doServidor` do store. "recusa" (o servidor rodou e disse não) vira "O servidor recusou a última alteração e ela foi
  desfeita: …"; "falha" (rede, conflito, corpo, a refeita que caiu), "A última alteração foi desfeita: …". A recusa LOCAL, de
  qualquer componente (o arrasto do Quadro, o popup da Tarefa, a árvore), nunca acende a faixa, e a desta tela passa por
  `mostrarErro`, que encerra a espera. Dispensar a recusa leva o aviso verde junto. O instante sai de uma função do módulo
  (`agora`), porque o `reportar` vai como prop `report` e o React Compiler acusaria `Date.now()` nele. O Quadro de uma Lista
  vazia desenha as colunas (cada uma com o "+" do cabeçalho, o único gatilho de criação: a coluna vazia só diz que está vazia,
  como no quadro de Negócios do WP5), e a barra de Visualizações espera a primeira Tarefa. Arrastar no Quadro, e
  no Quadro conversacional, avisa para onde a Tarefa foi, e soltar na própria coluna não grava. O ⋯ da linha da tabela tem
  "Mover para outra Lista…" (o `MoveTaskDialog` pela URL, o da ficha) e a seção "Mudar Status", um item por Status só com o
  nome, o motivo do desligado na dica (`ItemDeMenu.motivoNaDica`); "Mover para" ficou só para mudar de lugar (desde a fusão
  do WP6, também no ⋯ da tabela da lente financeira: ver "A tabela", no bloco do WP6b). O estado da
  Conversa (aberta, pendente, resolvida) mora sob o Status da linha, em toda largura; a célula do Canal ficou só com o Canal
  (o selo do provedor a partir de @6xl). O "Limpar" da barra de Visualizações devolve o foco ao "Filtros"; na lente
  financeira, ao da barra da lente (`ViewBar.aoFocarFiltros`). O lote só abre o painel "Resultado do lote" quando há o que
  contar além do "foram" (`resumoDoLote` dá a linha do aviso).
- **O store marca a origem da recusa** (`dados/store.ts`, WP4): `lastResult.doServidor` é "recusa" quando o servidor rodou a
  gravação e disse não, "falha" quando ela não se confirmou por outro motivo do lado de lá; a recusa local do domínio (e o
  aceite) não traz a marca, e a falha de `GET /estado` também não (não é a recusa de uma gravação). `usePendentes()` expõe
  quantas gravações ainda esperam o servidor. Quem só lê `lastResult.ok` e `lastResult.error` não muda.
- **A Pasta com sprints** (`sprint-panel.tsx`): cada sprint aparece UMA vez, na régua "Sprints" (no lugar da "Listas"), com o
  período (ou "sem período"), as abertas, o selo "arquivado" da fechada e, na ativa, o ⋯ "Fechar sprint…"
  (`useFechamentoDeSprint`); o painel lateral guarda só o modo (a duração, "Nova sprint", "Desabilitar sprints"). A
  confirmação nomeia a próxima pela regra de `closeSprint` (`proximaSprint`: a primeira ativa e datada que começa depois; a
  Lista sem período nunca é a seguinte). Os avisos vão ao Toast da página (o painel some ao desabilitar), que flutua no pé
  do corpo (`AvisosFlutuantes`, como no Espaço), e o foco vai ao
  nome da sprint fechada ou ao ⋯ "Ações" da Pasta, porque o botão que o tinha sai da tela no mesmo gesto.
- **Configurações.** A aba Geral fica montada (escondida) nas outras abas, e Status, Campos e Tipos de Tarefa também, depois
  da primeira visita: trocar de aba não perde o que se digitava. "Alterações não salvas." fica ao lado do Salvar, medido
  contra a mesma base do rascunho (um Espaço sem cor não abre "alterado"). O formulário de Identidade não remonta mais
  quando o registro muda: segue o registro CAMPO A CAMPO (`rebasearRascunho`: o que ninguém mexeu aqui acompanha, o mexido
  fica, e o mexido aqui e lá avisa "Este Espaço mudou enquanto você editava: confira antes de salvar."), e o Salvar manda só
  o que difere do registro, para nunca regravar o valor velho por cima do que outro Membro gravou. Campos e Tipos de Tarefa
  mostram uma lista só (os definidos aqui, e os herdados numa régua própria); a contagem dos Tipos conta o padrão da
  plataforma onde ele nasce (`contagemDosTipos`, em `cabecalho-do-aspecto.tsx`: diverge de `contagemAcumulada`, que o deixa
  de fora). A aba Status de quem herda mostra os Status herdados, só leitura. "Já definido em" mostra 5 e um "Ver mais".
  Subir e Descer de cada Status moram no ⋯, onde todo item tem ícone e o "Remover" vem depois do separador. As frases não
  falam em "contêiner" nem em "Concessão".
- **Acessos** diz quem vê hoje (`memberReachesContainer` por Membro ativo, com o Papel e "acesso direto") antes de oferecer
  dar acesso.
- **A Tarefa.** Na lixeira, a faixa "Esta Tarefa está na lixeira" tem "Restaurar", o ⋯ troca "Enviar à lixeira" por
  "Restaurar da lixeira" (os dois desligados, com o motivo, para quem não escreve na Tarefa) e enviar à lixeira dá um aviso
  com "Desfazer". O estado que vem de cima diz QUEM está assim (`causaDoEstado`: a Tarefa-mãe, a Lista, a Subpasta, a Pasta ou
  o Espaço, com o link para ele e a Lixeira recortada), na faixa e no motivo do "Enviar à lixeira" desligado. "Usar fluxo
  manual" só aparece onde o Campo "Integração manual" alcança a Lista (`fluxoManualSeAplica`), e o cartão de Aprovação sem
  aprovação não é mais desenhado. Checklists, Subtarefas, Dependências e Recorrência vazias mostram só a régua e o "+";
  Vínculos vazios, só a régua. A `LinhaDeProp` se chama "<rótulo> <valor>" e, no Campo obrigatório, "obrigatório" no fim
  (`aria-labelledby`), apaga o vazio (`vazio`, que se diz "Vazio" também nos Campos; o Progresso diz "sem Checklist"), leva
  o foco ao CONTROLE de entrada do editor ao abrir (o seletor, o campo, o interruptor; nunca o "Remover" de um chip nem o
  "Iniciar cronômetro"; sem controle, o "Pronto") e o devolve à linha ao fechar por "Pronto" ou Esc, e corta texto com o
  title (ou quebra em `linhas`, os Campos de texto em 3). O diálogo do popup se chama pelo título da Tarefa
  (`SidePanel.nomeAcessivel`), e o topo visível continua "Tarefa" (o título é o `<h1>` da ficha). "Abrir em página cheia"
  mora no ⋯ do popup da Lista (`TarefaCompleta.paginaCheiaNoMenu`, que o `TaskPanel` passa), com ícone próprio (não o do
  "Ampliar"); todo item do ⋯ tem ícone. O filtro da Atividade é o `ActionMenu`. O valor de antes/depois do Registro sai
  formatado (`valorDoRegistro`). A nova Subtarefa nasce com o Tipo da mãe (`SeletorDeTipoDeTarefa padrao`). O cronômetro
  aberto conta os segundos.
- **Minhas Tarefas** se chama "Minhas Tarefas" (como o menu e a barra global), abre em "Abertas", o destino da barra global
  (o selo da barra conta as vencidas, e a Dica dá o total das abertas), grava `?recorte=` no endereço e conta o recorte aberto
  ("N Tarefas"; com busca, "N de M neste recorte"). A leitura do endereço (os recortes, o inicial, `recorteDoEndereco`) mora em
  `features/estrutura/recorte-de-minhas-tarefas.ts`, a mesma para a página e para a casca. "Hoje" são as
  abertas que vencem hoje, com ou sem hora (antes, só a agenda com hora), pela MESMA derivação do atalho "Para hoje" do
  Início: `vencemHoje` (`features/estrutura/vencem-hoje.ts`), sobre os recortes do domínio, até ele ganhar esse recorte. O
  atalho leva à aba com o mesmo número, e o detalhe fala do próximo horário, dos que já passaram ou, sem hora, "sem hora
  marcada". Ganhou busca pelo título e ordem; perdeu a coluna "Estado". A busca é a busca da tela do "/" (`data-atalho-busca`
  e `aria-keyshortcuts="/"` no campo, a regra do WP2).
- **A Lixeira** tem busca, filtro por família, "Mostrar mais" (50 por vez) e o recorte `?origem=<id>` (o contêiner e o que
  veio de dentro dele, com o recorte à vista e "Ver toda a lixeira"); "Restaurar" leva o nome do registro no nome acessível
  e a frase da família vai na Dica; "Eliminar agora" mora no ⋯ da linha da Tarefa, a única família que elimina antes do
  prazo (nas outras não há ⋯: seria um menu de um item morto); a linha restaurada fica no lugar ("Restaurado/Restaurada",
  com "Abrir"), mas a régua e o "Mostrando N de M" contam só o que segue na lixeira; o aviso traz "Abrir" e, nas famílias
  do store, "Desfazer". Os avisos flutuam no pé do corpo (`AvisosFlutuantes`): no fluxo, o de cada "Restaurar" descia as
  linhas, contra a linha que fica no lugar, e restaurar um Contato aqui empurrava a tela, e em `/crm/contatos?estado=lixeira`
  não. A busca é a busca da tela do "/", como a de Minhas Tarefas.
- **Mudanças no design** (`design/components.tsx`): as setas e o Enter do campo de busca do `Select` e do `MultiSelect`
  andam e escolhem na lista (`BuscaDeOpcoes aoTeclar`), o campo aponta a lista e a opção ativa (`aria-controls`,
  `aria-activedescendant`), a busca que filtra devolve o destaque à primeira opção (e `useListKeys` nunca deixa o destaque
  fora da lista), e escolher com o foco no painel devolve o foco ao gatilho; o campo inteiro do `MultiSelect` abre a lista (um
  clique no "x" de um chip continua sendo do chip). Props novas, sem mudar quem não as usa: `ItemDeMenu.motivoNaDica`,
  `ConfirmDialog.semConfirmar` (um botão só no rodapé, o `cancelLabel`: o link público que quem não administra não vê) e
  `SidePanel.nomeAcessivel`.
- **O caminho dos diálogos por URL** (`useCreateContainerDialog`, `useMoveTaskDialog`) é lido na hora do gesto, não no
  render: logo depois de uma navegação o endereço do navegador ainda é o da página anterior, e o "Criar" do Espaço mandava
  para a última Lista visitada.
- **Ficou de fora, de propósito:** o tamanho do cartão do Quadro (o "quadro padrão" do dono, 2026-09-23), o robô sobre a
  última linha e sobre o véu dos diálogos, o realce do menu na página da Tarefa e a árvore (casca, WP2), e o seletor de
  Contato que abre vazio no diálogo da Tarefa conversacional (`features/crm/seletor-de-registro.tsx`). **Pendente do
  domínio:** a recusa de criar Espaço (`mayBuild` e o limite) não é exportada como derivação, então a Visão geral repete as
  frases à mão; e "vencem hoje" (com ou sem hora) ainda não é um recorte de `recortesDeTarefas`.

## WP5 do pente fino: fichas e quadros do CRM

**O ciclo de vida no ⋯ (`features/crm/ciclo-de-vida.tsx`).** `useCicloDeVidaDoRegistro` substituiu o
`AcoesDeCicloDeVida`: devolve as PEÇAS do cabeçalho (`primaria`, `menu`, `destrutivas`, `dialogos`) e a ficha as entrega ao
`AcoesDoCabecalho` com as dela, no ⋯ "Ações de {nome}". A primária "Restaurar" só existe fora do `ativo`; "Arquivar" vai ao
⋯; "Excluir" (ou "Excluir permanentemente" na Lixeira) é a destrutiva, no fim, depois do separador, em vermelho. Contato
põe "Mesclar com…" antes; Funil, "Definir como padrão" e "Migrar Negócios"; o Negócio tem "Marcar como ganho" como
primária e "Marcar como perdido" como secundária (encerrado, "Reabrir"). Os `dialogos` moram FORA do `PageHeader`
(sticky com z-index, Lei 2). O impedimento conhecido antes do clique (§10) desliga o item com a frase do domínio
(`motivoParaNaoArquivar`, `motivoParaNaoEnviarParaLixeira`, `motivoParaNaoExcluirPermanentemente`): o Funil padrão e o
Funil com Negócios (`fraseFunilComNegocios`, `fraseFunilComNegociosAbertos`), o último admin de uma Empresa. A primária
"Restaurar" também (`motivoParaNaoRestaurar`, o Papel vem antes): o Negócio ABERTO com a Empresa na Lixeira ou com o Funil
fora do ativo não restaura, e a ficha já tem os dois estados (`motivoParaNaoRestaurarONegocio`, as regras e a ordem da api;
um encerrado restaura sempre).

**A exclusão não é recusada depois de confirmada.** O diálogo de exclusão aceita uma conferência
(`ConferenciaDaExclusao`, uma função que desenha um componente sem desenho, montado só com o diálogo aberto) que relê, pelas
rotas de leitura que já existem, o que a api recusaria (`features/crm/conferencia-de-exclusao.tsx`): `ConferenciaDoContato`
(único admin vigente de Empresa fora da lixeira, Negócios, e, de vez, Conversas) e `ConferenciaDaEmpresa` (Negócio aberto e
filial, RN-EMP-09/10). O confirmar espera ("Conferindo o que impede a exclusão…") e trava com a frase e os links; leitura
que falha não trava (decide a api). A recusa da api que ainda vier fica DENTRO do diálogo (`ConteudoDaRecusa`), com a
saída (`saidaDaRecusa(erro, fechar)`, o "Migrar Negócios" do Funil); um 409 trava o confirmar, uma falha de rede deixa
tentar de novo. O texto da exclusão permanente é por tipo (Negócio e Funil não falam de Identificadores nem de Endereços;
o Funil conta as Etapas, `oQueSeApagaDoFunil`). A regra "o Contato que absorveu outros não sai de vez" a tela não enxerga
(a lista nunca traz `mesclado`): vira a nota `NOTA_DA_MESCLAGEM` no diálogo. Depois de excluir de vez, a ficha volta à
Lixeira da lista com o aviso por `marcarChegada`, e as listas o leem (`lerChegada`). A conferência mora FORA dos filhos do
`ConfirmDialog` (qualquer filho, até um que desenha null, abre a área do corpo): sem conferência em curso, recusa nem nota,
o diálogo não tem corpo. Excluir de vez NÃO relê o registro apagado (`invalidarCrmSemORegistro(prefixo, chave)` em
`dados/crm/cliente-crm.ts`, usado pelas quatro `excluir…Permanentemente`): revalida as listas e as outras fichas, menos a
chave do registro e as que moram sob ela (notas, consentimentos). Antes o GET dava 404 e a ficha piscava "não encontrado"
(o popup da Empresa, o SidePanel de não encontrada) antes de navegar; a entrada velha fica no cache e quem volta ao
endereço relê ao montar.

**As linhas da Lixeira.** `AcoesDaLinhaDaLixeira` (Restaurar à vista e o ⋯ "Ações de {nome}" com "Excluir
permanentemente") só PEDE; o diálogo é da página (`useExclusaoNaLista`), fora da `<tr>` que sobe no hover e do
`@container` da lista (a contenção de layout prende um `fixed`, Lei 2). O `RecordList` agora é `@container` (as colunas
`hidden @3xl:table-cell` de Contatos, Empresas e Funis nunca apareciam): célula nenhuma desenha diálogo. A coluna "Estado"
saiu das listas do CRM (o estado é a aba, e ela vinha vazia em Ativos). Excluir de vez pela linha leva o foco, no sucesso,
ao ⋯ da linha seguinte (ou da anterior; sem vizinha, à aba ativa da lista): a linha some com o ⋯ que abriu o diálogo, e o
foco devolvido a ele caía no `<body>`. As vizinhas são lidas no pedido (`document.activeElement` está no menu da linha) e
o foco sai num efeito depois do fechamento, que roda depois de o `useModal` devolver o foco.

**Os avisos que não empurram nem cobrem (`features/shell/avisos-flutuantes.tsx`, no barril `features/shell/ui`; nasceu em
`features/crm/` e foi para a casca na fusão dos pacotes, porque a regra vale para toda tela).** `AvisosFlutuantes` põe o `Toast` numa
camada `sticky` de altura zero com a pilha `absolute` (`.avisos-flutuantes` no fim de `componentes.css`, fora de camada
para vencer o `sticky top-2 mb-3` do Toast; o X ganha 24 px). O aviso de 58 px no fluxo empurrava a ficha e punha o
"Remover" do Identificador seguinte sob o ponteiro; depois, preso ao topo e na largura toda, ele COBRIA a primeira faixa de
controles (o "Editar" de Dados, o cabeçalho e a 1ª linha das listas, a barra e o "+" de toda coluna do quadro), e o de erro
não expira. Agora a pilha fica no PÉ do que se vê, à esquerda, com a largura de uma confirmação (`--modal-sm`) e terminando
antes da reserva do robô (`--robo-flutuante-reserva`): em `sticky`, `top: 100%` é a altura da área que rola, então o
invólucro cola no pé com conteúdo curto ou comprido, role a tela ou não (medido no Chrome 158). A camada é filha DIRETA do
`CorpoDeTela` (o bloco de contenção do sticky é o pai: dentro de uma seção ela pararia no fim dela), e o aviso de cada tela
é um só: os Vínculos da Empresa (`recusar`, com o "Trocar admin"), as Etapas do Funil (`onRecusa`), os Negócios do registro
(`avisar`, com o "Abrir Negócio") e os Consentimentos (`avisar`) entregam os deles à ficha. A Reunião também usa a camada,
e, desde a fusão, a Estrutura: a página da Lista (o aviso de cada arraste no Quadro e a recusa do servidor), a Lixeira, a
Pasta e o Espaço. Desde a fusão do WP6, as Ferramentas também: os avisos da `TelaDeFerramentas` (os do `report` e o "foi
para a lixeira" do Flow, com Desfazer) vão à camada do corpo de cada aba (`AbaGrupos`, `AbaComunidades` e `AbaFlows`
recebem `avisos`); entre o cabeçalho e a barra de filtros, cada aviso empurrava a barra e a lista. Fora dela, com o `Toast`
no fluxo, ficaram as Configurações dos contêineres (`container-settings.tsx`) e a ficha da Tarefa (`tarefa-completa.tsx`,
também em popup), e as telas do WP6a e do WP6b que ainda não usam a camada: o Chat (`ia/chat`), as Aprovações, as fichas e
os editores da IA (Agente, Automação, Habilidade, Coleção, Documento) e as seções de Personalizar, as Configurações do
Espaço (Membros e a ficha do Membro, Equipes, Papéis, Tags, Campos, Templates, Auditoria e Integrações, cujos avisos são os
do menu da Integração) e as tabelas do Financeiro (Notas fiscais, Produtos, Plano de contas e Workflows). A troca delas
não foi pedida nas fusões.

**As linhas de ficha.** Identificador (Contato e Empresa) e vínculo de Contato da Empresa têm UM ⋯ cada; "Remover" e
"Encerrar vínculo" são as destrutivas, no fim, com confirmação. A confirmação que grava guarda a recusa DENTRO dela
(`ConfirmacaoComRecusa` em `ciclo-de-vida.tsx`, com `CaixaDaRecusa`; um 409 trava o confirmar com a frase): no aviso da
ficha a recusa ficava atrás do véu e fora do `aria-modal`. O "Editar cargo…" dos Vínculos faz o mesmo. Sem Nome, o ÚLTIMO
Identificador de um Contato não sai nem é transferido (INV-CON-01): "Remover" e "Transferir…" nascem desligados com a
frase de `validarContato` sobre os que sobram, a regra que a api aplica. Depois de remover um Identificador, encerrar um
vínculo ou remover uma Etapa, o foco vai ao "Adicionar …" da seção (`RemoveStageDialog focoAoConcluir`, o "Adicionar Etapa"
da ficha): a linha sumia com o ⋯ que tinha o foco. O formulário embutido (Identificador, Contato da Empresa, nova Etapa,
consentimento) abre com o foco no campo, tem Cancelar e devolve o foco a quem o abriu; o botão da seção diz que ele está
aberto (`aria-expanded`, repassado pelo `Button`, com `aria-controls`) e, aberto, fica desligado com
`FORMULARIO_JA_ABERTO` (`features/crm/formulario-embutido.ts`): antes o mesmo rótulo fechava o formulário e descartava o
que foi digitado. Salvar e Descartar de Endereços, Campos adicionais e do painel do Funil só aparecem com mudança por
salvar, e Descartar REMONTA o editor (`key` de versão): o de Campos adicionais guarda as linhas dele, iniciadas uma vez, e
continuava mostrando o valor descartado, que a próxima edição devolvia ao rascunho. A Etapa grava ao sair do campo e diz
"Salvo" na linha por `--dur-aviso` (`lerDuracao(…, { medidor: true })`, que o barril exporta no bloco do WP5; sem o token
resolvido, o status fica); a linha é chaveada pelo id (a gravação não a remonta e o Tab segue). Cada campo da Etapa tem o
erro dele, ligado por `aria-describedby` (o `TextInput` o aceita) e começando pela Etapa ("Etapa “Novo”: …"); no Novo
Funil o "Etapa N:" é montado na hora de desenhar, com a posição atual da linha. Nos formulários de Contato sai só o erro
do campo que mudou (`errosSemOQueMudou`; o do Nome, que é de INV-CON-01, sai com o Nome ou um Identificador). Remover uma
Etapa passa SEMPRE pelo diálogo (`?remapear-etapa=`), e sem Negócios ele não tem corpo. "Privado" não nasce no Novo Funil
e, na ficha, só aparece num Funil já privado (ainda não esconde nada). O Proprietário aparece uma vez, no cabeçalho (no
Negócio também: a meta é ele, o Funil está na trilha e a Etapa na seção dela). "Dono" do Negócio virou "Cliente" (dono é
sinônimo proibido), e "Trocar cliente" e "Mudar de Funil" são diálogos. A Qualificação do Contato é o item do Catálogo
(`nomeDaQualificacao` mostra o nome, na ficha e na Reunião; o texto livre antigo continua escolhido). "Vincular a uma
Empresa" na ficha do Contato usa `POST /empresas/:id/contatos`. A página de um Contato absorvido leva ao sobrevivente com
`?mesclado=<absorvido>`, e a ficha diz quem foi mesclado ali e quando. No popup da Empresa o "Fechar" é o último controle
do cabeçalho, no canto, depois do ⋯.

**O seletor de registro.** `SeletorDeRegistro` só abre a lista com algo digitado, mora na camada do topo
(`useFlutuanteAncorado`, vira para cima e sai do corte da área que rola do diálogo), leva o foco ao "Trocar" ao escolher
(e de volta ao campo ao trocar) e guarda o desempate (`RegistroEscolhido.detalhe`). O Enter e o `aria-activedescendant` só
valem com as opções da busca ATUAL na tela: durante o "Buscando…" os candidatos ainda são os da busca anterior.

**O quadro de Negócios.** Toda coluna tem o "+" "Novo Negócio em {Etapa}" no cabeçalho, que abre o diálogo por
`?criar=negocio&etapa=` já na Etapa (`ValorInicialDoNegocio.etapaId`); a coluna vazia só diz que está vazia (desde a fusão,
também nos quadros da Estrutura: `VazioDaColuna` não tem mais a versão clicável, e o "+" do cabeçalho é o único gatilho). Na
`ColunaDeQuadro` o "+" (`mais`) mora FORA do `h2`, irmão que não encolhe, e o nome encolhe (a `Pilula` com `TextoTruncado`):
dentro do título que corta, um nome longo empurrava o "+" para fora da vista, o corte comia o anel de foco dele e o nome do
título incluía "Novo Negócio em …". "Perder" é a última ação do ⋯ do cartão, separada. O título do cartão quebra em duas
linhas (`TextoTruncado linhas={2}`). O Funil escolhido vai à URL (`?funil=`), e a ficha do Negócio volta a ele; "Meus"
ligado ganha a marca e a faixa "Mostrando só os Negócios em que você é o Proprietário · Mostrar todos". Ativos, Arquivados
e Lixeira (`?estado=`): os dois últimos são uma lista do Funil com Restaurar e, na Lixeira, "Excluir permanentemente". A
página lê essa lista: o total vai ao cabeçalho ("120 na Lixeira", "1 arquivado") e "Mostrar mais" pede mais 50 ao servidor
enquanto houver (o limite volta a 50 quando a aba, o Funil ou o "Meus" mudam). Com a chave nova ainda sem resposta
(`isLoading`), os dados do `keepPreviousData` só aparecem se forem do MESMO filtro (o "Mostrar mais"); de outra aba, Funil
ou "Meus", é esqueleto, nunca a lista errada nem o vazio falso. O título corta com reticências (`TextoTruncado` na coluna
`w-full max-w-0`, as outras sem quebrar: sem isso o título longo alargava a tabela), e a Lixeira não tem a coluna Situação.
Na Lixeira a ficha do Negócio mostra só o selo dela.

**O resto.** `RecordRow` quebra o valor em vez de cortar. `/crm` redireciona à Caixa de Entrada. Os "não encontrado" de
Contato, Empresa, Negócio e Funil têm "Voltar para …" e perderam o texto de cadastro anterior. Os textos tiraram o código
de regra (RN-NEG-11), o jargão de resolução do Transferir e os travessões dos diálogos de criação. O palco da Reunião só tem
Abrir e Finalizar: Microfone, Câmera, Compartilhar e um "Mais" com cara de botão não faziam nada, e a linha "Participantes"
era o número 2 escrito no código.

## WP2 · casca e navegação (pente fino de UI)

Acrescentado no fim pelo pacote WP2. Usa as peças do WP1 (`Dica`, `BotaoDeIcone`, `TextoTruncado`, `focoInicial`).

**O trilho.** Cada quadrado tem a `Dica` (não mais `title`), que abre AO LADO (`lado="direita"`) e deixa o ponteiro passar
(`atravessavel`, abaixo): embaixo, a 4 px do quadrado seguinte (o `gap-1` e a `--flutuante-folga` medem o mesmo), o balão cobria
o vizinho, segurava o ponteiro e o clique nele só fechava a dica. Vale para a marca, os assuntos e o pé Configurações. Os ícones
são únicos: CRM é `BookUser` (o `Contact` é da tela
Contatos), IA é `Sparkles` (o balão é de Conversa), e no Financeiro o "Dashboard" virou **Resumo** com `Gauge` e Workflows ganhou
`Route` (`LayoutDashboard` é dos Painéis e `Workflow` dos Flows). O selo da IA conta `aprovacoesPendentes`
(`features/shell/assuntos-do-trilho.ts`): as pendentes que o Membro ALCANÇA (`alcancaAAprovacao`, a regra numa cópia só: a tela
de `/ia/aprovacoes` a usa nas pendentes e nas decididas, e um teste compara o cabeçalho dela com o selo). A Conferência do Resumo
de uma conta que ele não vê fica fora; antes o trilho contava todas as do Espaço e mostrava um "6" que a tela
não tinha. A Dica e o leitor de tela dizem o que ele conta ("6 aprovações pendentes"), e o painel da IA ganhou o item
**Aprovações** com o mesmo número (`/ia/aprovacoes` deixou de acender "Personalizar"). **Configurações tem painel próprio**
(`ASSUNTO_CONFIGURACOES` em `app-shell.tsx`, as seções da página `/configuracoes` menos a Caixa de Entrada, que é do CRM; desde a
fusão do WP6, montadas da MESMA lista dos cartões da raiz, `SECOES_DAS_CONFIGURACOES`, ver o bloco do WP6b): em
`/configuracoes/*` o painel lista as seções, a atual acende e o link do pé do trilho é a página atual (o trilho dizia "Trabalho").

**O painel.** O rótulo de grupo ("Trabalho", "Espaços", "Sessões") é texto, sem caixa (parecia um campo). O painel rola com a
barra fina do sistema (era `sem-barra`) e, a cada troca de endereço, a linha atual (`[aria-current="page"]` ou
`[data-ativo="true"]`) vem à vista com `scrollIntoView({ block: "nearest" })`: o Espaço recém-criado no fim da árvore aparece.
Recolher e abrir o menu são dois `BotaoDeIcone` com `aria-expanded` (o de recolher com `aria-controls` no painel) e, no gesto do
TECLADO (o clique com `detail` 0: Enter ou Espaço), o foco segue para o botão que ficou. No clique do mouse, não: o foco posto
pelo script abriria a Dica do outro botão longe do ponteiro, e ela ficaria aberta. "Minhas Tarefas" (painel e barra) leva a
`/estrutura/tarefas?recorte=abertas` (`MINHAS_TAREFAS_HREF`, as abertas atribuídas a mim, vencidas primeiro; antes caía em
"Atribuídas a mim", com as fechadas de anos atrás no topo) e acende SÓ na lista e só no recorte que abre (a tela do painel cujo
endereço leva parâmetros, `telaAtiva`, e o item da barra, `ehAPaginaDoItem`, só acendem com todos eles na URL: em "Todas que eu
vejo" não é Minhas Tarefas). Os parâmetros valem como a tela os lê (`parametrosDoItemValem`, em `barra-global.tsx`, a mesma conta
nos dois): sem `?recorte=`, ou com um desconhecido, a página abre em "Abertas" (`recorteDoEndereco`) e o item acende. Na fusão com
o WP4, o endereço sem parâmetro (o "Minhas Tarefas" da Tarefa não encontrada, o "Ver todas" da Reunião, um endereço salvo)
mostrava Minhas Tarefas e não acendia nada; os dois links passaram a usar `MINHAS_TAREFAS_HREF`. Nos outros recortes (Vencidas,
Hoje, Esta semana, Atribuídas a mim) o título continua "Minhas Tarefas" e o item não acende: acender em todos menos "Todas que eu
vejo" é decisão do dono. A página cheia de uma Tarefa acende na árvore a
Lista dela (`ListaDaTarefaAbertaContext`, `data-ativo` sem `aria-current`), como a trilha da página. O "Nova pasta" do Chat tem a
altura das linhas (era um alvo de 20 px) e o grupo "Chats" vazio diz isso ("Nenhum chat ainda." ou "Nenhum chat fora de
pasta."). A Dica do «+» de "Novo chat" abre à esquerda, sobre o rótulo "Chats" (texto): embaixo, cobria o «⋯» da primeira Sessão.

**O recorte de `/estrutura/tarefas` É o do endereço**, a cada desenho (era lido só na montagem): o Next não remonta a página
quando só a busca muda, e os links com `?recorte=` (Minhas Tarefas, "+ N em Todas que eu vejo", "Ver as N em Minhas Tarefas")
não faziam nada de dentro da própria tela. Trocar de aba grava o `?recorte=` (`router.replace`, `scroll: false`); a aba troca na
hora e, quando o endereço muda, ele volta a mandar (o ajuste é no render, sem efeito). Na fusão com o WP4 a tela ficou com este
ajuste (o `recorteVisto` do WP4 também seguia voltar e avançar, mas, com um `?recorte=` já no endereço, desfazia a troca da aba
até a navegação terminar) e com a aba inicial do WP4: sem `?recorte=`, ou com um desconhecido, é "Abertas" (`RECORTE_INICIAL`,
em `features/estrutura/recorte-de-minhas-tarefas.ts`, que a casca também lê). A Visualização da Lista (`?visao=`) tinha o mesmo
defeito e foi corrigida no mesmo sentido (ver "A página da Lista", no bloco do WP4).

**O título da aba** é `tituloDaRota` (`features/shell/titulo-da-aba.ts`, puro, testado): "Contas a pagar · N1 Digital". Nome do
registro para Espaço, Pasta, Lista, Tarefa e Sessão de Chat (do store) e "Configurações de X"; para o resto, o rótulo da tela do
painel de caminho mais longo que casa (`TELAS_DO_TITULO`), ou o do assunto. As fichas do CRM novo ficam no nome da tela
("Contatos"): o nome vem da api e a aba não espera por ele. A casca escreve `document.title` por efeito e, ao sair, devolve o de
antes só se ninguém o trocou no meio (a página pública chega com o próprio título).

**A linha da árvore** (`linha-da-arvore.tsx`). O nome é `TextoTruncado`; o ícone mora numa caixa do tamanho do `--icone-xs`
(nunca encolhe, os nomes do mesmo nível alinham; os desenhos vêm pelo `Icone`, traço 1,5); o cadeado é o `Icone` com o texto em
`sr-only` (`rotuloPrivado`: "Lista privada", "Pasta privada", "Subpasta privada", "Espaço privado"). O «+» e o «⋯» **não reservam
largura em repouso** (`.arvore-acao`, bloco WP2 de `componentes.css`: `max-width: 0` e o corte só em repouso; abrem no hover da
`.arvore-linha`, no `:focus-within`, com `[data-flutuante]` dentro, o menu ou a dica, e sempre em `(hover: none)`). As classes
`opacity-0`/`[@media(hover:none)]:opacity-100` do A7 continuam. Um «+» de um item só (a Tarefa da Lista, a Lista da Subpasta) é
um botão direto, "Criar Tarefa em X"; com mais de um, o menu "Criar dentro de X". Os dois são o quadrado de 24 px do sistema
(`btn-icone-xs`) e a linha tem a altura das telas do painel (`--item-nav-h`). O «⋯» de Espaço, Pasta e Lista abre com
**"Configurações"** (`useMenuDaLinha`: navega para `<contêiner>/configuracoes`), depois «Mover para…» e, depois de um separador,
«Subir» e «Descer»; o Convidado e a linha salvando seguem sem «⋯». A pasta do Chat põe "Excluir pasta" depois de um separador.
A linha do Espaço, da Pasta e da Lista abertas passou a ter `aria-current` (WP2; antes nenhuma linha da árvore o tinha), e a
Lista da Tarefa aberta em página cheia acende só com `data-ativo`.

**A barra global.** A pílula da busca tem nome ("Buscar em tudo") e a Dica com a tecla "/"; em `/buscar` ela não aparece (a
página tem o campo, já com o foco). O número de Minhas Tarefas continua sendo o das vencidas e a Dica diz o que ele conta
(`detalheDeMinhasTarefas`, curto para caber numa linha: "86 das 135 Tarefas abertas estão vencidas.", "Sua única Tarefa aberta
está vencida."). O número é desenho
(`aria-hidden`); o nome do link leva o que ele conta depois de uma vírgula ("Notificações, 88 avisos"), sem o "item(ns)" nem o
travessão de antes; `plural` escreve o número em pt-BR ("1.234 avisos"). A pílula e a tecla "/" passam a `--texto-3` (o
`--texto-4` dava 4,37:1, bloco WP2 de `controles.css`). **As Dicas da barra deixam o ponteiro passar** (`atravessavel`): embaixo
dela moram as ações do cabeçalho da tela. A de Minhas Tarefas abre à esquerda, no vão entre a busca e as pendências; a do sino é
uma linha só (o nome; o número já está no nome do link) e abre embaixo, porque nenhum lado está livre (Minhas Tarefas à
esquerda, a conta à direita). O avatar da conta não tem balão: o nome do Membro é o rótulo (o `dica` do `ActionMenu` virava um
`title` nativo ao lado das Dicas do sistema).
**O "/" procura primeiro a busca DA TELA**: um campo dentro do `<main>` com o atributo `data-atalho-busca`
(`ATALHO_DA_BUSCA_DA_TELA` em `barra-global.tsx`) recebe o foco em vez de a tecla levar à busca global, se estiver ligado e à
vista (`buscaDaTela`: `checkVisibility`; onde o navegador não a tem, vale o foco pegar, conferido por `document.activeElement`).
Escondido ou sem pegar o foco, a tecla segue para `/buscar` (nunca é engolida). Com a busca da tela à vista, a pílula deixa de
anunciar a tecla (sem `atalho` na Dica, sem o `<kbd>`, sem `aria-keyshortcuts`; `useTelaTemBusca`, um `useSyncExternalStore`
sobre o `<main>`). **A tela que declara `data-atalho-busca` declara também `aria-keyshortcuts="/"` no próprio campo** (quem a
tecla foca é quem a anuncia). O WP2 contava com a Caixa de Entrada do WP3 como a primeira, mas a lista do WP3 não tem campo de
busca; quem o declara, desde a fusão, são as buscas do WP4: Minhas Tarefas ("Buscar no recorte", `#busca-de-tarefas`) e a
Lixeira ("Buscar na lixeira", `#busca-da-lixeira`). Nelas o "/" foca o campo em vez de levar a pessoa para `/buscar` (em Minhas
Tarefas, largando o recorte aberto). Tela nova com busca própria declara os dois atributos no campo.

**O robô flutuante SAI DA FRENTE** (`robo-flutuante.tsx`). A reserva no fim do que rola só servia ao fim de uma tela que rola; no
meio dela, ou numa tela que não rola, o robô cobria o "⋯" da última linha e o "Mostrar mais", e o clique levava ao Início. Agora,
a cada quadro de rolagem (captura no `document`), de mutação no `<body>` (com o `aria-modal` que liga e desliga) e de tamanho, ele
procura um CONTROLE sob o círculo (`controleSob`: em 13 pontos do círculo, `pontosDoCirculo`, o primeiro elemento abaixo dele ou
um ancestral casa com `USAVEL`: link, botão, campo, papéis de controle, `tabindex`). Achou: `data-sai-da-frente`, e o robô esmaece,
larga o clique e some (`visibility` no fim do esmaecer). Texto solto não conta. Com o
ponteiro ou o foco nele, ele fica. **Com qualquer diálogo modal aberto ele também sai da frente**: o diálogo que mora dentro de um
contexto de empilhamento mais baixo (o do cabeçalho sticky) não o cobria com o véu, e um clique nele saía da tela no meio de uma
concessão de acesso. Docas, reserva e elevação seguem como eram. **O "pop" de chegada toca uma vez por montagem**: no
`animationend` do próprio robô ele marca `data-chegou` (`CHEGOU`), e `.robo-flutuante[data-chegou]` e
`[data-sai-da-frente]` têm `animation: none` (bloco WP2 de `componentes.css`). As voltas seguintes só esmaecem. Sem a marca, tirar
o `data-sai-da-frente` devolvia o nome da animação e ela recomeçava do zero a cada rolagem e a cada revisão (lei 4).

**O Guia do Financeiro** abre sozinho só na ÁREA do Financeiro (`ehAreaDoFinanceiro`: `/financeiro/*`, a Pasta Financeiro e as
Listas dos passos, com as telas de dentro delas); a "entrada" passa a ser a primeira chegada à área na sessão (as mesmas chaves de
`localStorage`/`sessionStorage`, então a gravação do vídeo, que o dispensa por elas, não muda). Antes ele abria por cima do CRM,
da IA e do Início. O foco entra em "Ver o passo a passo" (`focoInicial="confirmar"`), nunca em "Não mostrar mais"; fechado o guia
que abriu sozinho (o vídeo, os passos ou o aviso encolhido, cujo "Fechar o guia" sai da página com o foco), o foco vai ao `h1` do
`<main>` (com `tabindex="-1"`), não ao `<body>`. O vídeo tem nome ("Vídeo: como funciona
o Financeiro"), o anel de foco global (`:focus-visible`: só o teclado acende, não o clique nos controles nativos) e cabe na janela
(`.guia-video`, `--guia-video-folga`); a descrição deixou de prometer "a tela de
verdade" (a gravação é de um Espaço de demonstração, com outro nome: regravar é de `ferramentas/video-do-financeiro/`). O aviso
encolhido é centrado por margem, sem `translate` em repouso, e o X dele é o `BotaoDeIcone` ("Fechar o guia", sem `title`).
**A jornada do Financeiro** (`scripts/jornada-financeiro.mjs`) entra num contexto novo do Playwright, sem `localStorage`, e a
primeira ida à Lista abre o guia com o véu (antes ele abria em "/" e a Lista não o reabria): um `addLocatorHandler` fecha o diálogo
"Como funciona o Financeiro" pelo «Fechar» do rodapé sempre que ele aparece no caminho de uma ação.

**"Servidor indisponível"** (`features/shell/servidor-indisponivel.tsx`, que o `layout.tsx` do grupo `(shell)` mostra quando
`GET /estado` não responde): a ação principal é **"Tentar de novo"** (recarrega a página; gira e engole o segundo clique) e
"Sair da conta" fica discreto, com cara de link, no mesmo `POST /sair`. Era o único botão.

**`/minha-conta`** sem o "Trocar de Membro" (link para `/entrar`) e sem a frase do protótipo; o selo do Proprietário não repete o
do Papel de mesmo nome; o vazio é dito em palavras (com o Papel ausente, "Papel" e "Papel de sistema" dizem "não informado").
**`/buscar`**: cada resultado tem a nota do casamento
(`features/shell/busca-global.ts`, `notaDoCasamento`) e as famílias do STORE vêm pela melhor nota (quem tem o termo no nome antes
de quem casou pela descrição). As do CRM (`chegamDepois`) ficam no fim, na ordem de sempre: a api responde depois do primeiro
desenho, e um grupo com nota melhor que entrasse acima empurraria o que já está à vista (o clique que mirava o primeiro
resultado abriria outro). Dentro de cada família do CRM a nota ordena por lote (`ordenarEmLotes`: a página de início e cada "Ver
mais"), e os que já estavam à vista não se movem quando a página maior chega. O termo acende pela CSS Custom Highlight API
(`::highlight(busca-termo)`, sem mexer no texto; o estilo
vai numa `<style>` que a página põe uma vez, porque o lightningcss do build não conhece o pseudo-elemento e avisaria), com os
índices do próprio texto (`ocorrencias` procura no original, sem baixar a caixa: "İ" vira "i̇" e deslizaria a faixa); a Tarefa
mostra o identificador e o Status; "Ver mais N" no lugar de "Refine o termo" (no CRM pede à api uma página maior, até
`LIMITES_CRM.paginaMaxima`; no store, sem teto, e um teto ali deixava o botão sem efeito depois de 200), com o foco no primeiro
resultado novo quando ele aparece (o botão some no último lote); o cabeçalho diz "34 resultados em Tarefas e Listas", com os
números em pt-BR ("Mostrando 10 de 1.234."); a opção dos inativos também vai ao endereço
(`?inativos=1`); o X nativo do campo saiu e entrou o "Limpar a busca" do sistema. **`/notificacoes`**: as vencidas vêm da mais
atrasada para a mais recente, a seção mostra as 10 mais atrasadas com "Ver as N em Minhas Tarefas"
(`?recorte=vencidas`), quem comentou é dito por `actorLabel` (era "Alguém" para Automação e Integração) e o cabeçalho conta em
"avisos". Toda linha corta com o texto inteiro no `title` (`TextoTruncado`: Aprovações, menções, comentários, Conversas,
vencidas, bloqueadas e Execuções). O número do sino não mudou (T51: o mesmo da barra, do painel e da tela).

**As peças do WP1 que o WP2 estendeu** (acréscimos, nada do que existia mudou de comportamento):

- `calcularPosicao` ganhou os lados **"direita" e "esquerda"** (`LadoDoFlutuante`; a conta é `calcularAoLado`, testada em
  `design/posicao-ao-lado.test.ts`): fica no lado pedido se couber, vira para o outro se lá couber, e senão limita à janela; ao
  lado, `alinhar` vale na vertical ("centro" centra e não vira; "inicio" e "fim" viram). A ponte da Dica ao lado é horizontal
  (bloco WP2 de `controles.css`). Para a Dica numa pilha vertical de alvos.
- `Dica atravessavel`: o balão tem `pointer-events: none` (`.dica[data-atravessavel]`) e o clique sobre ele chega ao controle de
  baixo. Continua pairável (WCAG 1.4.13): fica aberto enquanto o ponteiro está sobre o balão ou na ponte até o gatilho, medido pela
  posição (`sobreADica`, num `pointermove` do documento só enquanto ele está à vista), e fecha no primeiro movimento fora e em
  qualquer clique fora do gatilho. A Dica comum (sem a prop) segura o ponteiro, como antes. Testes em
  `design/dica-atravessavel.test.tsx`.

**Decisões do WP2 para o dono vetar:** o guia abrir sozinho só no Financeiro (o pedido de 2026-10-02 era "quando a Mari entrar
na conta"); o robô sumir enquanto há um controle sob ele (o canto continua dele quando está livre); "Resumo" no lugar de
"Dashboard" (desde a fusão do WP6 também no título da própria tela, `RESUMO_DO_FINANCEIRO`, que antes dizia "Financeiro"; e
"Resumo" já nomeia, no mesmo assunto, a "Conferência do Resumo" de pagamento do Agente e, desde o WP6b, a região "Resumo da
conta" do popup da conta: a colisão vai ao dono junto com o nome); "Workflows" e "Extratos do Marcos" com o nome do sistema
de antes; as Notificações com as 10 vencidas mais atrasadas à vista.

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

<!-- WP6a · IA, Ferramentas e Painéis (início do bloco) -->

**IA, Ferramentas e Painéis depois da auditoria de UI (WP6a).** O que mudou nas telas e as peças que ficam para
quem vier depois:

- Código de regra fora da tela. As recusas da IA e das Ferramentas ainda chegam do domínio com "(RN-AGE-07)",
  "(B94)", "(C40)", "(D-15-12)" ou "(24, 12.1)". `features/shell/sem-codigo.ts` (`semCodigoDeRegra`, `motivoSemCodigo`,
  `atividadesSemCodigo` para o `detail` do Registro de Atividade; nasceu em `features/ia/` e foi para a casca, e para o
  barril, na fusão com o WP6b, porque a Auditoria das Configurações mostra os mesmos Registros) tira, na hora de mostrar,
  só o parêntese que é inteiro código ("(v2)", "(3 itens)" e "(1.024)" ficam: a seção tem um ou dois dígitos depois do
  ponto). A limpeza é NA ORIGEM do valor (a recusa que vira faixa, `title`, motivo de botão ou item do ⋯): `recusaSePronta`
  das Ferramentas já devolve a frase limpa, e as fichas da IA limpam `recusaEditar`, `recusaAdministrar`, `motivoAtivar`,
  `motivoRestaurar`, a recusa da Integração e `fraseDaRecusa` do Construtor. `features/ia/avisos.ts`
  (`useAvisosSemCodigo`) é o `useAvisos` da ficha com o mesmo filtro. `features/shell/sem-codigo.test.ts` varre os
  `.ts`/`.tsx` de `features/ia`, `features/ferramentas`, `features/paineis` e das rotas `ia`, `ferramentas`, `paineis` e
  (desde a fusão) `configuracoes`, sem os comentários, e falha com um código numa frase; os testes de tela
  (`wp6a-editores.test.tsx`, `wp6a-ferramentas.test.tsx`) varrem o texto e os `title` das fichas montadas. Quando o
  domínio parar de mandar o código, o filtro não tira nada e pode sair.
- Peças novas, fora do barril (são da IA e das Ferramentas): `ListaDeProblemas` (`features/ia/lista-de-problemas.tsx`:
  problema e aviso com ícone e "Corrigir" que leva ao lugar; `contarProblemas`), `Leitura` (`features/ia/leitura.tsx`:
  o valor de uma `LinhaDeProp` que não se edita vai no `controle` como texto, nunca como botão desligado; `numero`
  para contagens), `CampoQueGrava` e `CampoDeArquivo` (`features/ia/campos.tsx`), `ICONE_DO_COMPONENTE`
  (`features/ferramentas/icone-do-componente.ts`), `estadoDoCanal` (`features/ferramentas/rotulos.ts`: "conectado",
  "com erro", "desconectado") e `ChaveDeFiltro` (`features/ferramentas/chave-de-filtro.tsx`: o `Toggle` do sistema
  com a contagem, "Mostrar arquivados (N)", o mesmo desenho da grade de Personalizar).
- `CampoQueGrava` grava no Enter e no blur e adota o valor que muda por fora SEM remontar (a `key` com o valor tirava o
  foco a cada Enter); Esc desiste da edição (o texto volta e o blur seguinte não grava) e só fica no campo quando havia
  o que desistir.
- Editores com Versão (Automação, Habilidade, Flow e a ficha do Agente) e a Coleção: UMA ação sólida, a do estado
  ("Publicar vN", "Criar rascunho a partir da vN", "Restaurar" ou "Restaurar da lixeira" fora de uso, "Ativar",
  "Ensaiar", a da aba na Coleção), por `AcoesDoCabecalho`; o resto no ⋯, com as destrutivas no fim. Arquivar é
  destrutiva nas fichas e nos cartões de Personalizar, com confirmação destrutiva. A Validação lista os problemas e
  leva a cada um, sem botão de publicar ao lado. A mesma ação tem o mesmo rótulo nos dois ⋯ ("Descartar rascunho…").
- O botão sólido desligado é neutro (bloco WP6a de `controles.css`) **só nas telas do pacote**: os layouts de
  `app/(shell)/ia`, `/ferramentas` e `/paineis` marcam a área com `<div className="contents" data-area="…">` (sem caixa,
  sem transform, overflow nem container: a Lei 2), e a regra do bloco, a única, começa por
  `:is([data-area="ia"], [data-area="ferramentas"], [data-area="paineis"])` (`features/ia/wp6a-estilos.test.ts`). Levar
  esse desenho às outras telas é decisão do dono, com reauditoria. As abas da fileira que rola (`Abas`) com o anel de foco
  por dentro e o sublinhado da ativa na borda de baixo da aba (U-144) corrigem um corte, não mudam o desenho, e desde a
  fusão valem em TODA tela (no fim de `componentes.css`, fora de camada, como o `:focus-visible` global): a mesma peça está
  no fio e na lista da Caixa, em Minhas Tarefas, na página da Lista, nas Configurações dos contêineres e nas listas do
  CRM, onde o anel era cortado e a aba ativa não mostrava sublinhado. O "Mais" do transbordo sobe junto.
- Construtor de Agentes: "Salvar rascunho" manda só o rascunho (`createAgent` com um argumento, como o schema da
  api); "Publicar e ativar" cria e, confirmada a criação, chama `ativarAgente` num segundo `runConfirmado`. Sair com
  alterações pede confirmação por três caminhos: o clique num `<a>` do app (interceptado na captura do `document`),
  todo `navegar` de `useNavegar` (o trilho, o atalho "/", "Minha conta": `registrarGuardaDeSaida`, um bloco no fim de
  `features/shell/navegacao.ts` e uma linha no começo do `navegar`) e o `beforeunload` (recarregar, fechar a aba). O Voltar do navegador é um `popstate`
  que não se cancela: enquanto há alteração, o rascunho fica guardado na aba (`sessionStorage`,
  `n1:construtor-de-agente:<id ou novo>`, sem o avatar), e o Construtor que abre de novo o recupera e diz isso, com
  "Descartar". Sair sem salvar, descartar e salvar apagam a guarda. A sombra da barra de publicar observa cada filho da
  área que rola (o conteúdo que cresce) e se refaz quando o acordeão aberto muda.
- `Select` e `MultiSelect` (sobre o contrato do WP4, `design/busca-do-seletor.test.tsx`: setas e Enter na busca, Home e
  End ficam com o texto): o Esc e o clique fora devolvem o foco ao gatilho (`preventScroll`); a lista sem opção nenhuma
  diz por quê (`semOpcoes`, também no `MultiSelect`), e a busca sem resultado diz o termo; o detalhe da opção encolhe
  primeiro, até 45 % da linha, com o texto inteiro no `title` (o nome nunca é a parte escondida). No `MultiSelect`, a
  opção com `disabledReason` fica travada nos dois sentidos (o chip vem sem o ×; quem chama não passa o motivo para a
  opção já escolhida que deve poder sair, como o Link de Captação faz). Na integração, o conflito de uma linha no
  detalhe da opção do `Select` ficou com a do WP6a (`DetalheDaOpcao`), e cada seletor fecha por um `fechar` só, como o
  `Menu`: o escolher do `Select` (WP4), o Esc e o clique fora (WP6a), o gatilho que sai da vista e o clique no próprio
  gatilho aberto (no `MultiSelect`, na seta do campo) devolvem ao gatilho (à seta) o foco que estava no painel, sem rolar
  a tela, e esquecem a busca: reabrir mostra a lista inteira. Sem opção à vista (a lista vazia, a busca sem resultado),
  nem o gatilho, nem a seta, nem a busca apontam opção ativa (`aria-activedescendant`, uma conta só, `ativaId`): o `<li>`
  do vazio não tem id (a Qualificação da coluna do Contato, com o Catálogo vazio, apontava para o nada).
- `RecordPanel` com `action` (design, em TODA tela, não só nas do pacote, U-130): a seta de abrir e fechar sai do botão
  do título e vai para a ponta, depois da ação, num `span` que só o ponteiro usa; o teclado e o leitor de tela abrem e
  fecham pelo título, que tem o `aria-expanded`. Fora da IA, a Reunião (`crm/reunioes/[reuniao]`: "Detalhes do cliente",
  quando há Qualificação, e "Resumo do Negócio") passou a ter esse desenho na fusão; sem `action`, nada muda.
- Personalizar: um h1 só ("Personalizar") e as seções como links na casca; o cartão tem um selo só, com o porquê no
  `title`, no máximo dois fatos, e fatos e ações descem juntos ao pé; os arquivados saem da grade e voltam por
  "Mostrar arquivados (N)", e o vazio e a busca dizem o que a chave tirou ("Tudo em X está arquivado.", "1 item
  arquivado tem esse termo"), com o botão que os traz; o cartão sem ficha (a Ferramenta em Plugins) não é link
  (`CatalogItem.href` opcional); uma seção que não existe é um vazio com caminho. A descrição da Ferramenta que só
  repetia o nome diz o que ela faz com `O_QUE_A_FERRAMENTA_FAZ` (`features/shell/format.ts`, desde a fusão o mesmo
  dicionário de Configurações › Integrações). O "Conectar" do ⋯ de uma Integração pede a confirmação de
  `useIntegracoesMenu`, a mesma de Configurações (ver o bloco do WP6b).
- Chat: a faixa de prévia é o único aviso à vista; as regiões vivas (sem resposta, mensagem copiada) ficam montadas
  desde a chegada e fora da lista das Mensagens; "Copiar mensagem" responde no próprio botão (o visto por
  `--dur-realce`), sem um Toast que empurrava o fio. O compositor diz o Agente uma vez, na pílula da fileira.
- Flows: o "foi para a lixeira" com Desfazer é da `TelaDeFerramentas` (o popup chama `aoEnviarALixeira` e fecha) e,
  desde a fusão, flutua na camada do corpo da aba (`AvisosFlutuantes`, como os outros avisos da tela), o
  foco volta ao "Novo Flow", e a lista ganhou "Mostrar os da lixeira (N)" (`?lixeira=1`), porque a Lixeira do Espaço
  ainda não lista Flows. O Novo Flow espera o servidor (`runConfirmado`, "Criando…") antes de abrir o construtor; quem
  cancela no meio fica onde está, e a tela avisa que o Flow foi criado (`aoCriarDepoisDeFechar`). Nas fichas de
  Grupo e Comunidade, o que não se edita é texto e cada linha tem o seu ícone; o "Novo Link de Captação…" voltou ao ⋯
  do topo dos Grupos (a seção dos Links fica depois de todos os Grupos).
- 404: `app/not-found.tsx` (fora da casca, para o endereço que não casa com rota nenhuma) e `app/(shell)/not-found.tsx`.
- Ficou de fora: o menu da IA no trilho e a árvore de Sessões do Chat moram em `app-shell.tsx`, que é do WP2.
  Dependem do back: criar Painel, a lixeira de Habilidade e de Coleção, renomear e apagar Sessão do Chat, o esquema
  de parâmetros de cada Ferramenta (a Ação de Automação ainda pede "Parâmetros avançados") e as recusas do domínio
  sem o código.

<!-- WP6a · IA, Ferramentas e Painéis (fim do bloco) -->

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
página da conta se chama "Abrir em página cheia", como no popup e na Lista de Tarefas. Depois das duas ações rápidas (que
ficam como eram), os outros Status vão na seção "Mudar Status" do ⋯, só com o nome e o motivo do desligado na dica
(`motivoNaDica`), no molde da tabela das Listas (`tabela-de-tarefas.tsx`, WP4): numa conta arquivada, ou para quem não
escreve, o bloco embaixo de cada "Mover para “X”" repetia a mesma frase, e "Mover para" é mudar de LUGAR. A confirmação
diz "Mudar o Status de “conta” para “X”?", com "Mudar para “X”" no botão e no aviso (`contas-volume.test.tsx` trava os
dois casos). O cabeçalho da Lista financeira, que o WP4 deixou "como era" para este pacote ("Configurações" com o texto,
"Acessos" à vista, "De modelo" na barra da conta), continua assim por decisão: o vídeo do Financeiro acha "Configurações"
e o ⋯ "Ações" pelos nomes, e o WP6b entrou sem mexer nele. A busca acha a conta também pelo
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
cheia", com dica (U-217). As propriedades e os Campos da ficha são da `TarefaCompleta` (Estrutura) e não mudaram. Desde a
fusão, o diálogo se chama pela conta e pelo vencimento, o mesmo nome das ações da linha (`SidePanel.nomeAcessivel` com
`nomeDaContaNaLinha`: "Aluguel, vence 05/12/2026"), como o popup da Tarefa se chama pelo título dela; o topo à vista
continua "Conta", e a conta que quem olha não vê fica só "Conta", com o "não encontrada". A jornada
(`scripts/jornada-financeiro.mjs`) acha o popup pelo diálogo que contém a região "Resumo da conta".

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
são do pacote da casca. Desde a fusão, a raiz (`/financeiro`) tem no título, também no `cabecalho` da falha, o nome que o
menu e a aba do navegador dão a ela, "Resumo" (`RESUMO_DO_FINANCEIRO`, o primeiro item de `TELAS_DO_FINANCEIRO`), como a
raiz das Configurações; o nome em si segue pendente do dono, com a colisão (ver as decisões do WP2).

**Configurações (U-183, U-185, U-201, U-202, U-218, U-222 e vizinhos).** Não há faixa de seções nem `layout.tsx` em
`/configuracoes`: a navegação entre as seções é o painel do assunto Configurações, na casca (WP2), e uma faixa aqui daria
dois menus das mesmas seções na mesma tela. A raiz se chama "Espaço de Trabalho", o nome que o painel e a aba do navegador
dão a ela, com o nome do Espaço ao lado. Na integração, o trilho já acende Configurações, não Trabalho (a casca, WP2), e os
cartões da raiz e o painel do assunto (`ASSUNTO_CONFIGURACOES` em `app-shell.tsx`) leem a MESMA lista,
`SECOES_DAS_CONFIGURACOES` (`secoes-das-configuracoes.tsx`, com o ícone de cada seção); o nome da raiz é uma constante só
(`RAIZ_DAS_CONFIGURACOES`) no título, no primeiro item do painel e na aba, e o painel deixa de fora a seção que mora em
outro assunto (`moraNasConfiguracoes`: a Caixa de Entrada, no CRM). Antes eram duas listas escritas à mão, e uma seção
nova ou renomeada num lado só passava no portão; `casca-wp2.test.tsx` compara o painel com a lista, na ordem. Membros:
"Convidar Membro" é a primária e "Transferir propriedade…" mora no fim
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
respeitadas (`texto-recolhivel.tsx`, pela medida, como o `TextoTruncado`; o "Ver tudo" é o `Button variant="link"` do
sistema, que leva `aria-expanded` e `aria-controls` desde o WP5, com o nome de qual texto é em `sr-only`, como o "Mostrar
mais 50 em Pagas") e a tela diz de onde um Template nasce (só a Lista e a Tarefa têm "Salvar como modelo"; os de Espaço e
de Pasta ainda não se criam pela tela). Integrações: "Conectar" à vista na fora do ar, com o nome da Integração no botão,
pede confirmação (PADRÕES §12) e, conectada, leva o foco ao ⋯ do cartão; a faixa do topo não manda usar Conectar;
identificadores em "Detalhes técnicos". A confirmação é a do menu da Integração (`useIntegracoesMenu`,
`features/ia/integracoes/integracao-menu.tsx`, que tem os dois diálogos, conectar e desconectar): desde a fusão, a mesma do
"Conectar" do ⋯ de IA › Personalizar, que antes conectava direto. A tela não tem diálogo próprio: o botão chama o item do
menu, e `aoConectar` leva o foco ao ⋯; o que volta a valer é uma frase só, no diálogo e no aviso
(`fraseDoImpactoAoConectar`). O que cada Ferramenta do cartão faz sai em palavras, `O_QUE_A_FERRAMENTA_FAZ`
(`features/shell/format.ts`), o mesmo dicionário da descrição dos Plugins de Personalizar; antes cada tela tinha o seu,
com outras palavras. Fica de exceção, registrada, a pílula técnica `EFFECT_CLASS_LABEL` ("escrita irreversível",
"externa") das fichas e dos editores da IA (Agente, Automação, Habilidade, Aprovações, Execução, o selo dos Plugins): ali a
classe de efeito é o que se governa (a autonomia e a aprovação dependem dela), e trocá-la pede reauditoria das telas da
IA. Catálogos: o cabeçalho diz que os itens ainda não se criam aqui (criar é backend), e o vazio de cada seção não repete.
Auditoria: tipos e valores em português ("Solicitação de Aprovação"; os códigos `naLixeira` e `semPrioridade` só no
Registro de ciclo de vida ou de prioridade, o resto como foi escrito), números com milhar, e o ato de governança num botão
do cabeçalho que escolhe o Recurso pelo nome de agora dos que os Registros citam (U-198). Desde a fusão, a ação e o detalhe
do Registro saem sem o código de regra que o domínio grava neles ("… não muda (RN-GRP-04).", "(B87)"), pelo mesmo
`semCodigoDeRegra` das fichas da IA: o mesmo Registro aparecia limpo na ficha e com o código aqui.

<!-- Segunda passada · G1 (Ficha da Tarefa, popup e página cheia, e os diálogos dela). Bloco acrescentado no fim; nada acima mudou. -->

## Segunda passada · G1: a ficha da Tarefa e os diálogos dela

**A `LinhaDeProp` (`features/estrutura/linha-de-propriedade.tsx`), em toda ficha que a usa (Tarefa, conta, IA, Ferramentas).**
Sem `editor`, o valor é TEXTO (nem botão `aria-disabled`, nem parada de Tab: o Progresso, o estado e o Atribuído da Conversa,
a Qualificação, "sem Conversa"); o `motivo` dessa linha, como o da linha de `controle`, continua no `title` dela. Com `editor` e
sem permissão, o botão fica `aria-disabled` dentro de uma `Dica` ("Somente leitura" e, embaixo, o motivo): a frase vai ao
`aria-describedby` e aparece no foco e no hover (U-177, U-025); antes ia só ao `title` da linha, que o teclado não alcança. A
descrição é "Somente leitura. <motivo>", e não o motivo sozinho, porque a faixa da ficha costuma dizer o mesmo motivo. O rótulo
é `TextoTruncado` e continua filho DIRETO da linha (`scripts/jornada-financeiro.mjs` e os testes acham a linha subindo um nível
a partir do `span.app-meta` do rótulo). O valor que não é texto (Datas, Tags, Responsáveis) quebra dentro da coluna, e o botão
do valor não passa dela (`max-w-full`, U-188). Aberta, a linha alinha o ícone e o rótulo à primeira linha do editor (no topo,
não no meio do bloco do Rastrear tempo, U-248). `acao` é um controle ao fim da linha fechada (o cronômetro). Todo editor da
linha grava ao mudar (os campos de texto, ao sair do campo) e o "Pronto" só fecha (U-035). Exporta também `ITEM_COM_ACOES` e
`ACOES_DO_ITEM`: as ações de um item de lista da ficha (o Item e o Checklist, a Dependência, o Anexo, o Comentário) aparecem no
hover e no foco do item e sempre onde o ponteiro não paira, só por opacidade (continuam no Tab), com a destrutiva por último e
em vermelho (`BotaoDeIcone perigo`) e o nome do item no rótulo ("Remover o Item …", "Remover a Dependência de …", "Remover o
anexo …", "Excluir o seu comentário", "Converter em Subtarefa: …", U-247).

**A ficha (`tarefa-completa.tsx`).**
- Título e descrição se editam NO LUGAR (`TaskTitleDescriptionEditor noLugar`, U-248): o segundo painel "Editar Tarefa" saiu,
  a Atividade fica à vista, o foco entra no Título, Salvar e Cancelar devolvem o foco ao título, e o Esc desiste sem fechar o
  popup (capturado no documento, como o da linha, só sem lista de menções aberta e no diálogo do topo; por isso o barril
  exporta `dentroDaModalDoTopo`). O título é o `<h1>` com o botão dentro, sem fundo de campo no hover nem no foco (o lápis
  aparece), e "Editar título e descrição" é a descrição dele (U-188).
- As propriedades e o bloco CRM são UMA grade de duas colunas (`GradeDePropriedades`): a linha N da esquerda e a da direita
  dividem a mesma faixa (`@3xl:col-start-*`/`@3xl:row-start-*`, escritas por inteiro), e abaixo de @3xl a ordem é a do
  documento (U-188). Datas: a ponta que falta diz "sem início" ou "sem vencimento", apagada (U-169). "Tags" é o termo da
  linha, como o Catálogo e o editor (U-035). "Sem prioridade" vai apagado. Rastrear tempo: o valor diz "nenhum tempo
  lançado" (`SEM_TEMPO_LANCADO`, em `tempo.ts`; era "Iniciar"), apagado; quem começa a contar é o play ao fim da linha
  (`BotaoDoCronometro`, `collaboration-editors.tsx`: "Começar a contar tempo", e "Parar o cronômetro" com o desta Tarefa
  aberto; desligado com o motivo quando o cronômetro de quem olha está em outra), só onde se escreve; fora do ativo a linha
  não convida a iniciar e só abre se houver lançamento para ler (U-177, U-035). A linha não aparece numa conta (a lente
  financeira) nem numa Solicitação de pagamento (`LISTA_SOLICITACOES_DE_PAGAMENTO_ID`, U-169).
- Bloco CRM: o nome do Contato, da Empresa, do Canal e do Negócio corta com o texto inteiro no `title` (U-069); o estado e o
  Atribuído da Conversa são texto, com "Ninguém atribuído" (era "Sem Atribuído") e a frase "O estado e o Atribuído mudam na
  Caixa de Entrada, na Conversa." (o link "Abrir na Caixa de Entrada" já está na linha Conversa, U-025).
- "Criar Negócio a partir desta Tarefa" (U-014): o Valor é texto com teclado decimal e a regra do Novo Negócio
  (`valorDigitadoParaDecimal`, de `dados/crm/negocios.ts`): "1.500" é mil e quinhentos, "1.234,50" e "1234.50" também valem,
  a prévia em reais aparece embaixo (ligada por `aria-describedby`), e o que a regra recusa é erro do campo e desliga o
  Criar. A api recebe o texto decimal ("1500"), nunca o digitado. A regra do Funil é dita uma vez, na ajuda do Funil; a do
  Título, "Se ficar vazio, usa o título da Tarefa.".
- Campos de uma conta a pagar (U-204, `camposDaContaAPagar`): ficam à vista o preenchido, o obrigatório, a Empresa, a
  Integração manual (`A_VISTA_NA_CONTA_A_PAGAR`), os Campos que quem olha preenche como Convidado e o que algum Status da
  Lista pede (requisitos de saída e de entrada); um requisito com condição ("Chave pix quando a Forma de pagamento é Chave
  Pix", "CNPJ quando o Fornecedor é CNPJ") só põe à vista o Campo da escolha feita, e o VAZIO de outra escolha nem aparece;
  os outros vazios recolhem em "Mostrar N campos vazios" (`aria-expanded`). A condição é a mesma de `unmetRequirements` do
  domínio, lida dos requisitos da própria Lista: a tela só escolhe o que mostrar. Não usa `pagamentoDaConta` (lens.ts): os
  requisitos já dizem qual Campo é de qual forma, e o mesmo vale para o tipo de documento. Ficou só na conta a pagar: na
  conta a receber os Campos que a jornada preenche (Tipo de recebimento, Conta de recebimento) não estão em requisito nenhum
  e recolheriam. Pela mesma razão a Integração manual nunca recolhe: ela não é obrigatória nem está em requisito, e
  `scripts/jornada-financeiro.mjs` a acha pela linha para marcar "Manual" e relê a linha depois de desmarcar (é também a
  chave que diz se o Agente lança a conta no ERP). E a Pessoa da conta (o Convidado, `guestFieldWriter`, que a ficha
  recebe em `camposDeConvidado` e passa como 4º argumento) vê à vista, mesmo vazios, o Anexo e a Data de Emissão que a
  faixa da ficha diz que ela pode preencher (`guestEditableDefinitionIds` da Lista); para o Financeiro os dois vazios
  continuam recolhidos. O Campo de moeda (de qualquer Lista, o Valor da conta inclusive) também é texto com a regra do
  Valor do Negócio, mais o sinal (`moedaDigitada`, em `task-editors.tsx`: "-1.500,00", "R$ -150" e "-R$ 150" gravam o
  negativo, que o domínio aceita, para um Desconto, um Ajuste ou um Estorno), mostrado à brasileira ("1.500,00",
  "-1.500,00"); o que a regra recusa não grava e o motivo vai ao aviso da ficha. O controle de cada Campo ganhou o nome
  dele só para o leitor de tela (abria sem nome), e o aviso de gravação concorda com "Campo" ("Campo “Chave pix”
  gravado.").
- "Usar fluxo manual" tem a linha "Lança sem a automação: o Financeiro confere à mão." (U-169, U-214).
- U-205: a página cheia de uma conta tem a ação principal do popup, na faixa "Ação da conta" logo abaixo do cabeçalho (fora
  dele: a confirmação não mora no sticky). A peça é `AcaoPrincipalDaConta` (`financeiro/conta-drawer.tsx`), a MESMA do rodapé
  do popup: a primeira ação rápida que se aplica (Autorizar pagamento, Iniciar cobrança) ou a de fechamento, com a
  confirmação e, desligada, o motivo à vista ao lado do botão (o leitor de tela o ouve na descrição do botão, sem repetir).
  Chega à ficha por prop (`TarefaCompleta.acaoDaConta`, que a página de `estrutura/tarefas/[tarefa]` passa): `conta-drawer`
  importa a ficha, e a ficha não pode importá-lo de volta. Só na página e só numa Lista do Financeiro (`financeProfileOf`).
  O motivo segue o estado EFETIVO da conta (`effectiveLifecycleOfTask`, o mesmo que `changeTaskStatus` confere): arquivada,
  `MOTIVO_DA_CONTA_ARQUIVADA`; na lixeira, `MOTIVO_DA_CONTA_NA_LIXEIRA` ("…restaure-a para mudar o Status.", exportado de
  `conta-drawer.tsx`), e não mais o do arquivamento, que contradizia a faixa "Esta Tarefa está na lixeira…" da ficha. Na
  página, a faixa "Ação da conta" não aparece na lixeira: a faixa da lixeira (ou a da causa, quando é a Lista que está lá)
  já diz que é só leitura e tem a volta, e a ação desligada repetiria a frase. Arquivada, a faixa fica, porque nada mais na
  página diz o arquivamento; no popup o rodapé fica sempre, com o motivo certo.

**O Registro de Atividade (`features/tarefa/feed-de-atividade.tsx`, `fraseDoRegistro`, usado também pela `Timeline`).** A
linha é "<quem> · <o quê>" (era "Sistema Tarefa criada", U-069); "Tarefa importada · clickup:<id>" vira "Importada do ClickUp";
o primeiro "Status alterado" (sem antes) é "Status definido como …", sem repetir o Status no detalhe; a Prioridade sai como a
ficha a mostra ("Sem prioridade → Alta"); as datas, em dd/mm/aaaa no fuso do Espaço, também na Timeline (que escrevia o ISO
cru e um travessão no vazio); o Ator sistema não leva o "em nome de" com o e-mail técnico de quem rodou a importação (U-184).
O Ator de integração continua só com o rótulo da ação (T-02-10). O placeholder do comentário ficou "Escreva um comentário. @
menciona alguém." (cabe nas duas linhas). O Ctrl+Enter que saiu dele está no campo, `aria-keyshortcuts="Control+Enter"`, e na
dica (`title`) do enviar também com o campo vazio ("Escreva o comentário antes de enviar. Ctrl+Enter envia."), nos dois
compositores: o da ficha (`CommentComposer`, `task-editors.tsx`) e o da Timeline (`Compositor`, `timeline.tsx`).

**Os diálogos.** "Salvar como modelo" (`template-dialogs.tsx`, `DESCRICAO_DO_MODELO_DE_LISTA`/`_DE_TAREFA`/`_DE_CONTA`) diz o
que vai junto e o que não vai, que todo o Espaço de Trabalho vê o modelo e onde se escolhe depois ("Template" no Criar Lista,
"Nova Tarefa de modelo" no ⋯ da Lista), com um exemplo de nome para cada um (U-268). A frase da Tarefa escolhe-se pela Lista
da Tarefa de origem: numa conta (`financeProfileOf`), o ⋯ da Lista não tem "Nova Tarefa de modelo", e a frase manda ao "De
modelo" de "Nova conta" e diz que os Campos (o valor, a forma de pagamento) e o vencimento não vão junto, porque
`saveTaskAsTemplate` guarda só título, descrição, prioridade, Checklists e Subtarefas (e as Listas do Financeiro não usam os
dois últimos); o exemplo de nome é "Aluguel do escritório". A Tarefa de uma Lista conversacional fica com a frase comum: o
modelo dela se usa no ⋯ de uma Lista de trabalho, porque a conversacional não cria Tarefa de modelo. "Nova série de parcelas" (U-214) escolhe o cliente
num campo só, o `SeletorDeRegistro` do CRM (busca na api), e a ficha do escolhido (`useContato`) dá o dono e o estado que a
execução local precisa (o servidor relê os dois); os valores da entrada e da parcela seguem a regra do Valor do Negócio, com
a prévia e o erro do campo (`valorEmReais`, `MENSAGEM_DO_VALOR_EM_REAIS`). O papel `alertdialog` dos dois fica: o fechamento
é do U-124, e o roteiro do vídeo do Financeiro procura a série por ele. Nos diálogos da ficha do Agente (Permitir uma
Ferramenta, Dar acesso a uma Coleção, Conceder uma Habilidade), o lado que vem fixo (o Agente da ficha, a Ferramenta do
cartão, a Coleção ou a Habilidade da ficha delas) é texto (`dl[data-lado-fixo]`), não um seletor desligado igual aos que se
escolhem, e o motivo do seletor desligado (sem Habilidade, a Versão; sem Agente ao alcance) é a ajuda à vista do campo
(U-025). Sem travessão nem código de decisão: o diálogo do lançamento no Omie, as ajudas da Recorrência e os painéis de
Aprovação e da Conferência do Resumo (o "—" que `resumoDaSolicitacao`/`resumoDaConta` devolvem continua, porque a fila de
Aprovações o usa como marca, e a tela o diz "não informado").

**Decisões para o dono vetar:** "Tags" como o termo da linha (o Catálogo e o editor já diziam Tag; a auditoria sugeria
"Etiqueta"); o play do Rastrear tempo começa a contar num clique (parar é o mesmo botão); a Empresa e a Integração manual
ficam sempre à vista nos Campos da conta a pagar, e o Anexo e a Data de Emissão só para a Pessoa da conta; o recolhimento
dos Campos vazios só na conta a pagar; na página cheia de uma conta na lixeira, a faixa "Ação da conta" some (a da lixeira
basta); o Campo de moeda aceita o valor negativo em qualquer Lista (o Valor da conta inclusive), como o domínio.

**Fica para o backend ou para outro pacote:** as datas ISO cruas nas descrições e nos comentários importados e a conciliação do
vencimento importado com o Campo "Data Vencimento" (U-169, importação); o alvo da Dependência no Registro ("Dependência
adicionada" sem dizer a qual Tarefa, U-184, o domínio precisa gravá-lo); a contagem do cabeçalho com as arquivadas (U-174, G2);
o papel `dialog` dos formulários (U-124); o foco inicial do popup (`useModal` com `"raiz"`, em `design/components.tsx`, fora do
pacote: o título deixou de parecer um campo, mas o foco continua indo ao diálogo).

<!-- Segunda passada · G5 (peças do design system, telas fora da casca, Lixeira e Ferramentas). Bloco acrescentado no fim; nada acima mudou. -->

## Segunda passada · G5: peças do design system, telas fora da casca, Lixeira e Ferramentas

**As telas fora da casca não leem o store.** `(publico)/layout.tsx` não monta `StoreProvider`, e um componente que chama
`useData` (ou `useFormat`, que o usa) ali derruba a página inteira em "Algo deu errado". A Tarefa por link público
(`features/tarefa-publica/tarefa-publica.tsx`, U-220) formata com `makeFormatters` sobre `LOCALE_DA_PAGINA_PUBLICA` (pt-BR,
real, horário de Brasília): o fuso do Espaço não vem na projeção, e levá-lo é mudar o DTO (servidor). O vazio é texto ("Sem
descrição.", "Sem Status", "Vazio", "sem nome"; a projeção do domínio escreve "—" no valor que falta), e o checklist usa o
`Icone` com o estado em `sr-only`. As páginas de servidor de `/f` e `/p` (U-012) não passam FUNÇÃO a componente cliente: os
estados sem conteúdo são o `EstadoPublico` (`app/(publico)/estado-publico.tsx`, cliente, que recebe o NOME do ícone), com a
mesma frase do link revogado nas duas ("Este link não está mais disponível. Peça um novo a quem o enviou.") e, na falha, uma
frase que não manda conferir a internet de quem abriu (quem não recebeu a resposta foi o servidor). As frases moram em
`app/(publico)/frases-publicas.ts`, sem "use client": de um módulo cliente a página de servidor receberia uma referência de
cliente, não o texto. `paginas-publicas.test.tsx`
monta as duas páginas como o Next (o Server Component chamado com os `params`, sem casca) e confere que a árvore que o
servidor devolve não entrega função a nenhum elemento.

**O Formulário público diz de qual Formulário é (U-231, U-250, U-038).** `features/formulario-publico/textos.ts`
(`textosDoFormulario`) escolhe o botão, o erro e a confirmação: o texto do Financeiro ("Enviar solicitação", "para falar com o
Financeiro") só no Formulário da Solicitação de pagamento, reconhecido pelo nome que o DTO traz
(`NOME_DA_SOLICITACAO_DE_PAGAMENTO`, conferido contra o do domínio em `textos.test.ts`; importar o módulo do domínio traria as
operações para a página pública); os outros enviam por "Enviar" e confirmam com "Recebemos sua resposta ao Formulário “X”.
Guarde o número abaixo se precisar falar com a equipe.". O cabeçalho (o nome do Formulário) fica na confirmação, sem a
introdução. Texto configurável por Formulário seria campo novo no DTO. A Revisão só aparece num Formulário com duas seções com
título, ou mais, e só com resposta (`temRevisao`); nunca vazia. O campo de arquivo invisível saiu do Tab (`tabIndex -1`), e o
"Adicionar arquivos" é descrito pelo rótulo da pergunta (`idDoRotuloDoCampo`, no barril) e pela ajuda do formato; o
`<label for>` continua no input (o clique no rótulo abre a escolha, e a jornada do Playwright o acha por ele). O `MultiSelect`
do Formulário se chama pela pergunta (`nomeAcessivel`).

**Entrar, nova senha e convite (U-013, U-062, U-044, U-061, U-066).** `/login` (o protótipo) é só um redirect: o `proxy.ts`
leva a `/entrar` sem `para`, ou ao Início com sessão, e a página é a reserva (`redirect`). `/entrar/nova-senha` sem sessão (o
link vencido ou já usado) chega a `/entrar?aviso=link-usado`, com o "Pedir novo link" para `/entrar/esqueci`; com `?tipo=invite`,
ao aviso do convite vencido. A regra mora em `app/entrar/destino-sem-sessao.ts` (pura e testada; o arquivo do proxy exporta
uma função só, a convenção do Next 16). `nova-senha/page.tsx` virou Server Component: lê a conta da sessão no servidor e mostra
"Conta: e-mail", o nome que a conta tem (os metadados `nome`, `name` ou `full_name`), a regra dos 8 caracteres sempre como ajuda
da "Senha nova" e "Voltar para o Início". O aceite do convite e a troca de senha de Minha conta mostram a conta por
`features/conta/use-conta-da-sessao.ts` (a sessão do navegador, só para mostrar). O pé de `/entrar` diz "Problemas para entrar?
Fale com o administrador da sua empresa." (era a nota Usuário e Membro), e os links soltos das telas de entrada e das páginas
legais têm 24 px de alvo (`inline-flex min-h-6 items-center`, o mesmo desenho do texto).

**As páginas legais (U-015, U-039, U-066, U-073).** Sem o e-mail de privacidade em `features/legal/dados-da-empresa.ts`
(o dado é do dono), nenhuma seção promete "escreva para nós": a de exclusão diz como pedir hoje (o responsável pelo Espaço ou o
atendimento que a pessoa já usa; quem só conversou com uma empresa responde pelo mesmo Canal da conversa). Preenchido, ele
vira o `mailto:` das seções de direitos, exclusão e contato da Política e da de contato dos Termos (`ComoFalarConosco`,
`PedidoDeQuemTemConta`, `PedidoDeQuemNaoSabeAEmpresa`). O sumário tem a cor de link, cada seção termina em "Voltar ao sumário"
(`#sumario`), e o link no meio da frase é `LinkNoTexto`, sempre sublinhado. O logo do cabeçalho, que leva ao mesmo `/entrar` do
"Entrar" ao lado, saiu do Tab e do leitor de tela. Sem travessão no texto; nos Termos a linha da empresa é "Empresa
responsável" (`Identificacao rotuloDaEmpresa`), e a seção 12 leva à Política.

**As peças do design system (acréscimos, o padrão de quem não usa é o de antes).**

- `juntarIds` mora em `design/cn.ts` e `dentroDaModalDoTopo` em `design/posicao-flutuante.ts`; `components.tsx` os reexporta
  com o mesmo nome. Assim a `Dica` não depende de `components.tsx`, e o `SidePanel` usa a `Dica` sem ciclo no grafo de `design/`.
- `SidePanel` (U-217): o ícone que só amplia o popup se chama "Ampliar" ("Restaurar o tamanho" ampliado), sem `aria-pressed` (o
  nome muda com o estado), com a Dica do efeito ("Ocupa a janela inteira, sem sair daqui."). O título que corta leva o `title`.
  Os dois controles do cabeçalho levam `data-sem-foco-inicial`, e o `useModal` nunca os escolhe para o foco de quando o popup
  abre: no "Ampliar", esse foco abria a Dica sozinho meio segundo depois, e o primeiro Esc fechava só o balão, não o popup.
  Sem campo nem outro focável, o foco vai à raiz do popup (como no modo "raiz"); o Tab continua passando pelo cabeçalho, e lá a
  Dica abre, porque quem chegou pelo Tab quer saber o que o ícone faz. O diálogo que não marca nada (`Modal`, `ConfirmDialog`)
  fica como era. `dica.test.tsx` (D19 a D20b) prova com e sem a camada do topo.
- A `Dica` junta o texto e o detalhe na descrição com ". " só quando o texto não termina em pontuação (`juntarFrases`, U-264):
  o Restaurar da Lixeira, cujo texto já fecha com ponto, se descrevia com ponto duplo ("junto com ele.. Não se elimina daqui").
- `Field` dá ao `<label>` o id `idDoRotuloDoCampo(id)` e passa o par por contexto; o `Select` com o MESMO id do `Field` aponta o
  rótulo também por `aria-labelledby` (U-143: no Chrome o combobox de botão se anunciava pelo valor). Onde o `label[for]` já
  valia, o nome é o mesmo; fora de um `Field`, ou com outro id, nada muda.
- `MultiSelect.nomeAcessivel` (U-038): o nome do combobox; sem ele, o "Abrir opções" de sempre, que outras telas e testes procuram.
- `ConfirmDialog.irreversivel` e `Button variant="dangerSolid"` (U-264): o confirmar do que não tem volta é o vermelho cheio
  (`.btn-perigo-forte`); o `destructive` sozinho continua o contornado do que se desfaz.
- `Chip` (U-213): o × tem o alvo de 24 px (`.chip-remover`), com o ícone no mesmo lugar e a pílula da mesma altura.
- `Pilula` (U-215): com uma cor de DADO (o hex de uma Tag ou de um Status; um `var(--…)` é token e fica como era), a cor vai em
  `--pilula-cor` e a tinta é a regra `.pilula[data-tinta-do-dado]`: com a sintaxe relativa, só a cor escura clareia até a
  luminosidade que dá 4,5:1, com o mesmo matiz; sem ela, a mistura com a tinta do texto (35 % da cor). `ehCorDeDado` no barril.
- `ItemDoMenu` (U-271): o rótulo (`.item-menu-rotulo`) não quebra até `--item-de-menu-max-w` (16rem), e o menu, que mede pelo
  `min-content`, cresce com ele; passado o teto, quebra, e o item ganha respiro vertical. O menu com a largura de quem chama
  (`w-72`) e a janela estreita (abaixo de 24rem) ficam como eram.
- `--texto-4` passou de #7c7c84 a #86868e (U-067): 5,0:1 sobre o cartão dos diálogos, 4,5:1 sobre o campo dentro dele e 5,3:1
  sobre a página. `tokens.test.ts` lê a ÚLTIMA declaração fora dos `@media` (como o navegador) e cobra os 4,5:1.
- O `ActivityTimeline` diz "vazio" no lado sem valor (era "—").

**Onde as regras moram.** As regras de peça novas (`.btn-perigo-forte`, `.chip-remover`, `.item-menu-rotulo`, a tinta da
pílula) estão no bloco "Segunda passada · G5" do fim de `estilos/tokens.css`, fora de camada como a base dele, e não no fim de
`controles.css`: lá o último bloco é o do WP6a, e `features/ia/wp6a-estilos.test.ts` lê do comentário dele até o fim do arquivo
e exige uma regra só (qualquer regra acrescentada depois dele quebra esse teste); e a tinta da pílula usa função de cor, que só
mora em `tokens.css` (`verificar-tokens`). `estilos-das-pecas.test.ts` (G5-1 a G5-5) as confere.

**A Lixeira do Espaço (U-228, U-259, U-264, U-262).** Entram as famílias do estado que têm "Enviar à lixeira" e não
apareciam: Flow, Documento, Grupo, Comunidade e Link de Captação, cada uma com o Restaurar pela operação dela
(`restaurarFlowDaLixeira`, `restaurarDocumento`, `restaurarGrupoDaLixeira`, `restaurarComunidadeDaLixeira`,
`restaurarLinkDaLixeira`) e o Desfazer pela volta à lixeira. Cada linha sabe o gênero da família (Restaurado ou Restaurada,
excluído ou excluída). `?familia=` abre recortada por família (o "Ver na lixeira" dos Flows, `LIXEIRA_DOS_FLOWS` em
`features/ferramentas/ver-na-lixeira.ts`, e o da seção da lixeira da Coleção). Só a Tarefa tem prazo (o domínio só elimina
Tarefas, por `purgeExpiredTasks`): as outras famílias dizem "sem prazo", e não uma contagem que não chega a lugar nenhum; o
cabeçalho diz o prazo das Tarefas. Contato, Empresa e Negócio ganham o ⋯ "Ações de {nome}" com "Excluir permanentemente", em
vermelho, o diálogo da página por `useExclusaoNaLista` (a conferência do Contato e da Empresa e a nota da mesclagem, como nas
listas do CRM) e o Papel desligando o item pelo `usePodeNoCrm("excluir_permanentemente", …)`. O Restaurar dessas linhas é o de
sempre (o nome do registro no nome acessível, a espera do servidor): o `AcoesDaLinhaDaLixeira` não foi usado porque o Restaurar
dele não diz de qual registro é. "Eliminar agora" confirma com o vermelho cheio e "Eliminar para sempre", e a frase diz o que fica
e onde (os arquivos continuam guardados no Espaço, sem aparecer no app, e o histórico continua na Auditoria); a linha sem
eliminação diz por quê na Dica do Restaurar; saiu a frase do protótipo do botão desligado. A Dica do Link de Captação diz o que
`restaurarLinkDaLixeira` faz: ele volta ao estado de antes (o inativo volta inativo, e não "volta a encaminhar"), e a
restauração é recusada inteira enquanto outro Link ocupa o mesmo `/l/<slug>`. Testes novos em
`app/(shell)/configuracoes/lixeira/lixeira-segunda-passada.test.tsx`; o contrato do WP4 e do 15-14 segue em
`features/shell/busca-e-lixeira-do-crm.test.tsx`, intocado.

**Coleção e Ferramentas.** Na Coleção, a lista e as contagens (cabeçalho e aba) são dos Documentos fora da lixeira; os da
lixeira ficam numa seção à parte, contada à parte, com o caminho de volta. O aviso "foi para a lixeira" dos Flows e o vazio da
lista com Flows na lixeira levam à Lixeira do Espaço. Nos arquivos do grupo, o travessão de célula vazia virou palavra ("sem
Canal", "nenhuma", "sem taxa", "sem data", "não informado"), e o texto que corta leva o texto inteiro no `title`
(`TextoTruncado`). No diálogo Acessos de um contêiner (U-213), o tipo não se repete antes de um nome que já começa por ele
("Agente de lançamento") e "Revogar acesso…" mora no ⋯ da linha, em vermelho, com confirmação.

**Para o dono decidir ou o backend fazer:** o e-mail de privacidade, o encarregado, a razão social e o CNPJ
(`dados-da-empresa.ts`); o fuso do Espaço na projeção pública da Tarefa; o texto da confirmação configurável por Formulário;
o prazo de lixeira (e o expurgo) das famílias que não são Tarefa; a lixeira e a restauração da Conversa de Grupo (o store
envia à lixeira e não tem operação de volta), da Habilidade e da Coleção. O teto de 16rem do rótulo de menu, o "sem prazo" das
famílias sem expurgo e a confirmação do "Revogar acesso…" são decisões deste pacote, para vetar.

Também para o dono decidir: o que ficou fora do G5 e contradiz ou sobrou da mudança dele. Está registrado aqui e não foi
editado, porque cada arquivo é de outro grupo:

- **As confirmações de "Enviar à lixeira" ainda prometem eliminação.** A Lixeira diz "sem prazo" para Espaço, Pasta, Lista e
  Automação, e na Dica do Restaurar: "Não se elimina daqui: só a Tarefa, o Contato, a Empresa e o Negócio saem de vez pela
  lixeira." Isso é o que o domínio faz, porque só `purgeExpiredTasks` elimina, e só Tarefas. Antes, a Lixeira contava dias para
  toda família. Com a mudança, o fluxo destrutivo ficou com duas telas que se desmentem, e as frases abaixo precisam seguir a
  regra do domínio:
  - a confirmação do contêiner, em `features/estrutura/ciclo-de-vida-do-conteiner.tsx`: "Fica N dias na lixeira antes de ser
    eliminado de vez." Sugestão: "Fica na lixeira até alguém restaurar; as Tarefas que vão junto são eliminadas depois de N
    dias.";
  - a da Automação, em `features/ia/automacoes/editor-de-automacao.tsx`: "a eliminação definitiva é da lixeira". A sugestão é
    tirar a promessa;
  - dizem o mesmo o painel "Ciclo de vida" do contêiner, em `features/estrutura/identidade-e-ciclo-de-vida.tsx` ("guarda por N
    dias"), e o não encontrado da Estrutura, em `features/estrutura/nao-encontrado.tsx` ("eliminado de vez, depois do prazo da
    lixeira"). A frase vale para a Tarefa, mas a tela também serve ao Espaço, à Pasta e à Lista.

  Se o dono quiser prazo para essas famílias, o caminho é o expurgo delas no domínio, e aí a Lixeira volta a contar os dias.
- **Um teste de outro grupo ficou vazio com a troca do nome (U-217).** Em `features/crm/ficha-de-empresa.test.tsx`, o teste "(h)
  crm-44" prova "sem o segundo jeito de ampliar" com `queryByRole("button", { name: "Tela cheia" })`. O botão agora se chama
  "Ampliar" ("Restaurar o tamanho" depois de ampliado), então a asserção passa sempre. O dono do arquivo deve procurar
  "Ampliar" e "Restaurar o tamanho".
- **Ainda dizem "Tela cheia":** os comentários de `features/estrutura/financeiro/conta-drawer.tsx` (o rodapé do popup da conta) e
  de `features/estrutura/tarefa-completa.tsx` (o ⋯ do popup da Tarefa), e o bloco do WP4 deste arquivo (o "Abrir em página
  cheia" com "ícone próprio (não o do 'Tela cheia')"). O nome novo é "Ampliar".
- **O valor novo do `--texto-4` não chegou a todo lugar.** O valor agora é #86868e, que dá 5,0:1 sobre o cartão, 4,5:1 sobre o
  campo dentro dele e 5,3:1 sobre a página. Mas `docs/05-design-system/DIRECAO-VISUAL.md` ainda diz `--texto-4 #7c7c84` e "o
  quarto passa 3:1". Em `estilos/tokens.css`, o `:root` do começo continua declarando #7c7c84, e a linha do bloco "Segunda
  passada · G5" no fim sobrescreve esse valor. Isso acontece porque, num arquivo compartilhado, a regra é só acrescentar no fim.
  Quem fundir as passadas pode trocar o valor na base e apagar a linha do fim. `tokens.test.ts` lê a última declaração, então
  passa dos dois jeitos.

<!-- Segunda passada · G4 (casca, Início, busca, notificações, sincronia e Configurações dos contêineres): acrescentado no fim; nada acima mudou. -->

## Segunda passada · G4: casca, Início, busca, notificações, sincronia e Configurações dos contêineres

**O Tab começa pelo conteúdo (U-004).** O primeiro focável da casca é "Pular para o conteúdo" (`.pular-para-o-conteudo`,
recolhido até receber o foco, sem transform): leva o foco ao `h1` do `<main id="conteudo">` (`ID_DO_CONTEUDO`) sem pôr
`#conteudo` no endereço; sem título, ao próprio `<main>`, que só fica focável até perder o foco (um `<main>` focável tomaria o
foco de todo clique no vazio). A cada troca de CAMINHO (a busca do endereço é a mesma tela: aba, recorte, popup por URL),
`useFocoNaTelaNova` leva o foco ao `h1` da tela nova (`tabindex="-1"`, sem rolar), mas só com o foco livre
(`focoLivreParaATela`: no `<body>`, num nó que saiu, ou fora do `<main>`, no trilho, no painel, na barra ou no robô) e sem
diálogo modal aberto: o campo que a tela focou ao chegar (`autoFocus`, `/buscar`) e o item da lista da Caixa que continua
montado ficam com o foco. O título que chega depois (esqueleto, leitura da api) é esperado por `--dur-navegacao-max`
(MutationObserver no `<main>`). Na mesma janela, o `<main>` segue observado DEPOIS do primeiro foco: as fichas do CRM
abertas sem cache desenham um esqueleto com o próprio `h1` ("Contato") e, com a resposta da api, outra árvore; se o título
focado sai e o foco cai (`focoCaiu`: no `<body>`, num nó que saiu ou num inerte, sem diálogo modal), ele vai ao `h1` novo. A
pessoa que move o foco (`focusin` em outro nó) ou clica (`pointerdown`) encerra a observação. A primeira carga não move nada.
**A árvore da Estrutura tem um ponto de Tab só**
(`useFocoUnicoNaArvore`, `distribuirOFocoDaArvore` e `teclarNaArvore` em `linha-da-arvore.tsx`): só a linha da vez (a que
recebeu o foco; sem ela, a da página aberta, a acesa ou a primeira; o endereço que muda a devolve à da página) fica no Tab,
com o «+» e o «⋯» dela, que aparecem com o foco no nome; as setas andam entre as linhas à vista (Home e End nas pontas), a
direita abre a linha recolhida (aberta, desce ao primeiro filho) e a esquerda recolhe (recolhida, sobe ao pai); na linha com
nome com link, a seta de recolher sai do Tab (o clique continua). Na linha SEM link (o Espaço e a Pasta do Convidado, inertes),
a seta é o alvo da linha (`alvoDaLinha`): entra no rodízio, anda pelas setas como o nome andaria e alterna no Enter e no
Espaço, pelo clique do próprio botão; sem isso, o Convidado não recolhia nem abria nada pelo teclado (WCAG 2.1.1). A `<ul>` de
fora leva `data-arvore-com-foco-unico`, onde `chaveDaVizinha` e `focarLinhaPelaChave` procuram as linhas pela chave. Sem papel
`tree`: no modo de navegação do leitor de tela os nomes seguem links. O
`tabindex` é redistribuído no layout effect de cada desenho e por um MutationObserver (abrir e recolher moram no estado de
cada linha), pelos filhos diretos da linha, sem seletor `:scope` (caro no jsdom). A árvore do Chat não mudou.

**A faixa de sincronia (U-005).** `dados/store.ts` (aditivo): `falhasDeLeitura` conta as leituras de fundo que falham em
seguida (a pergunta da revisão, cujo `undefined` deixou de valer "sem mudança", e a re-hidratação por `GET /estado`) e a
primeira boa zera; `ultimaLeituraBoaEm` é a hora da última boa (ou da carga), regravada só quando há falha a contar ou
quando ela acaba (a pergunta de 5 s com tudo em dia não avisa assinante nenhum); `tentarSincronizar()` re-hidrata pela MESMA
fila de `rehidratar()` sem pôr a falha em `lastResult` (uma tela que espera a resposta de um gesto não a toma pela recusa
dele) e devolve `true` quando o servidor respondeu; `useSincronia()` dá `semConexao` (a partir de `LIMIAR_SEM_SINCRONIA`,
3), a hora e o "Tentar de novo". A pergunta da revisão se espaça enquanto falha (`intervaloDaRevisao`: 5 s até o limiar,
depois 10, 20, 40 e no máximo `ESPERA_MAXIMA_DA_REVISAO_MS`, 60 s; um `setTimeout` reagendado no lugar do `setInterval`;
voltar à aba e o foco da janela seguem perguntando na hora). `FaixaDeSincronia` (casca, entre a barra global e o
`<main>`) diz "Sem conexão com o servidor, tentando de novo · atualizado às HH:MM" (no fuso do Espaço, `relogio`) com
"Tentar de novo" ("Tentando…"; a tentativa manual que também falha diz a hora dela, e sai com a faixa: a queda seguinte nasce
sem ela) e some quando o servidor volta. A região viva existe sempre, recolhida e só com `aria-live` (sem o papel de `status`:
não é um aviso, e os testes que procuram os avisos pelo papel não a acham); com a frase, ganha o papel. **A sessão que acabou
não é queda do servidor**: `Transporte.lerRevisao` (opcional; o `transporteHttp` a tem, e `revisaoAtual` segue devolvendo
`undefined` em toda leitura sem revisão, a sessão inclusive) diz `semSessao` sem token (a sessão venceu, ou a pessoa saiu da
conta noutra aba) ou com 401, e `hidratar` marca `sessaoExpirada` nos mesmos dois casos. O store liga `sessaoExpirada` sem
contar falha; a leitura boa, ou a que falha COM sessão, desliga; `tentarSincronizar` dá `false` sem sessão; `useSincronia()`
a devolve. A faixa diz, na hora e sem o limiar, "Sua sessão expirou. Entre de novo." com o link "Entrar" para
`/entrar?para=<a tela, com a busca>` (um `<a>` comum: uma carga inteira, e o store e os caches SWR da sessão de antes não
atravessam o login), sem "Tentar de novo", que nunca a resolveria. `dados/tempo-real.ts` não mudou.

**O Início não escreve zero sem leitura (U-016, U-077).** `resumo-do-inicio.tsx` lê cada número da api em três estados
(`Leitura`: "ok", "carregando", "falhou"; `leituraDe` para o SWR, os Leads pelo `erro`/`carregando` do gancho). Só "ok"
escreve número ou vazio ("Nenhuma Mensagem nova.", "Nenhum Lead esperando por você."). Carregando, o atalho diz
"Carregando…" no lugar do número e o bloco, "Carregando as Mensagens…"; sem leitura, o atalho deixa de ser link e diz "Não
consegui ler agora" com "Tentar de novo" (`data-falhou`), e o bloco, "Não consegui ler as Mensagens agora." com o mesmo botão
(`FalhaDaLeitura`). O "Tentar de novo" relê no cache DA TELA (`useSWRConfig().mutate` com o prefixo, ou o `mutate` da
lista): `invalidarCrm` usa o cache global e não alcança um `SWRConfig` com `provider`. Nas estatísticas, as três métricas do
CRM sem leitura não mostram número nem variação e a frase "Não consegui ler as estatísticas do CRM agora…" tem "Tentar de
novo" (era "aparecem zeradas", com os zeros). O gráfico sem nada no período diz isso em palavras (`fraseDoGraficoVazio`:
"Nenhuma Tarefa concluída nos últimos 7 dias."; `.inicio-grafico-vazio`, na altura das colunas): sete trilhos iguais
pareciam sete barras cheias. O "Para hoje" e a aba "Hoje" já contavam pela mesma `vencemHoje` (U-018, conferido); o recorte
no domínio continua pendente.

**O robô (U-046, U-047, U-057).** O balão do lado direito começa abaixo da linha do "Seu resumo" (`--balao-topo` =
`max(--balao-y, --e-10 + --controle-h-sm + --e-2)`; o bico sobe junto, sem passar do alto, e a altura máxima desconta o que
ele desceu): em 1366 e 1536 o canto passava sob o botão. A resposta vem em PARTES (`responderComLigacoes`: o texto corrido
é a soma delas; `responderEmTexto` segue devolvendo só o texto, o que a voz diz): as Tarefas citadas abrem no popup da Lista
delas (`?tarefa=`) quando o Membro alcança a Lista, e na página da Tarefa quando ele a vê sem alcançá-la (um Campo que o nomeia,
um compartilhamento da Tarefa: a Lista diria "não encontrada"; `destinoDaTarefaCitada`); "Minhas Tarefas" leva às vencidas (ou
às abertas, sem vencida), e Notificações, Negócios, Contatos e Caixa de Entrada são links; com mais vencidas que as citadas, "86
vencidas, entre elas: …". A resposta com os links é o MESMO nó durante e depois da fala: enquanto as letras saem num `span`
`aria-hidden`, ela fica `sr-only`, com os links fora do Tab; dita, aparece. O `log` a anuncia uma vez, quando a troca entra
(trocar de árvore no começo e no fim da fala a punha de novo na região viva, lida duas ou três vezes). A ajuda, a saudação e o que ele não
reconhece sugerem perguntas (`PERGUNTAS_SUGERIDAS`), em botões depois da lista do balão (fora do `log`), só da última
resposta já dita; tocar pergunta e devolve o foco ao campo. A resposta guardada na aba ganhou `partes` e `sugestoes`
opcionais (`respostasValidas` descarta a forma estranha e o link que não é um caminho do app). Sem travessão nas frases do
robô e do microfone. Enviar pelo botão devolve o foco ao campo. O campo com o foco do teclado acende o anel do sistema na
caixa (`.caixa-do-assistente:has(.campo-sem-anel:focus-visible)`). Os dois microfones são o MESMO interruptor
(`alternarMicrofone`): o da caixa passou a ter o nome do grande ("Falar com o robô", "Parar de falar com o robô") e a dica
diz que é o mesmo; "Ditar a pergunta" prometeria o que o robô não faz (ele não transcreve fala).

**Buscar (U-050, U-072).** O código casa do jeito que se digita (`codigoDoTermo(termo, prefixo)`, `normalizarCodigo` em
`busca-global.ts`: "N1 6578", "n16578" e "N1-6578" dão "n16578"), e só o prefixo do Espaço (`taskReadableId.prefix`) com um
número faz um código: "Sprint 3", "nota 2024" e "q4" não são, e o vazio deles não fala do formato do código. Com um só
resultado de código exato, Enter no campo abre a Tarefa (o destino do
cartão, por `useNavegar`) e o campo descreve isso ("Enter no campo abre N1-6578, …"). O nome do cartão separa o título do resto
(uma vírgula `sr-only`). O vazio diz o termo entre aspas curvas numa região viva que existe sempre (com "Buscando…" e, com
resultados, "Busca pronta: 34 resultados em …", só para o leitor de tela), sem "Registros" nem "acima" ("Confira a grafia, ou
marque Incluir arquivados e itens da lixeira."); o termo que é um código lembra o formato ("Códigos têm o formato OPS-1234",
o prefixo do Espaço); e o vazio tem o próprio "Limpar a busca", fora da região viva. Dois botões "Limpar a busca" convivem no
vazio (o X do campo e o do vazio), com o mesmo gesto.

**Notificações (U-052).** Duas abas com a contagem: "Novidades" (Aprovações, menções, comentários, Conversas, bloqueadas e
Execuções; o número é o total menos as vencidas) e "Vencidas" (o resumo, "Você tem 86 Tarefas vencidas. Aqui estão as 10 mais
atrasadas.", as 10 e "Ver as 86 em Minhas Tarefas"). A aba vai ao endereço (`?aba=vencidas`; Novidades é o padrão, sem
parâmetro) e troca na hora (o ajuste é no render). Novidades vazia diz isso e tem "Ver as vencidas", que sai com o painel no
mesmo gesto e leva o foco à aba Vencidas (antes, ao `<body>`). O número do sino não mudou (T51). Marcar como lida e dispensar
pedem uma entidade de Notificação (backend).

**O ⋯ da árvore (U-043).** Espaço, Pasta e Lista: "Configurações", "Acessos" (o `AcessosDoConteinerDialog` das páginas),
"Copiar link" (o endereço inteiro, com aviso), "Mover para…" (Pasta e Lista), "Arquivar" (ou "Desarquivar" na linha arquivada),
a ordem e, no fim, depois de um separador e em vermelho, "Enviar à lixeira"; todo item com ícone. O ciclo de vida é o MESMO
gancho do cabeçalho e das Configurações (`useCicloDeVidaDoConteiner`), num `CicloNaArvore` montado por pedido (a `key` é a vez do
pedido; o gesto é pedido uma vez, ao montar); os diálogos moram na `Navegacao`, fora do painel que rola (Lei 2), pelo
`GestosDaArvoreContext`. Os motivos de desligado do ciclo de vida são lidos só com o menu aberto (getters), pela `Navegacao`:
a linha não paga leituras de permissão nem assinaturas do store a cada revisão. Arquivar e Enviar à lixeira tiram a linha da
árvore com o foco no ⋯ dela (os arquivados ficam escondidos sem "Mostrar arquivados"): o pedido guarda, antes do gesto, a
vizinha à vista (`chaveDaVizinha`: a seguinte fora da linha que sai, cujos filhos saem junto; sem ela, a de cima) e o sucesso
leva o foco ao alvo dela (`focarLinhaPelaChave`), num efeito que roda depois de o diálogo devolver o foco ao ⋯ que já saiu. A
linha que fica à vista (a arquivada com "Mostrar arquivados", a desarquivada) guarda o foco no ⋯, onde o menu o devolveu.

**Configurações dos contêineres (U-048, U-265, U-267, U-070).** A linha do topo é a mesma em toda aba, no mesmo selo
(`CabecalhoDoAspecto`): o que substitui diz "Definido nesta Pasta" (Status), "Definidas nesta Pasta" (Visualizações), "Herdado
de Espaço X" ou "Padrão da plataforma"; as Funcionalidades contam chave a chave (`origemDasFuncionalidades`: "1 de 12 definida
nesta Pasta", com "as outras, herdadas de Espaço X e do padrão da plataforma" ao lado; todas, "Definidas nesta Pasta";
nenhuma, "Herdadas de …"); o que acumula conta só o que existe ("21 definidos nesta Pasta · 3 herdados", "1 herdado"). As
linhas das Funcionalidades não repetem "herdada" (só a definida aqui leva a marca). "Voltar a herdar" sempre confirma: nas
Funcionalidades, dizendo como a chave fica (a conta é feita numa cópia, com a mesma operação), e o foco volta à chave da linha;
nas Visualizações, avisando que a inicial sai, e o foco vai à tabela. "Registro de Tempo" virou "Rastrear tempo" (o nome da
Tarefa), e desligá-lo com tempo lançado confirma antes, dizendo quantas Tarefas o perdem de vista
(`tarefasComTempoQueSomem`: as das Listas abaixo que herdam a chave daqui) e que os lançamentos ficam guardados. Os editores em
linha de Status, Campo e Tipo abrem com o foco e a seleção no Nome e, fechados, devolvem o foco ao ⋯ do item
(`useFocoDoEditorEmLinha`, `data-editor-do-item` e `data-menu-do-item`); os três têm Cancelar e depois Salvar, e o Nome do Status
e o do Tipo ganharam rótulo (o "Renomear" do Status tinha os mesmos defeitos do Tipo e entrou junto). O rádio "Inicial" mora numa célula que é o rótulo dele (`.celula-de-escolha`, na altura de um controle pequeno,
com o foco do teclado na célula). `nesteNivel` e `CHAVES_DAS_FUNCIONALIDADES` saem de `configuration-editors.tsx`.

**Formulários, sprints e criar (U-251, U-274, U-252, U-041).** O "Mostrar" de uma pergunta sem pergunta anterior que decida (de
escolha única ou sim/não) só teria "Sempre": some (a condição já escolhida fica à vista). "Desatualizado: o link recusa
envios." sem travessão. Na Pasta com sprints, a sprint fechada diz "fechada" na régua (o selo dizia "arquivado"), e a confirmação
de fechar fala em sprint fechada; a Lista sem período sai da sequência para uma régua própria, "Listas sem período", depois das
sprints (ela nunca é a sprint SEGUINTE, `proximaSprint`), com a mesma peça da régua das Sprints (`linhaDaLista`) e o ⋯
"Fechar sprint…" na ativa: o domínio a fecha como as outras (`closeSprint`), e as abertas dela vão à primeira sprint datada,
como a confirmação diz e a frase da régua lembra. O aviso de criar concorda com o tipo ("Espaço criado: X.", "Pasta criada",
"Lista criada").

**Varreduras.** Sem travessão nas células vazias de Minhas Tarefas (a prioridade e o Status vazios não se escrevem; o vencimento
vazio diz "sem vencimento") e da Visão geral (a descrição vazia), na dica da Descrição do Campo, nas frases do robô e do
microfone e no "Desatualizado" do Formulário. A pasta do Chat é um rótulo (`TreeRow.nomeSemLink="rotulo"`): levava o `title`
"Nome exibido apenas para navegação." e o `aria-disabled` do ancestral inerte da Estrutura (U-243). O "Tarefa(s)" do Remover do
Tipo já tinha o plural certo na tela; o das recusas que vêm prontas do domínio continua lá (backend). O Canal desconectado das
Listas conversacionais diz "Desconectado: reconecte nas configurações da Caixa de Entrada." (`canais-de-atendimento.tsx`; a mesma
frase com travessão segue em `features/crm/adicionar-canal-dialog.tsx`, de outro grupo). Desligado com motivo: no editor de
Formulário, Subir e Descer das pontas são `BotaoDeIcone` com "Já é a primeira pergunta." e "Já é a última pergunta." (eram
`disabled` mudos; o Remover é o `perigo` do sistema) e a "Obrigatória" da pergunta do título diz "O título da Tarefa é sempre
obrigatório."; nos Campos herdados, o "usar aqui" desligado diz por quê (a recusa de quem não configura a origem era muda), na dica e
na descrição. Texto cortado com o inteiro na dica (`TextoTruncado`, que só põe o `title` quando corta): as linhas de Tarefas, Leads e
Mensagens do Início, as Equipes e Filas de Minha conta, os nomes de Status, Campo e Tipo nas Configurações, o nome e o endereço do
Formulário, o nome do Espaço de Trabalho no alto do painel e os selos de origem e de bloqueio do `CabecalhoDoAspecto`.

**Fica para depois, registrado:** o recorte "vencem hoje" no domínio (U-018); o nome "Workflows", com o dono (U-211, o "Resumo"
já entrou); renomear e apagar Sessão do Chat (U-243, o domínio só move); marcar como lida e dispensar Notificação (U-052); levar
o "N envios" às Tarefas do Formulário (U-274, filtro por origem); o roving das abas de Canal e o atalho do compositor da
Conversa e a ordem das ações nas fichas do CRM (U-004, de outros grupos); os travessões de `adicionar-canal-dialog.tsx` e da Fila
("Ser elegível concede ver as Conversas que passam por esta Fila — e nada além disso.", `crm/caixa-de-entrada/configuracoes/filas/[fila]`),
que são arquivos do CRM. O 403 da revisão (o Membro suspenso ou removido) continua contando como leitura que falhou: só o 401 e
a falta de token são a sessão. Nada disto foi aberto num navegador: o pular, o foco na tela nova (e o que volta ao título
quando a ficha troca o esqueleto), o foco único da árvore (e a seta do Convidado), o foco na vizinha depois de arquivar pelo ⋯,
a faixa (e a da sessão, com o `/entrar` de verdade), o balão abaixo do "Seu resumo", a resposta do robô anunciada uma vez por
um leitor de tela real e a célula do rádio só foram provados no jsdom e no CSS.

<!-- Segunda passada · G2 (Página da Lista, lente financeira, Tabela, Calendário, Linha do tempo e Quadro). Acrescentado no fim; nada acima mudou. -->

## Segunda passada · G2: a página da Lista, a lente financeira e as Visualizações

**O desenho da página (`estrutura/listas/[lista]/page.tsx`).** Parados no topo ficam só o cabeçalho, as abas e UMA barra:
a de criação, com as Visualizações no fim dela (U-246). `useBarraDeVisualizacoes` (`features/estrutura/view-bar.tsx`) devolve
as peças: os `controles` (chips, "Filtros", "Salvar Visualização" e "Limpar", um fragmento que a página põe no `fim` da
`BarraDeCriacao`, antes do "Selecionar várias"), o `painel` dos filtros e os `dialogos` de salvar e excluir. O painel flutua sobre
o corpo numa âncora de altura zero logo abaixo da barra (`--z-conteudo`, acima do cabeçalho fixo da tabela): aberto, não empurra a
tabela (U-193), é SÓLIDO (`painelFlutuante`, o `.painel-solido`: o `.painel` comum é quase transparente e deixava a tabela e os
cartões aparecerem através dos rótulos), e fecha pelo Esc (o Esc de um seletor aberto fecha primeiro a lista dele; com o foco no
"Filtros", fora do painel, ou em lugar nenhum, também fecha, depois de um diálogo aberto por cima) ou por um clique fora dele e
fora do "Filtros" que o aponta (`aria-controls`). Os diálogos moram FORA da barra: ela sobe com `transform` na chegada da tela, e um
diálogo `fixed` dentro dela ficaria preso (Lei 2). "Salvar Visualização" só aparece com o filtro ou a ordem mudados (sem uma
Visualização aberta) e nunca numa Lista fora do ativo; o chip de uma Visualização mostra só o nome e "padrão", com o tipo e de
quem ela é no `title` e no leitor de tela; salvar uma leva o foco ao chip dela ("Salvar Visualização" some no mesmo gesto). Na
lente financeira, o painel não repete a busca (a da `FinanceToolbar`) nem "Só vencidas" (é o cartão), A NÃO SER que o filtro deles
esteja ligado (uma Visualização salva antes, "Minhas vencidas"): aí eles voltam ao painel até ele fechar, para dar para ver e
desligar. **Em Contas a receber, "Só vencidas" não é o cartão Vencidas:** o filtro (`isOverdue`) pega também a conta vencida em
cobrança ou disponível para saque, que a lente põe no grupo dela (`receberGroupOf`) e não em Vencidas. As Visualizações seguem
escondidas na barra enquanto o painel está fechado e nenhum filtro dele vale (a regra de antes). `ViewBar` continua: desenha as
três peças juntas, como antes.

- **A aba acende no clique** (U-166): a Visualização à vista é `useDeferredValue(view)`; enquanto a nova se desenha, a de antes
  fica, o corpo tem `aria-busy` e o lado das abas diz "Carregando <Visualização>…". **A altura fica reservada na troca** (U-068):
  o clique guarda a altura do corpo que sai e a nova Visualização nasce com ela como `min-height`, solta no quadro seguinte. A
  primeira medida da `RolagemNoTopo` passou ao efeito de layout (a faixa que aparecia depois da pintura empurrava o quadro).
- **Os cartões da lente rolam com a lista** (U-194): moram no começo do `CorpoDeTela`, e parados ficam só a barra e o cabeçalho
  da tabela. **Eles somam o que a página lhes entrega** (U-174): as contas já filtradas pela barra (busca, Empresa, período) e
  pelo painel, SEM o filtro do próprio cartão (escolher um não zera os outros); a tabela recebe as mesmas, recortadas pelo
  grupo. O ponto de encontro `financeiro/filtros-da-barra.ts` saiu, e a nota "os filtros do painel valem só para a tabela"
  também (agora valem para os dois). O cabeçalho da lente conta as contas sem as arquivadas e segue o filtro ("23 de 3.034
  contas"); fora da lente, a contagem do filtro continua sob a barra (`ContagemFiltrada`, com os números em pt-BR).
- **A Lista arquivada ou na lixeira** (o estado PRÓPRIO, U-263) tem a faixa "Lista arquivada: só leitura." com a volta ao lado (a
  mesma primária do cabeçalho, de `useCicloDeVidaDoConteiner`), o vazio diz por quê, e a barra fica só com as Visualizações.
- **As Solicitações de pagamento** (`ehListaDeSolicitacoes`, U-175) continuam a `TabelaDeTarefas` e o popup da Tarefa (o vídeo do
  Financeiro depende dele): o cabeçalho diz "N solicitações", a tabela ganha Valor e "Quem recebe" (`valorDaSolicitacao` e
  `quemRecebeDaSolicitacao`, acréscimos de `lens.ts` sobre os Campos do catálogo da Solicitação, `fld_sp_*`, achados pelo rótulo)
  e a Prioridade e o Tipo somem quando são iguais em toda a Lista (decidido sobre a Lista inteira: a coluna não pisca com o
  filtro).
- **Textos:** o aviso de criação não flexiona pelo Tipo ("Bug “X” entrou na Lista."; saía "Bug criada"), a série diz "3 contas
  a receber criadas", e a célula vazia não escreve travessão em nenhuma tabela do grupo: fica vazia para os olhos, com a frase
  em `sr-only` ("Sem vencimento", "Sem Responsável").

**As Visualizações com milhares de Tarefas (U-166, resto do WP6b).**

- **Tabela** (`tabela-plana.tsx`, U-022): uma página de `PAGINA_DE_CONTAS` (50) linhas e "Mostrar mais", com a recém-mudada, a
  não confirmada e a aberta no popup à vista além do corte (`useContasAVista`, `fatiaDaPagina`). Cada célula é TEXTO, um botão
  com o nome da Tarefa ("Vencimento de X: 05/12/2026"), e vira o editor no clique ou no Enter (`EmEdicao`: foca o controle e abre
  a lista do seletor); escolher o Status ou a Prioridade grava e devolve a célula ao texto com o foco nela, e o Esc, o Enter do
  campo de data e o foco que sai também. Os cabeçalhos ordenam (botão e `aria-sort`, o vazio sempre no fim). Nas Listas
  financeiras as colunas são as da conta (Conta, Status, Vencimento, Valor, Fornecedor ou Cliente, Empresa, Prioridade,
  Responsáveis), a Tabela abre na ordem da lente (`naOrdemDaLente`, em `pagina-de-contas.ts`: o que pede ação primeiro, nunca nas
  pagas de 2025) quando nem a Visualização nem um cabeçalho ordenam, e a conta que saiu do fluxo (`contaEncerrada`) não muda de
  Prioridade nem de Vencimento (`MOTIVO_DA_CONTA_ENCERRADA`). O Status de uma conta, escolhido na célula, pede a confirmação da
  tabela da lente antes de gravar (o diálogo fora do `@container`, Lei 2; o foco volta à célula, confirmando ou não).
- **Calendário** (`calendario-mensal.tsx`): no máximo `POR_DIA` (3) Tarefas por dia e um "+N" que abre a lista do dia inteiro (um
  `ActionMenu` na camada do topo, que sai do corte da célula; o nome começa pelo que está à vista, "+2: 5 Tarefas em
  05/12/2026", WCAG 2.5.3); a faixa "Sem vencimento" desenha 30 por vez, com "Mostrar mais".
  Numa Lista financeira as palavras são da conta, e soltar uma conta noutro dia (ou na faixa) pergunta antes, porque muda o
  vencimento.
- **Linha do tempo** (`planning-views.tsx`, U-023): um PERÍODO à vista, a semana (de segunda a domingo) ou o mês (`Segmentos`), com
  anterior, próximo e "Hoje"; a conta do período mora em `calendario.ts` (`inicioDoPeriodo`, `diasDoPeriodo`, `periodoVizinho`,
  `trechoDaTarefa`, `cruzaOPeriodo`). A largura do dia é medida para o período caber no painel (mínimo por escala). Só entram as
  Tarefas que cruzam o período, 50 linhas por vez com "Mostrar mais", e a linha diz quantas ficam fora; a barra que continua fora
  do período fica com a ponta reta. Mover a barra de uma conta (o arraste ou as setas) pede confirmação. Numa Lista de contas ou
  de solicitações, as palavras são dela (`substantivo`, o mesmo par da página): "Conta" no cabeçalho, "1 conta com data fica fora
  deste período".

**O Quadro (U-049, U-216, U-034).** `CartaoDeQuadro` (`features/shell/quadro.tsx`) ganhou props opcionais, sem mudar quem não as
passa (o cartão de Negócio do CRM): `nome` (o nome curto, o título e o código, com o resto do cartão em `aria-describedby`), `menu`
(o ⋯ IRMÃO do botão, no canto que o título reserva), `selos` (as pílulas numa linha, com "+N" para as que não cabem, os nomes no
`title` e no leitor de tela; a conta é a do "Mais" das Abas, `abasQueCabem`, medida no efeito de layout, e sem medida tudo cabe) e
`alinhado` (o título reserva duas linhas, o subtítulo a dele e a fila dos selos a altura de uma pílula: os cartões de um quadro
ficam da mesma altura; a anatomia e a largura do quadro padrão não mudam). `CartaoDeTarefa` e `CartaoConversacional` usam as
quatro; o ⋯ ("Mais opções de …") é montado pelo `QuadroDeTarefas` e pelo `QuadroConversacional`, com "Mover para outra Lista…"
(fora da lente: conta não muda de Lista por aqui) e a seção "Mudar Status". O Status escolhido ali pede a MESMA confirmação da
tabela ("Mudar o Status de “X” para “Y”?", "Mudar para “Y”"; na lente, com o valor e o vencimento), e na lente o ARRASTE de uma
conta também pergunta: "em lançamento omie" ou "pago" põem o Financeiro para andar. Confirmado, o foco segue o cartão até a
coluna nova (o de origem desmonta com o ⋯ que tinha o foco); se a Tarefa sai do filtro, ele vai ao "+" da coluna de destino. Quem
faz isso é `useMudarStatusNoQuadro` (`quadro-de-tarefas.tsx`, usado pelos dois Quadros): o diálogo mora fora da `RolagemNoTopo`
(Lei 2), o cartão é achado pelo `data-cartao` (a prop nova `CartaoDeQuadro.idDoCartao`) e a coluna pela posição no trilho. Fechar o
compositor de uma coluna devolve o foco ao "+" dela. O "+" do grupo (`BotaoDeMais`) se chama "Nova Tarefa em “X”" ("Nova conta em
“X”" na lente, "Nova solicitação em “X”" nas Solicitações, na tabela e no Quadro), e quem devolve o foco a ele o acha por
`SELETOR_DO_MAIS` (o atributo `data-mais-do-grupo`), não pelo nome. A faixa de rolagem de cima da `RolagemNoTopo` saiu do Tab
(`tabIndex=-1`) e o corpo mostra também a barra fina do pé.

**A tabela das Listas (`tabela-de-tarefas.tsx`).** Layout AUTOMÁTICO, com a largura de cada coluna (fora o título) estável: a
largura no cabeçalho, na escala `w-*` do tema, é o MÍNIMO dela, e filtrar não a faz pular (U-246). O título não tem largura, e o
conteúdo dele fica fora da medida da tabela (`NO_TETO`: `w-0 min-w-full`), então ele fica com TUDO o que as outras deixam e corta o
texto longo em vez de alargar a tabela; o Status, o Tipo e o Canal usam o mesmo teto (o nome corta, com a dica). **Não voltar ao
`table-layout: fixed`** (a primeira versão): o título ficava só com a sobra, 0 px na conversacional em 1366, cada coluna que o
`@container` esconde e o `colSpan` das faixas conta virava uma coluna fantasma dividindo o resto com ele, e "05/12/2026, 14:30"
com "Vencida" invadia a Prioridade. No automático, a coluna escondida não tem célula nas linhas e fica com 0, e a célula que não
cabe alarga a própria coluna. **Nem dar `width: 100%` ao título:** o navegador encolhe as outras ao conteúdo para dar os 100% a ele.
As colunas, as larguras e o degrau de cada uma por variante (comum, conversacional, Solicitações) moram em `COLUNAS_DA_TABELA`,
com a conta (`degrausDaTabela`, `sobraDoTitulo`) que `tabela-de-tarefas-larguras.test.ts` confere: no menor contêiner de cada
degrau (e em 42rem, a tela de trabalho mais estreita), o título fica com 16rem ou mais. Por isso o Responsável aparece em `@4xl` na
comum e em `@7xl` nas outras duas, o Vencimento em `@4xl` na conversacional e nas Solicitações, o Canal em `@6xl`, "Quem recebe" em
`@5xl` e, nessas duas, a Prioridade e o Tipo só em contêineres de 96rem e 104rem (no degrau maior da letra, o de 1408 px já não
deixava espaço ao título). A marca de vencida na data é o ícone (`CircleAlert`, com "Vencida" no leitor de tela e na dica): a
pílula ao lado da data com hora alargava a coluna; e "Sem prioridade" não se escreve em toda linha (U-212, como na lente). Medido
no Chrome 158 com o CSS do app e a Inter, nos quatro degraus da letra (1366, 1440, 1760 e 2200 de tela) e em contêineres de 672 a
1778 px: nenhuma tabela passa do contêiner, nenhuma célula invade a vizinha, não sobra faixa à direita das linhas, e o título fica
com 16rem ou mais em toda combinação real de tela e menu (nos degraus maiores a letra cresce, e uma coluna alarga uns pixels). A
ação rápida de levar ao Status terminal some na linha que já está nele, e a categoria do Status foi para a `Dica` do nome do grupo
(U-195). "Abrir detalhes de X" tem o ícone do painel lateral (`PanelRightOpen`), como na lente (U-071). Fechar o compositor de um
grupo devolve o foco ao "+" dele.

**A criação (`barra-de-criacao.tsx`, U-191).** O campo recebe o foco quando ABRE, por efeito (não mais `autoFocus`, que o tirava do
botão antes de a barra saber quem a abriu), e, fechado pelo Esc ou pelo "Cancelar" com o foco perdido, o foco volta a quem o abriu
(o "+ Nova conta", o "+" da árvore). O motivo do "Criar" vazio é "Escreva o título da Tarefa." na barra e no grupo, e "Escreva o
nome da conta." nos dois, na lente (`CompositorNoGrupo.motivoSemTitulo`).

**Conferidos, sem mudança:** os controles do cabeçalho da lente ("Configurações" com o texto, "Acessos" à vista, o ⋯ "Ações"
logo depois, U-196) e a pílula com o nome real do Status ("para pagar", U-212) ficam pela decisão registrada no WP6b; "Sem
prioridade" já não se escreve. O título do cartão já quebra em duas linhas (`TextoTruncado linhas` vence o `truncate` de fora). A
árvore já corta o nome com o texto inteiro na dica (WP2).

**Sem prova no navegador:** a medida dos selos, o painel por cima do corpo, a reserva de altura na troca e o "Carregando" das
abas foram provados no jsdom (com dublês de `offsetWidth`, `clientWidth` e `offsetHeight`) e no CSS existente; o salto ao abrir
o popup da Tarefa (CLS 0,637 no U-068) vem do `SidePanel`, fora deste grupo. A criação nas Solicitações continua dizendo "Nova
Tarefa" na barra (só a tabela, o Quadro, o "+" e os vazios falam em solicitação). As larguras da tabela, sim, foram medidas no
Chrome (acima), e o fundo sólido do painel aberto foi conferido por cima da tabela de uma Lista comum e dos cartões da lente
(Contas a pagar), as duas coisas numa página com o HTML que a tela desenha e o CSS compilado do app, não na tela autenticada.

**Revisão da segunda passada (G2), o que mudou depois dos achados:** a tabela das Listas voltou ao layout automático (acima); o
painel que flutua é sólido; o Esc fecha o painel também do "Filtros"; salvar uma Visualização leva o foco ao chip dela; na lente,
"Só vencidas" e "Buscar" voltam ao painel quando estão ligados; o ⋯ do cartão (e o arraste da conta, e o Status da conta na
Tabela) perguntam antes, e o foco segue o cartão até a coluna nova; o compositor do Quadro devolve o foco ao "+"; a Linha do tempo e
o Quadro das Solicitações falam nas palavras da Lista; o "+N" do Calendário se chama pelo que mostra; e a frase da Pasta arquivada
concorda com ela ("a Pasta “Projetos” está arquivada", na faixa e no vazio).

<!-- Segunda passada · G3 (R2-3): CRM (fichas, listas, quadro), Caixa de Entrada e Canais, IA (Personalizar e Automações). Bloco acrescentado no fim; nada acima mudou. -->

## Segunda passada · G3: CRM, Caixa de Entrada e Canais, IA (Personalizar e Automações)

**Fechar com o que foi digitado pergunta antes (U-088).** `features/crm/descarte-confirmado.tsx` (`useDescarteConfirmado`)
devolve o `pedirParaFechar` (o `onCancel` do diálogo: sem alteração fecha na hora, com alteração pergunta "Descartar as
alterações?", com "Descartar alterações" e "Continuar editando") e o `dialogo` da pergunta, que a tela desenha como IRMÃO
depois do diálogo do formulário, nunca dentro dele (o diálogo tem `transform` na entrada e rolagem no corpo: Lei 2). Sendo o
último `aria-modal`, a pergunta recebe o Esc e o Tab. "Descartar" fecha a pergunta primeiro e o formulário no efeito
seguinte, para cada um devolver o foco na ordem (o campo, depois o "Editar"). `ativo` (o `open` do diálogo que fica
montado) leva a pergunta junto quando o formulário fecha por outro caminho. Usam: Editar Empresa, Nova Empresa, Editar
Contato e Novo Contato. O Esc, o X, o clique fora e o Cancelar passam pelo mesmo `onCancel`, então o Cancelar também
pergunta (o `ConfirmDialog` não distingue de onde veio; decisão para o dono vetar). O clique no véu manda o foco ao `<body>`
antes de pedir (o véu não recebe foco): `pedirParaFechar` guarda quem tinha o foco e, fechada a pergunta por "Continuar
editando", se o foco não está no formulário (o último `aria-modal` que resta), ele volta a esse elemento ou ao primeiro campo. O `SeletorDeRegistro` tem o Esc em
camadas: fecha a lista; com ela fechada, apaga o texto da busca; só com o campo vazio o Esc sobe ao diálogo. O
`preventDefault` segura o "limpar" nativo do `type="search"`.

**O `?criar=` no caminho de agora (N-crm-01).** `useCreateRecordDialog` lê `window.location.pathname` na hora do gesto (abrir e
fechar), como o `useCreateContainerDialog` do WP4: o caminho lido no render era o da página anterior logo depois de uma
navegação suave, e o "Novo Contato" vindo de Empresas caía em `/crm/empresas?criar=contato`. O Novo Negócio da página de
Negócios já ia pelo `usePathname` (`trocarParametros`), que acompanha a árvore desenhada. A leitura é `caminhoAgora()`
(exportada de `create-record-dialog.tsx`), e os três ganchos irmãos também a usam: `useMoveConversationDialog` (o "Mover…"
de uma Conversa aberta pela lista abria o diálogo sobre a Conversa ANTERIOR), `useRemoveStageDialog` e
`useMigrateFunnelDialog` (na ficha do Funil aberta pela lista, levavam à lista dos Funis, sem diálogo).

**Os formulários de Contato (U-111).** Idioma e Fuso horário são `Select` com busca (`features/crm/idiomas-e-fusos.ts`: os
idiomas comuns com o código BCP 47 como valor, a Libras, `bzs`, entre eles, e depois todos os ISO 639-1 pelo nome em português
do `Intl.DisplayNames`, em ordem alfabética, com o código no detalhe; os fusos IANA, os do Brasil primeiro, com a cidade e o
UTC, e depois os do `Intl.supportedValuesOf`, ou uma reserva fixa); o valor gravado antes que não está na lista (o texto livre) continua
escolhido, com "valor gravado antes" no detalhe, e a ficha mostra o nome (`rotuloDoIdioma`, `rotuloDoFuso`). A Data de
nascimento é o mesmo campo de texto DD/MM/AAAA da data do Novo Negócio (`features/crm/data-digitada.ts`:
`dataDigitadaParaCivil`, `civilParaDataDigitada`, `diaCivilExiste`, `MENSAGEM_DA_DATA`; o `formulario-de-negocio.tsx`
reexporta os dois de antes): o formulário guarda o texto, a api recebe o dia civil, e um dia que não existe (31/02) fica no
campo com a frase antes de qualquer ida ao servidor.

**A ficha do Negócio tem Atividades (U-115).** A seção lê `useAtividades({ tipo: "deal", id })` (as duas fontes: o modelo antigo,
com as mudanças de Etapa que ele registrou, e `GET /atividades`), a mais recente primeiro, de 10 em 10, com o detalhe sem o
código da regra (`atividadesSemCodigo`). O modelo novo ainda não registra a troca de Etapa nem tem Notas de Negócio: é backend.
A leitura que falha sem nada à vista mostra SÓ o aviso ("Não foi possível carregar o histórico agora.", com "Tentar de novo",
o `tentarDeNovo` que `useAtividades` ganhou, aditivo); com parte do histórico à vista, o aviso diz que ele está incompleto.

**Endereços e Campos adicionais (U-121).** `EditorDeEnderecos` aceita `tipoPadrao` ("comercial" na Empresa, "residencial" no
Contato). Nos dois editores, "Adicionar" leva o foco ao primeiro campo de texto da linha nova; a linha nova diz "Novo, ainda
não salvo" e sai por "Cancelar" (à vista; o nome completa com a linha, "Cancelar o endereço 3", "Cancelar o campo 2", por um
`sr-only`); remover ou cancelar devolve o foco ao "Adicionar". A identidade das linhas
(`useIdentidadesDasLinhas`, em `editor-de-enderecos.tsx`) dá a chave do React e o "nova"; uma lista que muda de tamanho por
fora volta a ser a das salvas. A contagem da seção é a do que está SALVO (a ficha conta `empresa.enderecos`, não o rascunho).

**As Empresas na ficha do Contato (U-257).** Cada Empresa vigente tem o ⋯ "Ações de {Empresa}" com "Editar cargo…" (o MESMO
`DialogoDeCargo` da ficha da Empresa, agora exportado de `vinculos-da-empresa.tsx`, com `vinculoId`, `cargoAtual` e
`titulo`) e, no fim, "Encerrar vínculo". A confirmação (`ConfirmacaoComRecusa`, que ganhou `impedimento`, aditivo) lê a
Empresa quando o vínculo é de admin e confere a mesma `validarRetiradaDeAdmin`: o último admin trava o confirmar com a frase
do domínio e leva à ficha da Empresa ("Trocar o admin em {Empresa}"). Encerrado, o foco vai ao "Vincular a uma Empresa".

**O Funil lembrado (U-258).** Sem `?funil=`, o quadro de Negócios abre no último Funil que o Membro escolheu NESTE navegador
(`localStorage`, chave `n1:crm:funil-do-quadro:<memberId>`, lida por `useSyncExternalStore` com o servidor em `null`, toda
leitura e escrita em try/catch); um lembrado que saiu do ativo cai no padrão. A escolha continua indo ao endereço, que manda.

**As listas do CRM (U-122, U-123).** `AbasDeEstado` aceita `contagens` (aditivo): Contatos, Empresas e Funis pedem o total de cada
aba (`limite=1`), e a aba à vista sem busca conta pela própria lista. O cabeçalho diz o recorte (`contagemDoRecorte` em
`ciclo-de-vida.tsx`: "1 Empresa", "3 arquivadas", "0 na Lixeira", "0 de 1 na busca"); antes dizia "0 Funis" na Lixeira. A
Lixeira vazia das quatro listas tem uma frase só (`FRASE_DA_LIXEIRA_DO_CRM`). O `RecordList` ganhou `aoLimparBusca` (aditivo):
a lista vazia por causa da busca mostra "Limpar busca", e a página limpa o campo e devolve o foco a ele. A aba vazia, sem nada
digitado, não mostra a busca: o "Limpar busca" de uma aba vazia (a Lixeira, com o termo de outra aba no campo) leva o foco à
aba ativa (`focarAbaAtiva`, em `ciclo-de-vida.tsx`), porque o campo some no mesmo gesto. O ícone das buscas de Contatos,
Empresas e do catálogo de Personalizar centra por flex, sem `transform` em repouso. As buscas de Contatos e Empresas declaram `data-atalho-busca` e `aria-keyshortcuts="/"` (a regra
do WP2). A célula sem valor das listas é `SemValorNaCelula` (vazia à vista, "não informado" ao leitor de tela) e a linha de
ficha sem valor diz "não informado": o travessão saiu dos dois.

**Os nomes com o item (U-185).** As setas das Etapas são `BotaoDeIcone` "Subir a Etapa X" e "Descer a Etapa X", com
`desligadoPor` (na ficha pelo nome; no Novo Funil pela posição, como os campos da linha, e o Remover diz "a Etapa N" para o
leitor). As das Ações do editor de Automação também: "Subir a Ação N" e "Descer a Ação N" (a posição que a lista mostra), no
lugar da `SetaDeOrdem` sem nome. Os "Conectar" da página dos provedores dizem o provedor à vista ("Conectar WhatsApp
oficial"), como o das Integrações.

**Conectar Canal (U-110).** O botão final se chama "Criar Canal" (ele só cria o Canal, desconectado); a pílula do espaço reservado
é "Próximo passo, na ficha do Canal", neutra; o passo do QR code fala da ficha; há "Cancelar" (volta aos provedores) e a
trilha ganhou "Conectar Canal"; o número ou e-mail na forma errada diz o erro em texto sob o campo; o "Nenhum" do Setor tem o
"a Conversa nasce sem Fila" como detalhe da opção, sem travessão. Os cartões dos provedores têm o "Conectar" secundário.

**A ficha do Canal (U-092, U-118, U-119, U-128).** Desconectar e Arquivar moram no ⋯ "Ações de {Canal}" do cabeçalho (Arquivar no
fim, em vermelho, com a confirmação de sempre); sem item para quem não pode, não há ⋯. A seção Conexão tem só o botão de
conectar do provedor (e o "Simular conexão", onde o servidor deixa), com a frase do que ele abre ao lado e só quando ele
existe. Sem botão, a frase segue a ordem do que vale: o arquivado diz que não se conecta (e que a conta pode ir para um Canal
novo); o conectado diz "Canal conectado." ("Conectado por simulação." no simulado); "Quem administra o Espaço de Trabalho
conecta este Canal." só para quem não pode conectar; a frase do Canal real (`FRASE_DO_CANAL_REAL`) só para o desconectado já
ligado a um provedor sem botão (nenhum dos quatro de hoje). Antes ela aparecia no Canal real CONECTADO, falando de
simulação. Os dados ocupam a coluna larga (`xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]`; eram 22rem que cortavam e-mails),
as capacidades ficam ao lado e há a reserva do robô no pé (`ReservaFixaDoRobo`, abaixo). A conta aparece UMA vez, no formato
de exibição (`features/crm/conta-do-canal.ts`: `contaDoCanal`, `numeroDeExibicao`; no oficial conectado, o número que a Meta
devolve, passado pelo mesmo `numeroDeExibicao`, para não mudar de formato quando ela responde), e o identificador canônico e
os IDs da Meta vão para "Detalhes técnicos", recolhidos; no e-mail com caixa guardada e no Instagram conectado a conta já
está na linha deles, e o Canal chamado pelo próprio número (`nomeEhONumero`: os mesmos dígitos) não repete a linha da conta,
nem na ficha nem no cartão das Configurações. Os selos saíram de dentro do `h1` (o `seal` do `PageHeader`) para a
faixa `details`. A seção de modelos só existe no WhatsApp oficial; o aprovado que o CRM não envia leva "Não enviável pelo
CRM" (aviso, o motivo no `title` e na linha), os enviáveis vêm primeiro e o topo diz "N de M enviáveis pelo CRM". Saíram
"Configurar o Canal é rastreabilidade, não governança" e o "(D-02)"; o `SeloDeOrigem` ("cadastrado", com "(008)" na dica)
saiu de `selo-do-provedor.tsx`, sem chamador.

**As Configurações da Caixa (U-108).** O cartão do Canal (`CartaoDoCanal`) diz a conta, sem o selo "cadastrado"; "com erro" é
vermelho e "desconectada" é aviso; os arquivados moram em "Canais arquivados (N)", recolhido, no fim da seção. Os números
concordam ("1 Canal", "2 Filas", "N Membros e M Equipes elegíveis", "12 Conversas"), também na página da Fila ("37 Conversas
ativas", "5 de 15 Conversas"). A contagem da Fila e a carga do Membro que FALHAM dizem "Conversas indisponíveis agora";
"carregando as Conversas" é só enquanto a leitura espera (com a api fora, era um falso carregando para sempre).

**A Caixa (U-095, U-102).** Os cartões da lista de Conversas, os atalhos do painel do Contato, o link da Empresa no painel e os
cartões de Canal e de Fila das Configurações chamam `marcarSeMuda` no `onNavigate`: a barra de rota acende e o item diz que
carrega. A lista ganhou a busca (`#busca-da-caixa`, sob a barra de 44 px): o termo vai ao endereço (`?q=`, 300 ms depois da
última tecla) e à api como `q`, na lista e nos contadores das abas; o Grupo (que segue no estado antigo) é recortado pelo
nome na tela. É a busca da tela do "/" (`data-atalho-busca`, `aria-keyshortcuts="/"`). O App Router só confirma o endereço
(e só então `useSearchParams` muda) depois da ida ao servidor: a coluna guarda os endereços que ela pediu e ainda não voltaram
(`pedidos`, `conferirEco`). O `?q=` que volta e está na fila é o ECO da própria gravação e não toca no campo (apagava a letra
digitada na espera); o que muda por fora (Voltar, um link) reconduz o campo. Toda gravação (a busca, a aba, a ordem, os
filtros) parte do ÚLTIMO endereço pedido, não do confirmado, e os links das Conversas levam esse recorte: a aba trocada na
espera da busca não volta atrás. Sem resultado, "Nenhuma Conversa com “termo” neste recorte." com "Limpar busca"; com a busca
e o recorte ao mesmo tempo, o vazio e a linha do resumo oferecem "Limpar busca" E "Limpar filtros". O ícone da busca centra
por flex, sem `transform` em repouso.

**IA (U-181, U-161).** Em Personalizar › Integrações, o cartão fora do ar tem "Conectar <nome>" (ou "Reconectar <nome>") à vista,
o mesmo item de `useIntegracoesMenu`, que abre a confirmação de Configurações › Integrações; o item continua no ⋯ (ver as
pendências). O editor de Automação termina a grade com a reserva do robô, `ReservaFixaDoRobo`
(`features/crm/reserva-fixa-do-robo.tsx`, também no pé da ficha do Canal): marcador próprio, `data-reserva-fixa`, nunca o
`data-reserva-do-robo` do robô (com ele, o `::after` do robô nascia dentro da reserva e a medida do robô a tomava pelo rolador
e apagava o atributo). Ela só vale quando o conteúdo, sem reserva nenhuma, cabe no que rola (medido por `ResizeObserver`);
quando ele rola sozinho, a reserva é a do robô e as duas não se somam. Sobra uma faixa estreita (o conteúdo que cabe por menos
de uma reserva passa a rolar com ela, e o robô soma a dele), que só o robô resolveria. Na opção vazia dos campos de escolha
opcionais da Automação, o rótulo diz o que o vazio quer dizer (`CampoSpec.rotuloDoVazio`): "Sem teto" na Autonomia máxima,
"Automático" no Canal da Mensagem, "Ninguém" no Mencionar, "Nenhum Campo" nos Campos; sem rótulo próprio, "Não definido"
(o Aprovador do Invocar Agente, que o motor ainda não lê).

**Códigos de regra fora da tela (varredura).** O CRM passou a limpar na hora de mostrar, como a IA desde o WP6a: a frase da recusa
da api (`ConteudoDaRecusa`, `semCodigoDeRegra`) e os motivos do Papel com código (Funil "(RN-FUN-17)", reabrir Negócio
"(RN-NEG-10)", Canal "(B35)", e o motivo do `DialogoDeEncerramento`, `motivoSemCodigo`). Saíram também o "(RN-GRP-12)" e "a
Participação é a fonte" da Conversa de Grupo, os plurais de máquina ("membro(s)", "Canal(is) · Fila(s)", "Conversa(s)
ativa(s)") e os travessões das frases (Setor, Fila, o aviso de Canal desconectado do popup das Listas). O painel do Contato
na Caixa (`coluna-do-contato.tsx`: o nome, o cargo, a Empresa, os Identificadores e o Proprietário) corta com o texto
inteiro no `title` (`TextoTruncado`), não mais com o `truncate` mudo.

**Decisões para o dono vetar:** o Cancelar dos formulários de Empresa e Contato também pergunta antes de descartar; a linha nova
de Endereço e de Campo adicional sai por "Cancelar" (a salva continua "Remover"); o fuso guarda o identificador IANA e o idioma
o código BCP 47; o Funil lembrado é por navegador (`localStorage`), não por conta; a célula sem valor fica vazia à vista; o
Desconectar do Canal, agora no ⋯, continua sem confirmação (só o Arquivar confirma).

**Pendências:** o ⋯ das Integrações de Personalizar ainda repete o "Conectar" (o teste `features/ia/wp6a-editores.test.tsx`,
fora deste pacote, abre o Conectar pelo ⋯; tirá-lo é editar esse teste); as frases de validação do domínio do CRM que viram
motivo de botão (`validarMovimento`, `validarReabertura`, "(RN-FUN-15)") ainda trazem o código quando não passam pelos pontos
acima, e o certo é tirá-las no domínio; a ficha do Contato sem Conversas, Tarefas e Reuniões segue a D-04 (decisão do dono,
U-112); Plugins, Ferramenta e o módulo Ferramentas do trilho (U-141) esperam o dono; a busca da Caixa por telefone e e-mail, as
ações em lote nas Conversas (U-101), o histórico de Etapas e as Notas do Negócio do modelo novo (U-115), o formulário por
parâmetro da Ação e o bloqueio de publicar (U-233) dependem do backend. Nenhuma tela foi aberta num navegador: o Esc em camadas
no Chrome (o "limpar" nativo do campo de busca), a coluna larga da ficha do Canal a 1366 e 1920 px, a reserva do robô e o
`onNavigate` dos cartões só foram provados no jsdom (o último com um dublê do `Link`).

**Revisão da segunda passada (G3).** Os achados confirmados da revisão entraram nos lugares acima: o eco da busca da Caixa e a
gravação a partir do último endereço pedido (U-102), "Limpar busca" e "Limpar filtros" juntos, o caminho do gesto nos três
ganchos irmãos (N-crm-01), o rótulo do vazio dos campos opcionais da Automação, a `ReservaFixaDoRobo` (U-161, U-118), o foco
do "Limpar busca" na aba vazia, a falha que não vira "carregando" nas Filas, a Etapa que só aparece com o nome nos Negócios
do registro ("carregando a Etapa", "Etapa indisponível", "Etapa não encontrada"; nunca "Etapa: Etapa"), a frase da
Conexão e o número num formato só na ficha do Canal (U-092, U-128), o nome do "Cancelar" das linhas novas, a falha das
Atividades do Negócio (U-115), os idiomas ISO 639-1 (U-111), o foco depois do clique no véu (U-088) e as setas das Ações
(U-185). Os testes que faltavam também: o `marcarSeMuda` dos cartões de Conversa e de Fila, do "Abrir ficha" e do link da
Empresa no painel, e a pergunta de descarte no Editar Contato e na Nova Empresa (Esc, X, "Descartar alterações" e a volta do
foco). **Decisões para o dono vetar:** a Libras (`bzs`) entre os idiomas comuns; o Aprovador vazio do Invocar Agente diz "Não
definido" (o motor ainda não lê esse campo, e a tela não afirma o efeito); o Canal chamado pelo próprio número esconde a linha
da conta. **Pendências:** a `ReservaFixaDoRobo` mora em `features/crm/` e o editor de Automação a importa de lá (a casca,
onde ela caberia, é de outro pacote); a faixa estreita em que as duas reservas se somam só some com o robô reservando o
espaço também na tela que não rola; a busca da Caixa e a reserva fixa só foram provadas no jsdom (o roteador que confirma
depois é um dublê; o `ResizeObserver` e o `getComputedStyle` também).

<!-- Fechamento · Frente B (U-124, U-272 e as frases da lixeira). Bloco acrescentado no fim; acima, só a troca de "Tela cheia" por "Ampliar" no bloco do WP4. -->

## Fechamento · Frente B: o papel dos diálogos, o selo que concorda e as frases da lixeira

**O `ConfirmDialog` tem modo (U-124).** `modo` (o tipo `ModoDoDialogo`, no barril): "confirmacao", o padrão, continua
`alertdialog`, o papel de quem interrompe para pedir uma decisão; "formulario" (criar, editar, mover, conectar, filtrar,
escolher) e "informativo" (um guia, um texto para ler) são `dialog`. Foco inicial, Esc, Tab preso, véu e rodapé não mudam,
só o papel (`design/modo-do-dialogo.test.tsx`, MD1 a MD6). Toda confirmação destrutiva ou irreversível segue alerta, com
campo ou sem (o motivo de uma recusa, o nome digitado para confirmar, o sucessor de um Membro, o Status que recebe as
Tarefas), e também as perguntas que pedem a resposta com um campo de apoio: "Usar fluxo manual?", "Pedir ajuste no
Resumo?", "Publicar vN?" do Flow, "Habilitar sprints nesta Pasta?" e "Importar N linhas para o Plano de contas". **A
sentinela** (MD7) varre os `.tsx` e cobra que todo `ConfirmDialog` com campo no corpo (Field, TextInput, TextArea,
Select, MultiSelect, SeletorDe…, CampoDe…) declare o modo, dos dois lados: o formulário novo que esquecer a prop não se
anuncia como alerta, e a confirmação com campo deixa a escolha escrita (`modo="confirmacao"`, 18 hoje). Um componente
próprio que embrulha os campos escapa dela: é sentinela, não prova.

Viraram `dialog` (77; 73 formulários e 4 informativos):

- CRM: Nova Empresa, Editar Empresa, Restaurar Empresa (pede o Contato admin, então é formulário; o "Carregando a
  Empresa…" da Lixeira de Empresas também, para o papel não trocar no meio), Novo Contato, Editar Contato, Vincular a uma
  Empresa, Editar cargo… (nas duas fichas), Trocar o admin, Transferir (o Identificador), Novo Negócio, Editar Negócio,
  Trocar o cliente, Mudar de Funil, Novo Funil, Migrar Negócios, Mover Conversa para outro Contato, Nova Tarefa avulsa,
  os Filtros da Caixa, Adicionar Canal (o popup das Listas), Conectar a caixa de e-mail, Conectar o WhatsApp oficial (o
  token) e Conectar o WhatsApp (o QR code, informativo).
- Estrutura: Criar (Espaço, Pasta, Subpasta, Lista), Mover (a Tarefa e o contêiner), Nova Tarefa (conversacional),
  Salvar esta Lista ou esta Tarefa como modelo, Nova Tarefa a partir de um modelo, Salvar Visualização, Requisitos do
  Status, "Quem pode mover para…", Novo e Editar Formulário, o link público da Tarefa, Criar Negócio a partir desta
  Tarefa, Trocar o Canal da Tarefa, Nova série de parcelas (U-214) e Registrar o lançamento no Omie.
- Configurações: Nova e Editar Tag, Renomear Template, Nova e Editar Equipe, Novo e Editar Papel e a escolha do Recurso
  do "Ato de governança sobre Recurso privado" da Auditoria (o ato em si, `governance-access-dialog.tsx`, segue alerta).
- Ferramentas: Novo Grupo, Nova Comunidade, Novo Flow, Vincular Grupo, Importar Grupos do Canal, Novo e Editar Link de
  Captação, Adicionar participante, Simular um Pedido de Entrada, Enviar (o Flow), Ponto de troca de dados, Nova Tela,
  Dados da Tela e Adicionar Componente.
- IA: Nova Automação, Nova Habilidade, Copiar da plataforma, Conceder uma Habilidade, Fixar a Versão (no Agente e na
  Habilidade), Ensaiar, Permitir uma Ferramenta, Transferir propriedade (o Agente), Ancorar a Sessão, Nova pasta e
  Renomear pasta (o Chat), Nova Coleção, Adicionar Documento, Dar acesso a uma Coleção, Mover para outra Coleção, Nova
  Fonte, Nova Versão, Restaurar uma Versão e o Texto da Versão (informativo).
- Financeiro: o Guia, "Como funciona o Financeiro" e os passos (informativos).

Os testes que achavam esses diálogos por `alertdialog` passaram a achar `dialog` pelo nome; as asserções de ausência que
ficariam vazias (`queryByRole("alertdialog")` depois de fechar um formulário, ou com o item desligado) também mudaram, e
onde a pergunta de descarte e o formulário fecham juntos o teste confere os dois. O contrato do Guia e da série ganhou
teste próprio (`guia-do-financeiro-dialogo.test.tsx`, `serie-dialog.test.tsx`).

**A jornada e o vídeo.** `scripts/jornada-financeiro.mjs` fecha o Guia pelo `dialog`; as confirmações que ela usa (mudar o
Status, a ação do rodapé, conferir o Resumo) seguem `alertdialog`. `ferramentas/video-do-financeiro/gravar.mjs` (fora
deste pacote, não mexido) procura a Nova série de parcelas (linha 357) e o editor do Formulário (linha 373) por
`alertdialog`: regravar o vídeo pede `getByRole("dialog", { name: "Nova série de parcelas" })` e
`getByRole("dialog", { name: /^Editar “/ })`. As duas outras buscas dele (a conferência e a mudança de Status) continuam.

**Editar Empresa e o Proprietário (U-124).** O "Salvar alterações" nasce desligado com "Nada para salvar." e liga com a
primeira mudança, como o Editar cargo… e o Editar Negócio. A régua é `paraGravar` (o que o PATCH leva, aparado, com a
matriz pelo id): um espaço no fim não é mudança, e fechar só pergunta antes de descartar quando há o que perder (a mesma
conta, `useDescarteConfirmado`). No seletor de Proprietário (`opcaoDoMembro`), o Membro aparece pelo nome com o e-mail no
detalhe (a busca acha pelos dois); quem não tem nome continua pelo e-mail, que é o nome que o convite gravou, sem
repeti-lo embaixo. O e-mail vem de `useMembrosAtivos().email` (o `invitedIdentity`, aditivo em `dados/crm/sessao.ts`): o
Membro que aceitou o convite o perde (B27), então hoje só o Membro de serviço e o que entrou sem aceite mostram o detalhe.
O Editar Contato, o diálogo irmão na ficha ao lado, segue a mesma régua (revisão; antes o Salvar sem mudança mandava um
PATCH inútil com "Alterações salvas."): `edicaoDeContatoMudou` (em `formulario-de-contato.tsx`, ao lado de
`montarEdicaoDeContato`) compara os campos que o PATCH leva, aparados, a data pelo dia civil e o Proprietário, e é a
mesma conta do "Nada para salvar." e do `useDescarteConfirmado`. A data que não vale como data conta como mudança: o
Salvar liga e o campo diz o erro. Os Identificadores não entram (têm seção própria).

**O foco inicial de um diálogo não cai num gatilho de Dica (o risco do G5).** O `useModal` pula o gatilho de uma Dica
(o invólucro da `Dica` ganhou `data-dica`) como já pulava o `data-sem-foco-inicial`: o campo continua na frente, e sem
campo o foco vai ao próximo focável (o Cancelar do `ConfirmDialog`) ou à raiz (o `SidePanel`). Como se procurou: a
suíte inteira rodou com um aviso no `useModal` sempre que o foco inicial caísse num gatilho de Dica (só apareceu o caso
sintético do D1d), e uma varredura dos `ConfirmDialog` e `SidePanel` com BotaoDeIcone, Dica ou AcoesDoCabecalho no corpo
achou dois, os dois fora do risco (o popup da conta abre na raiz; o editor de Formulário tem campo); os popups (menus,
listas dos seletores) não focam gatilho com Dica. Nenhum diálogo de hoje caía nisso, e a regra vale para todos de uma vez,
em vez de cada diálogo novo lembrar de marcar o botão. `dica.test.tsx`: D22 (o `ConfirmDialog` com um BotaoDeIcone no
corpo foca o Cancelar, nenhum balão depois da espera e o primeiro Esc fecha), D22b (o `SidePanel` vai à raiz) e D22c (o
campo na frente; o foco que chega ao botão abre a Dica). O D1d, que dependia do foco antigo, leva o foco ao botão à mão.

**O selo concorda (U-272).** `StateSeal` exige `genero` (`GeneroDoSelo`, "masculino" ou "feminino", no barril): o tipo não
deixa um chamador novo esquecer, e `design/selo-de-estado.test.tsx` (SE4, com `@ts-expect-error`) quebra o typecheck se a
prop virar opcional. Os 57 chamadores dizem o gênero do substantivo que a tela usa: feminino para Lista, Pasta, Subpasta,
sprint, Tarefa, Conta, Reunião, Conversa, Empresa, Fila, Tag, Sessão de Chat, Comunidade, Automação, Coleção e
Habilidade; masculino para Espaço, Espaço de Trabalho, Membro, Campo, Template, item de Catálogo, Canal, Contato, Negócio,
Funil, Flow, Grupo, Agente, Documento e Painel. Equipe, Etapa, Link, Formulário e Papel não têm selo hoje. Onde a família
varia: a Busca leva o gênero em cada grupo, o cliente do Negócio pelo tipo (Empresa ou Contato) e as Configurações do
contêiner pelo `kind`. `rotuloDoSelo` dá a mesma palavra fora do selo: a linha da árvore trocou `archived?: boolean` por
`arquivado?: GeneroDoSelo` ("arquivada" na Pasta e na Lista, "arquivado" no Espaço). A sprint fechada segue "fechada"
(U-252), e o teste dela passou a recusar "arquivado" e "arquivada" (com o selo no feminino, recusar só "arquivado" passaria
sempre). Mexidas mínimas em arquivos de outras frentes, só a prop: a página da Lista, `contas-view.tsx` e as fichas do CRM.

Fora do selo, a mesma concordância (revisão). A coluna Estado das Tags diz "ativa" (era "ativo", ao lado do selo
"arquivada" da linha de baixo). A Coleção e a Fonte liam o `LIFECYCLE_LABEL` da casca, que só tem a forma masculina, e
passaram a `estadoDaColecao` (a palavra do selo, `rotuloDoSelo` no feminino) e `SOURCE_STATE_LABEL` ("ativa", "pausada",
"com erro"), em `features/ia/conhecimento/rotulos.ts`: "Coleção arquivada: não consultável" no Conhecimento acessível do
Agente, o detalhe da Coleção no "Dar acesso" (o lado fixo e as opções), "A Fonte “X” está pausada" no aviso do Documento e
a pílula da Fonte (`estado-da-colecao-e-da-fonte.test.tsx`). Os outros usos do `LIFECYCLE_LABEL` são de famílias
masculinas (Agente, Documento, Membro). Os três chamadores em que o gênero depende de uma condição ganharam teste: as
Configurações do contêiner (Lista e Pasta "arquivada", Espaço "arquivado", em `container-settings.test.tsx`), a Busca
(Empresa "arquivada" e Negócio "arquivado", em `busca-e-lixeira-do-crm.test.tsx`) e o cliente do Negócio (Empresa
"arquivada", Contato "arquivado", em `ficha-de-negocio.test.tsx`). Inverter qualquer um dos três derruba o teste dele.

**As frases da lixeira seguem o domínio** (o que o G5 deixou ao dono). Só `purgeExpiredTasks` elimina, e só Tarefas; o
contêiner entra na lixeira com o que tem dentro e fica até alguém restaurar. A confirmação de "Enviar à lixeira" de
Espaço, Pasta e Lista (`fraseDaLixeiraDoConteiner`, sobre `fraseDoPrazoDoConteiner`): "Vai junto: 3 Listas e 47 Tarefas.
Fica na lixeira até alguém restaurar; as Tarefas que vão junto são eliminadas depois de 30 dias. O que ainda estiver na
lixeira volta junto ao restaurar." (com uma Tarefa, "a Tarefa que vai junto é eliminada"; sem Tarefa, só "Fica na lixeira
até alguém restaurar."; com nada dentro, sem o "Vai junto" e sem a volta). A volta dizia "Tudo volta junto ao restaurar",
que deixou de ser verdade com o contêiner sem prazo (revisão): restaurar depois de as Tarefas saírem de vez é um caso real,
e `restoreContainer` só traz o que ainda tem a marca do envio. O painel "Ciclo de vida": "guarda até alguém restaurar; só
as Tarefas têm prazo: são eliminadas depois de N dias na lixeira. Restaurar devolve o que ainda estiver lá como estava…",
e as duas telas agora dizem o mesmo. O não encontrado (`fraseDeNaoEncontrado`): a
Tarefa "pode ter sido eliminada de vez, ou você não tem acesso"; Espaço, Pasta, Subpasta e Lista, que nunca são
eliminados, "O endereço pode estar errado, ou você não tem acesso." O mesmo molde vale (revisão) para as famílias que o
domínio nunca tira do estado fora da Estrutura: Automação, Habilidade, Coleção, Documento, Agente, Flow (popup e
construtor), Grupo, Comunidade, Painel e Sessão de Chat dizem "O endereço pode estar errado, ou você não tem permissão
para vê-la" ("vê-lo" no masculino), e `src/nao-encontrado-sem-eliminacao.test.tsx` monta as 11 telas com um id que não
existe. Ficaram como estavam a Reunião (é uma Tarefa, que o domínio elimina) e a Conversa ("pode ter sido eliminada"): a
do CRM depende da api, e a de Grupo só chega a esse vazio numa corrida. A Automação (`fraseDaLixeiraDaAutomacao`): "Fica na
lixeira até alguém restaurar, e volta pausada" (o rascunho volta em rascunho e a arquivada, arquivada, como
`restoreAutomation`). Testes em `features/estrutura/frases-da-lixeira.test.tsx`, no fim de `editor-de-automacao.test.tsx` e
no não encontrado de `pagina-do-espaco.test.tsx`.

**"Ampliar".** O teste (h) crm-44 de `features/crm/ficha-de-empresa.test.tsx` procura "Ampliar" e "Restaurar o tamanho" no
popup da Empresa e, no fim, abre um `SidePanel` com a barra do sistema e acha os dois: se o botão sumir ou mudar de nome,
o teste cai em vez de passar sempre (conferido trocando o nome). Os comentários de `conta-drawer.tsx`, `tarefa-completa.tsx`
e do `SidePanel`, e o bloco do WP4 deste arquivo, dizem "Ampliar". As duas pendências do G5 sobre o crm-44 e o "Tela cheia"
estão fechadas.

**Decisões para o dono vetar:** a régua do papel (pergunta e destrutiva são alerta; formulário e guia são `dialog`), com as
perguntas de campo de apoio no alerta e o Restaurar Empresa (que pede o admin) como formulário; o painel do QR code e o
Texto da Versão como informativos; a regra geral da Dica no `useModal`, no lugar de marcar diálogo por diálogo; o espaço no
fim não contar como mudança no Editar Empresa; "O endereço pode estar errado" no não encontrado dos contêineres; o e-mail do
Proprietário só quando o estado o conhece; Membro, Template e item de Catálogo no masculino. Da revisão: "O que ainda
estiver na lixeira volta junto ao restaurar", no fim da confirmação do contêiner (a alternativa era só trocar a frase de
lugar); a data inválida contar como mudança no Editar Contato; "O endereço pode estar errado" também nas telas da IA, das
Ferramentas, do Painel e do Chat (com "permissão para vê-la", a frase que elas já usavam, e não o "acesso" da Estrutura).

**Fora de `apps/web`, ou do backend:** as duas linhas do vídeo do Financeiro (acima); o e-mail de todo Membro no seletor
pede o e-mail na projeção do Membro (o estado só guarda o do convite); um prazo de lixeira para Espaço, Pasta, Lista e
Automação seria o expurgo delas no domínio, e aí as frases voltam a contar dias. Saber se a api apaga uma Conversa do CRM
decide a frase do não encontrado dela, que segue falando em eliminação. Nada disto foi aberto num navegador nem
num leitor de tela real: o papel novo foi provado no jsdom (os papéis e os nomes que o Testing Library calcula).

<!-- Fechamento · Frente A (U-226 e o resto do U-005: a gravação que fica sem resposta e a faixa de sincronia). Bloco acrescentado no fim; nada acima mudou. -->

## Fechamento · Frente A: a gravação sem resposta (U-226) e a faixa de sincronia (resto do U-005)

**O achado.** Criando Tarefas em sequência com o servidor lento, a Tarefa 06 e depois a 07 sumiam da Lista e a tela dizia só
"Sem conexão com o servidor. / O servidor demorou demais para responder.", sem dizer qual; um minuto depois as duas voltavam
(estavam gravadas) e o aviso seguia dizendo "Sem conexão". Quem acreditava no erro digitava de novo e criava duplicadas. A causa:
a gravação que ficava sem resposta era tratada como recusa (D-14 tirava a Tarefa), nada conferia quando ela reaparecia pela
revisão, e o aviso de erro da página não expira.

**Os três desfechos de uma gravação (`dados/transporte.ts`).** `RespostaDeGravacao` ganhou a variante `incerta` (a `falha` perdeu
a marca `incerta?`), e `desfechoDaGravacao` diz qual é: **confirmada** (`diferenca`/`estado` com `ok`), **recusada** (o domínio em
`diferenca` com `ok: false`; `conflito`; `falha`: sem token, 401, 400, 403, 404, 500, nenhuma chamada, argumento que não
serializa; nada foi gravado lá, e D-14 vale como sempre) e **incerta** (o pedido SAIU e a resposta não veio: o prazo estourou, a
rede caiu com o pedido a caminho, 502/503/504 do caminho, o corpo do 200 que não chegou inteiro). A rede que cai deixou de ser
"Sem conexão com o servidor." e virou incerta ("A conexão com o servidor caiu antes da resposta."): o `fetch` não diz se o pedido
chegou à api, e na auditoria o proxy abortou em 30 s com as Tarefas nascendo mesmo assim. O 500 continua recusa (a api desfaz a
transação na exceção). Depois de uma incerta, a chamada seguinte do mesmo gesto não sai, como depois de uma recusa. Revisão do
fechamento: o navegador que já se sabe sem rede (`navigator.onLine === false`, perguntado ANTES do token e do `fetch`, nunca no
`catch`, onde o Wi-Fi pode ter caído depois do envio) não manda nada, e isso é recusa: "Sem conexão com a internet: nada foi
enviado." (`FRASE_SEM_INTERNET`), sem selo nem janela.

**Por que o id não basta para reconciliar.** A Tarefa nasce com id do SERVIDOR: `createTask` chama `nextId`, cujo contador a
Unidade de Trabalho sincroniza com o estado inteiro (`syncIdSequence`); a cópia do navegador calcula o mesmo id só se ninguém
gravou no meio (o piso `sequenciaDoServidor`, PRIV-03). A api não aceita id do navegador (o esquema de `createTask` é `strict`,
sem id) nem recusa uma criação repetida: reenviar cria outra Tarefa. Então a conferência acha a Tarefa pelo id previsto SE o
conteúdo bate, e senão pelo conteúdo: a mesma Lista, o mesmo título, o Tipo pedido, Tarefa raiz e criada pelo Membro da sessão,
que não existia quando a resposta se perdeu (`antes`) e que nenhuma outra gravação desta aba confirmou (`reclamados`). E nada sai
de novo sem antes provar que ela não existe.

**O store (`dados/store.ts`).** Uma gravação incerta que é um `createTask` sozinho, de Tarefa raiz e otimista
(`entradaDaCriacao`), NÃO volta ao `confirmado`: sai da fila para as `incertas` (fora de `pendentes` depois da releitura logo
depois da falha, então a pergunta da revisão segue), continua em `data` (refeita antes da fila, com o id da cópia; D-15 segue
guardando esse id) e a promessa de `runConfirmado` espera a conferência. Logo em seguida, uma releitura em silêncio. Toda leitura boa confere
(`conferirNaoConfirmadas`, com a hora em que a leitura SAIU): `GET /estado`, e a pergunta da revisão que acha o servidor na MESMA
revisão desta tela (o `confirmado` é o servidor daquele instante). Achou: a Tarefa vira confirmada sem sair de novo, uma vez só na
tela, e `runConfirmado` resolve com ela (o aviso "… “X” entrou na Lista." da página). Não achou: "semResposta" enquanto nenhuma
leitura deu certo desde a falha; "conferindo" se o servidor respondeu sem ela dentro da janela; "naoGravada" quando uma leitura que
saiu depois da janela (`JANELA_DA_GRAVACAO_INCERTA_MS`, 90 s, o dobro do prazo do cliente, contados de quando a tela soube da
falha) veio sem ela. Só a "naoGravada" aceita `tentarNaoConfirmadaDeNovo`: relê pela fila e, se ainda ausente, a MESMA entrada sai
de novo, refeita sobre a tela de agora, com a promessa original; se a releitura não vem, nada sai. `descartarNaoConfirmada` tira da
tela e resolve com `CRIACAO_DESCARTADA` (se o servidor a tinha gravado, ela volta pela releitura, uma vez só). A gravação da fila
que cita o id da incerta não sai. A conferência que acontece no meio do envio de outra gravação (D-06, conflito) espera ele
terminar (`emEnvio`, `conferenciaAdiada`) e corre dentro de `terminar`, depois de a gravação sair da fila e antes da reconstrução:
no meio, a gravação em voo seria refeita por cima de um `confirmado` que já a tinha, e depois, a incerta que a releitura achou
apareceria duas vezes (o caso da auditoria, a 06 sem resposta e a 07 confirmada por D-06).
Fechar a aba com uma não confirmada pede confirmação, como com `pendentes`. Leitura: `useNaoConfirmadas`,
`useAcoesDasNaoConfirmadas` e `useNaoConfirmadasPorId` (o mapa id na tela → a criação, com situação e causa; era
`useSituacoesNaoConfirmadas`, só com a situação). As outras gravações incertas releem em silêncio e saem com `lastResult.doServidor`
"incerta" (`OrigemDaRecusa` ganhou o valor): o que o servidor tem aparece na releitura, e a tela não diz que a mudança "foi desfeita".

**Revisão do fechamento, no store.** (1) A tela é refeita depois da releitura logo depois da falha (o ramo `FICOU_INCERTA` de
`processarFila`, como o "rehidratar" já fazia): sem achar a Tarefa, a conferência só mudava a situação, o `data` ficava calculado
sobre o `confirmado` velho (o que outras pessoas, a ponte e as automações gravaram não aparecia) e, se o servidor tinha dado o id
previsto a OUTRO registro, a linha incerta perdia o selo e os gestos nela gravavam no registro de outra pessoa. Refeita, ela ganha o
id seguinte ao do servidor e continua não confirmada. (2) Durante essa releitura a criação fica `relendo`: conta em `pendentes` (o
aviso ao fechar a aba segue valendo e a pergunta da revisão espera), não entra no retrato e a linha segue "Salvando…"; a que a
releitura acha vira confirmada sem que a tela anuncie um erro que já não valia (antes o "semResposta" saía antes da releitura e
piscava). (3) A tentativa à mão cuja releitura não veio guarda a hora em `tentativaSemRespostaEm` (na `Incerta` e na
`CriacaoNaoConfirmada`): `tentarSincronizar` que falha anota as "semResposta" ("Conferir agora" do aviso e "Tentar de novo" da
faixa), e `tentarNaoConfirmadaDeNovo` que fica sem releitura anota a dela, que não saiu; a hora some quando a situação muda. A
gravação da fila que cita o id da incerta sai com "…ainda não se sabe se o servidor gravou a criação." (a frase não flexiona).

**A página da Lista.** `AvisosDeCriacaoNaoConfirmada` (`features/estrutura/avisos-de-criacao-incerta.tsx`, dentro dos
`AvisosFlutuantes`) diz as criações não confirmadas DESTA Lista pelo título, em frases curtas que não flexionam pelo título (o molde
do "entrou na Lista": o Tipo pode ser masculino, "Marco"). As "semResposta" viram UM aviso, de erro ("Não deu para confirmar se
“Tarefa 06” e “Tarefa 07” entraram na Lista. Podem ter entrado: não crie de novo."; com uma só, "…se “Tarefa 06” entrou na Lista.
Pode ter entrado…"), com UM "Conferir agora", a mesma releitura do "Tentar de novo" da faixa (`useSincronia`); as "conferindo",
outro, neutro ("Conferindo se “X” entrou na Lista. Não crie de novo enquanto isso."), sem ação. Cada aviso cita até três títulos e
conta o resto no substantivo da Lista ("“A”, “B”, “C” e mais 1 conta"). A "naoGravada" tem um aviso por criação, de erro ("“X” não
entrou na Lista: o servidor não tem esse registro."), com "Tentar de novo" (girando, e o aviso neutro, enquanto relê antes de
mandar) e "Descartar". A tentativa à mão que ficou sem resposta diz a hora dela, no fuso do Espaço como a faixa: "Não deu para
confirmar se “X” entrou na Lista. A conferência das HH:MM também ficou sem resposta: não crie de novo." e "“X” não entrou na Lista.
A tentativa das HH:MM não saiu: o servidor não respondeu à conferência." (antes, a frase de antes voltava igual e era anunciada de
novo, como se o servidor tivesse respondido). Os botões ficam numa linha embaixo da frase, e a causa da falha ("O servidor demorou
demais para responder.") saiu dos avisos e foi para o `title` do selo da linha. Medido no Chrome headless em 1366×768 (a marcação
real do componente, tirada do jsdom com o store de verdade, e o CSS do app compilado pelo Tailwind do worktree): duas criações sem
resposta ocupavam 300 px de pilha e três, 454 px; agora duas, três ou quatro ocupam um aviso de 126 px, e a "naoGravada" com a hora
da tentativa caiu de 166 px para 126 px. Os nomes acessíveis levam os títulos ("Conferir agora se “X” e “Y” entraram na Lista",
"Tentar de novo a criação de “X”", "Descartar “X”"). Cada frase nova remonta o aviso (a chave leva a situação, as criações, o
"reenviando" e a hora da tentativa: o leitor de tela anuncia a frase nova, e só ela), e o foco que estava nele vai ao primeiro botão
do aviso novo (o do grupo tem id estável, `grupo-<situação>`) ou ao campo de criar (`#nova-tarefa`). No máximo três avisos à vista;
a linha do resto usa o substantivo da página ("Mais 1 conta desta Lista sem confirmação: o aviso aparece quando os de cima se
resolverem.") e não diz mais que todas esperam o servidor (a escondida pode estar "não gravada", esperando a pessoa). O aviso de
erro da criação some quando a sincronia volta: a primeira leitura boa já confere. A linha da Visualização Lista
(`titulo-ainda-nao-gravado.tsx`, em `tabela-de-tarefas.tsx`) diz "Não confirmada" ou "Não gravada" (selo à vista e lido pelo leitor
de tela) no lugar do "Salvando…", com o motivo próprio nos controles desligados. `aoConfirmarCriacao` não mostra erro para
`CRIACAO_DESCARTADA`. O popup da conta nova do Financeiro só abre sozinho como resposta ao clique: a confirmação só o PEDE
(`contaParaAbrir`), e quem decide é um efeito da página, que só corre com ela montada e lê o endereço de AGORA (o do clique desfaria
a Visualização e o filtro escolhidos depois); ele abre com a confirmação dentro de `PRAZO_DO_PEDIDO_MS` desde o clique e nenhum popup
aberto. (Uma ref lida na confirmação seria o caminho curto, mas o `criarNoGrupo` desce como prop e o lint do React Compiler barra
ler ref numa função que pode rodar no desenho.) A confirmação que chega pela conferência, minutos depois, fica no aviso "… entrou na
Lista." com o "Abrir": antes ela arrastava de volta para a Lista quem já tinha saído e trocava o popup de outra conta aberta. A
alteração incerta fora da criação diz "Não deu para confirmar a última alteração: o servidor demorou demais para responder. Confira
se ela entrou antes de refazer." (a frase do transporte entra com a inicial baixa, por `comoContinuacao`,
`features/estrutura/como-continuacao.ts`, a mesma regra do relatório do lote) e sai quando a sincronia volta (a hora da última
leitura boa, que só anda quando uma queda acaba, passa a dela), levando o aviso verde junto. O relatório do lote
(`relatorio-de-lote.tsx`) com a última alteração incerta diz "Não deu para confirmar a última alteração do lote: … Confira o estado
das Tarefas antes de repetir.", e não mais "O servidor recusou depois".

**A faixa de sincronia (resto do U-005, pendência do G4).** O 403 da leitura de fundo (o Membro suspenso, removido ou fora do
Espaço) é `semAcesso` (`LeituraDaRevisao` e a falha de `hidratar` ganharam o caso, com a frase da api), e o token que não chega a
tempo é `sessaoLenta`: nenhum dos dois conta em `falhasDeLeitura`, cada leitura deixa ligado só o motivo dela, e
`tentarSincronizar` dá `false` com eles. A faixa (`FaixaDeSincronia`, `app-shell.tsx`) diz, na hora e sem o limiar: "Seu acesso
foi suspenso. A tela parou de se atualizar e nada novo é gravado: fale com quem administra o Espaço de Trabalho." (a frase da api,
com ponto final se ela vier sem; sem "Tentar de novo" nem "tentando de novo", porque tentar não devolve o acesso; a leitura boa
tira a faixa se o Membro for reativado) e "A sessão demorou demais para responder, tentando de novo · atualizado às HH:MM" com
"Tentar de novo" (a pergunta seguinte pede o token outra vez; a hora é a da última leitura boa de verdade). A sessão que acabou
continua vindo antes de tudo. `useSincronia()` devolve `semAcesso` e `sessaoLenta` (aditivo).

**Testes.** `dados/transporte.test.ts` (os três desfechos, o 403 e o token atrasado em `lerRevisao` e `hidratar`, e o caso do
`lerRevisao` que o G4 tinha posto em `features/shell/casca-wp2.test.ts`, movido para cá), `dados/store.test.ts` (a incerta
confirmada pela releitura sem duplicar, com o mesmo id e com outro; ausente vira "naoGravada" só depois da janela; "Tentar de novo"
relê antes e manda a mesma entrada, ou confirma sem mandar; "Descartar"; a pergunta da revisão na mesma revisão; dois títulos
iguais; a fila que cita o id; a conferência que espera o envio de outra gravação; o caso da auditoria, sem a 06 duas vezes em
nenhum estado publicado; recusa e falha seguem D-14; o 403 e o token
atrasado não contam como queda), `features/estrutura/pagina-da-lista-criacao-incerta.test.tsx` (o aviso com o título, as ações, a
linha, o foco, o `beforeunload` e a alteração incerta fora da criação) e `features/shell/faixa-de-sincronia.test.tsx` (a faixa do
403 e a do token atrasado). Mudou de propósito: os casos do transporte que diziam que a rede caída "NÃO é incerta" e o WR-03 do
store, que montava a `falha` com a marca `incerta`. Checagem de mutação feita nas nove correções principais: cada uma, desfeita,
derruba os testes dela, e o diff voltou idêntico depois.

Na revisão do fechamento, a mais: `dados/transporte.test.ts` (o navegador sem rede não manda nada e é recusa; com a rede de volta, o
pedido sai), `dados/store.test.ts` (a releitura sem a Tarefa e com OUTRO registro no id previsto: o `data` traz o registro do
servidor e a linha incerta continua em `idsNaoConfirmados`, com outro id; a releitura logo depois da falha não publica a criação e a
conta em `pendentes`, e a que a acha confirma sem nenhum estado publicado com ela não confirmada; a hora da tentativa sem resposta,
na conferência e no "Tentar de novo", e a situação que muda apagando-a), `features/estrutura/pagina-da-lista-criacao-incerta.test.tsx`
(as frases novas; o selo com a causa; o caso da auditoria num aviso só, com um "Conferir agora"; três títulos e "e mais 1 conta"; a
linha do resto em contas; "Tentar de novo" e "Conferir agora" sem resposta dizendo a hora, e o aviso remontado; no Financeiro, a
conta confirmada na hora abre o popup, e não abre com outro popup aberto, depois de sair da Lista nem fora do prazo),
`features/estrutura/bulk-status-bar.test.tsx` (o relatório do lote com a origem "incerta") e
`features/estrutura/como-continuacao.test.ts`. Mudou de propósito: as frases dos testes da página e a espera do retrato no caso da
fila que cita o id (ele só aparece depois da releitura). Checagem de mutação nas correções: o ramo `FICOU_INCERTA` só publicando
(cai o caso do outro registro no id previsto), o `relendo` desligado, a hora não anotada, o `openTask` de volta na confirmação (caem
os três casos do popup), a guarda do prazo, a do popup aberto, a origem "incerta" no lote, a hora fora da frase e fora da chave, o
aviso sem juntar e o `comoContinuacao` fora da alteração: cada uma derruba o teste dela, e os arquivos voltaram idênticos
(conferido por hash).

**Decisões para o dono vetar:** a rede que cai num POST (o `fetch` que rejeita depois de o pedido sair) é incerta, nunca "não
gravou". O custo real, quando o pedido nem tinha saído (a api reiniciando recusa a conexão, e o navegador não sabe que está sem
rede): na criação de Tarefa, o selo "Não confirmada", o aviso de que ela pode ter entrado, a janela de 90 s e o "Tentar de novo" à
mão para CADA Tarefa criada com a api fora do ar; nas outras alterações, "Não deu para confirmar…" no lugar de dizer que nada foi
enviado. Só o navegador que já se sabe sem rede (`navigator.onLine === false`) evita isso, porque aí nada sai; 502/503/504 são
incertas e o 500 é recusa; a janela de 90 s, contada de quando a tela soube da falha, antes de uma releitura sem a Tarefa provar que
ela não existe (até lá o aviso diz "Conferindo"); só o `createTask` de Tarefa raiz é conferido (Subtarefa, Lista, Pasta, Espaço,
Comentário e o resto releem e saem com "não deu para confirmar": cada um pediria a sua chave de conferência e um lugar na tela para
"Tentar de novo"); a conferência pelo conteúdo pode tomar por ela uma Tarefa de mesmo título, Lista e autor criada pela mesma pessoa
noutra aba no mesmo minuto; "Descartar" só existe na "naoGravada" (antes disso não há o que descartar com certeza); "Conferir agora"
é a mesma releitura da faixa; a faixa do 403 não tem botão (só diz a quem recorrer) e a do token atrasado aparece na hora, sem o
limiar de três; no máximo três avisos de criação à vista. Da revisão do fechamento: as criações "semResposta" de uma Lista num aviso
só, e as "conferindo" noutro, com até três títulos (a "naoGravada" continua uma por criação); os botões desses avisos embaixo da
frase (os outros avisos da tela seguem com a ação ao lado); a causa da falha só no `title` do selo da linha; o aviso neutro enquanto
o "Tentar de novo" relê; a falha do "Tentar de novo" da FAIXA também anota a hora nos avisos "semResposta" (é a mesma releitura); a
criação na releitura logo depois da falha conta em `pendentes` (a pergunta da revisão espera por ela) e segue "Salvando…" até essa
releitura voltar (o custo: com o servidor lento também para o `GET /estado`, até `PRAZO_DO_PEDIDO_MS` a mais de "Salvando…" antes do
aviso, em vez de um aviso de erro que piscava e sumia quando a releitura achava a Tarefa); o popup da conta nova só abre
sozinho com a confirmação dentro de `PRAZO_DO_PEDIDO_MS` desde o clique e sem outro popup aberto (a criação incerta confirmada logo,
por uma rede que caiu num instante, ainda abre).

**Pendências:** o "Tentar de novo" seguro de verdade é do backend (a api aceitar um id ou uma chave de idempotência do navegador e
recusar a criação repetida; aí reenviar com o MESMO id dispensaria a janela); o 500 que a api devolve DEPOIS do commit (uma exceção no
recorte da resposta) aparece como recusa; o selo "Não confirmada" só está na Visualização Lista (no Quadro, no Calendário, na Tabela,
na Linha do tempo e na lente financeira, `contas-view.tsx` de outra frente, a Tarefa aparece como "salvando"), e o aviso mora só na
página da Lista (a criação incerta feita pelo fio da Conversa ou pela Nova Tarefa avulsa é conferida igual, mas só a página da Lista
dela mostra o aviso); numa aba escondida a pergunta da revisão para, e a conferência espera a aba voltar; a sessão que não renova
porque a rede caiu (o `getSession` do Supabase devolve sessão vazia) ainda diz "Sua sessão expirou" (pede mudar o `obterToken` de
`sessao-provider.tsx`, que hoje só devolve o token); nada disto foi aberto no app rodando: o proxy que aborta, o `blur` que o Chrome
dispara ou não quando o aviso com o foco sai, e o leitor de tela real só foram provados no jsdom (a altura dos avisos foi medida no
Chrome, mas numa página de prova com a marcação do componente e o CSS do app, fora da casca). O `navigator.onLine` só sabe da placa
de rede: com Wi-Fi ligado e sem internet ele diz `true`, e o pedido segue o caminho da incerta.

<!-- Fechamento · Frente C (sobras que cruzam grupos): acrescentado no fim; nada acima mudou. -->

## Fechamento · Frente C: sobras que cruzam grupos

**O resto do U-004.** A segunda passada já tinha feito o "Pular para o conteúdo", o foco no `h1` da tela nova e a árvore com
um ponto de Tab (G4). Faltava o que era de outros grupos:

- **As abas de Canal do fio** (`conversation-thread.tsx`) já eram `Abas` com o `tabIndex` móvel (só a ativa no Tab) desde o
  WP3, mas as setas paravam na aba desligada (a de uma Conversa num Canal que o Contato não alcança mais). `Abas` ganhou
  `setasPulamDesligadas` (opcional, `design/basicos.tsx`): as setas, Home e End pulam a desligada, em círculo, e sem a ativa
  na fileira o Tab cai na primeira LIGADA; a ativa desligada continua com o Tab, porque é a aba da vez. O fio a usa. Sem a
  prop nada muda: o contrato do WP1 (a desligada é navegável, `abas-novas.test.tsx`, AN1) continua para quem não a pede.
  Testes em `design/abas-setas-pulam-desligadas.test.tsx` e no (F1) de `conversation-thread.test.tsx`.
- **A tecla do compositor: Alt+Shift+C** (no Mac, Option+Shift+C; `TECLAS_DO_COMPOSITOR` para o `aria-keyshortcuts`,
  `ATALHO_DO_COMPOSITOR` para a Dica e `ehATeclaDoCompositor`, exportados de `conversation-thread.tsx`). O fio a ouve no
  documento e leva o foco ao campo de escrever (`campoDeEscrever`: a nota, no modo "Nota interna"; o texto, se ligado; o
  seletor de modelo; o "Responder por"), com o modo que está. Com a Tarefa ou a Reunião por cima do fio, fecha o painel e
  foca o campo no desenho seguinte (o mesmo caminho do `pedidoDeFoco`). Não age com Ctrl ou Cmd (o AltGr do ABNT2 é Ctrl+Alt),
  com um diálogo por cima do fio (a confirmação do envio: `dentroDaModalDoTopo` da raiz do fio) nem num campo em que a
  combinação ESCREVE uma letra (no Mac, "Ç": o `key` diz o que sairia); no Windows ela não escreve nada e vale também de
  dentro de um campo (a busca da Caixa). Nenhum atalho do app usa a combinação ("/" é a busca, Enter envia, Ctrl+Enter envia o
  comentário); é a do Teams para o mesmo gesto, e no Firefox Alt+Shift+letra é o `accesskey`, que o app não usa. Os dois
  campos (`#compositor-ficha` e `#nota-da-conversa`) declaram `aria-keyshortcuts="Alt+Shift+C"` e moram numa `Dica` com o
  nome deles e a tecla (`atalho`), que só abre no foco que vem do teclado (`soPeloTeclado`, abaixo). O campo da Mensagem
  DESLIGADO (sem Canal, ou o Canal em que só o Contato começa: `campoLigado` falso) não declara a tecla e a Dica dele não abre:
  a tecla pula o campo desligado (`#compositor-ficha:not([disabled])`), e o leitor de tela ouviria um atalho que não o alcança.
  O seletor de modelo e o "Responder por" são o `Select` do sistema, que não aceita `aria-keyshortcuts`
  (`design/components.tsx`, de outra frente): a tecla os foca quando o campo de texto não existe, mas eles não a anunciam.
  Testes (F2) a (F7) de `conversation-thread.test.tsx`.
- **A Dica de um campo de texto fecha quando a pessoa digita** (`design/dica.tsx`, `onInput` no invólucro): aberta pelo foco
  do teclado (a própria tecla, o Tab), ela cobriria o que fica acima do campo durante toda a escrita. O foco que continua no
  campo não a reabre; sair e voltar, sim. Um gatilho que não é campo nunca recebe `input`, então nada muda para os outros.
  Teste em `design/dica-no-campo.test.tsx`.
- **A Dica do campo de escrever só abre no foco que vem do teclado** (`Dica.soPeloTeclado`, prop nova e opcional; a revisão
  achou o balão reabrindo sozinho): todo envio pede confirmação, e o `ConfirmDialog`, ao fechar, devolve o foco ao campo; a Dica
  comum abria nesse foco, sobre o fim do fio (onde está a Mensagem que acabou de sair), e ficava até a pessoa digitar. O mesmo
  no hover do campo e em todo foco posto por programa, inclusive no toque (depois de escolher o "Responder por", o celular
  mostrava uma tecla de teclado físico). Com `soPeloTeclado`, a Dica abre só quando o foco chega pelo Tab (com ou sem Shift) ou
  por uma tecla de atalho (com Alt, Ctrl ou Cmd: a do compositor): a Dica ouve o `keydown` na captura do documento e vale até a
  tarefa seguinte (o Tab move o foco na ação padrão da tecla; a tecla do compositor, dentro do `keydown` ou no desenho seguinte,
  que o React faz antes da próxima tarefa). Nunca abre no hover, no clique, no toque, no foco devolvido nem no Enter; sem camada
  do topo, não põe o `title`. Sem a prop, nada muda: a regra de todo gatilho (o foco que não veio de clique abre) continua.
  Usam a prop as Dicas dos dois campos do compositor. Testes em `design/dica-no-campo.test.tsx` (o Tab, a tecla, o gesto que
  expira, o foco que a confirmação devolve e o mesmo caso sem a prop, que abre) e no (F6) do fio (enviar com Enter, confirmar e
  conferir que o balão não aparece; o hover; o Tab, que abre).
- **A tecla da Dica não quebra** (`.dica-tecla { flex-shrink: 0; white-space: nowrap; }`, no bloco "Fechamento · Frente C" no
  fim de `estilos/componentes.css`, em `@layer components` como a regra de base de `controles.css`, que não declara nenhuma das
  duas; o fim de `controles.css` é do WP6a e `wp6a-estilos.test.ts` exige que siga o último). Com um nome de Contato longo na
  Dica do compositor ("Escrever para Maria Aparecida dos Santos Oliveira"), "Alt Shift C" encolhia com o texto dentro do teto
  `--dica-max-w` e quebrava em duas linhas. Medido no Chrome sem janela com as regras da Dica: antes, 60x38 px (duas linhas)
  com nomes de 47 a 56 caracteres; depois, 63x20 px (uma linha) em todos, e quem quebra é o texto. Teste (do CSS) no fim de
  `design/dica-no-campo.test.tsx`.
- **As fichas do CRM: Editar primeiro.** Desde o WP5 o raro e o destrutivo moram no ⋯ do cabeçalho, com Arquivar e, depois do
  separador, Excluir no fim (conferido nas quatro). O que faltava: o "Editar" morava na régua "Dados", DEPOIS do ⋯ na ordem do
  Tab. Agora é a primeira secundária do `AcoesDoCabecalho` (o mesmo nome "Editar", o mesmo formulário, o mesmo motivo quando
  desligado, só no estado ativo), e a régua "Dados" ficou sem ação: Contato `[Editar] [⋯]`; Empresa `[Editar] [⋯]` e, no
  popup, `[página cheia] [Editar] [⋯] [Fechar]`; Negócio `[Editar] [Marcar como perdido] [Marcar como ganho] [⋯]` (encerrado,
  `[Editar] [Reabrir] [⋯]`). O Funil não tem "Editar" à parte (as Etapas e o painel se editam no lugar): conferido, sem
  mudança, e o ⋯ dele é "Definir como padrão", "Migrar Negócios", "Arquivar" e "Excluir". Testes no fim de
  `ficha-de-contato.test.tsx`, `ficha-de-negocio.test.tsx` e `ficha-de-funil.test.tsx`, e em `ficha-de-empresa-ordem.test.tsx`
  (arquivo próprio: `ficha-de-empresa.test.tsx` é de outra frente nesta rodada).
- **U-195 e U-071.** Na tabela das Listas (`tabela-de-tarefas.tsx`) o G2 já tinha feito os dois: a ação rápida de levar ao
  Status terminal some na linha que já está nele, e "Abrir detalhes de X" tem o `PanelRightOpen` (conferido, sem mudança).
  Na lente financeira (`contas-view.tsx`) o "Abrir detalhes" já era o `PanelRightOpen`, mas a ação rápida que leva a conta ao
  Status em que ela JÁ está ("Marcar … como paga" na conta paga, "Já está paga."; "Iniciar a cobrança" na em cobrança;
  "Marcar … como recebida" na recebida) continuava desligada na linha e no Tab. Agora some da linha e do ⋯ (`mostraAcao`: a
  ação cujo Status de destino é o da conta). E, na conta em Status FINAL (categoria `concluido` ou `fechado`: paga, negada,
  recebida, estornada, descartada; o `terminal` que a linha já calculava), também some a que NÃO SE APLICA a ela (o
  `notApplicable` do perfil): "Autorizar pagamento" na paga ("Só uma conta em autorização bancária se autoriza.") e "Iniciar
  cobrança" na recebida ("Só uma conta “para receber” entra em cobrança."), que ficavam desligadas para sempre, no Tab, em
  cada linha do grupo das quitadas (a revisão achou o U-195 só pela metade). A paga e a recebida ficam com "Abrir detalhes" e
  o ⋯, onde a seção "Mudar Status" continua sendo o caminho para outro Status (o Status de destino de uma ação rápida não
  entra nela, como antes). Na conta ainda em aberto, a que não se aplica continua à vista, desligada e dizendo por quê
  ("Autorizar" na conta por pagar), e a que fica de fora só pela permissão ou pelo arquivamento também. Testes em
  `features/estrutura/financeiro/lente-filtros-e-acoes.test.tsx` (a paga e a recebida só com "Abrir detalhes" e o ⋯; a por
  pagar com as duas e o motivo do "Autorizar" na descrição).

**A reserva fixa do robô mora na casca** (U-161, U-118): `features/shell/reserva-fixa-do-robo.tsx`, exportada no fim do barril
`features/shell/ui` (a ficha do Canal e o editor de Automação a importam de lá; o bloco do G3 acima ainda cita o caminho antigo,
`features/crm/`). Na ficha do Canal ela entrou no bloco de import do barril que já existia; no editor de Automação, de
propósito, segue numa linha própria (a do caminho antigo, só com o caminho trocado): o arquivo é da frente B nesta rodada, e
mexer no bloco do barril dele seria tocar mais que o mínimo e arriscar conflito com ela. O marcador diz o estado
(`data-reserva-fixa="ligada"` ou `"desligada"`), e a FAIXA ESTREITA do G3 acabou: o robô (`robo-flutuante.tsx`) não põe a
reserva dele num rolador com uma reserva fixa LIGADA (`temReservaFixaLigada`), e mede de novo quando o valor do marcador muda
(o observador de mutação dele acompanha o atributo, além do `aria-modal`). Com a fixa
desligada (o conteúdo rola sozinho), a dele volta a valer, como antes. `MARCADOR_DO_ROBO` e `MARCADOR_DA_RESERVA_FIXA` moram no
módulo da reserva. Testes em `features/shell/reserva-fixa-do-robo.test.tsx` (a faixa, a volta da reserva do robô e a saída
dela sem rolagem, com um modelo de altura dublado).

**IA › Personalizar › Integrações.** O ⋯ do cartão fica só com o que não está à vista, como o `noMenu` de Configurações ›
Integrações: com o "Conectar <nome>" (ou "Reconectar <nome>") no botão, o cartão fora do ar não tem ⋯ (o único item era o mesmo
gesto). A conectada segue com o "Desconectar…" no ⋯. `features/ia/wp6a-editores.test.tsx` passou a conectar pelo botão à vista
e prova que o ⋯ não existe ali.

**O «Filtros» da lente financeira** (`FinanceToolbar`, `contas-view.tsx`) é o da barra das Visualizações (`view-bar.tsx`, G2):
aberto, diz "Ocultar filtros" e `aria-expanded="true"`, e aponta o painel (`aria-controls`, que já vinha da página). O Esc em
camadas e o foco de volta ao botão são os da `view-bar` (o painel é dela); a página achava o botão pelo texto "Filtros" e
perderia o "Ocultar filtros", então `focarFiltrosDaLente` aceita os dois nomes (uma linha em `estrutura/listas/[lista]/page.tsx`).
Testes em `lente-filtros-e-acoes.test.tsx`: o nome e o estado, o Esc no botão, o Esc numa lista de seletor aberta no painel
(fecha só ela) e o seguinte (fecha o painel e devolve o foco).

**O `--texto-4` na base.** O valor do U-067 (#86868e: 5,0:1 sobre o cartão, 4,5:1 sobre o campo dentro dele, 5,3:1 sobre a
página) foi para a declaração de base da rampa de texto em `estilos/tokens.css`, e a sobrescrita do bloco do G5 no fim saiu (a
exceção ao só-acréscimo pedida para esta frente). `design/tokens.test.ts` continua lendo a última declaração e passa;
desfazer a troca o derruba. **`docs/05-design-system/DIRECAO-VISUAL.md` ficou com o valor antigo** (`--texto-4 #7c7c84` e "o
quarto passa 3:1"): `docs/` é só leitura para esta frente.

**Miúdos.** O aviso de lint antigo saiu (`KnowledgeDocument` sem uso em `features/ia/conhecimento/rotulos.ts`). Em
`features/shell/casca-wp2.test.tsx`, "a pílula tem nome e a tecla na Dica…" montava a casca duas vezes num caso só e passava dos
5 s com a máquina carregada: virou dois casos, uma montagem cada, com um prazo próprio de 15 s só neles (explicado no
arquivo); as asserções são as mesmas.

**Tocados de outras frentes, no mínimo:** `app/(shell)/estrutura/listas/[lista]/page.tsx` (frente A: a linha do
`focarFiltrosDaLente`), `features/crm/ficha-de-empresa.tsx` (frente B: o cabeçalho e a régua "Dados", não o formulário de
Editar) e `features/ia/automacoes/editor-de-automacao.tsx` (frente B: só o import da reserva).

**Decisões para o dono vetar:** (1) a tecla Alt+Shift+C, e ela valer de dentro de um campo quando não escreve nada (Windows) e
não valer quando escreve (Mac); (2) a Dica dos campos de escrever abrir SÓ no foco que chega pelo teclado (o Tab ou a própria
tecla), com o nome e a tecla, e fechar ao digitar; nunca no hover, no toque nem no foco devolvido (a confirmação do envio, o
"Responder por"), então quem usa só o mouse não vê a tecla em lugar nenhum (o leitor de tela a ouve pelo `aria-keyshortcuts`).
O fechar ao digitar é regra nova da `Dica` para todo campo de texto; o só-pelo-teclado é opcional (`soPeloTeclado`) e só o
compositor o usa. A outra saída da revisão, a tecla fora do balão (no placeholder ou numa linha de ajuda), não foi feita: seria
uma linha a mais no compositor, à vista também no celular; (3) as setas das abas de Canal pularem a desligada: quem usa só o
teclado não chega à Dica dela (o leitor de tela ouve o motivo na descrição, no modo de leitura); (4) "Editar" no cabeçalho das
fichas, e não mais na régua "Dados"; no Negócio, antes de "Marcar como perdido"; (5) na lente, a ação do Status em que a conta
já está some também do ⋯; na conta em Status final, some também a que não se aplica a ela (a linha fica com "Abrir detalhes" e
o ⋯); "Autorizar" segue desligada, dizendo por quê, nas contas em aberto fora da autorização. Vetar a segunda parte devolve o
"Autorizar" desligado às contas pagas e o "Iniciar cobrança" desligado às recebidas, e aí o U-195 volta a "parcial"; (6) o
cartão de Integração fora do ar sem ⋯; (7) "Ocultar filtros" no botão da lente aberto (sem o número de filtros, como na
`view-bar`).

**Sem prova no navegador:** a tecla (no Chrome do Windows, no Firefox e no Mac), a Dica do campo que fecha ao digitar e a que
não reabre depois do envio, as setas das abas, a ordem dos cabeçalhos das fichas a 1366 px, a reserva do robô na faixa
estreita, as ações rápidas da lente e o «Filtros» da lente só foram provados no jsdom (a altura do rolador, o `::after` e a
camada do topo são dublês). A única medida em navegador desta frente é a da tecla da Dica numa página de réplica com as regras
dela (Chrome sem janela), não no app.

## Fechamento · Frente D (U-064, redação)

**O que é.** A varredura final de redação, em sete passos: a base (o helper de contagem e o sanitizador), a revisão dela,
cinco frentes (D1 Configurações e Financeiro; D2 CRM; D3 IA, Ferramentas e Painéis; D4 Estrutura, Tarefa e páginas
públicas; D5 casca, Início, Busca e design) e este portão, que fez as sobras que cruzavam frentes, alinhou a frase de cada
situação em todo o `src` e pôs a sentinela. Nada fora de `apps/web` mudou.

**A contagem.** `features/shell/contagem.ts` (sem imports): `contagem(valor, singular, plural, locale = "pt-BR")` ("1
Tarefa", "19 Conversas", "33.835 registros", "0 Equipes"), `concordar(valor, singular, plural)` (só a palavra:
`concordar(n, "está", "estão")`), `ehSingular(valor)` e `formatarNumero(valor, locale)`. Só 1 e -1 são singulares: o zero
e o decimal vão no plural, ao contrário do `Intl.PluralRules("pt-BR")`, que põe 0 e 1,5 em "one". Dentro de componente,
`useFormat().contagem` prende o número ao Locale do Espaço de Trabalho; `useFormat` mora em `features/shell/use-format` e
fica fora do barril de propósito (puxaria o store e o domínio para as páginas públicas). O barril exporta `concordar`,
`contagem`, `ehSingular` e `formatarNumero`; fora de componente (um `.ts` puro, um Server Component, já que o barril é "use
client"), importe de `@/features/shell/contagem` ou de `format`, que os reexporta. As peças do design formatam o número
sozinhas, sempre em pt-BR (`design/numero.ts`, `numeroNaTela`: o `design/` não importa de `features/`): `CabecalhoDeTela`
e o `PageHeader` que o embrulha, `CabecalhoDePainel`, `ReguaDeSecao` e o `Section`, `RecordPanel`, o contador das `Abas`
e o selo da `ColunaDeQuadro` (em `min-width`, cresce com o milhar). Quem quer o Locale do Espaço manda o texto pronto.

**O sanitizador.** `features/shell/texto-do-dominio.ts` (importa só `./contagem`, seguro no servidor e nas páginas
públicas) tira, na hora de mostrar, as duas marcas de quem escreveu a regra no texto que chega pronto do domínio e da api:
`limparTextoDoDominio(texto)`, `limparMotivoDoDominio(motivo)` (aceita `undefined`), `recusaParaATela(resultado)` (o
mesmo objeto quando nada muda) e `limparPluralDoDominio(texto)`, que resolve só o plural de máquina, sem tirar código, para
o texto do domínio que carrega valor do usuário sem aspas. As regras: o código forte (`RN-`, `INV-`, `DO-`, `F14-D-05`,
`D-15-12`, `D5-14`) e o parêntese vazio saem onde estiverem; o código curto (`(B35)`, `(D8)`, `(7.5.6)`, `(24, 12.1)`) só
sai sozinho no parêntese e fechando a frase (antes de ".", ";", ":", "!", "?", "…" ou ")", ou no fim), porque antes de uma
palavra ele é do usuário ("Sala (B12) é obrigatório." fica); o que tem cara de código mas é dado fica (a seção nunca tem
zero à esquerda, o código de Categoria do Omie tem a forma `D.DD.DD`, inclusive o `9.99.99` de "A classificar", e
`(2,5)` é decimal); o plural de máquina se resolve com número logo antes, em cadeia ("3 Tarefa(s) movida(s)" vira "3
Tarefas movidas"), e sem número fica ("não encontrado(a)", "já estava(m)"); o que está entre aspas curvas, ou retas na
mesma linha, é do usuário e não muda; o texto que era só código volta como chegou, para a recusa nunca sumir. O verbo sem
marca não concorda ("1 Tarefa(s) são" vira "1 Tarefa são") e o travessão das frases do domínio não é trocado: a frase
certa nasce no domínio. `semCodigoDeRegra`, `motivoSemCodigo` e `atividadesSemCodigo` (`sem-codigo.ts`) são o sanitizador
inteiro com os nomes de antes. O barril exporta os quatro.

**Onde o sanitizador já age** (embrulhar de novo é idempotente): o retorno de `run()` e de `runConfirmado()`, o
`lastResult`, a refeita e o `semAcesso` do store; a `message` do `ErroDeApi`, limpa no construtor (o `codigo`, o `campo` e
os `bloqueios` chegam crus para a lógica); o `useAvisos().report` da ficha, no erro e no sucesso; o `usePodeNoCrm` e o
`useCicloDeVidaDoRegistro` do CRM; o `postarNaApi` das Server Actions do convite e da nova senha; o 403 da
`sessao-provider`; e, desde o portão, o envio de anexo da Tarefa (`dados/anexos-da-tarefa.ts`: a frase da api e a recusa
do domínio que a confirmação devolve). O `ErroDeApi` ganhou no portão `fraseDaApi`, a frase como a api a mandou: só para
achar nela um texto literal antes de limpar. O painel do e-mail mascara a senha ecoada nela e só depois limpa
(`limparTextoDoDominio(semASenha(falha.fraseDaApi, digitada))`); mascarar a frase já limpa deixava "Abc" de uma senha
"Abc(B12)" à vista.

O que a tela lê direto do domínio as frentes envolveram onde mostram: as derivações chamadas no render
(`statusOptionRefusal`, `taskWriteRefusal`, `containerAdminRefusal`, `validarMovimento`, `recusaDeRestaurarAgente`, as
recusas da IA e as validações do CRM), a recusa de criar Tarefa da página da Lista (`listWriteRefusal`, portão), o
`value` do lote, o motivo de término e a saída do Passo das Execuções, o `sincronizacao.detalhe` das fichas de Grupo,
Comunidade e Flow e a Saída de uma Execução de Ensaio (portão; a de uma Execução de verdade é o texto do Agente e fica
crua). O texto do domínio guardado no estado que carrega valor do usuário passa só por `limparPluralDoDominio`: o antes e
o depois do Registro de Equipe na Auditoria ("3 Membro(s)" vira "3 Membros", e "4 Membro(s), com Ana" guarda o nome no
fim) e o `body` do modelo de Tarefa ("1 Checklist, 0 Subtarefas"), no diálogo "Nova Tarefa a partir de um modelo" e em
Configurações › Templates (o `body` do modelo de Lista termina nos nomes do usuário). O resto do antes e do depois de um
Registro fica cru: é valor do usuário.

**O lado sem valor do Registro de Atividade.** `design/lado-do-registro.ts` (sem imports; `LADO_VAZIO`, `ladoSemValor` e
`textoDoLado`, no barril desde o portão): ausente, vazio, só espaços ou o travessão que o domínio grava no lugar do nada
("Tags alteradas", os Canais do Flow, o "E-mail do convite alterado") dizem "vazio", e sem valor dos dois lados a seta não
aparece. Valem no Registro recolhido das fichas (`features/shell/ficha.tsx`, com `rotuloDoValor` para a chave da família:
desde o portão, Grupo e Flow por `SINCRONIZACAO_LABEL` e a Comunidade pelo mapa dela, no feminino, com "ativa" e
"arquivada"), no `ActivityTimeline`, na Auditoria e no Feed e na Linha do tempo da Tarefa (`valorDoRegistro`, portão).

**A política do vazio.** A mesma situação, a mesma frase, em todo o `src`:
- Linha "rótulo: valor" (`RecordRow`, `LinhaDeDado`, o "Proprietário: …" de uma linha de meta): a ausência em minúscula
  ("não informado", "não definido", "nenhum", "desativado"). A leitura da api que não chegou diz "carregando…", e a que
  falhou, "não foi possível ler agora". O termo do glossário guarda a maiúscula ("Membro não encontrado").
- Valor sozinho (o cartão, a opção, o placeholder, a pílula, a `LinhaDeProp` da Tarefa, o detalhe que abre uma opção):
  começa com maiúscula ("Sem prazo", "Sem vencimento", "Sem Responsável", "Ninguém atribuído", "Sem Fila", "Sem Status",
  "Sem Papel", "Sem valor declarado", "Sem data", "Não definido").
- No meio da frase, minúscula: "a Conversa nasce sem Fila", "as Conversas ficam sem ninguém atribuído", "Sem Checklist ·
  sem Subtarefa", "05/12/2026 → sem vencimento".
- A célula de uma tabela densa fica vazia para os olhos, com a frase só para o leitor de tela (o padrão Vazio, um
  `sr-only`): as tabelas das Listas, da lente, dos Membros, das Notas fiscais, dos Produtos e dos Workflows, e a coluna
  Mudança da Auditoria ("Sem antes e depois").
- A linha que não tem o que mostrar some (U-202): "Entrou em" do Membro pendente, "Convidado por" sem quem convidou.
- O id que não se resolve no estado diz "não encontrado", com o substantivo de quem se procurou: "Membro não encontrado",
  "Agente não encontrado", "Coleção não encontrada", "Ferramenta não encontrada", "Habilidade não encontrada". Sem rótulo
  ao lado, a frase leva o papel: "Proprietário não encontrado" (a peça do Painel), "aprovador não encontrado". Nunca "não
  informado" (o Proprietário é obrigatório: a frase afirmaria um campo vazio), "indisponível" (é valor da Disponibilidade
  do Agente, do Membro e da Habilidade, no glossário) nem "eliminado" (o Membro não é apagado). "Registro indisponível" e
  "Contato indisponível" ficam para o `null` da api, que não diz se o registro não existe ou se falta permissão.
- Nenhuma marca interna de vazio: a lente financeira (`counterpart`, `fornecedorDe`) e os resumos da Aprovação
  (`resumoDaSolicitacao`, `resumoDaConta`) devolviam o travessão como valor interno, e cada tela o comparava para dizer o
  vazio dela. Desde o portão devolvem o texto vazio: a célula diz "Sem cliente" ao leitor de tela, o cartão cai no
  identificador e no Tipo, a linha do celular fica só com a data, e as Aprovações dizem "não informado" e "Valor não
  informado".

**O glossário fixado.**
- Atribuído e Responsável: "Ninguém atribuído" (`NINGUEM_ATRIBUIDO`, em `features/crm/ninguem-atribuido.ts`, também na
  ficha da Tarefa desde o portão) e "Sem Responsável"; "Membro não encontrado", "Agente não encontrado" e "Ninguém" são
  `MEMBRO_NAO_ENCONTRADO`, `AGENTE_NAO_ENCONTRADO` e `NINGUEM` em `dados/crm/sessao.ts`.
- O teto do Papel pelo nome: "teto Administrador", "teto Membro", "teto Convidado" e "Proprietário", num módulo só
  (`features/configuracoes/nome-da-base.ts`: `NOME_DA_BASE`, `nomeDaBase`, `tetoDoPapel`).
- "Memória do Usuário" e "Item de Memória"; "Coleção" (nunca "Base de conhecimento"); "Proprietário" (nunca "dono");
  "administrador" (nunca "admin"); a Sessão de Chat não é "Conversa" ("Largura do Chat", "Chat estreito", "Chat largo"); a
  Reunião sem "call", "lead" nem "Apontamento", e a nota dela é a nota do Contato ("Nota da Reunião"); "Campos
  Personalizados"; nada de "contêiner" à vista (Espaço, Pasta, Lista).
- Com maiúscula quando é a entidade: Conversa, Mensagem, Canal, Versão, Passo, Ensaio, Custo, Widget, Concessão,
  Solicitação, Atividade, Recorrência, Observador, Item, Campo e Status, e "Configurações" quando nomeia a tela. Em
  minúscula: comentário, nota, vínculo, consentimento, finalidade, prazo e lixeira (o estado; "Lixeira" é a aba das
  listas).
- O rótulo de controle e de opção começa com maiúscula ("Ao concluir", "Baixar", "Todas do grupo"); "ID" é sigla, em caixa
  alta; a hora vai com espaço ("24 h"); "Título (A a Z)"; o produto é "N1 Digital".
- O mesmo gesto, o mesmo nome: "Tentar de novo" e "Tente de novo"; "Limpar a busca" (desde o portão também no
  `RecordList` e na Caixa de Entrada, que diziam "Limpar busca").
- A Comunidade concorda no feminino (`SINCRONIZACAO_DA_COMUNIDADE_LABEL`, `ORIGEM_DE_CRIACAO_DA_COMUNIDADE_LABEL`).
- Código do domínio por extenso: `RESULTADO_DO_PASSO_LABEL`, `MARCADOR_DA_REFERENCIA_LABEL` e `ENTRADA_DO_MODELO_LABEL`
  (`features/ia/rotulos.ts`), `REPRESENTACAO_LABEL` (`features/ia/conhecimento/rotulos.ts`), `OPERADOR_DE_CONDICAO_LABEL`
  (`features/ferramentas/rotulos.ts`), o status da execução do Financeiro por `EXECUTION_STATE_LABEL`, e o fuso e o idioma
  do Espaço por `rotuloDoFuso` e `rotuloDoIdioma` ("Brasília (UTC-3)", "Português (Brasil)"; na Minha conta e, desde o
  portão, na raiz das Configurações).

**A sentinela.** `src/sem-travessao-na-interface.test.ts`, no molde de `sem-crm-antigo.test.ts`: lê os `.ts` e os `.tsx`
de produção de `src` (fora os testes e os `.d.ts`) pela árvore do compilador do TypeScript, e não por regex no arquivo
cru, e falha se um texto que pode chegar à tela (o literal de string, o pedaço de template, o texto JSX) tiver o travessão
ou o plural de máquina grudado na palavra: "(s)", "(es)", "(is)", "(ns)", "(ões)", "(ais)" e, da mesma família, "(ães)"
e "(m)"; ou abrindo o texto, quando a palavra veio de fora (`${rotulo}(s)`). Ficam de fora os comentários, os argumentos
de `console.*`, o `String.raw` (o fonte de uma regex) e o caminho de import. As exceções são duas, as duas o travessão que
o domínio grava e a web só compara: `design/lado-do-registro.ts` (o lado sem valor do Registro) e
`features/tarefa-publica/tarefa-publica.tsx` (a projeção pública). A lista só encolhe: a exceção que não acha mais o seu
literal, nas vezes que diz, derruba o teste. Um caso do próprio teste prova o leitor (o literal, o template e o texto JSX
entram; o comentário, o console, o `String.raw` e o import não). A prova de que ela derruba foi feita no portão: um
arquivo temporário em `src` com um texto JSX com travessão e um `title` com "Tarefa(s)" deixou o teste vermelho nas duas
marcas, e o arquivo foi apagado. O código interno visível não é desta sentinela: o domínio o escreve e o sanitizador o
tira na tela.

**O que o portão fez.** Além do que está acima:
- A frase única do id que não se resolve: o Proprietário na ficha do Agente, no editor de Automação (cabeçalho e
  Atributos), na Coleção (cabeçalho e Acesso), no Painel (cabeçalho, e "Proprietário não encontrado" na peça) e na raiz
  das Configurações; o Agente padrão; quem configurou a Fonte da Coleção; o "Convidado por" na Minha conta e na ficha do
  Membro (que agora mostra a linha com "Membro não encontrado" em vez de escondê-la); o lado fixo dos diálogos de Concessão
  (Agente, Ferramenta, Coleção, Habilidade), a Coleção na ficha do Documento e o Atribuído da Conversa na ficha da Tarefa
  (era "Atribuído indisponível").
- O vazio que abre o valor com maiúscula: "Sem valor declarado" e "Sem data" no cartão de Negócio (a mesma peça do cartão
  de Tarefa), "Sem Status" na pílula da lente, "Todas do grupo" no marcador da lente, "Sem Papel" na transferência do
  Agente.
- "Tentar de novo" no extrato do Financeiro; "O serviço não está configurado neste ambiente: avise o time técnico." no
  `postarNaApi`, que dizia o nome da variável de ambiente.
- Testes novos: `src/sem-travessao-na-interface.test.ts`, `features/ia/nao-encontrado-nas-concessoes.test.tsx`,
  `features/estrutura/criacao-recusada-sem-codigo.test.tsx` e `autenticacao/api-do-servidor.test.ts`; casos novos nos
  testes de redação das Configurações, da IA, das Ferramentas, dos Painéis, dos Membros, da Minha conta, da lente
  financeira, do quadro do Funil, do e-mail, dos anexos, do resumo da Tarefa conversacional, do modelo de Tarefa e do Feed.
  O caso do modelo de Tarefa copia `state.templates` antes de salvar: o seed põe a mesma lista em todo `buildSeed()`.
- Checagem de mutação: 49 trocas, uma por correção do portão; todas derrubaram o teste delas, e os arquivos voltaram
  idênticos (sha1).

**Decisões para o dono vetar.**
- Base: só 1 e -1 no singular (o zero no plural, contra a CLDR); a `message` do `ErroDeApi` limpa no construtor (o
  Sentry também a recebe sem o código); o `report` limpa também a frase de sucesso; a concordância em cadeia; o código
  curto só fechando a frase (o nome sem aspas que termina num código curto ainda o perde: de 317 frases do domínio com
  nome interpolado, 74); as aspas retas protegem como as curvas; "(D-14)" e "(R2)" ficam.
- D1: o vazio da raiz das Configurações ("carregando…", "não foi possível ler agora"); as células densas com a frase só
  para o leitor de tela; a linha "Entrou em" que some; "Escolha ao menos uma ação." em minúscula; os cabeçalhos do
  Financeiro por extenso e os Workflows só com o número (o nome é o U-211); "Produtos" na coluna das Notas fiscais; "Sem
  data de aprovação"; o Toast do Financeiro sem o "fetch failed" do Node.
- D2: "Ninguém atribuído"; "prazo" em minúscula na Caixa; "Caixa de Entrada da equipe"; a nota da Reunião é a do Contato
  e o botão é "Registrar nota" ao lado do motivo "antes de salvar" (unificar seria "Salvar nota"); "120 na Lixeira" com L
  maiúsculo (nomeia a aba) ao lado de "está na lixeira"; "sem janela de resposta · sem Fila".
- D3: "Sem valor" no ladrilho do Painel (a soma em dinheiro sem registro) e "Valor não informado" no cartão da
  Aprovação; o ladrilho sem número mostra a frase da leitura; "Hoje é …" some sem o dono atual; "Chat estreito" e "Chat
  largo"; o motivo de término de uma Execução passa pelo sanitizador (um motivo de Membro que fosse só um código curto
  perderia o parêntese); o MB com uma casa ("3,0 MB").
- D4: o vazio que é o valor inteiro abre com maiúscula; "Sem prazo" no cartão conversacional; "comentário" em minúscula;
  "Informe os minutos, até 24 horas." no Rastrear tempo; "canais de atendimento" em minúscula até o domínio mudar a frase
  dele; ficaram como estão, para o dono: "Timeline", "timeline" e "pipeline" nos painéis da Solicitação, o Ator
  "sistema/Formulário", as aspas retas dos painéis do Financeiro, "somente leitura" ao lado de "só leitura", e "Abrir
  formulário", "Copiar link do formulário" e "Link do formulário copiado." (os nomes do vídeo do Financeiro).
- D5: os contadores do design sempre em pt-BR, sem o Locale do Espaço; o robô do Início com as maiúsculas do glossário;
  "Aprovação" com maiúscula na Dica do trilho (o WP2 tinha decidido a minúscula); o SidePanel `semRespiro` abre no
  primeiro controle (U-188) e a guarda só de desenvolvimento da Lei 2 (U-068).
- Portão: a frase única do id que não se resolve no lugar do "não informado" (D3) e do "não encontrado" solto (D1), nas
  telas listadas acima; "Aprovar solicitação" e "Rejeitar solicitação" ficam em minúscula, como "Enviar solicitação" do
  Formulário público, que o vídeo do Financeiro procura (a D3 propôs a maiúscula); "o aprovador designado" em minúscula;
  a Saída do Ensaio limpa e a da Execução de verdade crua; `useAvisosSemCodigo` (12 chamadores na IA e nas Ferramentas)
  fica, redundante e inofensivo desde que o `report` limpa.

**Ficou de fora, e por quê.**
- No domínio (`packages/dominio`, só leitura para a web): o código nas frases (as recusas da IA, do CRM, das Ferramentas
  e a gravação de `sincronizacao.detalhe`); o travessão nas frases (`statusOptionRefusal` em `operations/tasks.ts`,
  `operations/configuration.ts:507` e `:733`, os avisos do "notificar" em `operations/automations.ts`, o Registro do Flow
  em `ferramentas/flows.ts`); o plural de máquina que a web resolve na tela (`equipes.ts:114` a `:136`,
  `planning.ts:270`, `ia/agentes.ts:527`); o verbo e o adjetivo sem marca ("1 Tarefa são deste Tipo"); o gênero ("não
  encontrado(a)"); o número sem o milhar (`crm/funis.ts:265`, `crm/empresas.ts:223`, `crm/contatos.ts:236`, o limite de
  5000 caracteres das notas e das Mensagens, os limites de Espaços e de Membros); "contêiner" nas recusas da Estrutura;
  "abaixo dele" para a Pasta (`configuration.ts:58`); "Só A, B move" sem o "e" (`tasks.ts:1364`); o id cru do Membro em
  `configuration.ts:507`; "canais de atendimento" e "item de checklist" em minúscula; `actorLabel` dizendo "Membro
  eliminado" (`derive.ts:1076`); as frases de `crm/mensagens.ts` em minúscula; e o seed com código e travessão em textos
  que o usuário edita (a descrição do Campo Centro de Custo, a da Lista de Solicitações, as das Automações R2 a R5), que a
  web não reescreve porque são conteúdo; e o `buildSeed()` que reusa a mesma lista de Templates a cada chamada
  (`seed.ts:726`, `templates: TEMPLATES`).
- Na api (`apps/api`): "tente novamente" na falha das páginas públicas; `features/formulario-publico/textos.ts` diz igual
  para a mesma falha.
- Em `docs/` (só leitura): `docs/05-design-system/COMPONENTES.md` não registra o `numeroNaTela` das peças nem o foco
  "controle" do SidePanel.
- Fora do U-064: a alíquota sem nome acessível (`CampoDeAliquota`, na tabela de Produtos); o "Lançar" do Rastrear tempo
  que liga com minutos decimais (`duracaoValida`, em `collaboration-editors.tsx`), que é comportamento.
- Sem mudança, porque nunca chega à tela: o nome da variável de ambiente em `dados/transporte-publico.ts` (as páginas
  públicas trocam a falha pela frase delas), em `dados/estado-inicial.ts` e em `features/financeiro/dados/leitura.ts`
  (exceções de servidor). As frases da api do Financeiro não têm código hoje: se um dia tiverem, o lugar é o
  `corpoDeErro` de `features/financeiro/dados/acoes.ts`.

**O texto citado acima que mudou.** Valem as frases deste bloco onde os blocos anteriores citam as antigas: a linha 377
("Sem Atribuído" é "Ninguém atribuído"); a 541 (o Funil padrão e os Contatos sem leitura dizem "carregando…" e, na falha,
"não foi possível ler agora", não mais o travessão); a 964 ("6 Aprovações pendentes"); a 1132, a 1133 e a 1229 ("Maior
atraso do prazo", "prazo de resposta", em minúscula); a 2110, a 2111, a 2162, a 2163, a 2202 e a 2204 ("Limpar a busca").

**Sem prova no navegador.** Nenhuma tela desta frente foi aberta num navegador: o texto, o foco do SidePanel e a geometria
dele foram provados no jsdom. Fica para a medida real o U-068: zerar o `window.__uiaCLS` antes de abrir uma Tarefa da
mesma Lista, sem navegar, e ler depois de 2 s, a 1366 e a 1920 px.

**O ambiente do portão.** O `node_modules` da raiz dos worktrees sumiu durante as frentes. O portão rodou com uma junção
temporária fora do worktree, no rascunho da sessão, apontando para o `node_modules` do repositório principal, cujo
`packages/dominio` é igual ao do worktree (só o `tsconfig.tsbuildinfo` difere), e a apagou no fim.

<!-- Terceira passada · P3-1 (peças do design, IA, Ferramentas, ficha do Canal e páginas públicas). Bloco acrescentado no fim; nada acima mudou. -->

## Terceira passada · P3-1: seletores, flutuante, diálogo, Status e vazio, IA, Ferramentas, ficha do Canal e páginas públicas

**As peças do design** (`design/components.tsx`, só os componentes do grupo; `design/posicao-flutuante.ts`). Props novas são
opcionais: quem não as passa fica como era.

- **U-129, a opção do `Select` e do `MultiSelect`.** O miolo da opção é a peça local `TextoDaOpcao` (não exportada): o nome (com a
  marca) e o detalhe numa caixa `flex-wrap`. O detalhe fica ao lado do nome quando os dois cabem e desce INTEIRO para a linha de
  baixo quando não cabem; o nome só corta quando, sozinho, passa da linha. O `DetalheDaOpcao` perdeu o teto de 45 % (`max-w-full`):
  o teto dividia a largura, e numa lista estreita os dois cortavam juntos ("Endere…" no Tipo da Nova Fonte). O botão da opção ganhou
  `py-1` (o respiro da opção de duas linhas; numa linha manda o `min-height` do `.item-menu`). O texto e a ordem (o nome, depois o
  detalhe) são os de antes, então o nome acessível de toda opção é o mesmo: a jornada do Financeiro e os testes que acham a opção
  pelo nome exato não mudam. O `MultiSelect` passou a mostrar a marca da opção, como o `Select` (nenhum chamador de hoje passa marca
  a ele). Consequência visual para a r3: a lista com detalhe longo fica mais alta e mistura opções de uma e de duas linhas.
- **r2-ia-2-01, o flutuante que pulava de lado ao filtrar.** Em `posicionar`, o lado pedido (`opcoes.lado`) só vale na ABERTURA;
  depois, a preferência é o lado em que o flutuante já está (`escrito?.lado ?? atuais.lado ?? "baixo"`, com `Escrito.lado` tipado
  como `LadoDoFlutuante`). `calcularPosicao` não mudou: ele só vira quando onde está deixa de caber e do outro lado cabe, nunca de
  volta por preferência. Vale para todo flutuante (menus, seletores, Dicas): antes, o que tinha virado por falta de espaço voltava
  ao lado pedido quando o espaço voltava. E, aberta PARA CIMA, a lista põe a busca junto do gatilho: em `controles.css`, logo depois
  da regra da coluna (`.flutuante-ancorado:popover-open:has(> [role="listbox"])`, na mesma camada), a regra com `[data-lado="cima"]`
  só inverte a coluna (`column-reverse`, sem `display`: a regra 3); o hairline da busca saiu do `style` e virou `.busca-de-opcoes`
  (embaixo da busca; aberta para cima, em cima dela). Só a ordem visual muda: a do DOM, a do Tab e a do leitor de tela continuam
  busca e depois lista. A reserva sem camada do topo não tem `data-lado` e fica como era. O que vem antes da lista no painel do
  `StatusPicker` (a nota do motivo, abaixo) também desce para junto do gatilho quando a lista abre para cima.
- **U-080, `Select.nomeAcessivel`.** O nome do combobox quando NÃO há rótulo de `Field` em volta (a linha "rótulo e valor" de uma
  ficha, cujo `<dt>` não aponta o controle): vira `aria-label` só sem o `aria-labelledby` do `Field`; dentro de um `Field` com o
  mesmo id, o rótulo continua nomeando e a prop é ignorada. O molde é o `MultiSelect.nomeAcessivel` do G5.
- **U-088, o Esc que um filho já tratou.** No `useModal`, o Esc com `defaultPrevented` não fecha o diálogo. Conferido no código:
  o App Router hidrata na raiz `document` (`node_modules/next/dist/client/app-index.js`, `appElement = document` e
  `hydrateRoot(appElement, …)`), então o React escuta no MESMO nó que o `useModal`, antes dele, e o `stopPropagation` de um filho
  não segura outro ouvinte do mesmo nó. O `preventDefault` que o seletor de registro já fazia nas duas primeiras camadas passa a
  segurar o diálogo; sem `preventDefault` (o campo vazio), o Esc pergunta antes de descartar, como antes. Os outros que marcam o
  Esc (o `CampoQueGrava` da IA, as menções do comentário, a edição da tabela plana, o painel de Filtros da barra) são Esc em
  camadas, que é o que se quer. No jsdom a raiz do React é um `div`, e por isso o teste do G3 passava sem a guarda.
- **U-207, o motivo das opções desligadas do `StatusPicker`.** Quando todas as desligadas têm o MESMO motivo (o requisito de saída
  de "para pagar" trava as sete da conta a pagar), ele aparece uma vez, num `<p>` antes da lista (`data-motivo-comum`), e cada
  desligada aponta para ele (`aria-describedby`); com motivos diferentes, cada desligada aponta para o seu, num nó `hidden` FORA do
  botão (o nome da opção não muda: a jornada do Financeiro acha a opção pelo começo do nome). A desligada leva o cadeado (`Lock`,
  `xs`, `data-cadeado`). O `title` de cada desligada fica (o `.item-menu` desligado nem recebe o ponteiro, mas
  `tarefa-completa-gestos.test.tsx` e `tarefa-completa-conta.test.tsx` leem o motivo por ele) e o gatilho segue "Mudar o Status".
  A nota é `w-0 min-w-full`: o painel do `StatusPicker` encolhe para caber, e a frase da conta a pagar (85 caracteres) o levava de
  256 a 527 px de largura; assim a lista dá a largura e a nota quebra linha nela (medido no Chrome sem janela, numa réplica com as
  regras do painel, na camada do topo e na reserva `absolute`; não no app). A regra que trava "negado" não muda aqui: é do domínio e
  da configuração da Lista (o `fora` do plano).
- **r2-trabalho-1-2-01, `EmptyState.nivelDoTitulo`** (1, 2 ou 3): o vazio que É a página tem o título como cabeçalho, com as
  mesmas classes; sem a prop, o `<p>` de sempre.

**IA.**

- **U-135.** No "Ancorar a Sessão", o Field "Registro" mora num `sm:col-span-2`: o seletor e a lista ocupam a linha inteira do
  diálogo (era a primeira coluna da segunda fileira, com a da direita vazia), e o código e a Lista da Tarefa descem para baixo do
  nome quando não cabem ao lado (a `TextoDaOpcao`). A busca, o "Mostrando 30 de 41" e o `title` ficam como eram.
- **U-138, a redação de cinco telas.** Execução: "O Agente só pôde fazer o que ele e este Membro têm permissão para fazer.", "A
  Execução guarda só o que o Agente leu (as referências), nunca o conteúdo lido." e "Estes números são só desta Execução."; o
  compositor diz "Assistente padrão usa …" no Modelo do Agente; a ficha do Agente explica o Papel depois da Configuração ("O Papel
  limita o que o Agente alcança. Todo Agente nasce Convidado: só vê aquilo a que receber acesso e nunca herda o acesso do
  Proprietário.", com a preposição: quem recebe acesso recebe acesso a algo, e "só vê o que receber acesso" fazia da coisa quem
  recebe) e o vazio do Conhecimento diz o que fazer ("Dê acesso a uma Coleção para o Agente consultar os Documentos dela."); a
  Habilidade tem o painel "Agentes com esta Habilidade"; o Conceder diz "Seguir a corrente usa sempre a Versão publicada mais nova;
  fixar mantém o Agente numa Versão publicada.". **Desvio do diagnóstico:** ele dava dois casos ao "Quem agiu" ("Ninguém delegou"
  para tudo que não fosse Membro), mas o delegante pode ser uma Automação ou um Agente (DO-AUT-15; a `exe_3` do seed é em nome da
  `aut_proposta`), que não entra na conta (A9.3), e ali "Ninguém delegou" desmentiria o "Em nome de" logo acima. São três: Membro;
  outro delegante ("Só um Membro limita o que o Agente faz em nome dele: aqui, o Agente agiu só com as próprias permissões.");
  ninguém ("Ninguém delegou: o Agente agiu só com as próprias permissões."). "As próprias", e não "as permissões dele": depois de
  "em nome dele" (o Membro), um segundo "dele" se leria como as permissões do Membro, o contrário do que aconteceu; o caso sem
  delegante ficou na mesma forma. A frase do Papel também se afastou um pouco da do diagnóstico ("nunca o que o Proprietário vê"
  afirmaria que o Agente nunca vê o mesmo que o dono): ficou a regra B76 do domínio, "nunca herda".
- **r2-ia-1-01.** O cabeçalho do Gatilho, no editor de Automação, põe a ação num `span` `inline-flex min-h-[var(--controle-h-sm)]
  items-center`, com ou sem Gatilho: a altura do botão pequeno dos vizinhos (Condições e Ações), então os três cabeçalhos da fileira
  medem o mesmo e títulos e divisórias alinham. O `CabecalhoDePainel` do sistema não mudou, e a linha do import da
  `ReservaFixaDoRobo` ficou como estava.

**Ferramentas.**

- **U-158.** O ⋯ do cabeçalho dos Grupos só existe com algum Grupo fora da lixeira (a contagem do cabeçalho) ou com filtro dos
  Grupos no endereço. Sem Grupo, o cabeçalho fica só com "Novo Grupo": o ⋯ repetia o "Novo Link" desligado da seção dos Links e o
  "Importar do Canal" do vazio, e trazia um "Sincronizar tudo" sem nada a sincronizar. Com Grupos (mesmo só arquivados), fica como o
  WP6a deixou, com o atalho do "Novo Link de Captação…" desligado quando nenhum está ativo. **A exceção do filtro** (da revisão):
  sem Grupo, a `AbaGrupos` esconde a barra de filtros (`nenhumGrupo`), mas o `filtrando` dela continua valendo, e o vazio troca o
  "Importar do Canal" por "Nenhum Grupo passa por estes filtros.". É o link salvo com `?marca=`, `?canal=` ou `?com=`, ou o último
  Grupo enviado à lixeira com a Situação ligada: sem o ⋯, a tela ficava sem caminho para importar (limpar o filtro continua só pela
  barra, que volta com o primeiro Grupo). Por isso `filtroNaUrl` (`tela-de-ferramentas.tsx`) segura o ⋯ inteiro quando um dos três
  está no endereço. Ele lê a mesma URL sem conferir o id (a aba ignora o Canal ou a Comunidade que não reconhece): o pior caso é o
  ⋯ repetir o botão do vazio, nunca faltar. A causa é da `aba-grupos.tsx:82`, que não é de grupo nenhum desta passada (ver "Para a
  fusão").
- **U-159.** No Novo Flow, Categoria e Canal publicador saíram da grade de duas colunas e são filhos diretos da grade do diálogo: cada
  um na sua linha, com o gatilho e a lista na largura do diálogo ("Formulário de cadastro" cortava nos dois).

**CRM.**

- **r2-crm-1-01, a ficha do Canal.** A faixa de baixo do cabeçalho só existe quando há o que pedir atenção (o Canal fora de ativo, a
  conexão simulada, com erro ou desconectada) e traz só o estado; o selo do provedor saiu dela. Na linha Provedor, o selo só
  aparece quando acrescenta ao rótulo ("IMAP/SMTP" no E-mail, "oficial" no Instagram); "WhatsApp oficial" e "WhatsApp não oficial" já
  o dizem e ficam só com o rótulo (o opcional do diagnóstico, que o plano mandou fazer). Por isso o caso (1) de
  `ficha-do-canal.test.tsx` passou a esperar "não oficial" uma vez, DENTRO do rótulo "WhatsApp não oficial" da linha, e nenhum selo
  solto: com o opcional, o selo "uma vez na linha" que o diagnóstico previa seria a repetição do rótulo. O tom do selo "não oficial"
  (U-108) é do P3-3, em `selo-do-provedor.tsx`, que este grupo não tocou.
- **U-080 (o uso).** Setor (Fila padrão) e Origem padrão passam `nomeAcessivel` com o texto do rótulo da linha; o caso (5) acha o
  seletor por esse nome, não pela posição.
- **U-019 (só o Canal).** O Canal não encontrado tem a trilha da ficha (Caixa de Entrada › Configurações, um `TrilhaDoCanal` da
  página) e "Voltar para Configurações" no vazio, como o Negócio e o Funil não encontrados. A trilha também entrou no cabeçalho do
  "Carregando o Canal…" e da falha ao abrir (o mesmo cabeçalho da página; sem ela, a trilha aparecia e sumia na troca de estado). A
  Fila e os 404 do Negócio, do Funil, do Contato e da Empresa são do P3-3; a Sessão de Chat, do P3-2; a Tarefa e a conta, do P3-5.
- **U-142.** `canais/conectar/[provedor]/not-found.tsx`, Server Component: o `notFound()` da página do segmento cai nele (no Next 16
  o `not-found` do segmento fica entre o `loading` e o `page`, `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/not-found.md`).
  Trilha até Conectar Canal, título "Provedor não suportado", a frase com os quatro provedores (`PROVEDORES_DE_CANAL` e
  `PROVEDORES[p].rotulo` por `Intl.ListFormat`) e "Ver os provedores". O arquivo não recebe `params`: a frase não repete o slug.
- **U-083 (só o Enviar neutro).** `app/(shell)/crm/layout.tsx` marca a área (`<div className="contents" data-area="crm">`, Server
  Component, sem caixa, transform, overflow nem container: a Lei 2), e `[data-area="crm"]` entrou no `:is()` da regra única do bloco
  WP6a de `controles.css` (o bloco continua com uma regra só, no fim; o comentário dele diz isso). O botão sólido desligado do CRM
  inteiro fica neutro, sem o degradê roxo a 40 %: o Enviar da Caixa com a janela fechada é o caso que levou à decisão. O campo
  desligado e o placeholder do compositor são do P3-3 (`conversation-thread.tsx`).

**Páginas públicas.**

- **r2-trabalho-1-2-01.** O `EstadoPublico` passa `nivelDoTitulo={1}`: os estados indisponível, em revisão e falha de `/f` e `/p` têm
  um `h1`. Os títulos moram em `app/(publico)/frases-publicas.ts` (`TITULO_DO_FORMULARIO_INDISPONIVEL`,
  `TITULO_DO_FORMULARIO_EM_REVISAO`, `TITULO_DA_FALHA_DO_FORMULARIO`, `TITULO_DO_LINK_INDISPONIVEL`, `TITULO_DA_FALHA_DA_TAREFA` e
  `tituloDaAbaPublica`, com a `MARCA` de `features/shell/titulo-da-aba.ts`, só leitura, um módulo puro que só importa um tipo), e a
  página e o `generateMetadata` usam as mesmas constantes: a aba diz "Formulário indisponível · N1 Digital", "Formulário em revisão ·
  N1 Digital" e "Link indisponível · N1 Digital"; na falha, "Formulário · N1 Digital" e "Tarefa · N1 Digital". O caso bom continua
  com o nome do Formulário ou da Tarefa, sem a marca (o título raiz é uma string, sem `template`, então não há marca duplicada).
- **U-045, o Formulário público.** O `legend` de cada seção é `ed-subtitulo mb-2` (18 px, peso 600), não o `.rotulo` dos campos; a
  Revisão fica com o rótulo miúdo. A ajuda que traz um código de regra forte (`CODIGO_DE_REGRA` em `formulario.tsx`, RN-, INV- e
  DO-, que só o domínio escreve) passa por `limparTextoDoDominio` do barril ("Quem paga (RN-SP-01: único obrigatório)." chega "Quem
  paga (único obrigatório)."); a que não traz chega igual, byte a byte. A ajuda é texto do autor (o campo de ajuda de cada pergunta,
  em `features/estrutura/forms-editor.tsx`) ou a descrição do Campo, e o sanitizador também tira o código curto e a seção entre
  parênteses que fecham a frase: passada a toda ajuda, "Informe a sala (B12).", "Código do centro de custo (C10)." e "Versão do
  contrato (7.5)." perdiam o parêntese na página pública, e o editor mostrava o texto inteiro (achado da revisão). Os textos do
  Formulário da Solicitação de pagamento são do domínio e não se reescrevem na tela.

**Testes.** Novos: `design/status-picker-motivo.test.tsx` (SP1 a SP4) e `design/estado-vazio-nivel.test.tsx` (EV1, EV2). Casos novos
ou reescritos: `select-teclado-e-foco.test.tsx` (o detalhe na caixa que quebra linha, no `Select` e no `MultiSelect`, e o
`nomeAcessivel` dentro e fora do `Field`), `flutuante-ancorado.test.tsx` (T18, a lista que encolhe fica em cima; T19, a virada por
necessidade continua), `flutuante-css.test.ts` (C6), `confirm-dialog-foco.test.tsx` (CF6, CF7), `ficha-do-canal.test.tsx` (o (1), o
(5) e quatro casos novos: a faixa, o selo, os nomes dos seletores e o não encontrado), `conectar-provedor.test.tsx` (o not-found; o
(q) ficou), `wp6a-editores.test.tsx` (a Âncora), `redacao-u064.test.tsx` (a Execução nos três casos, com "as próprias permissões" e
sem "permissões dele", o compositor, o Agente, a Habilidade e o Conceder), `wp6a-ferramentas.test.tsx` (o ⋯ dos Grupos com e sem
Grupo, sem Grupo com `?marca=cheios` no endereço, em que o "Importar do Canal…" do ⋯ está ligado e leva a `criar=importar` com o
filtro mantido, e o Novo Flow; o caso do `AbaGrupos` sem Grupo ficou), `editor-de-automacao.test.tsx` (o cabeçalho do Gatilho com e
sem Gatilho), `paginas-publicas.test.tsx` (o `h1` e a aba) e `formulario.test.tsx` (o `legend`, a ajuda sem o código de regra e a
ajuda do autor, "Informe a sala (B12).", "Código do centro de custo (C10)." e "Versão do contrato (7.5).", igual byte a byte).
`features/ia/wp6a-estilos.test.ts`: o `ESCOPO` com a área do CRM, os quatro invólucros e um caso do layout do CRM (sem nada que
prenda um `fixed`, sem "use client"). **Mutação:** 30 trocas, uma por correção (inclusive tirar o `not-found.tsx` e o layout do
CRM, e a largura da nota do `StatusPicker`), e mais 7 depois da revisão (toda ajuda pelo sanitizador, nenhuma ajuda por ele, o ⋯ sem
a exceção do filtro, o filtro sempre contando, as duas frases do "Quem agiu" com "as permissões dele" e a nota do Papel sem a
preposição); todas derrubaram o teste delas, e os arquivos voltaram idênticos (sha1).

**Arquivos compartilhados.** `estilos/controles.css` só no miolo (as duas regras e o hairline da busca, logo depois da regra da
coluna do flutuante, na mesma camada) e o `:is()` da regra do WP6a com o comentário dela; nada no fim do arquivo, porque
`wp6a-estilos.test.ts` lê do comentário do WP6a até o fim e exige uma regra só. Nada em `tokens.css`, `componentes.css` nem
`features/shell/ui.tsx`. Deste arquivo, só este bloco, no fim.

**Para a fusão.** O P3-3 roda `ficha-do-canal.test.tsx` sem editar: nenhum caso dele depende do tom do selo do provedor (o (1) não
espera selo nenhum no WhatsApp não oficial; o do Instagram e o do E-mail procuram o texto, não o tom). O P3-3 também acha a Fila não
encontrada e o compositor; este grupo não tocou nos arquivos dele. `dica.test.tsx`, `dica-atravessavel.test.tsx` e `casca-wp2.test.tsx`
rodaram sem edição e passam com o lado de agora como preferência; `tarefa-completa-gestos.test.tsx` e `tarefa-completa-conta.test.tsx`
passam com a nota e o cadeado do `StatusPicker` (o `title` ficou). A causa da exceção do U-158 mora em
`features/ferramentas/aba-grupos.tsx:82`, fora da lista de todos os grupos desta passada: com o `filtrando` valendo só quando há
Grupo (`!nenhumGrupo && (…)`, o mesmo teste de hoje dentro dos parênteses), o vazio sem Grupo volta a oferecer o "Importar do
Canal" mesmo com filtro no endereço, e aí o `filtroNaUrl` de `tela-de-ferramentas.tsx` pode sair (sem ele, o ⋯ deixa de repetir o
botão do vazio). Até lá, os dois ficam como estão.

**Decisões para o dono vetar.**

- U-083: o sólido desligado neutro no CRM inteiro, pelo layout de `/crm`. Pede a reauditoria das telas do CRM na r3. Desfazer é tirar
  `[data-area="crm"]` do `:is()` e o `app/(shell)/crm/layout.tsx` (e o caso dos quatro invólucros de `wp6a-estilos.test.ts`). Fora de
  `/crm`, o fio da ficha da Tarefa conversacional fica com o desenho antigo (o último parágrafo deste bloco).
- U-207: o motivo comum uma vez no alto da lista e o cadeado nas desligadas, sem esperar a regra. Com UMA desligada só, ela também ganha
  a nota no alto (o motivo deixa de ficar só no `title`, que o ponteiro nem alcança). Liberar "negado" fica com o dono e o domínio.
- U-138: "Concessão" fica nos títulos e nos itens do ⋯ ("Revogar a Concessão?", "Concessão revogada.", o glossário da Frente D); a
  descrição do Assistente padrão e o nome "Agente do pipeline" são dado e não mudaram; o terceiro caso do "Quem agiu" e a frase do Papel
  pela regra B76 ("nunca herda o acesso do Proprietário"); "as próprias permissões" nos dois casos sem Membro.
- U-158: com Grupos, o "Novo Link de Captação…" continua no ⋯; sem Grupo, o cabeçalho fica só com "Novo Grupo", salvo com filtro dos
  Grupos no endereço, em que o ⋯ inteiro fica (é o único caminho para importar enquanto a `aba-grupos.tsx` não muda).
- U-045: os textos do Formulário da Solicitação de pagamento ficam como o domínio os grava; a tela só tira o código de regra, e só da
  ajuda que traz um código de regra forte (RN-, INV-, DO-): a ajuda do autor chega como ele a escreveu.
- r2-ia-2-01: o lado de agora como preferência vale para todo flutuante, inclusive as Dicas; e a busca embaixo da lista em toda lista
  aberta para cima (também no `MultiSelect abrirParaCima` do compositor), com a primeira opção no alto, longe da busca.
- r2-crm-1-01: o selo do provedor só quando acrescenta ao rótulo; a faixa só com estado que pede atenção.
- U-019: a trilha também no carregando e na falha do Canal.

**Fica para a r3, no navegador.** As medidas que o jsdom não faz: o nome sem reticências e o detalhe na segunda linha no Tipo da Nova
Fonte, no De modelo, na Lista da Nova Automação e na Ferramenta da Ação (U-129) e no Registro da Âncora (U-135), a 1366x768 e a
1920x1080; a caixa de busca parada ao digitar "TESTE" na Lista da Nova Automação e "Mesclar" no Permitir Ferramenta (r2-ia-2-01); o
"Formulário de cadastro" inteiro no gatilho e na lista (U-159); os três cabeçalhos do editor de Automação com a mesma altura em
`/ia/automacoes/aut_cp_a2` (r2-ia-1-01); `/crm/caixa-de-entrada/configuracoes/canais/conectar/inexistente` mostrando o não suportado
com o app rodando (U-142); e a reauditoria do CRM com o Enviar neutro (U-083), que olha também o Enviar do fio na ficha da Tarefa
conversacional, fora de `/crm` e ainda roxo a 40 % com a janela fechada (o último parágrafo deste bloco). O app não foi aberto num
navegador nem num leitor de tela real nesta passada; a única medida em navegador é a da largura da nota do `StatusPicker`, numa
réplica (acima).

**O ambiente do portão.** A suíte da base (antes de qualquer edição) tinha uma falha: `app/(shell)/notificacoes/notificacoes.test.tsx`,
"sem novidade, a aba diz isso e leva às vencidas" (`expected 1 to be greater than 1`). Ela depende da hora: o seed ancora as datas às
09:00 UTC do dia (`BASE` em `packages/dominio/src/seed.ts`), e antes disso uma das vencidas do Thiago ainda não venceu. Com o relógio
do processo adiantado 6 h, o arquivo passa inteiro (conferido). O arquivo é do P3-2 e não foi editado aqui. Depois das correções da
revisão, a suíte inteira foi rodada de novo depois das 09:00 UTC, sem relógio adiantado: 251 arquivos e 3.095 testes, todos verdes.

**Depois da revisão: o Enviar fora do CRM (U-083).** O Enviar neutro vale pela rota (o invólucro de `app/(shell)/crm/layout.tsx`),
não pelo componente. O mesmo `ConversationThread` é também o fio da ficha da Tarefa conversacional (`features/estrutura/tarefa-completa.tsx`,
o import da linha 98), que abre em `/estrutura/listas/<lista>?tarefa=<id>` (o `TaskPanel`) e em `/estrutura/tarefas/<tarefa>`, fora
do invólucro: com a janela de 24 h fechada, o mesmo Enviar fica cinza na Caixa de Entrada e segue roxo a 40 % na Tarefa. Fica assim
nesta passada, como decisão para o dono e nota para a fusão, e a reauditoria do U-083 na r3 olha as duas telas. Se o dono quiser o
mesmo desenho na Tarefa, quem fecha é o P3-3, dono de `features/crm/conversation-thread.tsx`: um invólucro `display: contents` com
`data-area="crm"` na raiz do `ConversationThread` (sem caixa, transform, overflow nem container: a Lei 2), e não este grupo. O resto do
que a revisão achou está nos itens de cima: U-045 (a ajuda do autor), U-158 (a exceção do filtro) e U-138 (as duas frases do "Quem
agiu" e a nota do Papel).

<!-- Terceira passada · P3-2 (casca: título da aba, foco na tela nova, trilha do cabeçalho, relógio da tela, Minhas Tarefas, Início e robô). Bloco acrescentado no fim; nada acima mudou. -->

## Terceira passada · P3-2: casca, título da aba, foco, trilha, relógio da tela, Minhas Tarefas, Início e robô

**O relógio da tela (r2-trabalho-1-1-01).** `features/shell/agora-da-tela.ts` (`useAgoraDaTela`, no fim do barril; só importa o
React): um instante guardado no módulo, lido por `useSyncExternalStore`, que se renova na virada de cada minuto do relógio (um
`setTimeout` alinhado a `60_000 - Date.now() % 60_000` e reagendado). O `visibilitychange` com a aba visível e o `focus` da janela
renovam SÓ quando o minuto já virou desde o instante guardado (`renovarSeOMinutoVirou`), e então reagendam a virada, que atrasa
com a aba escondida e para com a máquina dormindo. No mesmo minuto não renovam: a conta é por minuto, nada que a tela mostra
mudaria, e cada volta à janela (alt+tab, clique vindo de outro programa, troca de aba) redesenhava a casca inteira (a barra, a
`Navegacao` com a árvore de Espaços sem `memo`) e a tela aberta que lê o relógio (Minhas Tarefas refaz os recortes sobre milhares
de Tarefas), o contrário do que o U-095 busca (achado da revisão da terceira passada). O timer e os ouvintes só existem com
alguém lendo. O módulo sobrevive entre uma casca e outra, então o instante guardado
pode ser velho: sem ninguém inscrito, a LEITURA o renova (no máximo uma vez por segundo, `LEITURA_ESTAVEL`, porque o React lê o
instantâneo duas vezes seguidas e quer o mesmo objeto), e a primeira inscrição só o troca se o minuto virou entre o desenho e
ela. Renovar na inscrição, como o diagnóstico propunha, redesenhava a casca inteira logo depois de montar (a árvore de Espaços
junto): o `mover-conteiner-dialog.test.tsx` passou de 15 s para 39 s e estourou o prazo de um caso na suíte cheia, e voltou aos
15 s com a renovação na leitura. O instantâneo do servidor é o mesmo instante: nada que dependa de hoje sai antes da hidratação.
Leem dele a barra
global (o selo de Minhas Tarefas), `useNotificacoesDoMembro` (o sino, o selo do painel, a página de Notificações e a resposta "O
que espera por mim?"), o Resumo do Início (era um `setInterval` próprio), o robô (`useRespostaDoRobo` contava com `new Date()` na
hora da pergunta) e Minhas Tarefas (o `now` da chegada). A causa da r2 não era o firewall nem duas derivações diferentes: era o
instante. A casca, que nunca remonta, fixava o agora na montagem, e numa aba aberta de um dia para o outro o selo, o sino e uma
das respostas ficavam no dia anterior (87) com o card Vencidas e a outra resposta já no novo (104). Um prazo com hora que vence no
meio do minuto entra na conta na virada seguinte, junto com o card. A casca redesenha uma vez por minuto (barra, painel e quem
lê as notificações).

**O balão do robô (r2-trabalho-1-1-02 e r2-trabalho-1-1-03).** O `log` é o `div` que rola (`.balao-do-robo-lista`, com o papel, a
região viva, o nome, o `tabIndex` e o `id` do `aria-controls` do "Recolher" de antes), e dentro dele as trocas são um `ol` sem
papel (`.balao-do-robo-trocas`, com o espaço entre elas que era o `gap` da lista; bloco no fim de `componentes.css`, em `@layer
components`): o `ol` com `role="log"` apagava a lista (cada `li` órfão, `listitem` no axe) e `log` não é papel permitido em
`ol`. A lista ficava com a última linha cortada quando os chips das sugestões entravam depois da fala (e quando o balão encolhe
ao seguir a cabeça): agora uma ref `noFim`, medida no `onScroll` da caixa, mantém no fim quem estava lá, por um `useLayoutEffect`
em `[comSugestoes]` (no mesmo commit dos chips, antes de pintar) e por um `ResizeObserver` na caixa e na lista (protegido por
`typeof`). Quem rolou para reler fica onde está. As sugestões são calculadas antes do `return null` (o efeito é um gancho).

**O título da aba tem um dono só (U-063, as partes 1 e 2).** `TituloDaAba` devolve `<title>{titulo}</title>`: o React o leva ao
head, troca o texto no lugar a cada tela e o tira quando a casca sai. Antes a casca escrevia `document.title` por efeito e o Next
mantinha o "N1 Digital" do metadata da raiz como outro `<title>` do React, montado de novo a cada navegação NA FRENTE do primeiro:
a aba voltava a "N1 Digital" e sobrava um título velho no head. `app/(shell)/layout.tsx` exporta `metadata = { title: null }`
(no Next 16 o título resolvido vazio não gera `<title>`: `resolveTitle` dá `absolute: ""`), e o "Servidor indisponível", que o
mesmo layout devolve sem a casca, traz o próprio `<title>` (`TITULO_DO_SERVIDOR_INDISPONIVEL`). `MARCA` segue exportada de
`titulo-da-aba.ts` com o mesmo nome. **O selo saiu do `<h1>`** (`design/tela.tsx`, `CabecalhoDeTela`): o h1 tem só o título e
o selo é o irmão seguinte dele, num `div` que leva a letra que o h1 levava (`app-md`, a cor e o peso 600; o h1 herda, e o selo
herda como herdava). O grupo era um `span` na primeira versão, e todo cabeçalho de tela saía com HTML fora da norma (um `h1`
dentro de `span`, que só aceita conteúdo de frase; o validador do W3C acusa, o React e os testes não): o `header` aceita fluxo, e o
desenho não muda (achado da revisão). O nome do título deixou de ser "Assistente padrão v1 Assistente padrão" e "Etapa de teste
Aberto". Vale para toda tela com `seal`. Quem procura o selo procura no cabeçalho (`closest("header")`), não dentro do h1.

**O painel (U-137, U-019).** O rótulo de grupo some quando o assunto tem uma tela só com o mesmo nome (hoje só Painéis: o link
"Painéis" aceso, sem o "Painéis" repetido em cima); a regra é genérica. Em `/ia/chat/<id>` de uma Sessão que não é linha da árvore
(não existe, foi à lixeira ou é de outro Membro, as mesmas condições da `ChatTree`), o Chat acende (`chatSemLinha`, um seletor de
`useData` na `Navegacao`). A Sessão de Chat não encontrada ganhou a saída "Ir para o Chat" e "Buscar" (`variant="ghost"`), o
mesmo par do não encontrado da Estrutura. O item "Meus negócios" (`href: "/crm/negocios?meus=1"`) não mudou.

**O foco que cai volta ao título (U-004, a parte a).** Em `useFocoNaTelaNova`, o título só conta como focado quando
`document.activeElement` é ele; senão, uma nova tentativa no quadro seguinte (uma só) e a cada mutação. Dentro da janela de
`--dur-navegacao-max` e sem gesto da pessoa (`focusin` noutro nó ou `pointerdown`, como antes), toda mutação do `<main>` que
encontra o foco caído (`focoCaiu`) o devolve ao `h1` atual, saia o título antigo ou não. A r2 mediu o `<body>` 2,5 s depois de
abrir duas fichas de Contato no Chrome; o gatilho exato não apareceu na leitura do código, e a recuperação agora não depende de
como o foco caiu.

**Quem redesenha quando a navegação é marcada (U-095, a parte 2).** `useNavegar` devolve só `[navegar]` e não assina mais a
navegação (o Ensaiar do Agente, o único que lia o `pendente`, chama `useNavegando()`). O `<main aria-busy>` e o
`CarregadorDeIcones` moram em `ConteudoDaTela`, um componente pequeno que assina e recebe a tela como `children`: o `marcar` do
clique acende os dois sem redesenhar a tela, o trilho, o painel e a barra global. A `Navegacao` lê do alvo só a chave do trilho
pendente (`useDoAlvo`, novo em `navegacao.ts`: o valor simples que quem chama escolhe, e só a mudança dele redesenha quem lê),
`null` quando é a do assunto aberto: um clique dentro do CRM não redesenha o painel; para outro assunto, a luz e o pulso do trilho
continuam. `marcar`, `marcarSeMuda`, `useAlvo` e `useNavegando` ficaram com o nome e a assinatura de antes.

**Minhas Tarefas (r2-trabalho-2-2-02, U-017).** `valorNaTela` (`barra-global.tsx`) devolve o recorte inicial para todo recorte
das minhas: o item acende no painel e na barra em Abertas, Vencidas, Hoje, Esta semana e Atribuídas a mim, e não em "Todas que eu
vejo" (a mesma conta nos dois, `parametrosDoItemValem`). Em "Atribuídas a mim" (`estrutura/tarefas/page.tsx`,
`abertasAntesDasFechadas`) as abertas vêm primeiro (`recortes.abertas`, por vencimento) e as fechadas depois, da que venceu por
último para a mais antiga, as sem vencimento no fim; com "Prioridade" ou "Título", as fechadas continuam depois das abertas
(cada grupo na ordem pedida). As mesmas Tarefas, a mesma contagem da aba; o domínio não mudou.

**O robô sobre dado tabular (U-001).** `controleSob` (`robo-flutuante.tsx`) conta também o dado tabular sob o círculo
(`DADO_TABULAR`: `tbody tr` e `[data-grade-de-dados]`, ao lado de `USAVEL`); a área das barras da Linha do tempo
(`planning-views.tsx`) declara `data-grade-de-dados`. Nas telas de tabela o robô fica escondido enquanto há linhas por baixo e
volta no fim, na reserva. O texto solto fora disso continua não contando, o CSS do robô não mudou e ele continua sendo o link para
o Início.

**A faixa de rolagem de cima (U-034, só o indicador).** A causa da "barra 0" da r2 é o harness, não o app: `ui-audit/lib/sessao.mjs`
lança o Chrome pelo Playwright em headless, e o Playwright acrescenta `--hide-scrollbars` a todo lançamento headless
(`playwright-core/lib/coreBundle.js`); com essa flag o Chrome não cria barra nenhuma, nem a nativa nem a do `::-webkit-scrollbar`
(a revisão notou que a foto 0043 da r2 também não mostra a barra do painel, que estava rolado). A primeira versão desta passada
atribuía o 0 à barra nativa "de sobreposição" do Windows, o que é falso (achado da revisão): medida no Chrome
158 desta máquina, lançado como o harness e sem a flag, a barra nativa fina da faixa de antes (`scrollbar-width: thin`) tem 10 px e
não é de sobreposição; com a flag, ela e qualquer outra dão 0. Por isso o indicador agora é DESENHADO pela própria `RolagemNoTopo`
(`design/tela.tsx`) e não depende da barra do navegador, que também só aparece com o ponteiro em cima onde é de sobreposição (o
macOS, o Firefox no Windows 11): um `.rolagem-no-topo-indicador` (`aria-hidden`, `hidden` junto com a faixa) com o trilho
`--rolagem-trilho` e, dentro, o `.rolagem-no-topo-polegar` `--rolagem-polegar` (3:1 ou mais contra o trilho sobre a página; o do
sistema, `--linha`, mal se via), cujo começo e tamanho são a fração à vista do corpo (`scrollLeft`, `scrollWidth` e
`clientWidth`), escritos direto no nó (`margin-left` e `width` em %) na mesma medida do efeito de layout e do `ResizeObserver` e
no `onScroll` dos dois lados, sem desenhar o React de novo a cada rolagem. O indicador vem ANTES da faixa que rola, sem posição,
sem transform e com `pointer-events: none`, e a margem de baixo negativa dele (`calc(-1 * var(--rolagem-faixa-h))`) leva a
faixa para cima dele: onde o navegador desenha a barra da faixa, ela pinta por cima do indicador, do mesmo tamanho, com o mesmo
polegar (o `--rolagem-polegar-hover` no hover) e o trilho transparente, e é ela que se arrasta; onde não desenha, o indicador
mostra onde se está. As regras moram no fim de `componentes.css`, FORA de camada como a de base e com dois seletores de classe (o
`controles.css` vem depois no `globals.css`); a faixa não pinta mais fundo próprio (somaria outra camada da cor translúcida do
trilho) e o Firefox recebe `scrollbar-color: var(--rolagem-polegar) transparent`. A altura `--rolagem-faixa-h` passou a 10 px
(`0.625rem`), a da barra nativa fina de antes: a da primeira versão, `--barra-rolagem-w` (8 px), deixava a faixa 2 px mais fina
que antes. O `hidden`, o `aria-hidden` e o `tabIndex` da faixa e o corpo sem `sem-barra` não mudaram. **Para a r3:** com o harness
de sempre, a barra do navegador (`offsetHeight - clientHeight` da faixa) continua medindo 0, e é o esperado; o indicador se mede
pelo `.rolagem-no-topo-indicador` e pelo `.rolagem-no-topo-polegar`, e a barra do navegador só com
`ignoreDefaultArgs: ["--hide-scrollbars"]` no `chromium.launch`. Vale também para o "barra 0 px" das outras medidas da r2 (a
Tabela das contas, a lista de Status das Configurações).

**A trilha do cabeçalho (r2-crm-1-02, U-180 parte 2).** O `path` do `PageHeader` é a `TrilhaDoCabecalho`
(`features/shell/trilha-do-cabecalho.tsx`, fora do barril; em `ui.tsx` só mudaram o `span` da trilha e o import): o teto é
`--trilha-max-w` (24rem, que cresce nos degraus com o texto do `app-meta`: 26, 28,5 e 30,5rem; não confundir com `--trilha-w`, a
largura do trilho de assuntos) no lugar do `max-w-64`, e o `title` com o texto inteiro só quando corta (`estaCortado`, lido de
`design/texto-truncado.tsx`, no efeito de layout, num `ResizeObserver`, num `MutationObserver` para o texto que muda com a trilha
já no teto, e quando as fontes chegam). O alvo de 24 px dos links (`--alvo-minimo: 1.5rem`): a linha da `.trilha-do-cabecalho` é
a do alvo (`line-height: var(--alvo-minimo)`), e cada link é um `inline-block` preso ao topo da linha (`vertical-align: top`) com a
linha do `app-meta` (`--app-xs-lh`) e o respiro `calc((var(--alvo-minimo) - var(--app-xs-lh)) / 2)`: a caixa do link é a linha
dele mais o respiro, 24 px em todo degrau (16 + 4 + 4, 18 + 3 + 3, 20 + 2 + 2 e 22 + 1 + 1), e o cabeçalho não muda (44, 52, 56 e
62 px, o `--cabecalho-tela-h` de cada degrau). A primeira versão dava o mesmo respiro à trilha e ao link INLINE, e não chegava lá
(achado da revisão): a caixa de um inline tem a altura da letra, uns 1,21em no Inter, e não a da linha, e o link ficava com 19 a 21
px no Inter e encolhia nos degraus maiores (medi 23, 22, 21 e 21 px com a Segoe UI, a letra que a página de prova teve sem o Inter
do `next/font`; a caixa nova não depende da letra). O custo, que a revisão
previa: o link que não cabe no teto some inteiro na reticência, em vez de cortado no meio ("Espaço de Trabalho de Produto e
Tecnologia › …", com o resto do teto vazio), e o `title` da trilha traz o texto inteiro.

**Testes.** Novos: `features/shell/agora-da-tela.test.tsx` (relógio falso: a virada do minuto e a da meia-noite; a volta à aba e
o foco num minuto novo, que renovam e reagendam a virada, e no mesmo minuto, que não redesenham quem lê; o primeiro desenho já com o
agora e sem redesenho na inscrição, o mesmo objeto para dois leitores e nenhum timer nem ouvinte sem leitor),
`features/shell/navegacao-sem-redesenho.test.tsx` (o `marcar`
não redesenha quem só usa `useNavegar`, acende o `aria-busy` e o carregador sem redesenhar a tela, o painel e a barra no mesmo
assunto, e pulsa o trilho noutro), `features/shell/trilha-do-cabecalho.test.tsx` (o `title` só quando corta, pelo
`ResizeObserver` e pelo `MutationObserver`; o teto por token; a linha da trilha no alvo e o link `inline-block` com a linha do
`app-meta` e o respiro, e a conta em cada degrau; o selo fora do título pelo `PageHeader`), `design/cabecalho-de-tela.test.tsx` (o
h1 só com o título, o selo irmão dele, o grupo num `div` e nenhum h1 dentro de conteúdo de frase), `design/rolagem-no-topo.test.tsx`
(o contrato da faixa; o indicador antes dela, fora da leitura e escondido com ela; o polegar com a fração à vista, seguindo a
rolagem dos dois lados e o `ResizeObserver`; as regras do indicador e da faixa; a altura de 10 px e o contraste dos tokens),
`app/(shell)/metadados-da-casca.test.ts` (o título nulo, e o resolvedor do Next que
não gera `<title>` com ele) e `app/(shell)/estrutura/tarefas/atribuidas-a-mim.test.tsx` (a ordem, a contagem e a Prioridade, e a
aba Vencidas que acompanha a virada do dia sem remontar). Casos novos: `casca-wp2.test.tsx` (um `<title>` só no head, também ao
sair da casca e voltar, e o do "Servidor indisponível"; Painéis sem o rótulo repetido;
Minhas Tarefas acesa em vencidas, hoje, semana e minhas, e apagada na página da Tarefa; o foco que cai com o h1 na página e o
`focus()` que não pega na primeira vez; o Chat aceso na Sessão que não existe), `use-notificacoes.test.tsx` (a meia-noite e a
volta à aba sem remontar), `inicio-no-crm-novo.test.tsx` (o selo da barra, o card Vencidas e as duas respostas do robô com o
mesmo número antes e depois da virada do dia, e o prazo com hora que vence no meio do minuto entrando nos quatro juntos, na virada
seguinte, mesmo com a tela redesenhada no meio dele), `balao-e-caixa-do-robo.test.tsx` (o log é um `div` com a lista dentro; os chips que
entram, a caixa que encolhe e quem rolou para cima), `robo-flutuante.test.tsx` (a linha de tabela e a grade de dados contam; a
Linha do tempo declara a grade; com o robô montado, a linha o tira da frente e a reserva o devolve) e
`nao-encontrado-sem-eliminacao.test.tsx` (a saída da Sessão). Mudaram de propósito: `pagina-do-espaco.test.tsx` e
`notificacoes.test.tsx` procuram o selo e a contagem no cabeçalho (`closest("header")`), não dentro do h1 nem no pai dele. E, em
`notificacoes.test.tsx`, "sem novidade, a aba diz isso e leva às vencidas" falhava ANTES desta passada entre as 21 h e as 6 h de
Brasília (o seed vence as Reuniões do Thiago às 9 h UTC; antes disso ele tinha uma vencida só, e o caso pede o plural): o caso
passou a dar duas vencidas ao Thiago de propósito, e o que ele prova não mudou. Checagem de mutação: 30 trocas, uma por correção
(cada leitor do relógio de volta ao `new Date()`, a leitura que não renova, o foco da janela, o efeito dos chips, o
`ResizeObserver` do balão, a lista sem papel, o título por efeito, o título do servidor indisponível, o metadata com título, o
selo dentro do h1, o rótulo repetido, as duas recuperações do foco, o Chat apagado, as três assinaturas da navegação, só
"Abertas" acendendo, o robô sem o dado tabular e a Linha do tempo sem a grade, as três de Minhas Tarefas, as três da trilha e a
faixa com a barra nativa): todas derrubaram o teste delas, e os arquivos voltaram idênticos (sha1). Na correção da revisão, mais
14 trocas (o foco da janela e a volta à aba sem a conta do minuto, cada um de volta ao `renovar`, e a virada que não é
reagendada; o grupo do h1 de volta a `span`; o polegar que não é medido e o que não segue a rolagem; o indicador sem o `hidden`; o
link da trilha inline e a linha da trilha sem o alvo; o indicador que recebe o ponteiro; a faixa que não sobe por cima dele e a que
pinta trilho próprio; a faixa de 8 px): todas derrubaram o teste delas, e os arquivos voltaram idênticos (sha1).

**Para a fusão, testes de outros grupos que quebram com o comportamento novo (U-063, o selo fora do h1), como o plano previa:**
`features/estrutura/pagina-da-lista-wp4.test.tsx` ("a faixa diz «só leitura» com a volta…", o `within(h1).getByText("arquivada")`
da linha 533, do P3-4) e `features/estrutura/container-settings.test.tsx` (o `seloDoTitulo` da linha 625, que procura `.selo`
dentro do h1, nos casos do U-272, do P3-6). Os donos trocam a busca pelo `closest("header")`, que vale antes e depois da fusão.
São as duas únicas falhas da suíte neste worktree (3.122 casos passam depois da correção da revisão). Conferido sem deixar edição,
na primeira versão: com a troca dos donos aplicada por um instante nos dois arquivos, os 76 casos deles passam, e os arquivos
voltaram idênticos (sha1). O grupo do título passar de `span` a `div` não muda isso: o `closest("header")` acha o mesmo cabeçalho.

**Decisões para o dono vetar.** As aplicadas pelo plano: Minhas Tarefas acende em todo recorte das minhas e não em "Todas que eu
vejo" (r2-trabalho-2-2-02); o robô some também sobre linha de tabela e grade de dados e continua sendo o link para o Início
(U-001); o indicador de rolagem visível, parte do quadro compacto aprovado (U-034); as fechadas ficam em "Atribuídas a mim",
depois das abertas (U-017). As desta passada: (1) o relógio renova também no foco da janela e na volta à aba, e não só na virada
do minuto, mas só quando o minuto já virou (no mesmo minuto, nada redesenha); (2) em "Atribuídas a mim", as fechadas vêm da que
venceu por último para a mais antiga, as sem vencimento no fim, e
seguem depois das abertas também em "Prioridade" e em "Título" (o diagnóstico deixava a mistura nessas ordens como risco); (3) o
teto da trilha cresce nos degraus (26, 28,5 e 30,5rem), proporcional ao texto do `app-meta`; (4) o foco do título tenta de novo
uma vez no quadro seguinte e depois só a cada mutação, e os gestos que encerram a recuperação continuam sendo o `focusin` noutro
nó e o `pointerdown` (o teclado e a roda, não: a roda não move o foco, e o título que o perde depois dela volta a recebê-lo); (5)
o Chat acende também na Sessão de outro Membro compartilhada com quem olha (ela não é linha da árvore); (6) o indicador de rolagem
é desenhado pela `RolagemNoTopo`, por baixo da barra do navegador (o caminho (a) da revisão, e não só a barra do navegador com a
medida da r3 trocada), com 10 px, a altura da barra nativa fina que a faixa mostrava antes (a primeira versão tinha 8 px, a da
barra do sistema), o polegar `--neutro` e o do hover `--texto-3`; (7) o título do "Servidor indisponível" é "Servidor
indisponível · N1 Digital"; (8) o link da trilha que não cabe no teto some inteiro na reticência, o custo do alvo de 24 px (o
`title` traz a trilha inteira).

**Fica com outros grupos, com o dono ou com o backend.** U-063 (3), as telas de entrada: P3-6. U-004 (b), a trilha das fichas do
Contato e do Funil: P3-3. U-019, o Canal (P3-1), a Fila e os 404 do Negócio, do Funil, do Contato e da Empresa (P3-3), a Tarefa e
a conta (P3-5), e o verbo de "sair de vez", que fica com o dono. U-095 (1), o `aoNavegar` e a engrenagem: P3-3. U-034, o cartão
compacto (P3-5) e as colunas recolhidas (P3-4). U-180 (1), o cabeçalho comum da lente: P3-4. U-137, criar Painel: uma operação
de domínio nova, com o dono e o backend (o vazio já diz que criar ainda não está disponível).

**Provado num navegador (na correção da revisão).** No Chrome 158 desta máquina, lançado como o harness (Playwright, headless,
`channel: "chrome"`, os mesmos `args`), com e sem `--hide-scrollbars`, numa página de prova fora do repositório com o CSS real
(o `globals.css` compilado pelo `@tailwindcss/postcss`) e os componentes reais (`CabecalhoDeTela`, `TrilhaDoCabecalho` e
`RolagemNoTopo`, empacotados pelo Vite; o `PageHeader` copiado de `ui.tsx`), em 1366, 1536, 1920 e 2560 px: os links da trilha com
24 px em todo degrau, e o ponto 1 px abaixo do topo e 1 px acima do pé de cada um é o link; a trilha com 24 px e o cabeçalho com
44, 52, 56 e 62 px, os de antes; a regra da primeira versão, no mesmo navegador, dava 23, 22, 21 e 21 px. A faixa com 10 px e o
indicador com 10 px e à vista nos dois lançamentos; a barra do navegador da faixa com 0 px com a flag e 10 px sem ela, a mesma altura
do indicador e o mesmo topo; o polegar com 577,69 px (1.054 × 1.054 ÷ 1.923) e encostado na direita com o corpo rolado até o fim;
o ponto no meio do polegar é a faixa (o indicador não pega o ponteiro); sem a flag, o arrasto do polegar da barra rola a faixa e o
corpo juntos e o polegar desenhado segue (219 px de rolagem, polegar a 120,03 px), e o hover clareia o polegar. A faixa só com a
regra de base dá a barra nativa fina com 10 px sem a flag e 0 com ela. Fotos conferidas: com e sem a flag, a faixa é a mesma.
Visto também: o anel de foco dos links da trilha é cortado em cima e embaixo pelo `truncate` da trilha, igual antes desta passada
(o anel passa 4 px da caixa do link, e a trilha corta na própria caixa).

**Sem prova no navegador.** O `<title>` na carga completa, na navegação suave, no voltar e avançar, numa página pública e de
volta, e com o servidor indisponível (e se a casca sai no HTML do servidor: se não, a aba mostra o endereço até a hidratação); a
faixa e a trilha no app de verdade (com o Inter, nas telas do Quadro e dos formulários de conexão) e no Firefox; o relógio que não
redesenha no alt+tab dentro do mesmo minuto; o foco nas fichas de Contato abertas pela lista em 1366; o balão no fim depois dos
chips; o robô nas listas da lente; e a tarefa longa do clique no build de produção (U-095), que fica para a r3. Isso foi provado
no jsdom e na leitura do CSS e dos tokens.

<!-- Terceira passada · P3-3 (CRM: Caixa de Entrada, Conversa, Configurações da Caixa, fichas do Contato e do Funil e os 404). Bloco acrescentado no fim; nada acima mudou. -->

## Terceira passada · P3-3: Caixa de Entrada, Conversa, Configurações da Caixa, fichas do Contato e do Funil e os 404

**O que é.** Os 15 itens do grupo P3-3 do plano da terceira passada (parte 1), só em `apps/web`, conferidos contra o
diagnóstico antes de mudar: as causas apontadas batiam com o código, e nenhuma precisou ser trocada. Uma nuance do U-083: o
diagnóstico previa que os casos do fio que digitam no campo do oficial (cnv_wpp e cnv_comercial, janela fechada e sem modelo)
quebrariam; no jsdom eles seguiam passando (o `fireEvent.change` escreve num campo desligado e o campo só se desliga depois
de os modelos chegarem), e foram revistos mesmo assim, para provar o que dizem. Cada correção tem teste que cai sem ela:
checagem de mutação com 28 trocas, uma por correção, e todas derrubaram os testes delas, com os arquivos de volta como
estavam. Nenhuma peça nova no barril, nenhum token e nenhuma regra de CSS (o "Salvo" do card Funil reusa `.etapa-salva`), e
nada nos arquivos compartilhados além deste bloco. A revisão do grupo achou cinco pontos, todos tratados abaixo: o verbo
"reabrir" com dois sentidos na Conversa (U-083 com U-107), as pílulas do U-098 sem corte, ramos de `filtrosDaLinha` sem
teste, a frase do Papel repetida no ⋯ das fichas (r2-crm-2-01) e a Conversa de Grupo, que ficou fora (só registrada). As
correções da revisão passaram por mais 14 trocas na checagem de mutação, e todas derrubaram os testes delas.

**Caixa de Entrada e fio.**
- **U-083 (só o campo).** `conversation-thread.tsx`: o campo de escrever se desliga também numa Conversa que JÁ existe
  quando o Canal impede o envio (`campoLigado = Boolean(canal) && avisoDoCompositor === undefined`): a janela fechada do
  Instagram, que só o Contato reabre, e o WhatsApp oficial sem Mensagem de modelo aprovada. Sem Conversa é a conta de antes
  (`semComoComecar`). O placeholder diz o porquê em poucas palavras ("Só o Contato pode começar esta Conversa", "Aguardando o
  Contato escrever", "Sem Mensagem de modelo aprovada para enviar"). O do meio, o da Conversa que já existe e que só o
  Contato destrava (o Instagram), não usa o verbo "reabrir" (revisão): na Conversa resolvida com a janela fechada, o
  "Reabrir" do cabeçalho (U-107) reabre o ATENDIMENTO e fica ligado, e um "Só o Contato pode reabrir esta Conversa" logo
  abaixo dele o contradizia. A frase do aviso vem do domínio (`fraseDaJanelaBloqueada`, em `packages/dominio`: "…só ele
  pode reabrir a conversa.") e continua com o verbo: trocá-lo é do dono do domínio. O aviso acima do campo continua a
  descrevê-lo (`aria-describedby`), a tecla do compositor não o alcança nem é anunciada nele, e o rascunho guardado do par
  Contato × Canal fica no campo desligado e volta a valer quando o Contato escrever. Onde só sai Mensagem de modelo
  (`exigeModelo`), o texto livre nunca sai: o campo também fica desligado enquanto os modelos carregam ("Carregando as
  Mensagens de modelo…") e depois vira o seletor ou continua desligado, em vez de se desligar com o foco dentro quando a lista
  chega vazia (um passo além do diagnóstico, que só pedia `avisoDoCompositor === undefined`). O Enviar neutro é do P3-1.
  Testes: (64), que também confere o placeholder sem "reabr", e os novos (64b) e (64c) de `conversation-thread.test.tsx`; o
  (12) e o (4) do 7.3.5 deixaram de digitar no campo e conferem o desligado; o (69) passou a usar o Comercial não oficial (no
  oficial sem modelo, provaria o foco num campo que não recebe texto). O (73) e o (F7) continuam.
- **U-095 (só a parte 1).** `design/dica.tsx`: o `BotaoDeIcone` de link ganhou `aoNavegar?`, repassada ao `onNavigate` do
  `Link` interno (o externo, uma aba nova, não a usa); a variante de botão e a `Dica` não mudaram. A engrenagem
  "Configurações da Caixa de Entrada" passa `aoNavegar={() => marcarSeMuda(...)}`: a barra de rota acende como nos cartões.
  `design/dica.test.tsx` ganhou um dublê do `next/link` que só vale para o link com `onNavigate` (o `Link` de verdade só o
  chama dentro do App Router); todo outro link do arquivo segue sendo o `Link` de verdade. Testes: D14b e o caso novo de
  `caixa-marca-navegacao.test.tsx`.
- **U-098.** `inbox-columns.tsx`: `filtrosDaLinha` (exportada) dá o Estado (o rótulo de `STATES`), o Canal (o nome, com
  "Canal: nome · provedor" no `title`) e a Fila (o nome, ou "Sem Fila") que valem; cada um é uma `Pilula` neutra na linha do
  resumo, antes do "Limpar filtros", sem × (as saídas seguem sendo o "Limpar filtros" e o diálogo Filtros). O vazio com filtro
  diz quais ("Filtros: Canal Suporte · Sem Fila"). O escopo não entra: o título da barra já o diz. O Canal sem a lista ainda
  diz "Canal: carregando…", a lista que falhou "Canal: não foi possível ler agora" (os dois dizem só "Canal" na frase do
  vazio), o id fora da lista dos ativos "Canal não encontrado", e a Fila que o Espaço não tem, "Fila não encontrada". Sem
  filtro, a linha é a de antes ("2 Conversas · mais antigas primeiro"). A pílula não passa da linha (revisão): o nome do
  Canal e o da Fila vão a 200 caracteres e a coluna tem 24rem, então a fileira e cada pílula levam `min-w-0 max-w-full` e o
  rótulo mora num `TextoTruncado` (do barril, com a entrelinha `--app-xs-lh` para o corte não comer acento), que corta com
  reticências e põe o rótulo inteiro na dica, com o provedor no Canal, como o cartão da mesma lista já cortava o nome.
  Testes, no fim de `inbox-columns.test.tsx`: os dois casos da linha e do vazio; os ramos sem nome, direto na função
  exportada (a lista a caminho, a lista que falhou e a Fila que o Espaço não tem); a frase do vazio com a lista dos Canais
  ainda a caminho ("Filtros: Canal · Sem Fila", e o nome quando ela chega); e o nome longo, com a medida simulada (o jsdom
  não mede) e a dica com o rótulo inteiro.
- **U-099.** `inbox-columns.tsx`: `ListaDaCaixaEmErroContext` e `useListaDaCaixaEmErro()`. O `InboxColumns` guarda o
  estado, a `ListaDaCaixa` o informa por efeito quando mostra o estado de erro (`emErro && !lista.carregada`) e o provedor
  envolve só a terceira coluna (sem caixa nova no DOM). `caixa-de-entrada/page.tsx`: o título fica só com o recorte também
  com a lista em erro, como já ficava com as contagens em erro. Fora da Caixa o contexto é `false`. Teste: o (22c), com uma
  sonda das duas contagens no mesmo cache (prova que elas chegaram e que, sem a regra, o título diria "21 Conversas
  aguardando resposta").
- **U-125.** `avatar-do-contato.tsx`: `decorativo?` (a raiz `aria-hidden`, sem o nome em `sr-only` nem o `title`); o cartão
  da lista o passa. O rosto do Grupo, o "?", o cabeçalho da Conversa e o painel do Contato não mudaram (a prop serve lá se a
  reauditoria pedir). Testes: `avatar-do-contato.test.tsx` e o U-125 de `inbox-columns.test.tsx` (o nome do Contato uma vez
  no nome do link; no jsdom, sem CSS, os pedaços inline do cartão se juntam sem espaço, e o teste conta o nome, não a
  separação).
- **r2-crm-1-05.** `coluna-do-contato.tsx`, só classes: `ul` com `gap-x-2 gap-y-1`, `li` com `min-w-0` (sem
  `justify-items-center`), a ação (o link, o `a`, o botão e o `span` da indisponível) com `w-full min-w-0`, e o rótulo sem
  `truncate`, centrado e quebrando no espaço (`break-words` só como rede para a palavra que não cabe). Nada de transform.
  Teste das classes em `caixa-marca-navegacao.test.tsx`; a medida a 1366 e 1920 px é da r3.

**A página da Conversa.**
- **U-107.** `[conversa]/page.tsx`: Resolver (ou Reabrir, na resolvida) saiu do ⋯ e é a secundária do cabeçalho
  (`AcaoDoCabecalho`, ícones `CircleCheck` e `RotateCcw`), com os mesmos motivos de antes (a lixeira, o Papel) e o mesmo
  `agir`: a ordem é Atribuído, Dados do Contato, Resolver e o ⋯. Secundária, não primária: o sólido da tela é o Enviar do
  compositor. O ⋯ ficou com Criar Negócio…, Criar Tarefa…, Criar Tarefa avulsa…, Mover… e, depois do separador, Enviar à
  lixeira. `design/acoes-do-cabecalho.tsx` ganhou duas props opcionais, sem mudar quem não as passa (o P3-4 usa a API de
  hoje): `menuClassName?` no componente, repassada ao `ActionMenu` (a Conversa pede `min-w-60`, a largura do Ordenar da
  lista), e `chave?` na `AcaoDoCabecalho`, a chave estável da secundária cujo rótulo troca com o estado. A Conversa dá a mesma
  chave a Resolver e a Reabrir: quando a leitura nova chega, o botão que tinha o foco só troca de rótulo (com a chave pelo
  rótulo ele remontaria, e o foco cairia no `<body>`; no ⋯, o menu devolvia o foco ao gatilho). Testes: (2), (3), (5) e (17)
  de `pagina-da-conversa.test.tsx` passaram ao botão do cabeçalho; os casos novos (17b), a ordem, a variante e o desligado na
  lixeira, e (17c), o foco que fica no botão; o AC10 e o AC11 de `acoes-do-cabecalho.test.tsx`.

**Configurações da Caixa e a Fila.**
- **U-108.** `configuracoes/page.tsx`: o cartão do Canal ARQUIVADO (só mora na seção "Canais arquivados") não repete o selo
  "arquivado" nem a conexão "desconectada", que a seção já diz: a linha do provedor diz "arquivado em {data e hora}"
  (`fmt.instant(arquivadoEm)`; sem a data guardada, só "arquivado", nunca uma data inventada), o que separa os arquivados de
  mesmo nome e conta. O ativo ficou como estava. `selo-do-provedor.tsx`: "não oficial" no tom neutro, como "IMAP/SMTP", em
  toda tela que usa o selo (os cartões das Configurações da Caixa, a ficha do Canal, a página de conectar, o bloco do CRM da
  Tarefa, a tabela da Lista e o cartão conversacional); o laranja fica para "desconectada" (e para a "conexão simulada", que
  é alerta e não mudou). Teste novo em `configuracoes-da-caixa.test.tsx`; o (6) continua, e `ficha-do-canal.test.tsx` (do
  P3-1) rodou sem edição.
- **U-019 (a Fila).** `filas/[fila]/page.tsx`: a Fila não encontrada tem a trilha da ficha (Caixa de Entrada ›
  Configurações, `TrilhaDaFila`, a mesma nas duas) e "Voltar para Configurações". Teste: o (4) de
  `configuracoes-da-caixa.test.tsx`.

**As fichas e os 404.**
- **U-112.** `consentimentos-do-contato.tsx`: abrir "Registrar consentimento" leva o foco ao primeiro combobox do formulário,
  a Finalidade (um ref no `div` do formulário e um efeito em `registrando`, no molde do Identificador da ficha). Cancelar e
  Registrar continuam devolvendo o foco ao botão. Teste: o (t) do crm-43 de `ficha-de-contato.test.tsx`.
- **r2-crm-2-01.** `ciclo-de-vida.tsx` (`useCicloDeVidaDoRegistro`, as quatro fichas): quando o Arquivar e a destrutiva estão
  desligados pela MESMA frase (o Funil padrão, o Papel que não deixa), o Arquivar leva `motivoNaDica`: a frase fica à vista
  uma vez, sob a destrutiva, que é o último item, e o Arquivar a guarda no `title` e na descrição. Com frases diferentes,
  cada item diz a sua. A largura de 240 px que a auditoria sugeria ficou dispensável. A regra mora em `fraseUmaVezNoMenu`
  (exportada de `ciclo-de-vida.tsx`), que o gancho aplica ao Arquivar e as duas fichas que põem itens próprios no ⋯ aplicam
  a eles também (revisão): "Definir como padrão" e "Migrar Negócios" no Funil, "Mesclar com…" no Contato. Sem isso, para
  quem não tem o Papel, a frase dele seguia à vista três vezes no ⋯ do Funil e duas no do Contato. O Negócio e a Empresa só
  usam os itens do gancho. O `menuDesligadoPor` no ⋯ inteiro foi descartado: esconderia os itens, e a D-14 pede tudo
  desligado com o motivo, nunca escondido. Testes: em `ciclo-de-vida.test.tsx` (o gancho e a função), em
  `ficha-de-funil.test.tsx` (o Funil padrão e o Funil aberto pelo Membro sem o Papel) e em `ficha-de-contato.test.tsx` (o
  Convidado).
- **U-089 e r2-crm-2-02.** `ficha-de-funil.tsx`, a escolha (a): o `PainelDoFunil` não tem mais rascunho com botões. O Nome
  grava no blur e no Enter, a Descrição no blur, só o que mudou (aparado), e o Nome só se `validarNomeDeFunil` aceita; o
  `FUNIL_NOME_EM_USO` continua erro do campo, e a recusa no campo segura o blur seguinte até a pessoa mudar o nome. Esc volta
  ao valor salvo sem gravar e sem sair do campo (o Esc só fica no campo quando havia o que desistir). "Nome salvo" ou
  "Descrição salva" aparece por `--dur-aviso` (`lerDuracao(…, { medidor: true })`) numa linha sob a Descrição, com
  `.etapa-salva`. A base do "mudou?" é o que o servidor tem ou o que o painel acabou de gravar (`gravado`): o blur que segue
  um Enter não repete o PATCH enquanto a leitura nova não chega, e o mesmo valor não sai duas vezes em voo. Os campos
  acompanham o servidor sem remontar, como a linha de Etapa, e saiu a `key` que remontava o painel: o foco fica no campo. O
  sucesso não abre mais o aviso "Alterações salvas." (o "Salvo" está no lugar dele). Testes: o (n) reescrito e o novo (n2).
- **r2-crm-2-03.** `negocios/page.tsx`: o "Mostrar todos" da faixa desliga o filtro e leva o foco ao botão Meus (ref), que
  fica no cabeçalho, desligado. Teste: o crm-47 de `quadro-do-funil.test.tsx`, com a troca do endereço simulada.
- **U-004 (só a parte b).** `ficha-de-contato.tsx` e `ficha-de-funil.tsx`: `path` com o link "Contatos" (`/crm/contatos`) e
  "Funis" (`/crm/funis`), no molde do Negócio. O foco no `h1` (a parte a) é do P3-2. Testes nos arquivos de teste das duas
  fichas.
- **U-019 (os 404 do CRM).** O `PageHeader` do 404 diz o mesmo que o corpo: "Negócio não encontrado", "Funil não
  encontrado", "Contato não encontrado", "Empresa não encontrada" (era só o tipo). Testes: o 404 de
  `ficha-de-negocio.test.tsx`, o (l) de `ficha-de-funil.test.tsx`, `paginas-de-contato.test.tsx` e
  `paginas-de-empresa.test.tsx`.

**Decisões para o dono vetar.**
- U-089 (a): o card Funil grava ao sair do campo, como as Etapas e as chaves (a recomendada). Desfazer é voltar ao rascunho
  com Salvar e Descartar, e aí o foco do r2-crm-2-02 volta a ser um problema a resolver à parte.
- r2-crm-2-02: sai junto com o U-089 (a), sem Descartar nem a remontagem do painel.
- U-108: "não oficial" no tom neutro em toda tela; o laranja fica só para "desconectada" (a recomendada). A "conexão
  simulada" continuou em aviso, por ser alerta e não atributo.
- U-112: mantida a D-04 nesta rodada (a ficha do Contato segue sem Conversas, Tarefas e Reuniões).
- Da implementação: o "Salvo" do card Funil numa linha só, sob a Descrição, dizendo qual campo gravou ("Nome salvo",
  "Descrição salva"), em vez de um "Salvo" ao lado de cada campo; o sucesso do card sem o aviso "Alterações salvas."; os
  placeholders do campo desligado; o campo desligado também enquanto os modelos do oficial carregam; o vazio com filtro
  dizendo "Filtros: …" sem ponto final; o Canal ainda sem a lista dito "Canal: carregando…"; o arquivado sem a data dito só
  "arquivado"; Resolver e Reabrir com ícone e com a mesma chave (o mesmo botão nos dois estados).
- Da revisão: "Aguardando o Contato escrever" no lugar de "Só o Contato pode reabrir esta Conversa" (a outra saída sugerida
  era "Só o Contato pode retomar esta Conversa", que ainda lia como o Reabrir); a dica da pílula do Canal com o rótulo inteiro
  ("Canal: Suporte · WhatsApp não oficial", era "Suporte · WhatsApp não oficial"); o nome longo da pílula cortado com
  reticências em vez de quebrar a linha, como no cartão.

**Fora deste grupo, ou do backend.** O Enviar neutro do U-083 (P3-1: o CSS e o layout do CRM); a parte 2 do U-095, quem
redesenha na marcação (P3-2); o foco no `h1` do U-004 (P3-2); o U-019 do Canal (P3-1), da Sessão de Chat e do Chat aceso
(P3-2) e da Tarefa e da conta (P3-5). Nada deste grupo pediu backend. O verbo "reabrir" da frase do aviso do Instagram
(`fraseDaJanelaBloqueada`) é do domínio (`packages/dominio`), fora desta camada: fica com o dono. A Conversa de Grupo
(`ConversaDeGrupoNaCaixa`, em `features/crm/conversa-de-grupo-na-caixa.tsx`, fora da lista do P3-3 e não editada), que a
mesma rota `/crm/caixa-de-entrada/[conversa]` abre, ficou com Resolver e Reabrir dentro do ⋯ "Ações da Conversa", enquanto
a Conversa 1:1 os tem à vista no cabeçalho desde o U-107: o mesmo gesto mora em dois lugares conforme o tipo de Conversa. A
próxima passada leva a ela o mesmo `AcoesDoCabecalho`, com a secundária Resolver/Reabrir e a `chave` estável.

**Sem prova no navegador.** Nada foi aberto num navegador: o campo desligado, as pílulas, o painel sem número, o rosto
decorativo, a largura do ⋯ da Conversa e o foco na Finalidade, no campo do Funil e no Meus foram provados no jsdom. Ficam
para a r3: a fileira das ações rápidas a 1366 e 1920 px (r2-crm-1-05), a barra de rota da engrenagem no build de produção
(U-095), o corte da pílula de nome longo na coluna de 24rem (U-098: o jsdom não mede, e o teste simula a medida) e a
reauditoria do CRM com o Enviar neutro do P3-1. No jsdom, um campo que se desliga com o foco dentro não perde o
foco (o navegador o tira): é por isso que o (69) do fio passou a usar o Canal não oficial.

**O teste que já caía antes deste grupo.** `app/(shell)/notificacoes/notificacoes.test.tsx` ("sem novidade, a aba diz isso e
leva às vencidas") cai no worktree desde antes das mudanças daqui, também rodado sozinho: a conta do teste depende da data de
hoje (`esperado.vencidas.length` dá 1 e o caso pede mais de uma). O arquivo é do P3-2, que o ajusta pelo plano, e não foi
editado aqui. O `conta-salvando.test.tsx` estourou o prazo de 5 s uma vez, com a máquina carregada, e passa sozinho. Depois
das correções da revisão, a suíte inteira deu 3081 de 3082: o único vermelho segue sendo esse caso, cuja conta
(`notificacoesDoMembro` com `new Date()` sobre o seed) cai antes de montar a tela e não lê nada que este grupo mudou.

<!-- Terceira passada · P3-4 (a página da Lista e a lente financeira: cabeçalho, Visualizações e busca, tabelas, Quadro de Tarefas e o ⋯ do sistema). Bloco acrescentado no fim; nada acima mudou. -->

## Terceira passada · P3-4: a página da Lista e a lente financeira

**U-166, o volume da lente (o que não depende de medida).** Quatro custos de cada desenho saíram:

- A lente monta só a peça que a largura pede. `useConsultaDeMidia` (`design/consulta-de-midia.ts`, novo, exportado no fim
  do barril com `CONSULTA_DA_TELA_LARGA`, o `sm` de 40rem) é um `useSyncExternalStore` sobre `matchMedia`; sem `matchMedia` (o
  servidor e o jsdom) a tela é larga. A página mantém os invólucros `hidden sm:block` e `sm:hidden` (o HTML do servidor nunca
  mostra a peça errada) e monta dentro só a `FinanceTable` ou só os `FinanceCards`. Cruzar os 40rem remonta a peça, que perde o
  "Mostrar mais" e o grupo aberto.
- `useNomesDosClientes` só recebe as contas de Contas a receber: o `counterpart` de Contas a pagar ignora os nomes, e passar as
  3.034 contas rodava `clienteDe` (uma busca em `state.links`) para cada uma, a cada desenho, com o memo do gancho nunca
  acertando (o array era novo). Em Contas a pagar vai `SEM_CONTAS`, a mesma lista vazia.
- `todas` (as Tarefas raiz da Lista fora da lixeira) sem a busca linear: para Tarefa raiz, `effectiveLifecycleOfTask` é o mais
  restritivo entre o estado dela e o da Lista, que a página já tem em `effective` (o laço dos pais não roda). A conta repetida
  está comentada e conferida contra o domínio em `pagina-da-lista-todas.test.tsx`, em cada estado da Tarefa, da Lista, da Pasta
  e do Espaço.
- O `ActionMenu` aceita os `items` como FUNÇÃO, chamada só com o menu aberto. São duas assinaturas, a da lista por último:
  `ComponentProps<typeof ActionMenu>["items"][number]`, que `features/crm/cartao-de-negocio.tsx` lê, continua `ItemDeMenu` (uma
  união com a função não teria índice numérico). O ⋯ de cada linha da lente e o de cada cartão do Quadro passam a função: a seção
  "Mudar Status" só pergunta ao domínio (`statusOptionRefusal`, que resolve a configuração da Lista) quando a pessoa abre aquele
  ⋯. O Quadro também separa as Tarefas por coluna numa passada só e não ordena nem corta a coluna recolhida (abaixo, U-034); o
  índice das quitações só sai com uma coluna de histórico aberta. Como a lista de itens continua aceita (a segunda
  assinatura), voltar a passá-la não quebra o tipo nem o menu: quem segura isso são os casos de `contas-volume.test.tsx` que
  contam o `statusOptionRefusal` por um espião sobre `@n1/dominio/operations` (com os ⋯ fechados, a lente só pergunta as ações
  rápidas, no máximo duas por linha à vista, e o Quadro nada; aberto um ⋯, as perguntas novas são as daquela conta).
- Fica para a r3: medir no build de produção (`next build` e `next start`) se abrir e fechar o popup e trocar de aba ainda
  passam de 3 s. Se passarem, o passo seguinte do diagnóstico é a linha da lente virar componente memorizado, com a revisão do
  store como prop.

**U-007, a tabela da lente.** No molde da tabela das Listas (G2): `COLUNAS_DA_LENTE`, exportada de `contas-view.tsx`, com o
layout automático, a largura do cabeçalho como o MÍNIMO de cada coluna (a escala `w-*` do tema), o título no teto (`NO_TETO`,
agora exportado de `tabela-de-tarefas.tsx`) com o inteiro no `title`, e o degrau de cada coluna pela conta. A conta virou
genérica: `degrausDasColunas` e `sobraDoTituloNasColunas` (com `ColunasDaTabela`), e `degrausDaTabela`/`sobraDoTitulo`
passaram a chamá-las. No menor contêiner de cada degrau, e em 42rem, o título fica com 16rem ou mais (`lente-larguras.test.ts`).
Sempre à vista: a seleção (2rem), o Vencimento (6,5rem), o Valor (7,5rem), o Status (7rem com teto abaixo de 58rem, onde o nome
longo corta com a dica; dali em diante 12rem, e o teto se desfaz com `@min-[58rem]:w-auto`: a coluna cresce com o nome, e "em
autorização bancária" fica inteiro; era `@5xl`, e a revisão o trouxe para 58rem, abaixo) e as ações (2,75rem; 7,5rem com as
rápidas, que continuam a partir de `@5xl`). O Fornecedor (ou o Cliente) entra em `@4xl` (era `@3xl`, onde o título ficava com
11rem), com o nome no teto e o documento inteiro embaixo; a
Empresa, no teto, continua em `@6xl`; o Responsável sai de `@5xl` para 82rem e a Prioridade de `@7xl` para 88rem (nos degraus de
antes o título ficava abaixo de 16rem). Em 1366 (1054 px) ficam o título com 19rem, o Fornecedor, o Vencimento, o Valor, o
Status inteiro e as ações; em 1536, mais a Empresa. `StatusBadge` ganhou `corta` (a pílula encolhe e o nome corta com a dica;
os cartões do celular seguem com o nome inteiro). As ações rápidas da linha ("Abrir detalhes" e as duas do perfil) saíram do Tab
por uma ref de função (`foraDoTab`, que põe `tabIndex = -1`; a variante de botão do `BotaoDeIcone` já repassa a ref, e
`design/dica.tsx` é de outro pacote nesta passada): continuam no hover, no foco da linha e no leitor de tela, com o nome e o
motivo, e o ⋯ da linha tem as mesmas. Cada conta passa de cinco paradas de Tab para duas (o título e o ⋯).

**r2-fin-1-03 e a parte (2) do U-196.** A nota do cartão ("R$ 252.561,60 neste mês", e a de "Em cobrança" e de "Aguardando
autorização") mora em linha própria, embaixo do valor, inteira: `app-meta app-numero mt-0.5 block [overflow-wrap:anywhere]`,
sem `truncate` nem `title` (valor em reais não corta). O `aria-label` do cartão já a levava. O cartão é bloco alinhado pelo topo
(U-213): o rótulo e o valor ficam na mesma altura nos quatro, e a fileira fica uma linha mais alta quando um deles tem nota.

**r2-fin-2-03.** `pagarGroupOf` testa "em autorização bancária" antes da vencida: a conta em autorização vencida conta em
"Aguardando autorização" (o cartão diz "N vencidas", como "Em cobrança" em Contas a receber) e sai de Vencidas; a data da linha
continua vermelha, e "Só vencidas" do painel (`isOverdue`) continua a pegando. Em `lens.ts` só isso mudou.

**r2-fin-2-06.** A peça da Prioridade é `flex` (era `inline-flex`, que assumia a linha de base do ícone, e "Normal" subia uns 3
px), na lente e na tabela das Listas.

**U-036, a parte (1) do U-180 e a parte (1) do U-196: a lente com o cabeçalho das outras Listas.** "Configurações" é o atalho de
ícone (o link continua se chamando "Configurações"), o ⋯ "Ações" vem logo depois e "Acessos" é item dele (depois do Guia, antes
de "Salvar como modelo"); "Nova série de parcelas" continua secundária em Contas a receber, e "De modelo" continua na barra da
conta. Contas a pagar fica com a trilha, a engrenagem, "+ Nova conta" e o ⋯ (eram seis controles); Contas a receber, com a
trilha, a engrenagem, "Nova série de parcelas", "+ Nova conta a receber" e o ⋯ (eram sete). Os nomes que o vídeo do Financeiro
procura ficam (o link "Configurações" seguido do botão "Ações", "Nova série de parcelas", "Abrir formulário", "Copiar link do
formulário"); só a imagem muda. O alvo de 24 px da trilha (U-180, parte 2) é do P3-2.

**r2-fin-2-01: na lente, as Visualizações moram no painel dos Filtros.** `useBarraDeVisualizacoes` ganhou `controlesNoPainel`
(só a lente ATIVA passa, e só vale com o painel controlado por fora): os chips das Visualizações numa fileira no topo do painel,
dentro do grupo "Filtros" (o clique fora já o respeita); "Salvar Visualização" e "Limpar" numa fileira no fim dele (aparecer não
empurra os campos de cima); `controles` nulo e `temControles` falso. Na página, `barraEscondida` é, na lente, `ativa ou sem
filtro`, e fora dela `sem Tarefa e sem filtro`: na lente ativa saiu a regra do G2 que trazia as Visualizações de volta à barra
da lente com o painel aberto ou um filtro dele ligado. A barra da lente tem sempre uma linha: com o painel aberto, o clique em
"Todo o período" (ou em "Todas as Empresas") fecha o painel sem tirar o seletor de baixo do ponteiro, e a lista dele abre no
mesmo clique. Fechado com filtro ligado, só o "Filtros (N)" diz que há filtro (o nome da Visualização aplicada não aparece fora
do painel). Fora do ativo (o estado da Lista, da Pasta ou do Espaço) a lente não tem a barra dela, porque a `FinanceToolbar`
mora na barra de criação, que só existe com a Lista ativa, nem como abrir o painel: com um filtro ligado (a Visualização padrão
abre aplicada), a barra de reserva mostra os chips, com o da aplicada ligado, e o "Limpar", como antes desta passada. A revisão
achou a Lista arquivada abrindo filtrada ("23 de 3.034 contas") sem dizer qual Visualização valia nem como desfazer. O "Limpar"
de lá some junto com a barra, e não há "Filtros" da lente para receber o foco: `focarFiltrosDaLente` o leva à aba da
Visualização aberta, logo acima (antes desta passada, ele caía no `<body>`).

**U-033: a busca da Lista à vista.** Fora da lente, os controles da barra começam pela busca ("Buscar nesta Lista", `label`
`sr-only`, o `TextInput` `search` pequeno numa caixa de 14rem, placeholder "Buscar nesta Lista": o texto à vista é o nome, e quem
usa comando de voz acha o campo pelo que vê, WCAG 2.5.3; era "Buscar pelo título", fora do nome), sobre o mesmo `filters.text`
do painel de antes; o painel não a repete (na lente, a busca do painel só aparece quando uma Visualização a traz ligada, como
antes), e o "Filtros (N)" não conta o texto ("Limpar" e "Salvar Visualização" contam todos os filtros). Sem `data-atalho-busca`
nem `aria-keyshortcuts="/"`: o "/" da Lista continua sendo o da busca global (WP2). A lente segue com a busca da barra dela.

**r2-fin-3-01.** `--coluna-status-w` (bloco "Terceira passada · P3-4" no fim de `estilos/tokens.css`, fora de camada e sem
`transform`): 9rem na base e em 1440, 10rem a partir de 1760 e 11rem a partir de 2200 (o texto de 85 px em 13 px, ou 91,5 px em
14 px, mais os 26 px da pílula e duas vezes o `--celula-x`). O `STATUS.largura` da tabela das Listas é `w-[var(--coluna-status-w)]`;
as `larguras` continuam `[[0, 9]]`, porque a conta é a do degrau de base, e `tabela-de-tarefas-larguras.test.ts` liga a classe do
token à base dele em `tokens.css`.

**r2-trabalho-2-1-02: a Tabela das contas.** A Tabela das Listas financeiras (`tabela-plana.tsx`) segue o mesmo contrato, em
`COLUNAS_DA_TABELA_DA_CONTA` (`tabela-plana-larguras.test.ts`): o Status com teto de 9rem abaixo de `@4xl` e 12rem dali,
crescendo com o nome (`@4xl:w-auto` na célula); o Vencimento e o Valor com 8rem; o Fornecedor ou o Cliente com 12rem, a partir
de `@4xl` (era `@3xl`); a Empresa com 8rem em `@5xl`; a Prioridade com 6rem em `@6xl`; os Responsáveis com 11rem em 82rem
(estavam em `@6xl`, junto da Prioridade, e o título ficava com 7rem). O título fica com 17rem em 42, 16 em 56 e em 64, 18 em 72 e
17 em 82. O teto do Status ia até `@5xl`, e a revisão achou o corte em 1280 com o menu aberto (uns 60 a 62rem): "em autorização
bancária", "em lançamento omie" e "lançado omie" cortavam em toda linha, e o Status é o que o Financeiro lê primeiro nela. O
título, o nome do fornecedor, a Empresa e os Responsáveis moram no teto, com o inteiro na dica; o documento fica inteiro. A
marca de vencida da conta é o ícone (`CircleAlert`, com "Vencida" no `title`), como na tabela das Listas desde o U-246: a
pílula ao lado da data alargava a coluna. O leitor de tela a ouve pelo NOME da célula: na conta que se edita, a célula é o
botão de `celulaQueEdita`, cujo `aria-label` substitui o conteúdo, e o nome termina em ", vencida" ("Vencimento de X:
05/12/2026, vencida"); na só leitura, pelo texto escondido. A Tabela das outras Listas não mudou de largura (a r2 achou o corte
só na das contas); o nome da célula do Vencimento, com ", vencida", vale nas duas.

**r2-trabalho-2-1-04: a seleção volta de onde veio.** A página guarda a Visualização de onde a pessoa entrou na seleção
(`visaoAntesDaSelecao`), e "Sair da seleção" volta a ela (`setView`, que regrava o `?visao=`), se ela continua na Lista que a
seleção abriu e a aba de origem continua entre as abas. `BotaoDeSelecao` ganhou `rotulo`: fora da Visualização Lista o botão
diz "Selecionar na Lista" (também desligado, quando a Lista não mostra a aba Lista); ligado, "Sair da seleção".

**U-026: as setas no ⋯ aberto.** No `ActionMenu` aberto, a seta para baixo e o Home no gatilho focam o primeiro item, e a seta
para cima e o End, o último, sempre com o `preventDefault` (a seta ia ao navegador, que rolava a coluna do popup e levava o ⋯
para baixo do cabeçalho com o foco ainda nele); fechado, a seta abre como antes (o R1 do WP1). Vale para todo ⋯ do app.

**U-175, só o vocabulário e a criação sob demanda.** `BarraDeCriacao` recebe o `substantivo` e o `campo.sobDemanda`: nas
Solicitações de pagamento a barra diz "Título da nova solicitação", "Nova solicitação" e "Escreva o título da solicitação.", e o
campo só existe aberto, pela primária "+ Nova solicitação" do cabeçalho (ou pelo "+" da árvore), com "Cancelar" e o Esc, como na
lente; fechado, o fim da barra (as Visualizações e a seleção) fica à vista, e o vazio da Lista diz para usar a primária. Criar
fecha o campo, como na lente. `focarCampoDeCriacao` mudou da página para `barra-de-criacao.tsx` e, sem o `#nova-tarefa` na tela,
leva o foco à primária do cabeçalho (`.cabecalho-de-tela .btn-solido`): o foco que os avisos da criação incerta mandam ao campo
(Fechamento · Frente A) continua achando alvo, nas Solicitações e também na lente. A página só passa esse foco aos avisos
(`focarDepois`) com a Lista ativa: fora dela não há campo, e a primária do cabeçalho é a volta ("Desarquivar", "Restaurar"); a
revisão achou a Lista arquivada por outra aba, com um aviso na tela, levando o foco a "Desarquivar" quando o aviso saía, e um
Enter a mais a desarquivava. Sem a prop, o foco fica onde está, como antes desta passada. A `TabelaDeTarefas` e o popup da
Tarefa ficam (o vídeo usa os dois); a lente própria das Solicitações fica para a rodada com o vídeo regravado.

**U-034, só as colunas recolhidas.** No `QuadroDeTarefas`, a coluna de conclusão com cartões nasce recolhida: no lugar dos
cartões, "N Tarefas recolhidas" e "Mostrar" (o nome leva a contagem e a coluna: "Mostrar 28 Tarefas em “Concluído”"); aberta
pela pessoa, ela tem "Recolher" no topo, e o foco passa de um ao outro (`data-alternar-coluna`). A escolha vale até sair da tela,
como os grupos da tabela da lente. Fora da lente, a coluna de conclusão é a de categoria concluída ou fechada
(`colunaDeConclusao`); na lente, a de histórico (`statusDeHistorico`: pago e negado; recebido, descartado e estornado), a mesma
régua dos grupos recolhidos da tabela, porque "aprovado" é de categoria concluída mas ainda espera o "pago" do Aprovador. Soltar
um cartão na coluna recolhida continua mudando o Status (o `onDrop` é da coluna inteira), e ela segue recolhida, com a contagem
nova; o "+" de uma coluna recolhida a abre com o compositor; a Tarefa que vai para ela pelo ⋯ leva o foco ao "Mostrar" dela (o
cartão não está à vista; sem ele, ao "+", como antes). A coluna vazia continua só dizendo que está vazia. `features/shell/quadro.tsx`
e o `CartaoDeTarefa` não mudaram: o cartão compacto é do P3-5, e o indicador de rolagem da `RolagemNoTopo`, do P3-2.

**Testes.** Novos: `design/consulta-de-midia.test.tsx` (sem `matchMedia` é largo, o retrato do servidor, a troca de lado e o
ouvinte solto ao desmontar), `design/menu-de-acoes.test.tsx` (os itens em função, que não rodam fechados nem num desenho da tela,
e as setas, o Home e o End no gatilho aberto, com o R1 de antes), `features/estrutura/financeiro/lente-larguras.test.ts`,
`features/estrutura/tabela-plana-larguras.test.ts` e `features/estrutura/pagina-da-lista-todas.test.tsx` (o `todas` contra o
domínio e o `clienteDe` que não roda em Contas a pagar, contado por um espião sobre o módulo do domínio). Casos novos em
`contas-volume.test.tsx` (a tela larga sem a pilha do celular; os cartões de autorização e da nota; a Tabela das contas; as
colunas de histórico do Quadro recolhidas e "aprovado" aberta), `lente-filtros-e-acoes.test.tsx` (as ações fora do Tab e as
duas paradas, o teto do título e do Status, a Prioridade, o cabeçalho, as Visualizações no painel e o clique em "Todo o
período"), `lens.test.ts`, `view-bar.test.tsx` (a busca na barra e o `controlesNoPainel`), `pagina-da-lista-wp4.test.tsx` (o
cabeçalho da lente nas duas Listas, a busca na barra, as colunas recolhidas, a Prioridade, as Solicitações e o foco na primária),
`pagina-da-lista-visualizacoes.test.tsx` (o Calendário que vai à Lista e volta, e a Lista que fica), `selecao-em-lote.test.tsx`,
`tabela-de-tarefas-larguras.test.ts` (o regex aceita a classe do token, ligada à base dele) e `design/tokens.test.ts` (a base e os
dois degraus). Mudaram de propósito: o caso "as Listas do Financeiro ficam como eram" virou o do cabeçalho comum; os casos que
digitavam no "Buscar" do painel digitam no da barra (e o Esc do painel é dado no "Só vencidas"); "sem a aba Lista" procura
"Selecionar na Lista"; o celular dubla um `matchMedia` estreito; os casos do Quadro da lente abrem a coluna "pago" antes de
contar os cartões; o selo da Lista arquivada é procurado no `header` (vale antes e depois do U-063 do P3-2); e, pelo U-177 do
P3-5, o caso do rodapé da conta arquivada aceita o botão ausente ou desligado (nunca ligado). Checagem de mutação: 30 trocas, ao
menos uma por correção (quatro no U-034, três no U-175, duas na seleção e duas na Prioridade), e cada uma derrubou o teste dela;
os arquivos voltaram idênticos (sha1). A troca da `barraEscondida` sozinha não derruba nada: com o `controlesNoPainel`, a lente já
não tem controles para a barra, e quem derruba é tirar a prop da página.

**Revisão do P3-4: os achados confirmados.** (1) A lente fora do ativo voltou a ter os chips e o "Limpar" na barra de reserva
(`controlesNoPainel` só com a Lista ativa, e a `barraEscondida` da lente é `ativa ou sem filtro`), com o foco do "Limpar" na aba
aberta; (2) o Status inteiro a partir de `@4xl` na Tabela das contas e de 58rem na lente (a faixa de 56 a 58rem da lente é a
decisão aberta, abaixo); (3) ", vencida" no nome da célula do Vencimento; (4) o foco dos avisos da criação incerta só com a
Lista ativa; (5) o placeholder "Buscar nesta Lista"; (6) os casos que contam o `statusOptionRefusal`; (7) a falha das
Notificações é do P3-2 (em "Fora deste pacote"). Casos novos: em `lente-filtros-e-acoes.test.tsx`, Contas a pagar arquivada com
a Visualização padrão (o chip ligado, o "Limpar" que desfaz e leva o foco à aba) e a mesma padrão na lente ativa (só o "Filtros
(N)"), e o cabeçalho do Status em 58rem; em `contas-volume.test.tsx`, o espião do `statusOptionRefusal` (a lente e o Quadro com
os ⋯ fechados, e um ⋯ aberto), o nome da célula do Vencimento (com ", vencida" e sem) e o Status da Tabela das contas em `@4xl`;
em `pagina-da-lista-wp4.test.tsx`, a Lista arquivada por outra aba com o aviso da criação incerta na tela (o transporte ganhou a
resposta "incerta" e uma leitura de `GET /estado` controlada; o foco não cai em "Desarquivar"); em `view-bar.test.tsx`, o
placeholder igual ao nome; em `tabela-plana-larguras.test.ts` e `lente-larguras.test.ts`, 1280 com o menu aberto. Checagem de
mutação: 13 trocas, ao menos uma por achado (três na barra da lente, quatro no Status das duas tabelas, uma no nome do
Vencimento, uma no foco dos avisos, uma no placeholder, duas nos itens em função e uma no foco do "Limpar"), e cada uma derrubou
o teste dela; os arquivos voltaram idênticos (sha1).

**Decisões para o dono vetar.**
- U-036, U-180 e U-196: o cabeçalho da lente igual ao das outras Listas (a engrenagem, "Acessos" no ⋯), com "Nova série de
  parcelas" secundária em Contas a receber. Regravar o vídeo do Financeiro é do dono (o botão "Configurações" com texto vira
  ícone; os nomes ficam).
- U-007: as ações rápidas da linha fora do Tab (o teclado usa o ⋯, que tem as mesmas); os degraus novos da lente (o Fornecedor
  em `@4xl`, o Responsável em 82rem, a Prioridade em 88rem, o Status com teto de 7rem abaixo de 58rem). A faixa de 56 a 58rem
  é a decisão aberta abaixo.
- r2-fin-2-03: a conta em autorização bancária vencida conta em "Aguardando autorização", e sai de Vencidas.
- r2-fin-2-01: na lente ativa, as Visualizações moram no painel dos Filtros; fechado, só o "Filtros (N)" diz que há filtro. Fora
  do ativo, com filtro ligado, elas voltam à barra de reserva (o chip e o "Limpar"), como antes desta passada, e o "Limpar" de
  lá leva o foco à aba da Visualização aberta.
- r2-trabalho-2-1-02: na Tabela das contas, a marca de vencida é o ícone (era a pílula "Vencida"), com ", vencida" no nome da
  célula, e os degraus novos (o Fornecedor em `@4xl`, os Responsáveis em 82rem, o Status com teto de 9rem abaixo de `@4xl`).
- r2-trabalho-2-1-04: "Selecionar na Lista" fora da Lista; a volta só quando a pessoa continua na Lista que a seleção abriu.
- U-033: a busca antes dos chips, com 14rem e "Buscar nesta Lista" à vista (o nome dela); o "Filtros (N)" sem o texto.
- U-175: agora só o vocabulário e a criação sob demanda, pela primária "+ Nova solicitação" (a lente própria fica para a rodada
  com o vídeo regravado); o campo fecha depois de criar, como na lente; o foco que os avisos mandam ao campo cai na primária
  quando ele está fechado (vale também para a lente), e só com a Lista ativa.
- U-034: as colunas de conclusão nascem recolhidas, mesmo com poucos cartões; na lente, pela régua do histórico ("aprovado"
  aberta); o "+" de uma recolhida a abre; o foco do ⋯ que leva a Tarefa a uma coluna recolhida vai ao "Mostrar" dela.

**Revisão do P3-4: o Status da lente em 1280.** O Status da lente tinha teto de 7rem abaixo de `@5xl`, e em 1280 com o menu
aberto (contêiner de uns 60 a 62rem: 1280 px menos os cerca de 290 a 312 px que a r2 mediu em 1366, entre a trilha, o painel e o
respiro) "em autorização bancária", "em lançamento omie" e "lançado omie" cortavam em toda linha, com o nome inteiro só na dica.
Antes desta passada a pílula era inteira, e o preço era a tabela vazar. A revisão achou que entre 56 e 64rem caberia o
Fornecedor (11rem) ou o Status inteiro (12rem), nunca os dois, e levava a escolha ao dono; a conta mostra que a falta é só abaixo
de 58rem (com os dois, o título fica com 14,25rem em 56 e 16,25 em 58). Então o teto saiu em 58rem, um degrau arbitrário como os
de 82 e 88rem: em `COLUNAS_DA_LENTE`, `status` com `larguras: [[0, 7], [58, 12]]` e `w-28 @min-[58rem]:w-48`, e a célula com
`@min-[58rem]:w-auto`. O título fica com 16,25rem em 42, 19,25 em 56, 16,25 em 58, 17,5 em 64 e em 72, e 16,5 em 82 e em 88; em
1280, entre 18,25 e 20,25rem, ao lado do Fornecedor e do Status inteiro (`lente-larguras.test.ts`). Nada saiu da linha.

**Decisão aberta, para o dono escolher: o Status da lente entre 56 e 58rem.** Nessa faixa (janelas de uns 1.190 a 1.240 px com o
menu aberto) o Status segue com o teto de 7rem, ao lado do Fornecedor. Se o dono quiser o nome inteiro também ali, o Status ganha
os 12rem desde `@4xl` (`larguras: [[0, 7], [56, 12]]`, `w-28 @4xl:w-48` e `@4xl:w-auto` na célula) e o Fornecedor passa a
entrar em 64rem (`contraparte` com `desde: 64` e `hidden @5xl:table-cell`): o título fica com 16,25rem em 42, 25,25 em 56, 17,5
em 64 e em 72, e 16,5 em 82 e em 88, e entre 56 e 64rem a linha perde o Fornecedor (continua no popup, nos cartões do celular e
na busca "Buscar conta ou fornecedor"). Os dois juntos em 56rem não cabem: `lente-larguras.test.ts` cai.

**Fora deste pacote, e por quê.** O alvo de 24 px da trilha (U-180, parte 2) e o indicador de rolagem do Quadro (U-034) são do
P3-2; o cartão compacto (U-034) é do P3-5; a lente própria das Solicitações (U-175) espera o vídeo regravado; uma prop do
`BotaoDeIcone` para sair do Tab pode substituir a ref `foraDoTab` numa passada em que `design/dica.tsx` esteja livre. O caso "sem
novidade, a aba diz isso e leva às vencidas" de `app/(shell)/notificacoes/notificacoes.test.tsx` (do P3-2) já falhava antes desta
passada, pelo relógio: o caso espera mais de uma vencida do Thiago, e quantas o seed tem depende da data e da hora em que roda. Na
mesma manhã de 2026-11-26 ele falhou às 05:51 ("expected 1 to be greater than 1") e passou às 06:15, com o `npx vitest run`
inteiro verde (254 arquivos, 3.122 casos). A asserção roda só sobre o domínio e o seed (`notificacoesDoMembro(state, THIAGO,
new Date())`), antes de montar a tela, e este pacote não toca em nenhum dos dois. Não é deste pacote: a correção é do P3-2, dono
do arquivo (fixar a data e a hora do caso com `vi.useFakeTimers()` e `vi.setSystemTime(...)`, ou montar no próprio teste duas
Tarefas vencidas do Thiago). Enquanto ela não vem, o portão pode ficar vermelho só por esse caso, conforme a hora.

**Sem prova no navegador.** Tudo foi provado no jsdom e pela conta das larguras: a medida da lente e da Tabela das contas nos
quatro degraus da letra, o Status que cresce com o nome (a partir de `@4xl` na Tabela das contas e de 58rem na lente), a
Prioridade alinhada a 1920, a barra da lente com uma linha a 1366 e o volume de U-166 num build de produção ficam para a r3.

<!-- Terceira passada · P3-5 (a ficha da Tarefa e da conta, o cartão do Quadro, o texto que corta e as telas da Estrutura). Bloco acrescentado no fim; nada acima mudou. -->

## Terceira passada · P3-5: a ficha da Tarefa e da conta, o cartão do Quadro, o texto que corta e as telas da Estrutura

**O texto que corta (U-006, U-011, r2-trabalho-2-1-01).** `estaCortado` (`design/texto-truncado.tsx`) em N linhas não confia
mais só na altura: o Chrome da auditoria tira da rolagem as linhas que o `-webkit-line-clamp` corta, `scrollHeight` sai igual a
`clientHeight`, e o título do cartão e o Campo de texto da ficha ficavam com as reticências e sem o `title`. No empate,
`passaDoCorteDeLinhas` guarda a altura da caixa, solta o corte no `style` do nó (`-webkit-line-clamp: none`), lê a altura do
conteúdo e devolve o `style` como estava (o valor e a prioridade, ou nada). Sem medida (o jsdom, tudo em 0) ou sem `style`, "cabe".
Custa uma leitura de layout a mais por `TextoTruncado` de várias linhas, só no empate. A regra `.texto-truncado[data-linhas]`
(`estilos/tipografia.css`) troca o `overflow-wrap: anywhere` por `break-word` com `hyphens: auto` (o html tem `lang="pt-BR"`): só
parte a palavra que não cabe sozinha na linha ("Transferênc" e "ia" no cartão em 1920). No `CartaoDeQuadro`
(`features/shell/quadro.tsx`), o valor do rodapé e o do destaque que são TEXTO cortam com o `title` (`ValorQueCorta`, que usa o
`TextoTruncado`); o valor que já vem como nó fica como veio ("Sem Responsá…" em 1920, U-006). Na Atividade, "Lacuna de
importação" (o nome que a importação grava, no domínio) é "Dados incompletos na importação", com o detalhe em palavras
(`fraseDoRegistro`, U-011; a Timeline mostra o detalhe, o Feed só a ação). O detalhe que a importação grava é a CATEGORIA
crua (`data_de_criacao_ausente`, `campo_sem_destino`, `sem-cliente`), e `detalheDaLacuna` a traduz pelo mapa
`DETALHE_DA_LACUNA` (`features/tarefa/feed-de-atividade.tsx`): "sem a data de criação", "Campo do ClickUp sem lugar aqui",
"sem cliente". O mapa cobre as categorias que as importações de hoje gravam (as operações `importacao*.ts` do domínio, os
mapeadores do ClickUp e a planilha das Solicitações, em `apps/api/src/importacao/`, conferido por busca no código); a que leva
um id legado depois de ":" ("parcela-duplicada:868…") se lê sem o id, e a categoria desconhecida não vai à tela (a linha fica
só com a ação). Categoria nova numa importação entra no mapa, senão a linha perde o detalhe, nunca mostra o código.

**O cartão compacto do Quadro (U-034, com o aval do dono).** `CartaoDeQuadro.compacto`, opt-in, com `valor` e `responsavel`: o
título em até duas linhas na letra de nome de registro (`app-md`, `data-titulo-do-cartao`), o `rosto` só se vier, o subtítulo e UMA
linha de metadados (`data-metadados-do-cartao`, o id `-selos` da descrição) com o valor, os selos (`SelosEmLinha`, que ganhou
`className`, o id opcional e a vírgula entre os selos só para o leitor de tela) e o avatar no fim. O destaque e o rodapé não se
desenham nele. Com `alinhado`, ele reserva as duas linhas do título, a do subtítulo e a da linha de metadados, que é a maior
entre a pílula e o avatar do Responsável (`max(var(--pilula-h), var(--avatar-sm))`: o `ActorAvatar` mede `--avatar-sm`, 2 px
mais alto que a pílula na base e 4 px a partir de 1760, e só com a pílula o cartão com Responsável crescia): os cartões de uma
coluna têm a mesma altura (medido no Chrome com o CSS compilado: 24, 28, 32 e 36 px nos quatro degraus, com e sem avatar; eram
22 contra 24, 26 contra 28, 28 contra 32 e 32 contra 36). O `CartaoDeTarefa` o usa sem prop nova (o `QuadroDeTarefas` é de outro
grupo): o código no subtítulo, com o Tipo só quando ele não é o padrão da Lista (`tipoPadraoDaLista`; a Reunião com Negócio
continua "Reunião · <Negócio>"), o rosto pequeno (`RostoDeIcone pequeno`, o círculo de `--controle-h-sm`, `data-rosto-do-cartao`)
também só fora do padrão, e na linha só o que está preenchido: o selo do prazo à frente, colorido (vermelho vencida, âmbar vence
hoje, neutro adiante; "vencida" e "vence hoje" ditos ao leitor de tela, e sem o selo "Vencida" à parte; o "vence hoje" é só da
aberta, como em `vencemHoje`: a Tarefa concluída ou cancelada e a conta paga ou negada nunca vencem, e o selo delas fica
neutro), o bloqueio, a prioridade, as Tags e o progresso (quando há Checklist ou Subtarefa), com o avatar do primeiro
Responsável (Membro ou Agente) e "+N". Numa conta, o valor abre a linha (`valorInformado`: sem o Valor, nada, nunca R$ 0,00) e
a contraparte é o subtítulo. Somem "Prazo Sem prazo", "Responsável Sem Responsável" e "Progresso Sem Checklist". O cartão de
Negócio do CRM e o conversacional seguem o quadro padrão, e a Tarefa de uma Lista conversacional (a Reunião, a Tarefa à mão)
também, porque divide a coluna com o conversacional. O vídeo e a jornada do Financeiro não passam pelo Quadro (conferido em
`gravar.mjs` e `jornada-financeiro.mjs`). As colunas concluídas recolhidas e o indicador de rolagem do U-034 são de outros
grupos.

**A ficha da Tarefa (`tarefa-completa.tsx`).**
- U-091: com o bloco CRM à vista, a seção Vínculos (`vinculosAVista`, `doBlocoCrm`) não repete o Contato (o do resumo ou o do
  Vínculo dele), a Conversa (a do Vínculo) nem o Negócio (o do resumo) do bloco, e a régua conta o que ela mostra. "Abrir na
  Caixa de Entrada" saiu do ⋯: o link da linha Conversa é o caminho. Sem o bloco (o resumo sem Contato), nada sai, e a Conversa
  segue alcançável pelos Vínculos.
- r2-trabalho-2-2-01: o valor da linha Canal quebra (`flex-wrap gap-x-2 gap-y-1`), com o nome num `TextoTruncado min-w-0
  max-w-full`: o que não cabe desce de linha, o nome só corta sozinho na linha (com o `title`) e o selo do provedor nunca corta.
- U-167: `TarefaCompleta.resumoDaConta` (o molde da `acaoDaConta`): a página de `estrutura/tarefas/[tarefa]` passa o
  `ResumoDaContaDaTarefa` de `financeiro/conta-drawer.tsx`, e a ficha o desenha na página cheia de uma Lista do Financeiro, fora
  do que rola, logo depois da faixa "Ação da conta" (também na lixeira e arquivada: é leitura). A região "Resumo da conta" fica
  fora de diálogo, e a jornada continua achando o popup pelo diálogo que a contém. Numa conta (a lente): a Estimativa de tempo
  sai da grade, o Progresso só aparece com Checklist ou Subtarefa, e as seções VAZIAS Checklists, Subtarefas, Dependências e
  Vínculos recolhem numa linha só, fechada, no fim da ficha (`<details data-mais-secoes>` "Mais seções", com os nomes delas no
  resumo); aberta, cada uma tem o "+" dela, e a que recebe algo por esse "+" continua lá enquanto a ficha estiver aberta
  (`abrindo`), para o foco não sair do campo. Recorrência e Anexos ficam à vista. As quatro seções viraram constantes
  (`secaoDeChecklists`, `secaoDeSubtarefas`, `secaoDeDependencias`, `secaoDeVinculos`), desenhadas num lugar ou no outro. A
  seção cuja Funcionalidade a Lista desliga não aparece numa conta, nem à vista nem em "Mais seções": Checklists e Subtarefas
  sumiam assim, e as Dependências também (`secaoDeDependencias` é `null` na lente com `dependencias` desligada, e só entram em
  `naReserva` com ela ligada). Contas a pagar e Contas a receber desligam as três no seed, então "Mais seções" de uma conta sem
  Vínculo diz só "Vínculos" (era "Dependências e Vínculos", com uma seção que só dizia "Esta Lista não usa Dependências.").
  Fora da lente nada mudou: a seção segue com a régua e a frase.
- U-169: na página cheia, o aviso do vencimento divergente vem com o Resumo. Fora da lente, a ficha diz o mesmo aviso no bloco de
  avisos (`<p role="note">`, pela `vencimentoDivergente` de `lens.ts`, só leitura), com o substantivo da Lista ("esta
  solicitação" nas Solicitações de pagamento, "esta Tarefa" no resto): "O Campo “Data Vencimento” diz 06/02/2026, mas esta
  solicitação não tem vencimento: a Lista usa só o vencimento dela na coluna Vencimento e nos avisos.". Na conta, o aviso mora só
  no Resumo. Os Campos da Solicitação dividem como os da conta a pagar (`camposDaContaAPagar`): o preenchido, o obrigatório (Centro
  de Custo), a Empresa e a Integração manual à vista, e os outros vazios recolhem em "Mostrar N Campos vazios". A Empresa e a
  Integração manual da Solicitação entram em `A_VISTA_NA_CONTA_A_PAGAR` achadas pelo rótulo em `CAMPOS_SOLICITACAO_DE_PAGAMENTO`
  (`campoDoCatalogoDaSolicitacao`, como o `campoDaSolicitacao` de `lens.ts`: um rótulo que sumir quebra a carga do módulo, em vez
  de deixar o Campo recolher calado). O vídeo do Financeiro enquadra o popup da Solicitação de "Campos" até "Chave pix", que ele
  preenche: continua à vista.
- U-177: o motivo de saída do Status ("Para sair de “para pagar” falta…") só numa Tarefa ativa. Numa conta, o seletor de Status
  diz `MOTIVO_DA_CONTA_ARQUIVADA` (arquivada) e `MOTIVO_DA_CONTA_NA_LIXEIRA` (na lixeira), o mesmo do rodapé; o segundo saiu de
  `conta-drawer.tsx` para `financeiro/motivos-da-conta.ts` (a ficha não importa o popup), e `conta-drawer.tsx` o reexporta.
- U-184: a Timeline (`features/tarefa/timeline.tsx`) ganhou `reservaDoRobo` e põe a `ReservaFixaDoRobo` (do barril) como último
  filho da coluna que encosta embaixo; a ficha a liga só na página cheia (`modo === "pagina"`). No popup o robô já sai da frente
  pelo `aria-modal`.
- U-188: a linha Datas passa `quebra` (abaixo).

**A linha de propriedade (`linha-de-propriedade.tsx`, U-188, em toda ficha que a usa).** O mínimo da linha é o token
`--controle-h` (era 2,25rem fixos): em cada degrau, toda linha de uma linha só tem a mesma altura (a de Responsáveis, com o avatar,
e a de Status), e os rótulos das duas colunas não desencontram. A prop `quebra` (o padrão é `linhas > 1`; as Datas a passam):
fechada, a linha alinha pelo topo, o ícone e o rótulo ficam na faixa de cima (da altura do controle, `leading-[var(--controle-h)]`)
e o valor, o botão ou o texto, ganha o respiro `py-[calc((var(--controle-h)-var(--app-base-lh))/2)]`, que centra a PRIMEIRA linha
dele nessa faixa em qualquer degrau. Tags e Responsáveis não passam `quebra`: a primeira linha deles (a pílula, o avatar) é mais alta
que a do texto, e o respiro calculado as desalinharia. As linhas crescem nos degraus maiores (2,5, 2,75 e 3rem), nos Campos também.

**O popup da Tarefa e o da conta (r2-fin-2-05, U-019, U-177).** O topo do `TaskPanel` diz o nome do Tipo da Tarefa, o mesmo da
pílula (a Solicitação de pagamento, de Tipo "Conta", dizia "Tarefa" em cima do selo "Conta"), e "Tarefa" sem Tipo; o nome acessível
continua o título. Isso desfaz o "o topo visível continua «Tarefa»" do WP4 (o teste dele em `tarefa-completa-wp4.test.tsx` passou a
ler o Tipo; o diagnóstico dizia que nenhum teste lia o topo, e esse lia, numa Reunião). A Tarefa e a conta que quem olha não vê (ou que não existem) abrem o `ConfirmDialog` compacto (`modo="informativo"`,
`semConfirmar`, "Fechar"): a largura de uma confirmação, sem "Ampliar", com o foco no "Fechar" do rodapé (o `useModal` pula o X) e a
frase do não encontrado da Estrutura ("Tarefa não encontrada"; "Conta não encontrada", com a frase da Tarefa: a conta é uma Tarefa,
que o domínio elimina de vez). O `ConfirmDialog` não mudou. Na conta ARQUIVADA, a `AcaoPrincipalDaConta` é só a frase do motivo,
à vista e lida (o `span[data-motivo-da-acao]` sem `aria-hidden`), sem o "Marcar como paga" desligado, no rodapé do popup e na faixa
da página cheia. Na lixeira o botão desligado fica, porque há volta.

**As telas da Estrutura.** A Visão geral desenha o ponto da cor em todo Espaço, com o neutro da árvore (`--cor-dom-estrutura`) no
Espaço sem cor (`data-ponto-do-espaco`, r2-crm-2-04): sem ponto, o nome começava 18 px antes. O Criar Espaço fala do Conjunto de
Status só no subtítulo; no Criar Pasta e no Criar Lista o Status é a `RecordRow` do sistema (`<dl data-origem-do-status>`) antes da
caixa "Configurações", que ficou só com o "Tornar privado"; o rodapé de ajuda ("Um Espaço sempre define…", "A herança é por
aspecto…") saiu (U-030). No Calendário de uma Lista financeira o valor da conta está no chip, numa segunda linha, sob o nome
(`data-valor-da-conta`, em `--texto-3`: o chip quebra com `flex-wrap gap-x-1.5`, o valor é `basis-full` recuado até o nome com
`pl-3.5`, o ponto `size-2` mais o vão, e o nome e o valor são `min-w-0 truncate`), no `title` ("<título> · <valor>. Arraste para
outro dia.") e no detalhe de cada item do "+N", com a hora antes quando há ("14:30 · R$ 8.000,00"); sem valor informado, nada
(U-010). Na mesma linha do nome, o valor fixo (`shrink-0`, uns 108 px com o ponto e os vãos) deixava o nome com 26 px num dia de
143 px ("Di…") e, num dia de 50 px, passava 55 px da célula, por cima do dia vizinho; na segunda linha o nome fica com 104 px e o
valor corta dentro da célula (medido no Chrome com o CSS compilado do worktree). O chip da conta passa a ter duas linhas (40 px
contra 24 px).

**Testes.** Novos: `features/estrutura/linha-de-propriedade.test.tsx`, `features/estrutura/task-panel.test.tsx`,
`features/estrutura/criar-conteiner-redacao.test.tsx` e `features/shell/quadro.test.tsx`. Casos novos em
`design/texto-truncado.test.tsx` (TT10 a TT14), `features/tarefa/frase-do-registro.test.tsx`, `features/tarefa/timeline.test.tsx`,
`features/estrutura/cartao-conversacional.test.tsx`, `tarefa-completa-conta.test.tsx`, `tarefa-completa-gestos.test.tsx`,
`tarefa-completa-resumo.test.tsx`, `tarefa-completa-crm-segunda-passada.test.tsx`, `tarefa-completa-segunda-passada.test.tsx`,
`telas-da-estrutura-wp4.test.tsx` e `src/foco-inicial-dos-popups.test.tsx`. Mudaram de propósito: o (n) dos gestos monta sem o
bloco CRM (é por onde a Conversa segue alcançável); o "arquivada, a página mantém a faixa" da conta passou à frase sem botão; três
casos do cartão (a descrição tem a data do prazo e não o destaque "Prazo"; o compacto não diz "Sem Checklist"; a altura reservada é
a do título `app-md` e da linha de metadados); o fixture do cartão ganhou `lists: []` (o cartão pergunta à Lista se ela é
conversacional e qual é o Tipo padrão); e o topo do popup no teste do WP4. Checagem de mutação: 31 trocas, uma por correção; cada
uma, desfeita, derruba o teste dela, e os arquivos voltaram idênticos (sha1). Uma pediu ajuste no teste: a do motivo de saída só
caiu depois que o caso da conta arquivada passou a montar a conta sem os Campos que "para pagar" pede (com eles, o motivo nunca
aparecia, e o caso passava com a correção desfeita).

**As correções da revisão.** Cinco achados confirmados, corrigidos aqui: o valor do chip do Calendário (U-010, na segunda linha), o
"vence hoje" só da aberta e a reserva da linha de metadados com o avatar (U-034), a categoria da lacuna em palavras (U-011) e as
Dependências que a Lista da conta desliga (U-167), todos descritos acima. Os testes que mudaram: o caso do U-010 em
`telas-da-estrutura-wp4.test.tsx` (exige `flex-wrap`, `basis-full`, `min-w-0 truncate` e o ponto como única peça que não encolhe;
exigia `shrink-0`), "a altura é a mesma em todo cartão" e três casos novos em `cartao-conversacional.test.tsx` (a Tarefa fechada
que vence hoje, a conta paga ou negada que vence hoje, e a mesma reserva com e sem Responsável), o detalhe da lacuna em
`frase-do-registro.test.tsx` ("sem cliente" e "sem a data de criação" no lugar dos códigos, mais a categoria desconhecida sem
detalhe e o mapa sem código, travessão nem caixa alta) e o resumo de "Mais seções" em `tarefa-completa-conta.test.tsx`
("Checklists, Subtarefas e Vínculos", mais dois casos: a Lista do seed só com "Vínculos" e a Lista com Dependências ligadas). A
checagem de mutação: 8 trocas (o valor de volta ao `shrink-0`, o chip sem `flex-wrap`, o "vence hoje" sem o Status, a reserva só
da pílula, a categoria crua, a desconhecida na tela, `naReserva` sem a Funcionalidade, a seção desenhada com ela desligada); cada
uma derruba o teste dela, e os arquivos voltaram idênticos (sha1). O chip e a linha de metadados foram medidos num Chrome headless
com o `globals.css` do worktree compilado pelo Tailwind do projeto, numa página estática com a mesma marcação (não a tela).

**Decisões para o dono vetar.**
- Do plano (as recomendadas): o que recolhe numa conta (U-167: a Estimativa sempre fora, o Progresso só com Checklist ou Subtarefa,
  Tags, Prioridade e Tipo ficam, Checklists, Subtarefas, Dependências e Vínculos vazios em "Mais seções", Recorrência e Anexos à
  vista); o rodapé da conta arquivada só com a frase (U-177); o cartão compacto (U-034); o valor à vista no chip do Calendário
  (U-010); os dois Campos de legado do ClickUp arquivados por quem administra, sem código (U-011); o verbo "eliminada de vez" do não
  encontrado igual ao da Lixeira (U-019).
- Deste grupo: "Mais seções" no fim da ficha, depois de Observadores, com os nomes no resumo, e a seção que recebe algo pelo "+"
  de dentro continuando lá enquanto a ficha está aberta; o Resumo da página cheia logo depois da faixa da ação, também na lixeira e
  arquivada; o aviso do vencimento fora da lente com "na coluna Vencimento e nos avisos" (a conta segue dizendo "nos grupos e nos
  avisos"); a frase da conta não encontrada é a da Tarefa; o topo com o Tipo em todo popup (Bug, Marco, Reunião), contra a decisão do
  WP4; `quebra` só nas Datas e nas linhas de várias linhas (Tags e Responsáveis não); no compacto, sem selo de prazo quando não há
  prazo (nem "Sem vencimento" numa conta), o âmbar do "vence hoje", o "Vencida" dentro do selo do prazo, o Tipo no subtítulo só fora
  do padrão, o rosto pequeno, o avatar do primeiro Responsável (Membro ou Agente) com "+N", o cartão de Tarefa compacto em toda Lista
  que não é conversacional (no quadro conversacional, o padrão), e a vírgula entre os selos para o leitor de tela (vale também no
  cartão conversacional); o ponto neutro também para a cor vazia (`||`, não `??`).
- Da revisão: o valor do chip do Calendário numa segunda linha (o dia de contas fica mais alto: o chip tem 40 px, eram 24), e não
  numa linha só com o valor cortando; as frases de `DETALHE_DA_LACUNA`. Fica como o plano decidiu: numa conta sem Vínculo, "Mais
  seções" continua mostrando "Vínculos" (a régua com o zero, sem "+"); tirar também os Vínculos vazios de uma conta seria decisão
  nova.

**Fica para o backend, para outro grupo ou para o navegador.**
- Backend: Desarquivar uma conta (a operação no domínio, a rota na api e quem pode; U-177); o alvo da "Dependência adicionada" e do
  "Observador adicionado" no Registro e o ator sem nome da importação (U-184); conciliar o vencimento importado com o Campo "Data
  Vencimento" e as datas ISO cruas das descrições e dos comentários importados (U-169); "Tarefa complementada pelo ClickUp", o texto
  que a importação grava (r2-fin-2-05); uma marca de origem no Campo, se o dono preferir recolher os Campos da importação em vez de
  arquivá-los (U-011).
- Outro grupo: `features/estrutura/financeiro/contas-volume.test.tsx`, "numa conta arquivada, a ação do rodapé fica desligada
  dizendo que está arquivada (U-177)", procura o "Marcar como paga" desligado e CAI neste worktree, de propósito: é o comportamento
  novo pedido, e o P3-4, dono do arquivo, o afrouxa. A página cheia da Tarefa comum tem o mesmo desenho de doca no fio de comentários
  (`task-editors.tsx`), que pode pedir a mesma reserva do robô (o risco do U-184), fora deste grupo. "Conta" não entrou em
  `OQueFaltou` (`nao-encontrado.tsx` é de outro grupo): o título do popup da conta é escrito à mão. A Auditoria
  (`configuracoes/auditoria/page.tsx`, de outro grupo) ainda mostra a ação "Lacuna de importação" e a categoria crua no detalhe:
  `fraseDoRegistro` e `detalheDaLacuna` (exportados de `features/tarefa/feed-de-atividade.tsx`) servem lá também.
- O navegador (a r3): a medida do corte em N linhas no Chrome (U-006, U-011), o alinhamento das Datas e dos rótulos em 1536 e 1920
  (U-188), a altura do cartão compacto e da linha de metadados (U-034), a hifenização em pt-BR (r2-trabalho-2-1-01) e a reserva do
  robô na página cheia da conta (U-184). Tudo aqui foi provado no jsdom, com dublês de medida, e as classes novas do Tailwind foram
  compiladas à parte (o `calc` sai com os espaços).

**O portão neste worktree.** Tipos, lint e tokens verdes. A suíte do `apps/web`: 3.109 de 3.111 casos; os dois que caem são o de
`contas-volume.test.tsx` acima (de propósito, para a fusão) e o "sem novidade, a aba diz isso e leva às vencidas" de
`app/(shell)/notificacoes/notificacoes.test.tsx` (de outro grupo), que já caía antes de qualquer mudança deste grupo: a premissa
dele ("o Thiago do seed tem mais de uma vencida") depende da data de hoje. Depois das correções da revisão (2026-11-26): tipos,
lint e tokens verdes, e 3.118 de 3.119 casos; o único que cai é o de `contas-volume.test.tsx` acima, de propósito (o de
`notificacoes.test.tsx` passou nesse dia).

<!-- Terceira passada · P3-6 (Configurações do Espaço de Trabalho e dos contêineres, Plano de contas, Extratos e telas de entrada): acrescentado no fim; nada acima mudou. -->

## Terceira passada · P3-6: Configurações, Plano de contas, Extratos e telas de entrada

**Os diálogos por URL das Configurações leem o caminho na hora do gesto (r2-fin-1-02).** `useDeleteRoleDialog`
(`?excluir-papel=`), `useTransferOwnershipDialog` (`?transferir-propriedade=`) e `useGovernanceAccessDialog`
(`?acesso-governanca=`) liam `window.location.pathname` no render e o guardavam no fechamento. Logo depois de uma navegação
suave a página rende antes de o App Router gravar o endereço novo, e Papéis, Membros e a Auditoria, sem leitura assíncrona,
não rendem de novo: o "Excluir…" de um Papel aberto vindo de Tags levava a `/configuracoes/tags?excluir-papel=…`, onde
ninguém monta o diálogo, e nada abria (na carga direta funcionava). Agora cada um tem o `caminhoAgora()` do WP4 e do
N-crm-01, chamado no abrir e no fechar; o diálogo continua abrindo pelo parâmetro do endereço (D14), sem estado novo. A
causa do diagnóstico conferiu no código. Um quarto gancho com o mesmo defeito ficou de fora, porque não é de nenhum grupo
desta passada: `useMoverConteinerDialog` (`features/estrutura/mover-conteiner-dialog.tsx:46`, o "Mover para…" da Pasta e da
Lista).

**A ficha do Membro (r2-fin-1-01).** A linha da Atividade recente é o `TextoTruncado` do barril, com a ação limpa
(`limparTextoDoDominio`) e o nome do objeto numa string só: corta dentro da trilha (U-176) e põe o texto inteiro no `title`
só quando corta, como as linhas de Minha conta. A mais, no mesmo molde e no mesmo arquivo (o diagnóstico as deixava como
melhoria): os nomes das Equipes e das Filas elegíveis da coluna de 22rem, que também cortavam sem `title`.

**Plano de contas: o motivo do "Importar CSV" desligado está na dica (U-179).** O motivo ("Escolha a Empresa e o Tipo
antes de importar.") vai como `detalhe` da `Dica`, a segunda linha apagada do balão, só com o botão desligado; o
`disabledReason` saiu do `Button` (o `disabled` fica: o botão segue focável e o clique é engolido). Antes o balão do hover
mostrava só a nota do .csv e o motivo morava no `title` nativo. O leitor de tela ouve a nota e o motivo uma vez cada, numa
frase só (`juntarFrases`), como o `desligadoPor` do `BotaoDeIcone`; sem a camada do topo, a dica põe as duas linhas no
`title`. Isto desfaz, de propósito, a escolha do WP6b ("o motivo de desligado é do Button, a dica não o repete").

**Papéis (U-182).** O nome de cada Papel é um `h2` (era `h3` logo depois do `h1`, e o axe acusava a ordem), com as mesmas
classes, como o `CabecalhoDePainel` dos cartões de Equipe. A descrição do cartão ficou só no Papel de sistema: no
personalizado, "Nunca pode mais do que o Papel Membro, que é a base dele." repetia o selo "teto Membro" ao lado do nome, e a
regra virou uma linha única antes da lista dos personalizados ("Cada um tem como base um Papel de sistema e nunca pode mais
do que ele: o teto, no selo ao lado do nome."), no molde da linha dos Papéis de sistema. No Excluir, a dica do destino dos
Agentes diz "Proprietário e Administrador não aparecem: um Agente nunca tem esses Papéis." (sem o "titular" que o resto do
diálogo já tinha perdido).

**Auditoria (U-197).** Tudo na tela, só na hora de mostrar: `CICLO_DE_VIDA` ganhou `rascunho` e `pausado` (a Automação e o
Agente os têm, `AiLifecycle`), e a Mudança diz "rascunho → na lixeira" e "na lixeira → pausado"; o "ok → nok" de um Campo
continua como foi escrito. `acaoNaTela`: o verbo cru "criar", que a importação de 18/11 e os evolvers do domínio (Contas a
receber, Solicitação de pagamento, configuração por Empresa, Processo de Projetos) gravam, vira o particípio que concorda
com o tipo, como a operação escreve ("Definição de Campo criada", "Status criado", "Concessão criada"), pelo conjunto local
`TIPO_FEMININO` (um tipo novo sem entrada cai no masculino); qualquer outra ação sai como antes, sem o código de regra.
`detalheNaTela`: no Registro de um Campo, o código do tipo que a importação grava como detalhe ("longText") vira "Tipo: texto
longo" (`FIELD_TYPE_LABEL`, só leitura). `ROTULO_DO_TIPO` ganhou `grant: "Concessão"`, e a busca procura também no texto que
a tela mostra (achar "criada" na linha que veio com "criar").

**Campos (U-199).** O `td` do Tipo e o número do Preenchido levam `whitespace-nowrap` (o utilitário da coluna Quando da
Auditoria): "seleção única" e "3.802 registros" quebravam em duas linhas em toda linha, também em 1920. A linha dos valores
arquivados continua podendo quebrar, e a largura que falta sai da coluna Campo.

**Membros: encerrar mora no ⋯ da linha (U-201).** O `BotaoDeIcone` vermelho à vista virou o `ActionMenu` "Ações de {nome}",
com um item, "Encerrar a participação…" (ícone `UserMinus`, `destructive`), e os mesmos três motivos de desligado no
`disabledReason` (a Proprietária, a própria pessoa, quem não governa). Escolher faz o mesmo de antes: `?remover-membro=`, e o
diálogo de sucessão não mudou. Foi usada a API de hoje do `ActionMenu` (`items` em array), que o P3-4 muda por dentro.

**Extratos de Marcos Paulo (U-189).** `EXTRATOS_DO_FINANCEIRO` (`navegacao-financeiro.ts`, no molde do `RESUMO_DO_FINANCEIRO`)
é o item do menu, o nome da aba (a casca o lê por `TELAS_DO_TITULO`) e o título da tela (`extratos/page.tsx`): os três dizem
"Extratos de Marcos Paulo" e não divergem mais. A linha que diz o que a tela faz continua embaixo do título. O vídeo e a
jornada do Financeiro não procuram esse nome.

**Nova senha: o convite que já foi aceito (U-044).** `situacaoDoConvite()` (`autenticacao/api-do-servidor.ts`, no molde do
`postarNaApi`, sem lançar erro e com o token só no cabeçalho) pergunta `GET /estado/revisao`, a rota mais leve que a api já
tem: 200 é `aceito` (o Membro já é ativo); 403 com `codigo: CONVITE_PENDENTE` é `pendente` (o gancho de autenticação da api
só o dá ao Membro pendente); o resto é `desconhecida` (sem sessão, sem o endereço da api, a rede que cai, a api que não
responde no prazo, o 401, o 403 de suspenso, encerrado ou sem Membro, o 5xx, o mesmo código fora do 403). A pergunta tem
prazo curto e próprio, `PRAZO_DA_SITUACAO_DO_CONVITE_MS` (3 s, um `AbortSignal.timeout` que vale também para o corpo do
403), porque a página espera por ela antes de desenhar: sem ele (achado da revisão), a api que aceita a conexão e não
responde (o pool do Postgres esgotado, um proxy segurando) deixava o link de convite carregando até o prazo do undici (uns
300 s) ou o da hospedagem, e terminava na tela de erro. `nova-senha/page.tsx` só pergunta com `?tipo=invite`
(junto com o `getUser`, em paralelo) e, com `aceito`, entrega a troca de senha com `conviteJaAceito`: "Crie uma senha nova",
"O convite desta conta já foi aceito. Aqui você só troca a senha." no lugar do subtítulo, sem "Seu nome" nem "Boas-vindas", e
"Gravar a senha". O `tipo` que vai ao servidor passa a ser o da troca (`tipoEnviado`), então o aceite nem é pedido: antes o
envio trocava a senha e depois falhava no aceite, que a api recusa a quem não está pendente. Com `pendente` ou
`desconhecida`, o convite de sempre. A api não mudou.

**As telas de entrada se nomeiam (U-063, só a parte 3; as partes 1 e 2 são do P3-2).** `app/entrar/layout.tsx` e
`app/entrar/esqueci/layout.tsx` (Server Components só com `metadata`) dão à aba "Entrar · N1 Digital" e "Esqueci a senha · N1
Digital", e `nova-senha/page.tsx` exporta "Nova senha · N1 Digital", todos com a `MARCA` de `features/shell/titulo-da-aba.ts`
(só leitura). O h1 do `/entrar` diz "Entrar", com "N1 Digital" no `ed-eyebrow` acima dele, no desenho do cabeçalho do
Formulário público (era o h1 só com a marca). O rodapé Política de Privacidade · Termos e Condições virou
`app/entrar/rodape-legal.tsx` (`RodapeLegal`, com o `ALVO_DE_LINK` de 24 px, que o "Voltar para entrar" também usa) e está no
`/entrar` e no `/entrar/esqueci`, que não o tinha. O lugar do link de saída ficou como estava.

**Configurações dos contêineres (U-020, U-021, U-031).**

- U-020: a frase do bloqueio impedido mora junto do interruptor: o bloco da direita do `InterruptorDeBloqueio` é uma coluna
  com o rótulo e o `Toggle` e, embaixo, o `p.app-meta` com id próprio, "Volte a herdar no nível abaixo para poder bloquear."
  ou "Volte a herdar nos 14 níveis abaixo para poder bloquear." (o número dos níveis listados, em pt-BR). A lista fica com
  "Já definido em:", os nomes e o "Ver mais", e o interruptor é descrito pelos dois ids, a frase e a lista. Antes a frase era a
  última linha da lista, uns 230 px abaixo e 700 px ao lado do interruptor. Enquanto a frase existe, a linha de origem alinha
  pelo topo (`has-[[data-impedimento]]:items-start`, conferido no Tailwind 4.3.3 do worktree), para o selo da origem ficar na
  altura do interruptor e não no meio das duas linhas; o selo "1 de 12 definida nesta Pasta" e a frase ao lado ficaram num
  grupo só, centrados entre si nos dois alinhamentos.
- U-021: "Novo Campo neste nível" (e o formulário que ele abre), "Novo Status" e "Novo Tipo de Tarefa neste nível" moram no
  topo da aba, logo depois da nota de somente leitura; o formulário e o bloqueio não mudaram, e o que se cria entra na lista,
  embaixo. Com 21 Campos o botão ficava a uns 1.650 px do topo.
- U-031: na escolha do Membro do "Dar acesso", quem já vê (os mesmos do "Quem vê" acima: Membro ativo que
  `memberReachesContainer` alcança) ganha "já vê" no detalhe ("Administrador · já vê") e vai para o fim da lista, numa ordem
  estável. Ninguém some, nem a pessoa da sessão, que fica no fim com "você · já vê" ("Proprietário do Espaço de Trabalho ·
  você · já vê"). No privado, o Administrador sem acesso direto não vê, aparece sem "já vê", e é a ele que se dá o acesso
  antes de fechar o nível. A primeira versão tirava a pessoa da sessão que já vê, e a revisão desfez: quem pode conceder
  sempre já vê (`containerAdminRefusal` exige alcançar o contêiner), então ela sumia sempre, e se dar o acesso direto
  antes de tornar o nível privado é o jeito direto de continuar nele (o privado corta o Papel e `updateContainer` não
  concede nada a quem fecha). Sem isso, o Proprietário que fechava a Lista perdia o acesso sem ter como desfazer, ou
  abria o nível para mais gente dando o acesso à Equipe ou ao Papel dele.
- `container-settings.test.tsx` procura o selo do título no cabeçalho da tela (`closest("header")`), não dentro do h1, por
  causa do U-063 do P3-2 (o selo sai do h1): vale antes e depois da fusão.

**Testes.** Novos: `features/configuracoes/caminho-do-gesto.test.tsx` (os três ganchos, o render no endereço de antes e o
clique depois do `replaceState`, no abrir e no fechar) e `features/financeiro/componentes/plano-de-contas-importar.test.tsx`
(reserva e camada do topo, com os dublês de `design/dica.test.tsx`). Casos novos em `redacao-u064-membros.test.tsx` (a linha
que corta e a que cabe; Equipes e Filas), `configuracoes-pente-fino.test.tsx` (o teto uma vez, o h2 e nenhum h3, a dica dos
Agentes no Excluir, o Tipo e o Preenchido sem quebra, e o caso das linhas de Membros reescrito para o ⋯), `auditoria-do-crm.test.tsx`
(o "criar" que concorda, "Tipo: texto longo", "Concessão criada", rascunho e pausado, a busca), `navegacao-financeiro.test.ts`
(o item é a constante, e o h1 da página, desenhada no servidor com o formulário dublado, diz o mesmo nome),
`api-do-servidor.test.ts` (as três respostas de `situacaoDoConvite`; da revisão, o sinal do prazo em toda pergunta, a api
que não responde, com o `AbortSignal.timeout` dublado por um `AbortController` do teste, e o `TimeoutError` e o
`AbortError` no envio e no corpo do 403), `telas-de-entrada.test.tsx` (a página de nova senha chamada como o Next a chama,
com a conta e a api dubladas; o formulário com `conviteJaAceito`; o h1 "Entrar"; o rodapé do esqueci; os títulos), `cabecalho-do-aspecto.test.tsx` (a frase no grupo do rótulo, o plural, os dois ids e o alinhamento;
os casos antigos que liam um id só foram ajustados), `container-settings.test.tsx` (os três "Novo …" antes do primeiro item) e
`acessos-do-conteiner-dialog.test.tsx` (o privado sem "já vê", quem passa a ver vai para o fim; fora do privado, quem vê pelo
Papel depois de quem não vê; da revisão, a pessoa da sessão no fim com "você · já vê" nos dois casos, e um caso novo: o
Proprietário que se dá "Ver" pela tela e torna a Lista privada pelo `updateContainer` do store continua nela e a
administrando, contra a cópia sem o acesso direto, que fica de fora). O comentário do topo de
`formulario-de-extrato.test.tsx` acompanha o nome novo. Fora do `src`, a fumaça do Playwright (`e2e/fumaca.spec.ts`, que o
diagnóstico não listou) esperava o h1 "N1 Digital" do `/entrar`: agora
espera "Entrar" e o título da aba "Entrar · N1 Digital"; não rodou aqui (pede o build de produção e o `next start`).
Checagem de mutação em cada correção: desfeita (ou com a versão do HEAD do arquivo), cada uma derrubou o teste dela, e os
arquivos voltaram ao que estão. As duas da revisão também: o filtro antigo (sem a pessoa da sessão) derruba os três casos
do U-031, e o `fetch` sem o `signal` derruba o do 200 e o da api que não responde.

**O texto citado acima que mudou.** Valem as frases deste bloco onde os anteriores citam as antigas: no bloco do WP6b, "a ação
da linha é o ícone «Encerrar a participação de {nome}»" (agora é o ⋯ "Ações de {nome}") e "a nota do .csv foi para a dica do
botão (U-209; o motivo de desligado é do `Button`, a dica não o repete)" (agora o motivo é o detalhe da dica); nas decisões do
WP2, "Extratos do Marcos" com o nome do sistema de antes (agora "Extratos de Marcos Paulo"); no bloco do WP4, "Já definido em"
continua com 5 e um "Ver mais", mas a frase de voltar a herdar saiu do fim da lista.

**Decisões para o dono vetar.** As do plano, aplicadas por serem só interface:
1. U-201: o ⋯ "Ações de {nome}" com "Encerrar a participação…" em vermelho, no padrão de Papéis, Equipes, Lixeira e Acessos;
   desfaz o ícone à vista do WP6b. Vetar devolve o `BotaoDeIcone` e fecha o U-201 como parcial.
2. U-189: "Extratos de Marcos Paulo" no menu, na aba e no título, com a linha de descrição. As alternativas eram "Extratos
   bancários" (com o nome só na linha) ou manter "Extratos do Marcos"; trocar é mudar uma constante.
3. U-044: quem já é Membro ativo e abre o link de convite vê a troca de senha com "O convite desta conta já foi aceito.". Daqui:
   a frase no lugar do subtítulo (e não numa linha a mais), e a api sem resposta caindo no convite de sempre, também a que
   não responde em 3 s (o prazo da revisão; mudar é uma constante).
4. U-021: os três "Novo …" no topo das abas, para as três ficarem iguais (o mínimo do achado era só o de Campos).
5. U-031: marcar "já vê" e mandar para o fim, sem esconder Proprietário e Administradores (o pedido da r2 era esconder). Daqui:
   "já vê" é o mesmo conjunto do "Quem vê" (só Membro ativo: o pendente e o suspenso não veem agora e ficam sem a marca), e a
   pessoa da sessão fica na lista, no fim, com "você · já vê" (a revisão desfez a saída dela: quem concede sempre já vê,
   então ela sumia sempre, e era o jeito direto de o Proprietário ou o Administrador se dar o acesso direto antes de tornar
   o nível privado). O "você" no detalhe é escolha desta revisão; tirá-lo é apagar um item da lista do detalhe.

Deste pacote: o motivo do "Importar CSV" só na dica, fora da convenção do `disabledReason` no `Button` (§11), como já faz o
`BotaoDeIcone`; a linha única do teto nos Papéis personalizados, com o selo "teto …" como o único lugar que diz a base de cada
um; só o verbo "criar" traduzido na Auditoria, com o gênero por uma lista local; a frase do impedimento "no nível abaixo" e
"nos N níveis abaixo", e a linha de origem alinhando pelo topo só enquanto ela existe; o rodapé legal só no `/entrar` e no
`/entrar/esqueci` (a nova senha e o aceite do convite seguem sem ele); "Entrar" no h1 com "N1 Digital" no sobre-título.

**Fora deste pacote, do domínio ou do backend.**
- A marca do Membro de serviço (o ícone na escolha do Membro do U-031): `Member` não tem marca de serviço no domínio
  (`packages/dominio/src/types/workspace.ts`), e o pipeline é um Membro comum para a tela; o Membro só com e-mail é dado (o
  perfil sem nome).
- O texto cru da Auditoria nasce no dado: o certo é a importação e os evolvers gravarem a frase pronta ("Definição de Campo
  criada"), como a operação normal. A tela só traduz o "criar"; se a importação gravou outros verbos crus, eles continuam crus
  (conferir na base). O mesmo "criar" aparece cru na Atividade recente da ficha de quem fez a importação.
- `useMoverConteinerDialog` (`features/estrutura/mover-conteiner-dialog.tsx:46`) ainda lê o caminho no render, o mesmo defeito
  do r2-fin-1-02, num arquivo que não é de nenhum grupo desta passada.
- As partes 1 e 2 do U-063 (o título da aba da casca e o selo fora do h1) são do P3-2.

**Sem prova no navegador.** Tudo foi provado no jsdom (e o título da página dos Extratos, no `renderToStaticMarkup` do
Node): o "Excluir…", o "Transferir propriedade…" e o "Continuar" do Ato de governança depois de navegar pela barra lateral; o
balão do "Importar CSV" na camada do topo; a altura da tabela de Campos em 1366 (CNPJ numa linha); o alinhamento da linha de
origem com a frase do impedimento e a coluna da direita a 1366 px; o foco que volta ao ⋯ da linha de Membros ao fechar a
sucessão; as telas de entrada sem sessão (`/entrar`, `/entrar/esqueci`) e a nova senha de um Membro ativo com a api de
verdade; o axe de Papéis (heading-order) de novo. Da revisão: o prazo de 3 s contra uma api parada de verdade (o undici no
servidor do Next, e se a hospedagem corta antes) e a opção da pessoa da sessão numa tela estreita, onde o detalhe do Papel
do Proprietário ("Proprietário do Espaço de Trabalho · você · já vê") pode passar dos 45% da linha que a opção dá ao
detalhe e cortar no fim, com o texto inteiro no `title`.

**O portão.** `typecheck`, `lint` e `verificar:tokens` limpos; a suíte do `apps/web` passa inteira menos um caso que já caía
no worktree intocado, antes de qualquer mudança: "sem novidade, a aba diz isso e leva às vencidas", em
`app/(shell)/notificacoes/notificacoes.test.tsx` (de outro grupo, não editado). Ele depende da hora: o `BASE` do seed é o dia
de hoje em UTC, e três Tarefas do Thiago vencem nele às 09:00, 10:00 e 12:00 UTC (`at(0, 9)` e vizinhas, `seed.ts`); antes das
09:00 UTC ele só tem 1 vencida, contra o `toBeGreaterThan(1)` do teste, e depois desse horário passa. Depois da revisão, os
quatro de novo: `typecheck`, `lint` e `verificar:tokens` limpos e a suíte inteira verde (251 arquivos, 3.091 casos), rodada
depois das 09:00 UTC. Numa rodada com a máquina carregada por outros processos (321 s em vez de uns 110 s), dois casos de
outros grupos estouraram os 5 s (`mover-conteiner-dialog.test.tsx` e `casca-wp2.test.tsx`); passaram sozinhos e na rodada
seguinte, a verde.

<!-- Terceira passada · P3-7 (Estrutura na área: campo de data, Tabela, Configurações da Lista e do Espaço, guarda de saída, Formulários da Lista, Pasta com sprints, ficha da Tarefa e o rodapé do construtor do Agente). Bloco acrescentado no fim; nada acima mudou. -->

## Terceira passada · P3-7: campo de data, Tabela, Configurações, guarda de saída, Formulários, Pasta com sprints, ficha da Tarefa e o construtor do Agente

**O que é.** Os 13 itens do grupo P3-7 do plano da terceira passada (parte 2), só em `apps/web`, por cima da parte 1 já
fundida. As causas do diagnóstico foram conferidas no código de agora antes de mudar: todas batiam (as linhas andaram com a
parte 1, a causa não). Nenhum item já estava resolvido pela parte 1; o U-239 tinha uma parte (3) resolvida antes dela (abaixo).
Depois, uma revisão confirmou três achados, corrigidos aqui e marcados "Revisão": o editor da Prioridade que saía da Tabela das
contas (U-246), a guarda que ficava ligada sem o diálogo que a responde (U-225) e o aviso das Visualizações ainda no fluxo (a
causa do U-223 (a)).

**O campo de data (r2-escritor-a-2-02).** `CampoDeData`, peça local de `features/estrutura/task-editors.tsx`, é o Início e o
Vencimento (`TaskAttributeEditors`: a célula da Tabela, a linha Datas da ficha e o formulário inteiro) e o Campo de data e de
data e hora (`TaskFieldValueEditor`), com o mesmo `input className="campo"`, o mesmo `id` e o mesmo rótulo escondido. Antes o
`input` controlado gravava em todo `onChange`: o Backspace no dia deixava o valor vazio e gravava a Tarefa sem vencimento (com o
aviso "Vencimento alterado."), e cada ano intermediário (0002, 0020, 0202) também gravava. Agora:
- com o foco, o campo mostra o rascunho (só depois que a pessoa mexe; antes disso, o gravado, também o que outro Membro gravou);
  sem o foco, o gravado;
- mudar só mexe no rascunho e reinicia a espera de `--dur-pausa-da-data` (800 ms, token novo no fim de `tokens.css`, lido com
  `lerDuracao(..., { medidor: true })`: é tempo de leitura, o movimento reduzido não o zera); grava ao fim da espera, no blur e no
  Enter, só se a pessoa mexeu e só a data inteira com o ano de quatro algarismos a partir de 1000 (`dataCompleta`, exportada);
- o vazio com um pedaço incompleto (`validity.badInput`) nunca grava, e no blur o campo volta ao gravado; o vazio de verdade (os
  três pedaços limpos, o "limpar" do navegador) tira a data só no blur ou no Enter, nunca pela espera, com "Vencimento removido." e
  "Início removido." (o Campo segue "Campo “X” gravado.");
- o Esc descarta o rascunho e a espera; desmontar também, sem gravar (o Esc da `LinhaDeProp` fecha a linha na captura, e o campo
  desmontado não recebe blur).
A espera é necessária, não só o blur: a jornada do Financeiro (`scripts/jornada-financeiro.mjs`, `vencimento`) espera a gravação
só com o `fill`, e o `fill` foca o campo, muda o valor e grava ao fim da pausa. O "Pronto" depois dela não grava de novo.

**As células da Tabela (r2-escritor-a-2-03 e U-246), em `tabela-plana.tsx`.**
- A célula que vira editor (`CELULA_QUE_EDITA`) é `flex w-full min-h-6`, com `group/celula`: ocupa a célula inteira, com o alvo de
  24 px; sem Prioridade ou sem Vencimento, o botão media 8 por 4 px. Vazia, continua sem nada à vista em repouso (a política do
  vazio da Frente D, sem travessão) e mostra o "+" (`MaisDaCelulaVazia`, `--texto-4`) só no hover e no foco da célula, e sempre
  onde o ponteiro não paira, no molde do `ACOES_DO_ITEM`. O nome da célula e o texto escondido não mudaram.
- O editor aberto (`EmEdicao`) mora no teto da coluna (`NO_TETO`, `w-0 min-w-full`): fica com a largura que a coluna já tem e não
  entra na medida da tabela. O conteúdo de repouso fica na mesma área de grade, invisível e fora da leitura
  (`data-repouso-da-celula`), segurando a largura: a coluna também não encolhe quando a célula aberta era a mais larga dela. O
  editor é `relative`: numa coluna mais estreita que ele, passa por cima de uma vizinha, desenhado por cima dela, sem mover nada
  (a da direita; a da esquerda só na Prioridade das contas, abaixo), e o filho que transborda é opaco (abaixo).
- Nas Listas que não são do Financeiro, as colunas que editam pedem a largura do editor
  (`LARGURA_DAS_COLUNAS_QUE_EDITAM`): o Status com `--coluna-status-w` (do P3-4), a Prioridade com `--coluna-prioridade-w` e o
  Vencimento com `--coluna-data-w`. Os tokens novos ficam no fim de `tokens.css` e crescem com a letra pela conta (o `--app-base`, o
  `--e-3` do campo e o `--celula-x`), sem `@media` próprio: `--editor-de-data-w`, `--editor-de-data-e-hora-w` e
  `--editor-de-prioridade-w`, com o mínimo do editor dentro da célula (`MINIMO_DO_EDITOR`; o de data e hora na Tarefa com hora). A
  conta foi medida no Chrome 158 com a Inter (o `.campo` com largura automática, o `globals.css` do worktree compilado pelo
  Tailwind do projeto, numa página fora do repositório): o campo de data pede 144, 153, 161 e 169 px com a letra de 13, 14, 15 e
  16 px; o de data e hora, 188, 199, 211 e 222; o seletor com "Sem prioridade", 139, 147, 154 e 161. Os tokens dão de 4 a 7 px a
  mais (`tabela-plana-celulas.test.tsx` confere a conta contra as medidas). Era o `w-44` (176 px) no campo, o `w-40` na Prioridade e
  o seletor de Status no lugar da pílula: a coluna alargava e tudo andava (7 a 68 px na r2). Revisão: é a largura PREFERIDA do `th`,
  não um mínimo. Com a tabela apertada, o Chrome encolhe a coluna: em 1280 com o menu aberto, a Prioridade e o Vencimento ficaram
  com 148 e 157 px, contra 169,5 e 174,5 px dos tokens. Aí o editor, com o mínimo dele (`MINIMO_DO_EDITOR`), também passa por cima
  da vizinha da direita; não corta, porque nas Listas comuns sempre há uma vizinha à direita (os Responsáveis são a última coluna).
- A Tabela das contas (as Listas do Financeiro) continua com a conta de `COLUNAS_DA_TABELA_DA_CONTA` do P3-4 (o título com 16rem
  ou mais em todo degrau): o Vencimento com 8rem e a Prioridade com 6rem não cabem o editor, e ele passa por cima de uma vizinha
  enquanto está aberto, sem mover as colunas (antes, a coluna crescia). Dar ao editor a largura dele ali pede refazer os degraus do
  P3-4 (em 42rem, o Status, o Vencimento com o editor e o Valor já deixam menos de 16rem ao título): é decisão para o dono, abaixo.
- Revisão: a Prioridade das contas é a ÚLTIMA coluna à vista entre 72rem e 82rem de contêiner (entra em `@6xl`; os Responsáveis,
  só em 82rem), e o editor dela, aberto para a direita, saía da tabela. Medido no Chrome com o CSS compilado e a Inter, numa
  página fora do repositório: 50 px cortados (a seta junto) em 1366 com o menu recolhido e 57 px em 1536 e em 1600 com o menu
  aberto, e o `.corpo-de-tela` passava a rolar de lado enquanto o editor estava aberto. `EmEdicao` ganhou `abreParaEsquerda`: o
  invólucro vira `flex w-0 min-w-full justify-end` (`NO_TETO_ABRINDO_PARA_A_ESQUERDA`, o teto com o editor encostado no fim, sem
  o `block`, que brigaria pelo `display`), e o filho com o mínimo transborda para o lado do começo, por cima da Empresa (à vista
  desde 64rem). Medido: o seletor fica dentro da tabela (de 1141 a 1286 px em 1366, com a coluna indo até 1298) e o corpo não
  rola. Só a Prioridade das contas abre para a esquerda: o Status e o Vencimento sempre têm o Vencimento e o Valor à direita, e
  nas Listas comuns todo editor abre para a direita.
- Revisão: o filho que transborda (`MINIMO_DO_EDITOR`) ganhou fundo opaco, o `--card` dos flutuantes com o raio do campo
  (`OPACO_POR_CIMA_DA_VIZINHA`). O fundo do `.campo` (`--superficie-2`) é translúcido no tema do app, e o texto da vizinha aparecia
  através do editor ("Tria Compa" sob "Sem prioridade", no recorte da medida). O `--card` (#161617) é quase a cor da linha (a
  página com `--superficie-1`), então o tom do campo não muda; a caixa do filho é a do campo nos três editores e nos três degraus
  da letra (medida), e nada sobra em volta dele. O seletor de Status não tem mínimo, ocupa a coluna e não passa por cima de nada.

**A Pasta com sprints (r2-escritor-a-2-06).** O cabeçalho conta todas as Listas da Pasta: `(record.sprint ? dasSprints :
listas).length` (as sprints e as sem período, alcançáveis e fora da lixeira, o mesmo recorte de sem sprints). Dizia "0 Listas"
com a Lista sem período na tela. As réguas "Sprints" e "Listas sem período" não mudaram.

**O Ciclo de vida do contêiner (U-223).**
- Arquivar continua no clique com o contêiner vazio (WP4) e o aviso traz "Desfazer", que desarquiva ("Lista desarquivada."): o
  `Report` do gancho `useCicloDeVidaDoConteiner` ganhou o terceiro argumento, opcional (`desfazer`); quem relata com dois (a árvore,
  as páginas) continua valendo. O "Desfazer" vale também depois da confirmação do contêiner com algo dentro (a volta é exata: arquivar
  só muda o estado próprio; só o cronômetro que corria numa Tarefa de dentro continua fechado).
- Os avisos das Configurações (o `notice` virou `{ texto, desfazer? }`) moram em `AvisosFlutuantes`, filho direto do
  `CorpoDeTela`, como na Lista, na Pasta e na Lixeira: com a aba rolada até o Ciclo de vida, o aviso grudava sob o cabeçalho; sem
  rolar, empurrava o cartão. O mesmo lugar serve aos avisos dos Formulários (r2-escritor-a-1-02 e U-274, abaixo).
- Revisão: e aos da aba Visualizações. O `EditorDeVisualizacoesPadrao` recebe o `report` das Configurações (como os editores de
  `configuration-editors.tsx`) e não tem mais Toasts próprios no fluxo, acima da tabela: no gesto do U-265 (desmarcar e remarcar
  o Calendário), "Visualizações padrão alteradas." aparecia entre os dois cliques e empurrava a lista uns 60 px, e o segundo
  clique caía em outra linha; o erro, que não expira, empurrava a tabela até ser dispensado. O sucesso leva junto a frase das
  Visualizações salvas guardadas, como antes, e a recusa vai com a frase do domínio.
- O gancho ganhou `aoCairOFoco?: "titulo" | (() => HTMLElement | null | undefined)`: depois de um gesto que deu certo (arquivar,
  desarquivar, restaurar, enviar à lixeira e o "Desfazer"), um efeito que roda depois de o diálogo e o menu devolverem o foco o leva
  ao destino SÓ se ele caiu (`focoCaiu`, no fim do barril: no `<body>`, num nó que saiu ou ficou inerte, e sem diálogo por cima do
  destino). O cartão "Ciclo de vida" leva ao primeiro botão da fileira (Desarquivar depois de Arquivar, Arquivar depois de
  Desarquivar e do "Desfazer", Restaurar depois de Enviar à lixeira); a página da Lista e a da Pasta, ao título (`"titulo"`: o `h1`
  do `#conteudo`, com `tabindex="-1"` e sem rolar, a regra de `focarTituloDaTela`, que não sai pelo barril porque `app-shell.tsx`
  o importa). Sem a prop, nada muda (a árvore, que já foca a linha vizinha). A Pasta entrou junto da Lista pela mesma regra (o
  diagnóstico citava só a Lista); o Espaço, cuja página não é deste grupo, fica como estava.

**A guarda de saída das Configurações (U-225).** `features/shell/guarda-de-saida.ts` (novo, no fim do barril): `outraPagina` e
`destinoDoClique`, que moraram no Construtor de Agentes, e `useGuardaDeSaida(ativa, aoSegurar)`, que liga as três portas: o
`beforeunload`, o clique num `a[href]` de outra página do app ouvido na captura do `document` (a mesma página com outra busca,
como `?aba=`, não conta, nem o link de outra aba, de download ou com tecla modificadora) e todo `navegar` da casca
(`registrarGuardaDeSaida`). O Construtor passou a usar o gancho, com a mesma condição (`dirty && !publishing`): o comportamento
dele é o mesmo, e os testes dele passam sem mudança nessa parte. `IdentidadeDoConteiner` ganhou `aoMudarPendencia`, chamado num
efeito quando muda a pendência (a mesma do "Alterações não salvas.": mudou e dá para salvar). `ContainerSettings` guarda a
pendência, liga a guarda e desenha a pergunta na raiz, depois do `CorpoDeTela` e fora do painel da aba (a Geral escondida tem
`display: none` e esconderia o diálogo; e o último `aria-modal` recebe o Esc e o Tab): "Descartar as alterações?", "O que você
mudou nesta Lista (neste Espaço, nesta Pasta, nesta Subpasta) ainda não foi salvo e se perde ao sair.", "Descartar alterações" em
vermelho e "Continuar editando", as constantes de `features/crm/descarte-confirmado.tsx`; descartar faz `router.push` para onde a
pessoa ia. Trocar de aba não pergunta. O Voltar do navegador (`popstate`) não se segura, como no Construtor; e só a aba Geral
entra (os editores em linha de Status, Campo e Tipo ficam como estão). Revisão: ao desmontar, o formulário avisa o fim da
pendência (`aoMudarPendencia(false)`, num efeito só de limpeza). O contêiner que deixa de ser alcançável com a edição a meio
(outro Membro tornou a Lista privada sem incluir quem edita, e a releitura do estado chega sem ela) leva as Configurações ao
"não encontrado", que não tem o diálogo que responde à guarda: sem o aviso, `pendente` ficava `true`, todo link do app e todo
`navegar` eram segurados, e a pessoa só saía pela barra de endereço ou pelo Voltar.

**As Visualizações padrão (U-265).** Com o valor próprio igual ao que o nível herdaria (a mesma inicial e o mesmo conjunto de
disponíveis, sem olhar a ordem; `visualizacoesHerdadas` e `mesmasVisualizacoes`, exportadas de
`editor-de-visualizacoes-padrao.tsx`: o primeiro nível acima que define, ou o padrão da plataforma), uma linha `app-meta` ao lado
do "Voltar a herdar", que ela descreve: "Iguais às herdadas de Pasta X: voltar a herdar não muda o que as Listas abaixo mostram
agora." ("do padrão da plataforma" quando ninguém acima define; "o que esta Lista mostra" na Lista). Nada grava sozinho. O selo
do topo (`cabecalho-do-aspecto.tsx`, do P3-6) continua dizendo "Definidas nesta Lista".

**A aba Status (U-266).** O título da confirmação é "Voltar a herdar os Status de cima?" (a frase do aviso). O foco não cai: um
pedido num estado, atendido num efeito que roda depois de o diálogo devolver o dele, com a raiz dos dois ramos na mesma ref: depois
de Sobrescrever, o ⋯ do primeiro Status; depois de Remover, o ⋯ do vizinho, calculado antes de remover (o seguinte, ou o anterior
se era o último); depois de Voltar a herdar, o "Sobrescrever aqui". Só depois de um gesto que deu certo.

**Os Formulários da Lista (r2-escritor-a-1-02).** O cartão ganhou `data-formulario`. Arquivar leva o foco ao ⋯ do vizinho (o
seguinte, ou o anterior), calculado antes de gravar, ou a "Novo Formulário" quando não sobra nenhum; Desarquivar, ao ⋯ do
Formulário que voltou à lista ativa. O aviso "Formulário arquivado." aparece no pé do que se vê (U-223). Sem "Desfazer": os
Arquivados, com o Desarquivar, ficam logo abaixo. O vídeo do Financeiro (`ferramentas/video-do-financeiro/gravar.mjs`) passa
por esta aba e acha os mesmos nomes ("Novo Formulário", "Copiar link", "Ações de …", "Editar"); o destaque "Salvo" dele aponta
para o texto "Formulário salvo.", que continua na tela, agora no aviso do pé (o quadro do destaque muda de lugar na regravação).

**A ficha da Tarefa (`tarefa-completa.tsx`).**
- r2-escritor-a-2-04: restaurar pela faixa da lixeira, ou pelo "Desfazer" do aviso de lixeira, tira da tela o botão clicado; quando
  a Tarefa sai da lixeira depois de um "restaurar" da ficha, e só se o foco caiu, ele vai ao título (o botão do `h1`; sem edição, o
  próprio `h1`, com `tabindex="-1"`). Restaurar pelo ⋯ deixa o foco no ⋯, que fica. `TaskRecurrence` e `TaskDependencies`
  (`collaboration-editors.tsx`) ganharam `focarAoMontar`: aberta pelo "+" da régua, a seção leva o foco ao "Repetir" (ou "Alterar")
  e ao seletor "Esta Tarefa" do formulário da Dependência, só se ele caiu (a Recorrência mudada por outra pessoa, que remonta a
  seção pela `key`, não rouba o foco de quem está em outro lugar). O "+" das Dependências dentro de "Mais seções" (P3-5) segue
  achando o formulário.
- U-274: o item do ⋯ é "Link público" antes e depois de gerar. No `ShareTaskDialog`, o título é "Link público" nos dois estados, e
  revogar (confirmado) volta ao estado de gerar com `role="status"` no topo do corpo: "Link revogado: quem tiver o link antigo não
  abre mais a Tarefa." (some ao gerar outro e ao fechar). O aviso de criar o Formulário ("Formulário “X” criado. Copie o link para
  divulgar.") já existia e agora se vê, no pé do que se vê (U-223).
- U-239: os dois avisos da ficha (o de sucesso, com "Desfazer" e "Abrir", e o erro) moram em `AvisosFlutuantes`, primeiro filho
  direto do `CorpoDeTela`, na página e no popup: o aviso não empurra mais a linha Datas e o X ganha os 24 px da camada. Texto,
  expiração e ações não mudaram. A parte da ficha conversacional empilhada (o invólucro que rola abaixo de `@4xl`) fica para a r3
  conferir no popup a 1366.

**O quadro do Funil (U-239, `features/crm/quadro-do-funil.tsx`).** Mover avisa quando o servidor aceita, "“X” foi para Proposta.",
a mesma frase do Quadro de Tarefas, pelo arrasto e pelo "Mover para" do ⋯; o aviso anterior sai quando o gesto começa, e a recusa
não diz que foi. O comentário do topo dizia que mover não avisava ("o cartão mudar de coluna já é o feedback"). A parte (3) do
diagnóstico, o arrasto no Quadro de uma Lista comum, já avisava no código antes desta passada: faltava o teste
(`quadro-comum-avisa.test.tsx`).

**O rodapé do construtor do Agente (r2-escritor-b-1-03).** Em `agent-builder.tsx`, `emRascunho` (o Agente aberto existe e está em
`rascunho`): sem mudança, o motivo é "Nada alterado desde o rascunho salvo." (no ativo ou pausado, "Nada alterado desde a última
publicação."); criar em rascunho, e a ativação que falha depois de criar, dizem `RASCUNHO_SALVO` ("Rascunho salvo: o Agente ainda
não está ativo."); salvar a Versão seguinte de um Agente em rascunho diz "Rascunho salvo na Versão N: o Agente ainda não está
ativo."; "Publicado: X · Versão N" ficou para o Agente ativo. `agenteEmRascunho` desce por `agent-config-panel.tsx` até a
`PublishBar`: o botão é "Salvar Versão N" (era "Publicar Versão N"), o texto parado diz "Nada alterado desde o rascunho salvo", e o
link é "Ativar na ficha" ("Abrir a ficha" no ativo), com a seta do barril (`<Icone de={ArrowRight}>`, no lugar do ícone de link
externo de um link que abre na mesma aba) e descrito pela frase do que acabou de ser gravado (`aria-describedby`). Quando o gesto
tira da barra o botão clicado ("Salvar rascunho" só existe no modo novo) e o foco cai, um efeito o leva ao link. O rodapé continua
com a ilha visual dele (`--ab-*`).

**Testes.** Novos: `features/estrutura/campo-de-data.test.tsx` (o pedaço incompleto com o `validity` dublado, a gravação uma vez
ao fim da pausa com o relógio falso e a pausa lida do token, o ano 0020, o Enter, o Esc, os três pedaços limpos no blur com
"Vencimento removido.", a desmontagem e o Campo de data), `features/estrutura/tabela-plana-celulas.test.tsx` (a célula vazia como
alvo e o "+", o editor no teto com o repouso invisível, o mínimo do editor, a classe dos cabeçalhos e a conta dos tokens contra as
medidas do Chrome), `features/shell/guarda-de-saida.test.tsx`, `features/estrutura/configuracoes-guarda-de-saida.test.tsx`,
`features/estrutura/ciclo-de-vida-foco-e-desfazer.test.tsx` (o "Desfazer", a camada, o foco no cartão, na Lista pelo cabeçalho e
pela faixa, na Pasta, o gancho sem destino e o foco que não caiu), `features/estrutura/status-foco-e-titulo.test.tsx`,
`features/estrutura/tarefa-foco-ao-restaurar.test.tsx` (a faixa, o popup, o "Desfazer", o ⋯ e os dois "+"),
`features/estrutura/tarefa-link-publico-no-menu.test.tsx`, `features/estrutura/tarefa-avisos-flutuantes.test.tsx` (página e
popup, o aviso da linha Datas e o erro do início depois do vencimento) e `features/estrutura/quadro-comum-avisa.test.tsx`. Casos
novos no fim de `pagina-da-pasta-wp4.test.tsx` (a contagem com sprints, na Subpasta e desligadas),
`editor-de-visualizacoes-padrao.test.tsx` (a frase, de quem e do padrão, e sem a frase com um tipo a menos e com outra inicial),
`forms-editor.test.tsx` (o foco depois de arquivar o primeiro, o último e o único, e de desarquivar) e `link-publico.test.tsx` (o
título sem link e o "Link revogado"). Mudaram de propósito: em `quadro-do-funil.test.tsx`, o arrasto que "não dá Toast de
sucesso" passou a esperar o aviso na camada flutuante, e a recusa e o "Mover para" conferem o aviso; em `agent-builder.test.tsx`, as
duas esperas da frase de rascunho trocaram de texto, o caso de "Publicar e ativar" confere "Abrir a ficha" e "Publicar Versão 2", e
dois casos novos (o rodapé depois de salvar o rascunho, com o foco no link, e a Versão seguinte salva em rascunho).
Revisão: em `tabela-plana-celulas.test.tsx`, dois casos na Tabela das contas (o editor da Prioridade com `flex` e `justify-end`,
sem `block`, e o filho do mínimo como item direto dele e opaco; o Vencimento e o Status sem `justify-end`) e, nos casos de antes,
nenhum editor das Listas comuns com `justify-end` e o filho do mínimo opaco; em `configuracoes-guarda-de-saida.test.tsx`, a Lista
que some da releitura (o `hidratar` do transporte devolve o estado sem ela, pedido por `useRehidratar`) com a Descrição mudada: no
"não encontrado", o link e o trilho voltam a navegar; em `editor-de-visualizacoes-padrao.test.tsx`, dois casos nas Configurações
(o aviso de alternar um tipo e o erro moram em `.avisos-flutuantes`, filho do corpo, fora do editor). Mudaram de propósito, no
mesmo arquivo: o editor montado sozinho recebe um `report` dublado, e os casos que liam o Toast dele (o "alteradas", o "voltaram a
ser herdadas", as frases das salvas guardadas e a recusa literal) leem o que ele mandou ao `report`.

**Checagem de mutação.** 54 trocas na primeira rodada, ao menos uma por correção (seis no campo de data, sete no U-223, seis no
U-225, duas na célula vazia, uma na contagem da Pasta, cinco no U-246, três no U-265, cinco no U-266, três nos Formulários, quatro
no foco da ficha, quatro no U-274, duas no U-239 e seis no construtor do Agente), cada uma desfazendo a correção no texto do arquivo e rodando os testes dela: 52 derrubaram o teste. As
duas que sobreviveram eram uma troca mal montada (o diálogo da guarda posto dentro do corpo, mas fora da aba escondida: não é o
defeito) e um caso que faltava (o status "Link revogado" que não sai ao gerar outro link só aparece quando o link novo é revogado
por outro caminho). Na segunda rodada, com a troca refeita (o diálogo dentro da aba Geral escondida) e os casos novos de
`link-publico.test.tsx` (o link revogado por fora e o fechar e reabrir), as três trocas derrubaram o teste delas. Os arquivos
voltaram idênticos (sha1) depois de cada troca. Na revisão, 8 trocas: três na abertura para a esquerda (a prop tirada da
Prioridade, o invólucro que a ignora e o `flex` sem `justify-end`), uma no fundo opaco, uma no aviso ao desmontar e três no aviso
das Visualizações (o editor que não grava pelo `report`, as Configurações que não o passam e o código de antes inteiro, com os
Toasts no fluxo). As 8 derrubaram o teste, e os arquivos voltaram idênticos (sha1).

**Arquivos compartilhados.** `estilos/tokens.css`: um bloco "Terceira passada · P3-7" no fim, um `:root` só, fora de camada, sem
`transform` e sem `@media` (o fim não repete o de outro grupo). `features/shell/ui.tsx`: um bloco no fim, com a guarda de saída
e o `focoCaiu`. Nada em `controles.css` nem em `componentes.css`. Deste arquivo, só este bloco.

**Decisões para o dono vetar.** As do plano, aplicadas:
1. U-223: Arquivar o contêiner vazio continua no clique, agora com "Desfazer" no aviso. A outra saída é a confirmação curta também
   no vazio (um clique a mais em todo arquivamento).
2. r2-escritor-a-2-03: em repouso a célula vazia segue sem marca e o "+" aparece só no hover e no foco. Um "Definir" ou um sinal
   sempre à vista contrariaria a Frente D.
3. U-265: nada volta a herdar sozinho quando o valor fica igual: só a frase ao lado do botão.
4. U-266: a ordem do Status novo é do domínio (recomendado: `addStatus` inserir no fim do grupo da categoria, antes dos concluídos
   e fechados); o paliativo de tela (`addStatus` e depois `reorderStatuses`) gravaria duas vezes e deixaria um Registro a cada Status
   criado. Arrastar para reordenar fica fora (Subir e Descer no ⋯ cobrem).
5. U-274: um nome só, "Link público", no menu e no título (o WP4 tinha escolhido dois).
6. U-239: sem "Desfazer" no aviso dos arrastos (o Status da Tarefa e a Etapa do Negócio): a volta não é exata (o Status dispara
   regras, Automações e a próxima ocorrência de uma recorrente; mover o Negócio zera a probabilidade própria, RN-NEG-04), e o quadro
   desfaz pelo arrasto de volta ou pelo ⋯.
7. r2-escritor-b-1-03: "Salvar Versão N" no Agente que existe em rascunho (a outra saída é manter "Publicar Versão N" e corrigir só
   as frases).
Deste grupo:
8. U-246 (corrigida na revisão): na Tabela das contas, o editor maior que a coluna passa por cima de uma vizinha enquanto está
   aberto, em vez de refazer os degraus do P3-4: a da direita, e a da esquerda (a Empresa) na Prioridade, que entre 72rem e 82rem
   é a última coluna à vista; por cima dela, o editor é opaco (`--card`). Nas outras Listas, a largura das colunas que editam é a
   do editor, em tokens que crescem pela conta da letra (sem `@media`); é a largura preferida do `th`, não um mínimo: com a tabela
   apertada (1280 com o menu aberto) a coluna fica menor e o editor também passa por cima da vizinha da direita, como o campo de
   data e hora na Tarefa com hora (a coluna é a do campo de data).
9. U-223: a página da Pasta também leva o foco ao título (o diagnóstico citava a Lista); o "Desfazer" vale também depois da
   confirmação do contêiner com algo dentro.
10. r2-escritor-a-2-02: a pausa de 800 ms; o Enter grava na hora; o rascunho só aparece depois que a pessoa mexe (até lá, o campo
    com o foco acompanha o que outro Membro gravar).
11. U-225: a pergunta diz o nível pela palavra do contêiner ("nesta Subpasta" também).

**Fica para o backend ou para outro grupo.**
- U-274 (4): levar "N envios" do cartão do Formulário às Tarefas que ele criou pede o filtro por origem nas Visualizações
  (`applyView` do domínio não filtra por origem): backend e domínio.
- U-266: a ordem do Status novo (`addStatus`, em `packages/dominio/src/operations/configuration.ts`): domínio.
- Da revisão: o interruptor "Bloquear para os níveis abaixo" do `CabecalhoDoAspecto` (`cabecalho-do-aspecto.tsx`, fora dos
  arquivos deste grupo) ainda desenha os Toasts dele no fluxo, no topo da aba: a mesma causa do U-223 (a), para o grupo dele.

**O portão neste worktree.** Antes de qualquer edição, a suíte inteira passou (269 arquivos, 3.353 casos). Por volta das 07:04
de 2026-11-26, com o trabalho em andamento, a junção `scratchpad/node_modules` (a que liga o `node_modules` do repositório aos
worktrees) sumiu, e não foi este grupo que a tirou; pela regra, ela não foi recriada nem movida, e esperou-se meia hora por ela.
Sem ela, `npm run typecheck`, `npm run lint` e `npx vitest run` não acham as dependências. `npm run verificar:tokens -w @n1/web`
roda como sempre (só usa o Node): 0 falhas. Os outros três rodaram por uma reserva, fora do worktree (na pasta de apoio do
scratchpad), lendo o MESMO `node_modules` para o qual a junção apontava, sem criar junção nenhuma: o `tsc` do repositório com um
`tsconfig` que estende o do `apps/web` e mapeia as dependências por `paths` (sem erro); o ESLint do repositório com a mesma
configuração do `eslint.config.mjs`, importada por caminho absoluto (786 arquivos, 0 erros, 0 avisos); e o Vitest do repositório
com a mesma configuração do `vitest.config.mts` e um resolvedor que lê os especificadores nus a partir do repositório (279
arquivos, 3.420 casos, todos verdes). Quem fundir roda o portão de sempre com a junção de volta. Na revisão (por volta das 08:50
de 2026-11-26), a junção continuava fora e não foi recriada: `verificar:tokens` pelo comando de sempre (0 falhas; sem ela,
`npm run typecheck -w @n1/web` nem acha o `tsc`) e os outros três pela mesma reserva, numa pasta de apoio própria do scratchpad:
o `tsc` do repositório com o `tsconfig.json` do `apps/web` e os pacotes resolvidos como se o arquivo estivesse no repositório
(780 arquivos, 0 diagnósticos), o ESLint com a configuração do `eslint.config.mjs` (786 arquivos, 0 erros, 0 avisos) e o
Vitest (279 arquivos, 3.425 casos, todos verdes; os 5 a mais são os da revisão). O `packages/dominio` que a reserva lê (o do
repositório, o mesmo da junção) é idêntico ao do worktree.

**Para a fusão.** Os dois arquivos compartilhados recebem um bloco só no fim (`tokens.css` com um `:root` sem `@media`, para o fim
não repetir o de outro grupo; `ui.tsx` com dois `export`). `tabela-plana.tsx` é do P3-4 na parte 1 e `tarefa-completa.tsx` do
P3-5: as mudanças daqui ficam por cima das deles, sem desfazer nada (as larguras da Tabela das contas são as do P3-4; o "Mais
seções" do P3-5 segue com o "+" das Dependências achando o formulário). `container-settings.test.tsx` (do P3-6) e
`pagina-da-lista-wp4.test.tsx` (do P3-4) passam sem edição; os casos novos moram em arquivos próprios. Na revisão,
`editor-de-visualizacoes-padrao.test.tsx` mudou também casos de antes do P3-7 (o `montar` passa o `report` dublado e as esperas
do aviso o leem) e ganhou no topo os dublês de `next/navigation` e de `@/dados/crm/canais`; em `tabela-plana.tsx`, a revisão só
mexeu no que é do P3-7 (o `EmEdicao`, o mínimo do editor e a célula da Prioridade), nada nas larguras do P3-4.

**Fica para a r3, no navegador.** A digitação real no campo de data (os pedaços, o `badInput` do Chrome e do Firefox, o calendário
do navegador) e a jornada do Financeiro rodando; a posição dos cabeçalhos da Tabela com e sem editor (o roteiro da r2: a Tarefa 04, a
data e o Status), em 1366 e 1920, e o editor que passa por cima da vizinha na Tabela das contas; o aviso no pé do que se vê nas
Configurações rolada até o Ciclo de vida, na ficha da Tarefa (página e popup, também a conversacional empilhada) e no quadro do
Funil nos 6 s depois de soltar; o foco depois de cada gesto, com leitor de tela; e a guarda de saída com a árvore, a trilha, o
trilho e o atalho "/". Nada disto foi aberto num navegador com o app; a única medida em navegador é a do campo e do seletor, numa
página com o CSS compilado. Da revisão: a Prioridade da Tabela das contas abrindo para a esquerda em 1366 com o menu recolhido e
em 1536 e 1600 com o menu aberto (o corpo sem rolar de lado e a Empresa coberta pelo editor opaco), o editor que passa por cima
da vizinha da direita nas Listas comuns em 1280 com o menu aberto, e, com a edição a meio nas Configurações, a Lista que outro
Membro torna privada (o "não encontrado" e os links do app voltando a navegar). As medidas da revisão também foram numa página
fora do repositório, com o CSS compilado antes do P3-7 (os tokens do bloco e as classes que ele não tinha em linha), não no app.

<!-- Terceira passada · P3-8 (CRM na área e Lixeira: exclusão recusada com caminho, nota interna no fio, cabeçalho do Funil e o verbo único de apagar de vez): acrescentado no fim; nada acima mudou. -->

## Terceira passada · P3-8: a exclusão que mostra o caminho, as notas internas no painel da Conversa, o cabeçalho das Etapas e um verbo só na Lixeira

**O que é.** Os quatro itens do grupo P3-8 do plano da terceira passada (parte 2), só em `apps/web`, conferidos contra o
diagnóstico, que foi feito antes da fusão da parte 1. As causas apontadas batiam com o código depois da fusão; só as linhas da
página da Conversa andaram (a lateral, que era `:703-747`, foi para `:714-764` com o U-107 do P3-3). A parte 1 não tinha
resolvido nenhum dos quatro: o P3-3 mexeu em `ciclo-de-vida.tsx` (r2-crm-2-01, no `useCicloDeVidaDoRegistro`) e em
`ficha-de-contato.tsx` (U-004 e U-112), em trechos que não são os daqui. Nada nos arquivos compartilhados além deste bloco:
nenhuma peça nova no barril, nenhum token, nenhuma regra de CSS.

**r2-escritor-c-1-01 (o cabeçalho das Etapas do Novo Funil).** `formulario-de-funil.tsx`, `ListaDeEtapas`: as três trilhas
(`minmax(0,1fr) 9rem auto`) moram só num invólucro (`data-grade-das-etapas`), e o cabeçalho (ainda `aria-hidden`), a `<ol>` e
cada `<li>` as herdam por subgrid (`sm:col-span-full sm:grid-cols-subgrid`; o Tailwind 4.3.3 do worktree gera
`grid-column: 1 / -1` e `grid-template-columns: subgrid`, conferido no compilador dele). Com uma grade no cabeçalho e outra em
cada linha, a trilha `auto` do cabeçalho não tinha item e valia 0, o `1fr` crescia e "Probabilidade padrão (%)" caía sobre as
setas e o Remover; com o subgrid, a trilha `auto` tem a largura das ações em toda linha e o rótulo fica sobre os campos de
número. Abaixo de `sm` segue empilhado, e nenhum nome acessível mudou. É o primeiro `subgrid` do código (Chrome 117, Firefox
71, Safari 16). A partir de 1760 px (o `--app-xs` vai a 13 px) o rótulo ainda quebra em duas linhas, agora sobre a coluna dos
números: o diagnóstico deixou assim (uma linha só pediria encurtar o rótulo, que o teste do escritor-C-22 cita, ou uma largura
nova por token nos três degraus).

**U-235 (a exclusão recusada, agora com o caminho).**
- (a) A descrição não promete o que a caixa da recusa desmente. `descricaoDaExclusao` (exportada de `ciclo-de-vida.tsx`):
  com o gesto travado (o impedimento da conferência ou a recusa 409 da api), "Não dá para enviar {rótulo} para a Lixeira." ou
  "Não dá para excluir {rótulo} de vez."; sem trava, e enquanto confere, a frase de sempre. Vale para todo diálogo de exclusão
  do CRM (as quatro fichas, as listas e a Lixeira do Espaço). A falha de rede, que deixa tentar de novo, não troca a frase.
- (b) Trocar o admin ali mesmo. `DialogoTrocarAdmin` saiu exportado de `vinculos-da-empresa.tsx` (como o `DialogoDeCargo` no
  U-257). Na ficha do Contato, `saidaDaRecusa` põe na caixa da recusa, para cada Empresa do bloqueio (`bloqueios.empresas`) em
  que este Contato tem o vínculo de admin vigente, o botão "Trocar o admin de {Empresa}": ele fecha a exclusão e abre, fora do
  `PageHeader`, a `TrocaDeAdminDaFicha`, no molde da restauração da Lixeira das Empresas (lê `useEmpresa`; enquanto lê, um
  `ConfirmDialog` "formulario" com "Carregando a Empresa…"), que desenha o MESMO diálogo da ficha da Empresa. O sucesso vai ao
  aviso da ficha, e o gravar das Empresas já revalida `/contatos`: o vínculo deixa de ser admin, e o Excluir aberto de novo
  confere sem o bloqueio. O botão fica desligado com a frase do Papel que não edita Empresa (`usePodeNoCrm("editar",
  "empresa")`; nenhum Papel de hoje edita Contato sem editar Empresa, então é defesa). A Empresa do bloqueio em que este Contato
  não tem o vínculo de admin vigente fica só com o link, sem o botão. Com a Empresa fora do `ativo` (revisão), nada de
  formulário: a arquivada também bloqueia (a conferência e a api só deixam de fora a da lixeira), mas a api só troca o admin de
  Empresa `ativo` (a `edicao` recusa com 409 `EMPRESA_INATIVA`), e a ficha da própria Empresa não oferece "Trocar admin…" fora
  dele. A `TrocaDeAdminDaFicha` desenha então um `ConfirmDialog` "formulario" com o mesmo título, a descrição "{Empresa} está
  arquivada." (ou "está na lixeira.", na corrida com a recusa da api) seguida de "Restaure a Empresa antes de trocar o admin.",
  o link "Abrir a ficha de {Empresa}" e o confirmar desligado com essa frase. Ele entra por `key` no lugar do de espera, em vez
  de só trocar a descrição dele: o foco entra de novo, no link, e o leitor de tela ouve a frase nova.
- (c) A mesclagem conferida (`conferencia-de-exclusao.tsx`). Toda mesclagem grava no sobrevivente o Registro "Contato
  sobrevivente da mesclagem" (`mesclarContatoNoEspaco`; a `mergeContacts` antiga gravava a mesma frase, e a migração manteve o
  id do Contato), que o `GET /estado` entrega: é o sinal que a tela tem, já que nem a lista nem a ficha trazem os absorvidos.
  `ACAO_DO_SOBREVIVENTE_DA_MESCLAGEM`, `useAbsorveuNaMesclagem(id)` (o `some` sobre `data.activity`: objeto `contact`, a ação e
  o resultado `ok`) e `useSobreviventesDaMesclagem()` (o conjunto, guardado por lista de Atividade com o tamanho e as duas
  pontas; não é um `useMemo` pela referência, porque a `aplicarDiferenca` muta a lista em lugar). A `ConferenciaDoContato` de
  vez, se ele absorveu, responde logo com o impedimento só de `FRASE_DO_CONTATO_QUE_ABSORVEU` ("Este Contato absorveu outro
  numa mesclagem e por isso não pode ser excluído de vez. Ele pode ficar na Lixeira ou ser restaurado."), sem links e com as
  leituras pausadas: resolver Negócios e Conversas não o libera. Na ida para a Lixeira a mesclagem não conta. Saíram
  `NOTA_DA_MESCLAGEM` (a nota genérica, igual para todo Contato, com um "também" sem antecedente), as três `notaDaExclusao` que
  a passavam e, sem mais uso, a prop `nota` do diálogo e a `notaDaExclusao` de `OpcoesDoCicloDeVida` e de `useExclusaoNaLista`.
- (d) O impedimento conhecido antes do clique desliga o item (§10). Na ficha do Contato, `motivoParaNaoExcluirPermanentemente`
  com a frase; `AcoesDaLinhaDaLixeira` ganhou `motivoParaNaoExcluir` (opcional: só o "Excluir permanentemente"; o Restaurar
  não muda, e o Papel vem antes), que a Lixeira dos Contatos passa pelo conjunto; na Lixeira do Espaço, o motivo da linha de
  Contato soma a frase depois do Papel.

**U-236 (a nota interna no painel da Conversa).** `features/crm/notas-internas-da-conversa.tsx` (novo: `NotasInternasDaConversa`,
`notasInternas`, `NOTAS_NO_PAINEL`) lê as mesmas páginas do fio: `useMensagens(conversaId, { limite: 200, deslocamento })` com a
conta de `conversation-thread.tsx` (a primeira página diz o total; acima de 200, vale a última), então cai nas mesmas chaves de
SWR (nenhum pedido a mais no caso comum, e o `invalidarCrm("/mensagens")` de quem registra a nota já o atualiza). Filtra as
`interna` sem `marcacaoExclusao`, a mais recente primeiro (no mesmo instante, a de `seq` maior). Sem nota, não desenha nada
(como os Participantes); com nota, um `RecordPanel` "Notas internas" com a contagem e o ícone `StickyNote`, e uma `<ol>` com as
três mais recentes: o texto num `TextoTruncado linhas={3}` e, embaixo, em `app-meta`, quem escreveu (o Membro por
`useNomeDoMembro`, o Agente pelo nome; o resto só com a hora, como no fio) e `fmt.instant(criadoEm)`; acima de três, "e mais N
notas no fio" (`contagem` do barril). A página da Conversa o põe logo depois do painel "Conversa": a nota é da Conversa, não do
Contato, por isso não entra na `ColunaDoContato`. O texto da nota passa a aparecer duas vezes na página (no fio e na lateral
aberta por "Dados do Contato"): a medida da r2 ("aparece 1 vez") muda de propósito.

**r2-escritor-a-1-01 (um verbo só para apagar de vez na Lixeira).** `configuracoes/lixeira/page.tsx`, com o verbo recomendado, o
do CRM: o item do ⋯ da Tarefa é "Excluir permanentemente" (era "Eliminar agora"); a confirmação, "Excluir “X”
permanentemente?" com "Excluir permanentemente" no vermelho cheio (era "Eliminar “X” agora?" e "Eliminar para sempre"); o aviso,
"Tarefa excluída: X." (era "Tarefa eliminada: X."); o texto do topo, "…a agenda da Lista a exclui de vez, com as Subtarefas, e
“Excluir permanentemente”, no ⋯ da linha, faz o mesmo sem esperar. Contatos, Empresas e Negócios também se excluem de vez pelo ⋯
da linha…"; o vazio, "A Tarefa é excluída de vez depois de N dias…"; e a Dica sem exclusão (`SEM_EXCLUSAO`, era
`SEM_ELIMINACAO`), "Não se exclui daqui: só a Tarefa, o Contato, a Empresa e o Negócio saem de vez pela lixeira.". O gatilho do ⋯
da Tarefa também passou a "Ações de {nome}", o das linhas do CRM e de todo ⋯ de linha do app (revisão: era "Mais ações de
{nome}", o único do app, e a mesma tabela tinha o mesmo menu de um item com dois nomes no leitor de tela e na Dica). O Registro
do domínio continua "Tarefa eliminada" (Auditoria) até o domínio mudar.

**Da implementação: o vermelho cheio no "Excluir permanentemente" do CRM.** O diálogo de exclusão permanente do CRM
(`DialogoDeExclusao` no modo `permanente`: as quatro fichas, as listas e a Lixeira do Espaço) passou a `irreversivel`, o vermelho
cheio que o `ConfirmDialog` documenta para o que não tem volta (U-264); enviar à Lixeira segue o contornado. Com o verbo único, a
mesma tabela tinha o mesmo botão em dois pesos: a Tarefa no cheio, o Contato, a Empresa e o Negócio no contornado.

**O texto citado acima que mudou.** Valem as frases deste bloco onde os anteriores citam as antigas: no WP4, "Eliminar agora" no
⋯ da linha da Tarefa (agora "Excluir permanentemente"); no WP5, a regra da mesclagem como a nota `NOTA_DA_MESCLAGEM` no diálogo
(agora impedimento da conferência e item desligado); no G5, "Eliminar agora" com "Eliminar para sempre", "a nota da mesclagem" do
Contato na Lixeira e a Dica "Não se elimina daqui" (agora "Não se exclui daqui").

**Decisões para o dono vetar.** As do plano, aplicadas por serem só interface:
1. r2-escritor-a-1-01: "Excluir permanentemente" na Lixeira inteira (o termo do CRM, já na mesma tabela e nas listas do CRM).
   Ficam as frases "eliminada de vez" fora da Lixeira (o não encontrado, a confirmação do contêiner, o painel Ciclo de vida, o
   `TaskPanel` e o `ContaDrawer` do U-019), para a varredura junto do verbo do U-019, que a parte 1 deixou com o dono: decidir as
   duas juntas. Vetar é trocar as frases da página e os nomes nos testes.
2. U-235: não desfazer a mesclagem (RN-CON-14: o mesclado é terminal), e a tela dizer isso ("Ele pode ficar na Lixeira ou ser
   restaurado."). O resto segue padrões já decididos: §10, a saída da recusa como o "Migrar Negócios", o diálogo exportado como
   no U-257.
3. U-236: sem as rotas de editar e apagar, a nota segue só acrescentável e o painel não tem ⋯. A recomendação para o backend:
   editar só pelo autor, com a marca "editada"; apagar deixando "Nota apagada por X" no fio, como a Mensagem apagada no
   provedor.

Deste pacote: o vermelho cheio no "Excluir permanentemente" de todo o CRM (desfazer é tirar o `irreversivel` do
`DialogoDeExclusao`); o sinal da mesclagem pelo Registro de Atividade, e não por um campo da api (se o domínio trocar a frase, a
detecção para em silêncio, e os testes que mesclam pelo domínio caem); o impedimento da mesclagem sem os outros motivos (os
Negócios e as Conversas não aparecem com ele, porque resolvê-los não libera); "e mais N notas no fio" com a palavra da contagem;
o autor da nota pelo `useNomeDoMembro` ("Membro não encontrado" para o id que o estado não conhece, onde o fio deixa em branco);
o "Trocar o admin de {Empresa}" só para a Empresa em que este Contato é o admin vigente; esse botão ligado também com a Empresa
arquivada (a caixa da recusa não sabe o estado dela, porque `bloqueios.empresas` só traz id e nome: quem diz é o diálogo, que lê
a Empresa; desligar antes do clique pediria o estado no bloqueio, no backend); o gatilho "Ações de {nome}" no ⋯ da Tarefa da
Lixeira (desfazer é voltar o `label` e os testes da Lixeira); o cabeçalho das Etapas que segue quebrando em duas linhas a partir
de 1760 px.

**Fora deste grupo, ou do backend.**
- U-235: desfazer a mesclagem (operação nova no domínio e rota na api; a decisão é do dono). O certo, no backend, é
  `GET /contatos/:id` e a linha da lista trazerem `absorveuOutros`: com o Registro de Atividade, uma mesclagem feita noutra aba
  só aparece na releitura da revisão, e até lá a recusa 409 da api fica dentro do diálogo, como antes. O Contato absorvido não
  aparece em lista nenhuma: é o modelo (o mesclado é terminal e o endereço dele leva ao sobrevivente).
- U-236: o ⋯ da nota com Editar e Apagar pede `PATCH /mensagens/:id` e `DELETE /mensagens/:id` só para a interna, com a regra no
  domínio (quem pode, a Atividade, a nota apagada que deixa rastro). Com as rotas, o balão do fio (`conversation-thread.tsx`,
  fora deste grupo) ganha o ⋯. Uma leitura com filtro de direção na api tiraria a dependência da janela de 200 do fio.
- Os comentários de `features/estrutura/ciclo-de-vida-do-conteiner.tsx` e de `features/estrutura/nao-encontrado.tsx` (arquivos
  do P3-7) ainda citam o "Eliminar agora"; mudam na varredura do verbo do U-019.
- Visto e não mudado (fora dos itens): o "Encerrar vínculo" da ficha do Contato com o último admin (`EncerrarVinculoDoContato`,
  U-257) tem o mesmo desenho que o U-235 (a) corrigiu na exclusão: a descrição promete ("{Contato} deixa de constar entre os
  Contatos de {Empresa}…") acima da nota que trava, e a saída dele é o link "Trocar o admin em {Empresa}", que leva à ficha da
  Empresa, enquanto a recusa da exclusão agora troca o admin ali mesmo. Uma passada seguinte pode dar a ele a mesma frase de
  "não dá" e a mesma `TrocaDeAdminDaFicha`.

**Testes.** Novos: `features/crm/conferencia-de-exclusao.test.tsx` (de vez, o sobrevivente trava logo com a frase, sem Negócio
nem Conversa e sem ler nada, com a rede parada; quem não absorveu e o absorvido não travam; na ida para a Lixeira a mesclagem não
conta; só o Registro de Contato com resultado `ok` conta; o conjunto acompanha a lista de Atividade mutada em lugar) e
`features/crm/notas-internas-da-conversa.test.tsx` (sem nota não desenha; as três mais recentes com o autor e a hora e o "e mais
2 notas no fio"; a apagada no provedor fica de fora, e "e mais 1 nota no fio"; acima de 200, a última página pela mesma chave do
fio, só as duas chaves do fio; a ordem de `notasInternas`). Casos novos: `formulario-de-funil.test.tsx` (o invólucro com as três
trilhas, o subgrid no cabeçalho, na lista e nas linhas, e o campo de probabilidade na 2ª célula), `ciclo-de-vida.test.tsx` (a
descrição travada pela conferência e pela recusa 409, a falha de rede que não troca a frase, `descricaoDaExclusao`, o vermelho
cheio do permanente e o contornado da Lixeira, e `AcoesDaLinhaDaLixeira` com `motivoParaNaoExcluir` e o Papel antes),
`ficha-de-contato.test.tsx` (a descrição travada no 409 e na conferência; o "Trocar o admin de Alfa" que fecha a exclusão e abre o
diálogo com "Buscar novo admin"; o botão desligado com a frase do Papel, injetada por um dublê de `usePodeNoCrm` que só troca a
resposta de "editar Empresa" quando o teste pede; o vínculo encerrado sem botão; o sobrevivente, pela mesclagem do domínio, com o
item desligado; o (d) do escritor-C-14 sem a nota; e, na revisão, a Empresa arquivada, pela conferência, e a que foi para a
lixeira depois da recusa 409, pela corrida: nenhum campo do formulário, a descrição com o estado, o confirmar desligado com
"Restaure a Empresa antes de trocar o admin.", o link "Abrir a ficha de Alfa" com o foco nele e nenhum
`POST /empresas/e1/trocar-admin`), `listas-do-crm.test.tsx` (a linha do sobrevivente desligada, a vizinha não),
`lixeira-segunda-passada.test.tsx` (o item e a confirmação da Tarefa com o verbo novo e o aviso "Tarefa excluída"; o ⋯ da Tarefa e
o do Contato com o mesmo gatilho, "Ações de {nome}", e o mesmo item, sem nenhum "Mais ações de" na página; nenhum "elimin" na
Lixeira cheia nem na vazia; o Contato sobrevivente desligado) e, no fim de `pagina-da-conversa.test.tsx`, o painel "Notas
internas" na lateral, depois do "Conversa", e a nota registrada por `POST /mensagens` que aparece nele pela invalidação (sem nota,
sem painel). O contrato do WP4 em `busca-e-lixeira-do-crm.test.tsx` mudou só nos nomes (o item, a confirmação e, na revisão, o
gatilho do ⋯), de propósito; e o fim daquele caso, que procurava um "Mais ações de Ana Descartada" que nunca existiria (o ⋯ do
Contato é "Ações de Ana Descartada", e o comentário dizia que ele não tinha ⋯), agora prova a Lista da lixeira, que não sai de
vez, sem ⋯ nenhum, e o Contato com o dele.

**Sem prova no navegador.** Nada foi aberto na tela de verdade. A mecânica do subgrid foi medida num Chrome headless, numa página
avulsa com as mesmas trilhas e o mesmo `--app-xs`: com a grade antiga, o rótulo começava 122 px à direita dos campos (x 881 contra
759, a 1366); com o subgrid, o x do rótulo é o dos campos (759 a 1366, 1036 a 1920), com a mesma largura (144 px), e a 1920 ele
ainda quebra em duas linhas. Ficam para a r3: a medida no diálogo de verdade a 1366 e 1920; o diálogo "Trocar o admin de
{Empresa}" aberto da ficha do Contato (o foco que passa da exclusão para ele) e o da Empresa arquivada (a espera que dá lugar a
ele, o foco no link e o leitor de tela com a frase nova); o painel "Notas internas" na lateral a 1366 (a coluna de
`--coluna-lateral-w`) e o corte em três linhas de uma nota longa; e o vermelho cheio nas confirmações do CRM.

**Checagem de mutação.** Cada correção foi desfeita sozinha, com os testes dela rodando, e o arquivo voltou byte a byte (cópia e
conferência): o Funil inteiro de volta ao HEAD; e 26 trocas pontuais, todas derrubaram os testes delas: a descrição que não muda
com a trava e a que ignora o 409; o `irreversivel` tirado; a linha da Lixeira que ignora `motivoParaNaoExcluir`; a saída que some,
a que esquece o Papel e a que aparece para qualquer vínculo; a ficha sem o motivo do sobrevivente; a conferência sem a mesclagem,
a que a conta também na ida para a Lixeira, a que aceita qualquer resultado do Registro e o conjunto guardado só pela referência;
a lista de Contatos e a Lixeira do Espaço sem o motivo; os seis textos antigos da Lixeira (o item, a confirmação, o aviso, a Dica,
o vazio e o topo); a página da Conversa sem o painel; e o painel sem a última página, com a nota apagada, na ordem do fio, com
todas as notas e desenhado sem nota. Na revisão, mais sete, pelo mesmo método (o arquivo devolvido e conferido por SHA-256), e
todas derrubaram os testes delas: a troca que desenha o formulário com a Empresa arquivada; sem a `key` (o foco fica no Cancelar
da espera); o confirmar dela ligado; a frase que diz "arquivada" também da Empresa na lixeira; o guarda que só olha a arquivada (a
da lixeira abria o formulário); o gatilho da Tarefa de volta a "Mais ações de" (quatro casos caem); e a Lista com ⋯ (a asserção
do WP4 que antes não podia falhar agora cai).

**O portão.** No meio do trabalho, entre umas 07:00 e 07:05 de 26/11, a junção `scratchpad/node_modules` (de onde o worktree tira
os pacotes) sumiu, sem nenhum comando deste grupo mexer nela; os outros worktrees ficaram sem ela também. A regra proíbe
recriá-la, e ela não voltou em mais de 20 minutos de espera. Antes de ela sumir, rodaram verdes pelo comando de sempre os testes
do Funil, do ciclo de vida, da ficha do Contato, da conferência nova e das listas. Depois, o portão rodou por um arnês que mora
só no scratchpad (`p3-8-arnes/`, nada no repositório e nenhum link criado), que resolve os nomes de pacote pelo MESMO
`node_modules` para onde a junção apontava (o do repositório, só leitura; o `packages/dominio` de lá é igual ao do worktree,
conferido por `diff`): o Vitest 5.0.1 com o espelho do `vitest.config.mts` e um `resolveId` que procura o pacote a partir da raiz
do repositório; o `tsc` como a API do TypeScript dele, com o mesmo `tsconfig.json` e a mesma regra de resolução só para o nome de
pacote que o worktree não acha; e o ESLint 9 com um gancho de resolução do Node registrado só no processo. Resultado: `tsc` com 0
diagnósticos em 772 arquivos (ele achou dois erros de tipo num teste novo, corrigidos), `eslint .` limpo (o arnês aplica as
regras: uma violação de `rules-of-hooks` posta pela entrada padrão caiu), `verificar:tokens` pelo comando de sempre (472 tokens,
502 arquivos, 0 falhas) e a suíte inteira do `apps/web` verde: 271 arquivos, 3.379 casos. Quem fundir, com a junção de volta, roda
o portão pelos comandos de sempre. Na revisão (26/11, por volta das 08:00) a junção seguia fora: `npm run typecheck` e
`npm run lint` param antes do código (o `tsc` e o `eslint` não são achados), e o portão rodou pelo mesmo arnês, sem mudar nada
nele: `tsc` com 0 diagnósticos em 772 arquivos, `eslint .` limpo (de novo, uma violação de `rules-of-hooks` pela entrada padrão,
sem arquivo criado, caiu), `npm run verificar:tokens` pelo comando de sempre (472 tokens, 502 arquivos, 0 falhas) e a suíte
inteira do `apps/web` verde: 271 arquivos, 3.381 casos (os dois novos da Empresa fora do `ativo`).

**Revisão (os quatro achados confirmados).**
- A troca do admin com a Empresa arquivada terminava em recusa: o botão da caixa abria o formulário, e a api respondia 409
  `EMPRESA_INATIVA` só depois do confirmar. Agora a `TrocaDeAdminDaFicha` não desenha o formulário fora do `ativo` (o item (b) do
  U-235, acima).
- O fim de linha: a cópia de `pagina-da-conversa.test.tsx` tinha virado LF por inteiro (1.290 linhas; `git ls-files --eol`
  mostrava `w/lf`, e o git avisava "LF will be replaced by CRLF"), e os dois testes novos (`conferencia-de-exclusao.test.tsx` e
  `notas-internas-da-conversa.test.tsx`) nasceram em LF. Os três voltaram a CRLF por um script que só troca `\r?\n` por `\r\n`
  (e confere que o texto sem os `\r` é o mesmo); `git ls-files --eol` mostra `w/crlf` em todos os arquivos do grupo, os três não
  rastreados por `-o`, e o aviso sumiu. O diff não muda: com `core.autocrlf`, ele já mostrava só as 78 linhas acrescentadas.
- O gatilho do ⋯ da Tarefa na Lixeira: "Ações de {nome}", como o das linhas do CRM (o parágrafo do r2-escritor-a-1-01, acima).
- A asserção do WP4 que nunca falhava: agora prova a Lista sem ⋯, e o comentário diz o que a tela faz (os Testes, acima).

<!-- Terceira passada · P3-9 (IA, Ferramentas e Formulário público: a Ação da Automação, o cartão Metadado do Documento, o diálogo Novo Flow, o Documento na lixeira e a validação do Formulário). Bloco acrescentado no fim; nada acima mudou. -->

## Terceira passada · P3-9: a Ação e a Validação da Automação, o Metadado e a lixeira do Documento, o Novo Flow e o resumo do Formulário público

Parte 2 da terceira passada, por cima da parte 1 já fundida. As causas do diagnóstico conferiram no código de agora (as linhas
andaram); a parte 1 não tinha resolvido nenhum dos seis itens. Uma diferença do diagnóstico: o rascunho de Lista do seed
(`aut_lista_rascunho`) nasce SEM Ação (o seed limpa as Ações dele, e a Validação diz "Adicione ao menos uma Ação."), então os
testes do U-233 lhe dão a Ação "Criar Tarefa" das outras Automações do seed, com o `targetExpression` "lst_funil_sdr", que é o
cenário da auditoria (uma Ação que nenhum motor executa, sem problema nenhum).

**U-233, a Ação da Automação e a Validação.**

- `automacoes/automacao-spec.ts`: o campo "Em qual registro (opcional)" (`targetExpression`, com o exemplo "lst_funil_sdr" e a
  ajuda "O identificador do registro em que a Ferramenta agiria.") saiu de `PARAMS_LIVRES`: a Ferramenta sem formulário próprio
  fica só com "Parâmetros avançados (opcional)", que já fala em linguagem comum. Nada lê o valor (o domínio só o copia, em
  `automacoes-editor.ts`), e ele continua indo e voltando sem o campo: `valorDaAcao` o põe no valor plano, o `BlocoForm` só
  troca a chave do campo mexido, e `acaoDoValor` o devolve à Ação. O cartão (`resumoDaAcao`) perdeu o "· em …": diz "Com
  parâmetros avançados" ou "Sem parâmetros".
- `lista-de-problemas.tsx`: a manchete só é verde sem item nenhum (nem aviso) e sem a prop nova `neutra`; nos outros casos vai
  no `--texto-2` das linhas. Só a Automação manda aviso hoje (o construtor de Flow e a Habilidade mandam só problema), então a
  cor só muda nela.
- `automacoes/editor-de-automacao.tsx`: `recusaPublicar` diz "Restaure a Automação antes de publicar." logo depois da recusa
  de administrar, com a Automação fora de uso (arquivada ou na lixeira): o "Publicar vN" do ⋯ da aba Versões ficava ligado na
  lixeira, e o `publishAutomation` do domínio não recusa. O `PainelDeValidacao` recebe `editavel` e `foraDeUso`: fora de uso, a
  manchete é "Nenhum problema na vN." no tom neutro (era "o rascunho pode ser publicado", em verde, ao lado do "Restaurar");
  com rascunho e nenhuma Ação que rode, "Nenhum problema impede a publicação." (o aviso vem logo embaixo); nos outros casos, a
  frase de antes. O "Corrigir" de cada problema só aparece com `editavel` (o rascunho, sem recusa de editar); antes bastava
  existir rascunho, também na lixeira.
- `automacoes/publicar-automacao-dialog.tsx`: com o aviso de que nenhuma Ação roda, a manchete é "Nenhum problema impede a
  publicação.", fora do verde; sem ele, a de antes ("Nenhum problema: a Versão pode ser publicada.", verde).

**U-237, o cartão Metadado do Documento.** `CampoQueGrava` (`features/ia/campos.tsx`) ganhou `multilinha`: o controle passa a
ser o `TextArea` do sistema com `rows={1}` e `autoGrow`, que cresce com o texto até o teto do componente (o `maxHeight` padrão)
e só então rola. O resto é o de sempre: o Enter grava e não quebra linha (o `preventDefault` do invólucro), o Esc desiste, sair
do campo grava, e desligado diz o motivo. A quebra de linha que chega colada vira espaço: o valor continua uma linha só, como o
campo de uma linha já deixava, e a tela só o quebra para mostrar. Rótulos e Resumo da ficha do Documento usam `multilinha`: o
valor longo quebra na largura do cartão e fica inteiro à vista, sem entrar no campo para rolar, e o `title` deixa de ser
preciso. Sem a prop nada muda (os Atributos do editor de Automação).

No celular, a altura do toque (achado da revisão): o `TextArea` leva só `.campo`, sem o `.alvo-toque` do `TextInput`, e o de
uma linha ficava com uns 37,5 px abaixo de 768 px, sob os 44 px de todo controle (o alvo de toque de
`docs/05-design-system/DIRECAO-VISUAL.md` e de `COMPONENTES.md`). O invólucro do multilinha marca `data-multilinha="true"`, e o
bloco "Terceira passada · P3-9" no fim de `estilos/componentes.css` dá ao textarea filho dele a altura mínima do `.alvo-toque`
(`--controle-h-lg`), na camada e no degrau dele (`@layer components`, `max-width: 767px`), só com `min-height`. O bloco não foi
para o fim de `controles.css`: lá o fim é o bloco do WP6a, que o `wp6a-estilos.test.ts` lê até o fim do arquivo como uma regra
só, e `componentes.css` é o arquivo do `.alvo-toque`.

**r2-escritor-a-2-01, o Documento na lixeira.** `motivoSemVersaoNova(documento, colecao)`, em `conhecimento/rotulos.ts` ao lado
de `estadoDaColecao`, escolhe a frase pelo estado efetivo (B36): Coleção na lixeira, "Restaure a Coleção da lixeira antes de
criar uma Versão."; Documento na lixeira, "Restaure o Documento da lixeira antes de criar uma Versão." (no molde do vizinho
"Restaure o Documento da lixeira antes de mover."); o Documento ou a Coleção arquivados, a frase de antes ("Um Documento
arquivado não recebe Versão nova."); ativo, nenhuma. Com os dois na lixeira, a da Coleção, porque `restaurarDocumento` recusa
enquanto ela está lá ("Restaure a Coleção antes.", o mesmo motivo do "Restaurar da lixeira" desligado ao lado). Os três lugares
trocaram o literal pela função, depois da recusa de permissão do domínio: `documento-completo.tsx` (o "Nova Versão" do
cabeçalho, o "Restaurar Versão…" do ⋯, o "Restaurar esta Versão" de cada linha e o diálogo do Texto da Versão),
`colecao-completa.tsx` (o "Nova Versão" do ⋯ de cada Documento, inclusive na seção da lixeira) e `nova-versao-dialog.tsx`. O
desenho do botão não mudou: a segunda parte do achado não procedia (o sólido desligado do WP6a).

**r2-escritor-b-1-01, o Novo Flow que voltava a oferecer "Criar".** Em `ferramentas/criar-flow-dialog.tsx`, no molde do U-224
(Criar Espaço, Pasta e Lista): o aceite do servidor não volta o `criando` a falso. O diálogo guarda `criado` (`{ id, nome }`), o
botão fica desligado e carregando com o motivo "Abrindo o construtor…" (era "Criando…" antes da resposta, e continua), e o corpo
diz "Flow “<nome>” criado. Abrindo o construtor…" num `<p role="status">`, no lugar do erro. Quem fecha é a navegação (o
`router.push` do `onCreated`). Fechado nesse meio (Cancelar, X, Esc ou véu), o `onCancel` chama `aoCriarDepoisDeFechar(id,
nome)` antes de `onClose`, como quem cancela no "Criando…": a pessoa fica na lista, com o aviso de que o Flow foi criado.

**r2-escritor-b-1-02, o erro que ficava depois do Nome corrigido.** O erro do diálogo virou `{ texto, campo }`, com o `field`
da recusa local e, quando vem, o da recusa do servidor. O do Nome sai do pé e mora embaixo do Nome, no molde da linha da Etapa:
dentro da função do `Field`, depois do `TextInput`, um `<p id="<id>-erro" role="alert" class="ajuda" data-erro="true">`, e o
`TextInput` recebe `invalid` e o `aria-describedby` dessa frase; mudar o Nome a tira na hora (a recusa do servidor com o campo
do Nome vai para o mesmo lugar, sem o "Não foi possível criar o Flow:"). A mais, na mesma classe do achado: o erro do Canal
("Escolha um Canal ativo.") sai quando o Canal muda, tanto o da recusa local quanto o da recusa do servidor com o campo do Canal
(este com o "Não foi possível criar o Flow:" na frente), e mexer no Nome não o tira. Ele fica no pé porque o `Select` do sistema
não tem `aria-invalid` nem `aria-describedby` (dar-lhe isso é `design/components.tsx`, fora deste grupo). O pé fica para o erro
do Canal e para o que não é de campo nenhum: o do servidor, com "Não foi possível criar o Flow:", e o do Membro.

**U-238, o resumo do Formulário público.** Em `formulario-publico/formulario.tsx`, `erroGeral` passou a ser só a frase do
servidor (recusa, conflito, falha), que segue como é até o próximo envio. A validação local liga `validacaoLocal` (o envio que
passa a desliga, antes de o servidor responder), e o resumo é derivado: `erroGeral ?? (validacaoLocal && pendentes > 0 ?
frase : null)`, com "Responda o campo obrigatório antes de enviar." para um e "Responda os N campos obrigatórios antes de
enviar." (`formatarNumero`) para mais. Os pendentes são os erros das perguntas à mostra (`errosAMostra`, que também dá os
links): a pergunta que um gatilho escondeu sai da conta e do link, e um `field` do servidor que não é pergunta fica, como antes.
Preenchido o último, o resumo some, também depois do Tab; com dois e um preenchido, passa ao singular com um link só. O foco vai
ao resumo a cada tentativa inválida, local ou do servidor, por `tentativasInvalidas` (um contador), e não pela troca da frase:
o segundo envio inválido com a mesma frase não o focava.

**Testes.** Casos novos: `automacoes/automacao-spec.test.ts` (a spec do "Criar Tarefa" só com `params`; a Ação do seed que vai e
volta com o `targetExpression`; o cartão sem "lst_funil"); `wp6a-editores.test.tsx` (a Validação e o Publicar pelo estado: a
manchete sem Ação que rode e o cartão sem o id, a lixeira no tom neutro sem "Corrigir", o "Publicar v1" do ⋯ da aba Versões na
lixeira e na arquivada, a Ação que roda em verde e na lixeira neutra sem aviso, o "Corrigir" só onde se edita; Rótulos e Resumo
como textarea de uma linha, e os dois casos de antes do Metadado com `HTMLTextAreaElement`; o Documento na lixeira e o
arquivado); `wp6a-ia.test.tsx` (a manchete do Publicar com e sem aviso, a regra da cor da `ListaDeProblemas`, o `CampoQueGrava
multilinha` em sete casos, entre eles a altura do toque: a marca no invólucro, o seletor da regra que pega o textarea, e a regra
lida de `componentes.css` na camada, no degrau e no token do `.alvo-toque`; a linha de texto sem a marca, com o `.alvo-toque`; o
Nova Versão do Documento na lixeira); `conhecimento/estado-da-colecao-e-da-fonte.test.tsx` (`motivoSemVersaoNova` nos estados,
os dois na lixeira inclusive, e o ⋯ da lista da Coleção); `ferramentas/wp6a-ferramentas.test.tsx` (o "Abrindo o construtor…" e
o segundo clique que não cria outro Flow; o erro do Nome embaixo dele e a saída ao corrigir; o do Canal no pé, que sai ao trocar
o Canal; a recusa do servidor com campo, pelo servidor falso que agora também recusa pela regra com `field`: a do Nome embaixo
dele, ligada a ele e sem o "Não foi possível criar o Flow:", que sai ao mudar o Nome, e a do Canal no pé, com a frase inteira,
que sai ao trocar o Canal e não ao mexer no Nome; fechar durante o "Abrindo…" avisa, e fechar sem criar não); e
`formulario-publico/formulario.test.tsx`, num describe próprio no fim (um obrigatório que, preenchido, tira o resumo também depois
do Tab; dois e um preenchido, no singular com um link só; dois envios inválidos que focam o resumo nos dois; a recusa do servidor
que fica depois de mexer no campo; a pergunta escondida por um gatilho fora da conta). Os casos de antes ficaram: o "recusado pelo
servidor, diz por quê…" do Novo Flow (a frase no pé, erro sem campo), o (e) do Formulário e o cancelado no "Criando…".

**Decisões para o dono vetar.**

1. U-233 (a do plano): o campo "Em qual registro" sai do formulário da Ação. A outra saída era mostrá-lo só nas Ações que já têm
   um valor guardado, com a ajuda de que ele não tem efeito, mas aí os ids internos do seed apareceriam no formulário. Desfazer é
   devolver a linha a `PARAMS_LIVRES` e o "· em …" a `resumoDaAcao`.
2. U-233: "Restaure a Automação antes de publicar." vale fora de uso, na lixeira e também arquivada; e o "Corrigir" passou a
   seguir `editavel`, que inclui a recusa de permissão (quem não administra deixou de ver um "Corrigir" que abria o bloco sem
   poder gravar).
3. U-237 (a do plano): os Rótulos como selos ficam fora. Mostrar os selos ao lado do campo repetiria os rótulos (C5), e trocar o
   campo por selos com × e um campo de acrescentar é peça nova do design system (o `Chip` com o nome do × por rótulo, o corte com
   `title`, o foco depois de remover), numa passada própria. Daqui: a quebra de linha colada vira espaço (o risco que o
   diagnóstico deixava em aberto), para o valor continuar uma linha só.
4. r2-escritor-a-2-01: com o Documento e a Coleção na lixeira, a frase da Coleção (o primeiro passo).
5. r2-escritor-b-1-01: a frase "Flow “<nome>” criado. Abrindo o construtor…" fica no corpo e no motivo do botão; se a navegação
   falhar sem erro, o diálogo fica nela até alguém fechá-lo, como em Criar Espaço, Pasta e Lista.
6. r2-escritor-b-1-02: o erro do Canal segue no pé, mas sai quando o Canal muda.
7. U-238: a pergunta que um gatilho escondeu sai da conta e dos links do resumo (o diagnóstico não a tratava).

**Fora deste grupo, do domínio ou do backend.**

- U-233: um esquema de parâmetros por Ferramenta (os campos gerados e o seletor do registro), a regra que barra publicar uma
  Versão sem Ação que roda (`validarAutomacao`, `packages/dominio/src/operations/ia/automacoes-validacao.ts`) e `publishAutomation`
  recusar a Automação arquivada ou na lixeira, que a api aceita numa chamada direta. O `targetExpression` continua no dado do
  seed, com ids internos.
- r2-escritor-b-1-02: o `Select` com `aria-invalid` e `aria-describedby` e um id para o erro do `Field` (`design/components.tsx`,
  dividido pelo P3-1 e pelo P3-4): com ele, o erro do Canal iria para baixo do Canal, e todo formulário ganharia a ligação.
- U-237: o `TextArea` do sistema com o `.alvo-toque` quando `rows === 1` (`design/components.tsx`), numa passada do design
  system. Com ele, a marca `data-multilinha` e o bloco do P3-9 no fim de `componentes.css` sobram e saem juntos.

**Sem prova no navegador.** Tudo foi provado no jsdom: a cor da manchete e a aba Versões em `/ia/automacoes/<id>` (U-233); a
quebra dos Rótulos e do Resumo a 1366 e a 1920, a altura que o cartão ganha com um Resumo longo e os 44 px deles abaixo de 768
px (U-237: o jsdom não aplica o CSS, e a prova é a marca no DOM com a regra lida do arquivo); o "Abrindo o construtor…" durante
a compilação da rota do construtor e o fechar nesse meio, com a navegação mais recente vencendo (r2-escritor-b-1-01); o anúncio
do resumo no leitor de tela quando passa ao singular (U-238).

**O portão.** Na base, antes de qualquer edição, os seis arquivos de teste do grupo passaram (110 casos). No estado final, com
as correções da revisão: `typecheck` limpo (769 arquivos), `lint` limpo (775 arquivos, nenhum erro nem aviso),
`verificar:tokens` limpo (472 tokens, 501 arquivos, 0 falhas) e a suíte inteira do `apps/web` verde (269 arquivos, 3392 casos).
Os seis arquivos do grupo somam 149 casos, 39 novos: `automacao-spec.test.ts` (5), `wp6a-editores.test.tsx` (38),
`wp6a-ia.test.tsx` (33), `estado-da-colecao-e-da-fonte.test.tsx` (8), `wp6a-ferramentas.test.tsx` (36) e `formulario.test.tsx`
(29). A mutação desfez uma correção por vez e rodou o teste dela: 33 trocas, as 27 da primeira rodada (uma por correção) e 6 das
correções da revisão (do U-237, o invólucro sem a marca, o CSS sem a regra e a regra noutro degrau; do r2-escritor-b-1-02, a
recusa do servidor com o campo do Nome que ganha o "Não foi possível criar o Flow:", a que perde o campo do Nome e a do Canal
que perde o campo). O teste caiu nas 33, e os arquivos voltaram idênticos (sha1).

## Ajuste pedido pelo dono · a tela de carregamento

O dono não gostou do carregador de ícones (aro brilhante girando, os ícones do produto se revezando dentro
dele e "Carregando…" à vista) e escolheu o **monograma N1 discreto**. O `CarregadorDeIcones` virou `Carregador`
(`design/carregador.tsx`), com a mesma API (`rotulo`, `tardio`, `className`) e os mesmos três lugares de uso
(carregamento duro, espera da hidratação em `design/esqueletos.tsx` e a navegação tardia em `app-shell.tsx`):

- só o monograma da marca, 32 px (`--carregador-tam: 2rem`), no `--acento`, com o `pulso` do esqueleto em
  `calc(2 * var(--dur-pulso))`; sem aro, sem brilho, sem ícones e sem texto à vista;
- o rótulo continua no `role=status`, num `sr-only` (o leitor de tela segue ouvindo "Carregando…");
- movimento reduzido e `data-movimento="minimo"`: a marca fica parada em 0,6 de opacidade;
- a forma do monograma (`MONOGRAMA`) mudou para `design/marca.ts`, porque o design não importa de features/;
  `features/shell/brand.tsx` a reexporta para quem já a lia de lá (o selo do robô no Início);
- saíram os tokens `--dur-icone` e `--carregador-n` e os keyframes `ciclo-icone`; `scripts/capturar-movimento.mjs`
  troca `.carregador-icone` e `.carregador-aro` por `.carregador-marca` na lista do repouso permitido;
- teste novo: `design/carregador.test.tsx`.

Desatualizado em docs/ (só leitura aqui): `docs/05-design-system/COMPONENTES.md` ("`.carregador` /
`CarregadorDeIcones`") e `docs/05-design-system/DIRECAO-VISUAL.md` ("carregador de ícones (aro e ciclo)" nos laços
infinitos permitidos).

### Segundo ajuste do dono · carregador opaco e o Resumo da conta numa linha

- **Carregador:** "tudo no cinza, só a logo, sem transparência". O `.carregador` agora pinta `--page` (opaco) e pega o
  ponteiro: nada da tela velha nem do esqueleto aparece ou recebe clique por baixo. A marca fica inteira (sem
  opacidade) e respira no tamanho (`@keyframes carregador-respira`, `scale` 1 a 1,08, `calc(2 * var(--dur-pulso))`).
  Camada nova `--z-carregador: 31`: acima do cabeçalho sticky da tela (30), abaixo da barra global (32), do robô, dos
  menus e dos diálogos. Na navegação, o `ConteudoDaTela` (app-shell.tsx) embrulha o `<main>` e o carregador num
  invólucro `relative` (sem transform, overflow nem container-type: Lei 2), para a capa cobrir só a área da tela e
  não a barra global. O `tardio` aparece em `--dur-1`.
- **Resumo da conta** (`conta-drawer.tsx`, popup e página cheia): "tomando muito espaço". Virou uma faixa de uma
  linha (`dl` em `flex flex-wrap`): cada item é "Rótulo valor · detalhe" lado a lado, sem o rótulo em cima nem o
  Valor grande (fica `app-base` em `--peso-forte`). O "·" antes do detalhe é `::before` (fora do texto lido). Medido
  no navegador: 37 px de altura em 1366 (antes, cerca de 90).
- Testes ligados à data real (caíram na virada para 27/11, também sem estas mudanças): o caso da data divergente em
  `tarefa-completa-conta.test.tsx` lê o vencimento da própria conta, e os dois casos do relógio em
  `inicio-no-crm-novo.test.tsx` partem do dia real (`hojeAs`), com a mesma hora do caso.

### Ajuste pedido pelo dono · busca em Funis e o documento do cliente no Resumo da conta a receber

- **Busca em Funis** (`app/(shell)/crm/funis/page.tsx`): o dono pediu porque os Funis vão crescer. No molde de Empresas:
  campo "Buscar pelo nome do Funil" (rótulo sr-only "Buscar Funil", `data-atalho-busca` e `aria-keyshortcuts="/"`), 300 ms
  de espera, `q` em `GET /funis` (a api já aceitava: o `QUERY_LISTA` comum, `ilike` no nome), contagem do recorte
  ("0 de 1 na busca"), "Nenhum Funil encontrado." com "Limpar a busca" e a aba vazia sem o campo (o foco vai à aba).
  `FiltroDeFunis` ganhou `q` e a chave `/funis?…&q=…` (dados/crm/funis.ts). Nada mudou na api.
- **Documento do cliente no Resumo da conta a receber** (`conta-drawer.tsx`): o Cliente leva o documento ao lado do nome, depois
  de um "·" (a faixa do Resumo é uma linha), como o "Quem recebe" de Contas a pagar. O cliente é o vínculo da conta (`clienteDe`): só a Empresa tem documento fiscal
  (identificador `documento_fiscal`; o Contato não tem documento), lido pela ficha que já existe (`useEmpresa`, `GET
  /empresas/:id`). CNPJ só com dígitos ganha a máscara; 14 dígitos é CNPJ, 11 é CPF, o resto "Documento". Sem documento,
  com Contato, sem leitura ou sem permissão, fica só o nome, como antes. Uma leitura a mais ao abrir a conta, com cache.
- Testes: `listas-do-crm.test.tsx` (busca de Funis, Lixeira sem campo, foco ao limpar na aba vazia) e
  `resumo-da-conta-cliente.test.tsx` (novo).

### Ajuste pedido pelo dono · a barra de Canais da Conversa: um seletor por tipo

- O dono (print da Conversa com quatro WhatsApps): "tá confuso, tem vários WhatsApps". As abas por Canal (WP3) repetiam
  "WhatsApp" em cada número conectado e mandavam o resto para o "Mais". Agora a barra em cima do fio
  (`features/crm/barra-de-canais.tsx`) tem UM seletor por tipo (WhatsApp, Instagram, E-mail, na ordem da plataforma),
  cada um um `ActionMenu` com os Canais ativos do tipo: o nome, o número (`identificadorDoCanalParaLer`: +55 DD
  9XXXX-XXXX, +1 XXX XXX-XXXX, o @ do Instagram), oficial ou não oficial, a conexão caída por extenso e o ponto da
  conexão (`ItemDeMenu.marca`, novo: verde `--sucesso`, `--aviso` com erro, `--texto-4` desconectado).
- O seletor do Canal aberto fica verde (`--sucesso-lavado`) com o número embaixo do nome do tipo quando o Canal está
  conectado; com a conexão caída, o número sai em `--aviso` e a linha de regra logo abaixo diz o resto. O nome
  acessível diz tipo, Canal, número e conexão ("WhatsApp: Suporte · WhatsApp não oficial, +55 11 98765-4321, conectado").
- Escolher um Canal no menu é o que a aba fazia (`trocarAba`: troca de Canal e, na Caixa, de Conversa; o foco volta ao
  seletor do tipo no fio que remonta). Fica no menu, desligado e dizendo por quê: o Canal cujo tipo o Contato não tem
  (mesmo com Conversa antiga), e, sem Conversa no Canal, a conexão caída ou o Instagram em que só o Contato começa.
  Com Conversa, o Canal caído continua escolhível (o histórico é dele). Um tipo sem Canal que sirva fica apagado, mas
  abre, para o menu dizer o porquê. Na ficha da Tarefa (5.2.1), só o Canal da Tarefa.
- A Reunião deixou de ser um ícone no canto: entra na mesma fileira, com o nome à vista, logo depois dos tipos (só
  quando o Contato tem uma, como antes). A Tarefa fica no canto direito. O "Responder por" do compositor não mudou.
- Quais Canais existem e quem alcança o Contato continua no domínio (`canaisDoFioNasTabelas`); agrupar por tipo é só
  desta tela. Nada mudou na api.
- Testes: `conversation-thread.test.tsx` trocou os ajudantes de aba pelos da barra (`seletorDe`, `canalAberto`,
  `canaisNoMenu`, `escolherCanal`) e ganhou (7) a (7d) e a nova (F1), do teclado no menu.
