# servicos

Ler primeiro: [`../../CONTEXT.md`](../../CONTEXT.md) e [`../CONTEXT.md`](../CONTEXT.md)

Os casos de uso. Compõem operações de `@n1/dominio` e falam com os repositórios. A transação começa e termina aqui.

Um serviço existe quando a operação precisa de I/O ANTES de entrar na Unidade de Trabalho — a rota compõe (`rotas/operacoes.ts` → `servicos/*.ts` → `persistencia/unidade-de-trabalho.ts`). Se a operação não precisa de I/O prévio, a rota chama `executar()` direto: a Unidade de Trabalho já cobre esse caso sozinha, sem passar por aqui.

## `convidar-membro.ts`

`convidarMembro(pedido, deps?)` — o exemplo do contrato. Antes de `executar()`: resolve o e-mail do convite contra o Supabase Auth (`resolverUsuarioPorEmail`, `apps/api/src/autenticacao/resolver-usuario.ts`). Dentro de `executar()`: `inviteMember` (domínio puro) recebe o `userId` já resolvido e reativa o mesmo Membro `removido` se houver um (RN-ET-11, PERS-09). `deps.resolverUsuario` existe só para teste — produção usa o resolvedor real.

## Anexos (`storage-uploads.ts`)

Nota fiscal, boleto e comprovantes vivem em bucket privado do Supabase da
plataforma (D-04): a documentação da Supabase é explícita — download de um
bucket privado exige JWT com RLS ou URL assinada temporária, nunca uma URL
pública permanente. É por isso que o envio é em duas fases (`abrirSessaoDeUpload`
→ `emitirTicket` → upload direto do navegador → `confirmarObjeto`), e por
que `urlDeDownload` gera uma URL nova a cada leitura em vez de guardar uma —
uma URL assinada guardada seria, na prática, um segredo de longa duração
escapando do controle do servidor.

O caminho do objeto (`objectKey`) é aleatório — um uuid — e nunca o nome de
arquivo que o usuário escolheu. Nome de arquivo de nota fiscal costuma
carregar razão social e valor (T-02-14); um caminho previsível a partir do
nome do arquivo vazaria isso pela própria estrutura do bucket, mesmo que o
conteúdo estivesse protegido.

MIME declarado pelo cliente nunca basta (T-02-06/Tampering): o navegador
pode mentir sobre o `Content-Type` sem esforço. `confirmarObjeto` baixa o
conteúdo depois do upload e confere a **assinatura de arquivo** nos
primeiros bytes contra o tipo declarado (`%PDF-` para PDF, os três bytes
iniciais de JPEG, a assinatura de PNG, `RIFF`/`WEBP` para WebP; XML exige
que o primeiro caractere não-espaço seja `<`) — é essa checagem, não o
`Content-Type` do upload, que decide se o arquivo vira anexo.

A service role de Storage vive só em `storage-uploads.ts` (via o client
admin que `autenticacao/verificar-token.ts` já constrói) e nunca é devolvida
por nenhuma rota: o navegador só recebe o ticket de upload assinado
(`createSignedUploadUrl`, escopo de um único objeto, `upsert: false`) ou a
URL de download assinada — nunca a credencial que os gera.

### O anexo da Mensagem (Fase 16)

A Mensagem do CRM usa as mesmas funções do bucket com a lista e os tetos DELA, sem mexer no Formulário:

- **A lista é do domínio** (`TIPOS_ACEITOS_NA_MENSAGEM`, `@n1/dominio/crm/midia`): PDF, XML, JPEG, PNG, WebP, áudio
  (ogg, mpeg, mp4, aac), vídeo (mp4, 3gpp), docx, xlsx, pptx, csv, txt e zip. O `TIPOS_ACEITOS` de `storage-uploads.ts`
  (PDF, XML, JPEG, PNG, WebP) continua sendo o do Formulário público e da Tarefa, e continua recusando áudio.
- **Opções por pedido, o padrão é o de hoje.** `emitirTicket(…, opcoes)` e `confirmarObjeto(…, opcoes)` recebem tipos,
  prefixo da chave (`workspace/<ws>/conversas/<id>/<uuid>`, nascida no servidor), teto por tipo e o tamanho que o
  cliente diz que vai subir (acima do teto, o ticket não sai). A confirmação compara o tipo RESERVADO e confere o
  conteúdo inteiro, nunca só o `Content-Type`.
- **Tetos:** `tetosDeMidia()` e `tetoDoTipo()`: 16 MiB para áudio e vídeo (`UPLOAD_MAX_BYTES_MIDIA`) e 25 MiB para o
  resto (`UPLOAD_MAX_BYTES`), D-16-08.
- **Assinaturas novas** (`assinaturaConfereComTipo`): OggS, MP3 (ID3 e quadros), `ftyp` no byte 4 (MP4, M4A, 3GP),
  ADTS e ZIP. `familiaDoZip` separa docx, xlsx e pptx de zip comum lendo `[Content_Types].xml` e a pasta `word/`,
  `xl/` ou `ppt/` do diretório central (o EOCD nos últimos 64 KiB; comentário que imita um EOCD é ignorado e ZIP64 ou
  diretório inflado é recusado). csv e txt não têm assinatura: valem só se `pareceTexto` (aceita Windows-1252, o CSV do
  Excel brasileiro).
- **`urlDeDownload(objectKey, { download })`** assina uma URL nova a cada abertura (TTL de 5 min); documento sai com
  `Content-Disposition` de download.
- **A porta `armazenamento-de-anexos.ts`** (`ArmazenamentoDeAnexos`: abrir sessão, emitir ticket, confirmar, assinar,
  subir, remover, listar) é o que o serviço de Mensagens, a mídia recebida e a coleta de órfãos usam; a implementação
  padrão delega a `storage-uploads.ts` e o teste injeta `criarArmazenamentoFalso()` (`../testes/armazenamento-falso.ts`).
  `listarObjetos` lista UMA pasta, sem descer, e não tem deslocamento (o limite de 500 está em
  `.planning/phases/16-*/deferred-items.md`). `coletarOrfaos` de `storage-uploads.ts` não é chamada por produção: a
  coleta da Fase 16 passa pela porta.
- **Nada disso rodou contra o Supabase Storage real:** os testes de rota e de mídia usam o falso.

### A lista de Mensagens (`crm/mensagens.ts`)

O serviço de Mensagens fica separado do serviço do Formulário: a lista do fio (`listar`, por `(criado_em, seq)`) e o
envio (`enviar`, que grava a Mensagem `pendente` e chama `enfileirarEnvio` na mesma transação), a anotação interna, os
três serviços de anexo e `reenviar` ("Tentar de novo") vivem aqui, atrás de `ServicoDeMensagens`. A recebida não passa
por ele: entra por `crm/recebimento.ts` (`receberMensagem`), a única porta da recebida.

### A Tarefa da Mensagem recebida (`crm/tarefa-da-mensagem.ts`, Sessão 5)

`criarServicoDaTarefaDaMensagem({ pool }).aplicar({ workspaceId, canalId, contatoId, conversaId })` é o que o processador de
entrada chama depois de gravar a Mensagem. Primeiro uma consulta barata (`registros`, coleção `lists`) vê se o Canal está numa
Lista conversacional ativa; se não, devolve `sem_lista` sem travar o Espaço. Se está, roda um gesto misto
(`gesto-misto.ts`): `lerDoCrm` decide por `tarefaDaRecebida` (domínio) e, só quando há o que fazer, trava o Contato e lê Canal,
Conversa e Identificador; a operação é `aplicarTarefaDaRecebida`; `gravarNoCrm` avisa `conversa.mudou`, que faz a tela
conferir a revisão do Espaço na hora (a Tarefa mora em `registros`). A decisão "nada" é uma recusa de `lerDoCrm`, que desfaz
limpo e NÃO sobe a revisão: uma Mensagem que não mexeu em Tarefa não faz nenhuma aba reidratar.

O Ator é o sistema, pelo Canal (`mensagem:<canalId>`). Quem AUTORIZA a escrita é um Membro que alcança a Lista (o atribuído da
Conversa, ou o Proprietário/Administrador); o "Agente do pipeline" não serve, porque é Convidado e Convidado não cria Tarefa.
O Canal conta como `conectada` para a Tarefa porque a Mensagem acabou de chegar por ele.

## CRM (`crm/`, Fase 7)

Um serviço por recurso — `contatos.ts`, `empresas.ts`, `funis.ts`,
`negocios.ts` — com a mesma forma: `criarServicoDe…({ pool, acesso })`
devolve a interface que a rota chama, cada método devolve `ResultadoCrm<T>`
(`resultado.ts`: `sucesso(valor)` ou `recusa(status, frase, { codigo,
campo?, bloqueios? })`), nunca lança para a rota. As regras puras vêm de
`@n1/dominio/crm/*`; o serviço as aplica sobre o que leu do banco.

**`comTransacao` (`transacao.ts`).** `begin` → `fn(cliente)` → `commit` no
sucesso, `rollback` na recusa. O `commit` fica **dentro do `try`** que tem o
`catch` de tradução, de propósito: o constraint trigger deferido da 007
("toda Empresa tem ao menos um Contato admin", D-08) só dispara no
`commit`, e é ali que um 23514 precisa virar 409 e não 500. Os repositórios
recebem o `PoolClient` e nunca abrem transação.

**Pré-checagem para os 409 ricos, SQLSTATE como rede.** D-07 (Funil ou
Etapa com Negócios), D-08 (Empresa sem admin) e D-09 (Contato que é o
único admin de uma Empresa ou dono de Negócio) exigem dizer *quem* bloqueia
— o serviço consulta antes de escrever e devolve `bloqueios` com a lista ou
a contagem. Entre a pré-checagem e a escrita outra requisição pode entrar;
aí é o constraint do banco que segura, e `traduzirErroDePg` transforma
`23505`/`23503`/`23514` em 409 com uma frase em português cadastrada em
`FrasesDeRestricao`, **sem o nome do constraint** (T-07-06). SQLSTATE sem
frase é relançado e vira o 500 genérico. Exceção (Fase 15, D-15-07): `40P01`
(deadlock) vira sempre 409 `CONFLITO_TRANSITORIO` ("Tente de novo."), sem
constraint a citar.

**Permissão antes de qualquer escrita (D-14, `acesso.ts`).** Todo método
chama `exigir(acesso, membro, acao, recurso)` antes de ler ou escrever: o
Papel é lido de `plataforma.registros` (`members` → `roles`) a cada
requisição, e a decisão é `podeNoCrm` de `@n1/dominio/crm/permissoes` — a
mesma matriz que a tela consulta para esconder botões. `membro` cria, edita
e exclui Contato, Empresa e Negócio; só `administrador`/`proprietario`
configura Funis e Etapas e reabre Negócio `ganho`; `convidado` só lê. A
tela esconde; o backend recusa (403 `PERMISSAO`).

**Proprietário (D-11, `resolverProprietario`).** Sem `proprietarioId` no
corpo, Proprietário e `criado_por` são o Membro da sessão; com ele, tem de
ser Membro `ativo` do MESMO Espaço (id removido, inexistente ou de outro
Espaço cai na mesma recusa 409 `PROPRIETARIO_INVALIDO`, T-07-40).

**Espaço.** `workspace_id` vem de `request.membro`, nunca do corpo; todo
`WHERE` dos repositórios o leva (T-07-01). Um registro de outro Espaço não
existe: 404, não 403.

## Contato mesclado (Fase 14)

**RN-CON-14: o Contato `mesclado` é somente leitura em todo serviço do CRM
novo.** `mesclado` é o quarto estado do Contato (011): o Contato foi absorvido
por outro (`mescladoEmId`) e não volta. Em `crm/contatos.ts` o helper `escrita`
confere o estado logo depois de travar a linha e, antes de qualquer outra regra,
recusa **409 `CONTATO_MESCLADO`** — "Este Contato foi mesclado e agora é somente
leitura. Abra o Contato que ficou." Isso cobre editar, os três gestos de
Identificador, arquivar, restaurar, lixeira e exclusão permanente, e a linha do
banco não muda. `obter` e `listar` seguem liberados (a tela leva o absorvido ao
sobrevivente).

**Quem o referencia.** `crm/negocios.ts` (`conferirContato`, em criar e em
editar trocando o Contato), `crm/empresas.ts` (`carregarContato`, em criar com
Contato admin existente, vincular e trocar admin) e `crm/conversas.ts`
(`abrirConversaNoCliente`) recusam o absorvido com o mesmo código e
`campo: "contatoId"`, e o leem com `for update` (WR-01, Fase 15): uma mesclagem
confirmada no meio faz a escrita esperar e então enxergar `mesclado`. O REST de
Canal (`crm/canais.ts`) trava a linha do Espaço antes da do Canal, a mesma ordem
do gesto misto (WR-02). Contato `arquivado` continua aceito em Negócio
(RN-CON-19); a Tarefa conversacional exige `ativo` e confere isso no próprio
serviço (14-14).

**Quem grava o estado.** Só a mesclagem (14-09). `definirEstado` do repositório
continua tipado com `EstadoCrm`, que não inclui `mesclado`: nenhum outro serviço
consegue gravá-lo. Os testes marcam o absorvido por SQL, com `poolDoDono()`.

## Cofre de credenciais (Fase 9)

`cofre.ts` guarda os segredos de provedor (Evolution, Meta, e-mail) em
`plataforma.credenciais` (criada pela `009`). O segredo só existe cifrado:
AES-256-GCM do `node:crypto`, IV de 12 bytes novo a cada gravação, etiqueta de
16 bytes. A chave **não** está no banco: é a `COFRE_CHAVE` (32 bytes em base64)
do `api.env` de cada ambiente, com a versão em `COFRE_CHAVE_VERSAO`. Quem levar
uma cópia do banco ou do backup leva só texto cifrado; perder a chave perde as
credenciais, por isso ela tem cópia fora da VPS, com o dono.

**A API.** `lerChavesDoCofre()` lê as chaves do ambiente e lança com mensagem
clara se a chave não tem 32 bytes ou a versão é inválida. `guardarCredencial(
cliente, chaves, entrada)` revoga a credencial ativa do mesmo (Espaço, dono,
tipo) e insere a nova no `cliente` recebido (a transação é de quem chama),
devolvendo só `{ id }`. `lerCredencial(cliente, chaves, dono)` devolve o texto da
credencial ativa ou `undefined`. `cifrar` e `decifrar` são a cifra pura, sem banco.

**Quem pode chamar `lerCredencial`.** Só os serviços de provedor (Sessões 4, 7, 8
e 9). **Nenhuma rota importa `servicos/cofre`, e nenhuma rota devolve o segredo**,
nem o cifrado nem o decifrado: um teste estrutural (`cofre.test.ts`) falha se um
arquivo de `rotas/` importar o módulo. A resposta de uma rota que grava uma
credencial leva no máximo o `id`.

**O AAD.** Cada texto cifrado fica amarrado à sua linha: o AAD é o JSON de
`[workspaceId, donoTipo, donoId, tipo, versaoDaChave]`. Uma linha copiada para
outro dono, outro Espaço ou outro tipo não decifra. **Mudar essa composição
depois que existirem credenciais obriga a re-cifrar todas.**

**Troca de chave (procedimento).** A leitura é por versão. Para trocar: gere a
chave nova (`openssl rand -base64 32`), ponha-a em `COFRE_CHAVE` com
`COFRE_CHAVE_VERSAO` + 1, e a antiga em `COFRE_CHAVE_ANTERIOR` com
`COFRE_CHAVE_ANTERIOR_VERSAO` (a versão que ela tinha). As credenciais novas
saem com a chave nova e as antigas continuam legíveis. **Re-cifrar as antigas com
a chave nova é tarefa futura**, não desta fase: enquanto não for feita, a chave
anterior precisa continuar configurada. Guarde a cópia da chave nova fora da VPS
antes de aposentar a antiga.

## Grupos de WhatsApp (`ferramentas/`, Sessão 6)

`ferramentas/grupos.ts` — `criarServicoDeGrupos(deps)`: todo gesto que muda o grupo de verdade (criar, importar,
sincronizar, editar, Participantes, Link de convite, convites, sair) passa por aqui, chamado pelas rotas de
`rotas/ferramentas.ts`, nunca por `POST /operacoes/:nome`. Cada gesto em três passos:

1. **Confere** pela regra do domínio (`conferir…` de `@n1/dominio/operations/ferramentas/grupos`) sobre o estado e o CRM
   lidos sem transação: a recusa da regra volta antes de o WhatsApp ser chamado.
2. **Pede** ao WhatsApp pelo `ProvedorDeGrupos` do Canal, também fora da transação (segurar a trava do Espaço durante a
   rede travaria o Espaço inteiro).
3. **Grava** o que o WhatsApp respondeu pela operação do domínio (`doProvedor`) dentro de `executarGestoMisto`: o CRM
   relido na transação e os Contatos novos dos participantes inseridos no mesmo commit.

O WhatsApp não desfaz. Se ele aceitou e a gravação recusou (o estado mudou no meio), o serviço registra um aviso no log,
relê o grupo e o espelha (`espelharGrupoPeloProvedor`). Ao criar, responde 409 `CRIADO_SEM_GRAVAR` e manda importar.
Criar nunca é repetido sozinho: um 500 ou uma resposta perdida podem vir depois de o grupo existir (502
`CRIACAO_AMBIGUA`). O que o WhatsApp fez só em parte (promover, uma configuração, a foto, o link) volta em `avisos`, e
quem ele não promoveu é gravado como membro. Os convites saem pela Caixa (`criarEnvioDeTextoPelaCaixa`: a Conversa
aberta do Contato com o Canal, ou uma nova), um por Contato, pela fila de saída.

`ferramentas/avisos-do-whatsapp.ts` — `criarAvisosDeGrupo(deps)` (6.6.1): o processador de entrada chama `aplicar` para cada
aviso de grupo da Evolution. O grupo é relido na fonte (`ProvedorDeGrupos.ler`) e gravado pelo Sistema por `gravarGestoDeGrupo`
(o `gravar` do serviço de Grupos, exportado; sem Membro, o Contato novo de um participante tem o Proprietário padrão do Canal
como autor). Espelha o grupo da plataforma no mesmo número (`espelharGrupoPeloProvedor`; o que o número não vê mais fica
inacessível) e importa sozinho só o grupo com `criadoPeloCanal` (`importarGrupoPeloProvedor`, que também recusa sem ele). O
grupo de outra pessoa, o grupo de outro número do Espaço e o aviso `lista` de um grupo conferido na última hora são ignorados
sem chamar o WhatsApp. Devolve uma etiqueta para `webhooks_recebidos.resultado` (`grupo:importado`, `grupo:conferido`,
`grupo:inacessivel`, `ignorado:…`), sem nome, número nem identificador.

`ferramentas/conferencia-de-grupos.ts` — `criarConferenciaDeGrupos(opcoes)` (6.6.2), a rede para o aviso de grupo que se perdeu: de
hora em hora, cada Grupo ativo de um número não oficial real, ativo e conectado, não conferido nas últimas 24 h, passa por
`AvisosDeGrupo.aplicar` como um `mudou` (relido e espelhado), o mais antigo primeiro e com 1 s entre um e outro. A Evolution que
não responde deixa o Grupo para a próxima rodada; outro erro encerra a rodada. Uma instância por vez (`pg_try_advisory_lock`) e
só com `GRUPOS_CONFERENCIA_ATIVA=true` em `index.ts`; o registro leva só contagens.

`ferramentas/mensagem-ao-grupo.ts` — `criarServicoDeMensagemAoGrupo(deps)` (6.6.5), por trás de
`POST /ferramentas/grupos/:id/mensagens`: confere a regra (`conferirEnvioAoGrupo`, sobre o estado e o CRM lidos sem transação) e,
numa transação do CRM, acha ou cria a Conversa do Grupo no Canal dele (`conversas.doGrupo` com trava; nasce na situação de
`situacaoDaConversaDeGrupoNova`), grava a Mensagem `enviada` com o status inicial do Canal, enfileira `mensagem.enviar.v1` e avisa
o tempo real, tudo no mesmo commit. O WhatsApp não é chamado aqui (é a fila de saída). A Mensagem que CHEGA de um grupo é do
`processarNoGrupo` de `crm/recebimento.ts` (ver `../mensageria/CONTEXT.md`, "A Mensagem do grupo").

`ferramentas/provedor-de-grupos.ts` — a porta `ProvedorDeGrupos` e o provedor SIMULADO, que vale só para Canal com
`conexaoSimulada` (a regra do provedor de teste da mensageria, D-16-03) e guarda os grupos na memória do processo. A
implementação real é a da Evolution (`mensageria/provedores/evolution/grupos.ts`, com o token da instância tirado do
cofre). `criarObterProvedorDeGrupos` escolhe: simulado, Evolution para o WhatsApp não oficial, e recusa para o resto
(409 `SEM_GRUPOS` para o oficial, 503 sem `EVOLUTION_URL` ou sem cofre, 409 `CANAL_SEM_CREDENCIAL`).

Nada aqui loga número, nome de grupo, texto de convite nem token: o log leva ids e códigos.
