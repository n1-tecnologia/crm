# Fase 19 — Provas

O que foi provado, medido e deixado para o dono, e com que honestidade. O que o assistente provou foi contra um Postgres local
e contra testes sem banco; **nenhuma tela foi aberta num navegador autenticado**. A parte humana está no "Roteiro do dono",
marcada como não feita.

**Plano:** 19-08. **Data:** 2026-11-27. **Ramo:** `fase-18/lentidao-do-crm` (a Fase 19 sobe junto da Fase 18).

## O que foi provado (testes)

| Decisão | O que diz | Arquivo de teste que a prova |
|---|---|---|
| D-19-01 | A entidade é `Doc` ("Documento" na tela), folha no pai | `packages/dominio/src/doc-no-estado.test.ts`, `packages/dominio/src/operations/docs.test.ts`, `apps/api/src/rotas/operacoes-docs.test.ts` (id `dcm_`) |
| D-19-02 | Título de 1 a 120 caracteres, único entre irmãos fora da lixeira | `packages/dominio/src/operations/docs.test.ts`, `apps/api/src/rotas/esquemas/docs.test.ts` |
| D-19-03 | Duas coleções, sem migração; o corpo nunca viaja em `GET /estado` nem na estrutura | `packages/dominio/src/fatias-do-estado.test.ts`, `apps/api/src/persistencia/leitura-do-espaco.test.ts`, `apps/api/src/rotas/resposta-recortada.test.ts`, `apps/api/src/rotas/operacoes-docs.test.ts` (banco), `apps/api/src/persistencia/custo-do-corpo-do-doc.test.ts` |
| D-19-04 | Corpo até 100.000 caracteres | `packages/dominio/src/operations/docs.test.ts` ("aceita 100.000 caracteres e recusa 100.001 sem efeito"), `apps/api/src/rotas/esquemas/docs.test.ts` |
| D-19-05 | Editor Markdown sem dependência nova; link só por `linkSeguro` | `packages/dominio/src/link-seguro.test.ts`, `apps/web/src/features/documento/markdown.test.tsx`, `apps/web/src/features/documento/barra-do-editor.test.tsx`, `apps/web/src/features/documento/formatar.test.ts` |
| D-19-06 | Grava 2 s depois de parar de digitar; "Salvando…" e "Salvo"; uma gravação por vez | `apps/web/src/features/documento/pagina-do-documento.test.tsx`, `apps/web/src/dados/docs.test.tsx` |
| D-19-07 | Versão-base (`baseUpdatedAt`): a gravação com a base velha é recusada sem efeito | `packages/dominio/src/operations/docs.test.ts`, `apps/api/src/rotas/operacoes-docs.test.ts` (banco, a frase literal) |
| D-19-08 | Acesso herdado do pai | `packages/dominio/src/operations/docs.test.ts`, `apps/api/src/rotas/operacoes-docs.test.ts` (o Convidado não cria) |
| D-19-09 | O servidor recorta o que a pessoa não alcança; 404 idêntico ao de inexistente | `packages/dominio/src/derive-visibilidade.test.ts`, `apps/api/src/rotas/docs.test.ts`, `apps/api/src/servicos/docs/leitura.test.ts`, `apps/api/src/rotas/operacoes-docs.test.ts` (banco, `toEqual` entre oculto e inexistente) |
| D-19-10 | Terceiro grupo de `order`; Subir e Descer | `packages/dominio/src/operations/docs.test.ts` (`reorderDocs`), `apps/web/src/features/shell/arvore-menu.test.tsx` |
| D-19-11 | Arquivar, Lixeira e restaurar pelo pai; o Documento na Lixeira e em "Mostrar arquivados" | `packages/dominio/src/operations/ciclo-de-vida-de-conteineres.test.ts`, `apps/api/src/rotas/estado-inativos.test.ts`, `apps/web/src/features/documento/lixeira-do-documento.test.tsx`, `apps/api/src/rotas/operacoes-docs.test.ts` (banco: a Pasta na lixeira leva o Documento, restaurá-la o traz de volta) |
| D-19-12 | Menus "Criar", seção "Documentos", menu da linha, página `/estrutura/documentos/[documento]` | `apps/web/src/features/estrutura/documento-dialogs.test.tsx`, `apps/web/src/features/estrutura/pagina-do-espaco.test.tsx`, `apps/web/src/features/shell/arvore-menu.test.tsx`, `apps/web/src/features/documento/pagina-do-documento.test.tsx` |
| D-19-13 | Atividade só do ciclo de vida e do título; o corpo não gera Atividade | `packages/dominio/src/operations/docs.test.ts` |

### A prova de ponta a ponta contra o Postgres local (19-08, Task 1)

`apps/api/src/rotas/operacoes-docs.test.ts` (10 testes, 5 casos em dois modos de cache): com o app de verdade e o Postgres 16
de um contêiner próprio (migrado do zero, 001 a 017), um Membro com acesso ao Espaço privado cria um Documento por
`POST /operacoes/createDoc` (id `dcm_` mais seis caracteres), lê `GET /docs/:id/corpo` (texto vazio, versão U1), grava por
`POST /operacoes/updateDoc` com a base U1 e lê o texto de volta com a versão nova. A resposta da gravação, `GET /estado` e
`GET /estado/estrutura` não contêm o texto (o marcador único procurado no corpo inteiro das três respostas) e levam
`corposDeDoc: []`. A segunda gravação com a base U1 volta `ok: false` com "Este Documento foi alterado por outra pessoa.
Recarregue para continuar." e o corpo segue o da primeira. Quem não alcança o pai recebe o mesmo 404 do Documento inexistente
(`toEqual` entre os dois corpos) e o Documento não aparece no estado dele. O Convidado não cria (recusa do domínio, HTTP 200
com `ok: false`) e o suspenso recebe 403. A Pasta do Documento à lixeira tira o Documento de `GET /estado` e o põe em
`GET /estado/inativos?parte=tudo` (sem corpo); restaurar a Pasta o traz de volta.

O teste foi visto falhar: com uma asserção invertida de propósito (a resposta da gravação "contém" o texto) os dois modos
de cache falharam; o arquivo foi restaurado e passou de novo. Junto dos arquivos vizinhos da fase
(`estado-inativos`, `estado-estrutura`, `estado`, `docs`, `inventario-de-rotas`): 6 arquivos, 112 testes, passaram.

Como o seed não tem contêiner que A alcance e B não, o teste dá a A uma concessão `ver` na subárvore de `spc_mkt` (Espaço
privado) antes de semear; o Proprietário alcança por ser administrador dele.

### O gate da fase (19-08, Task 3)

Rodado em 2026-11-27, no ramo `fase-18/lentidao-do-crm`, sem filtrar a saída de nenhum comando:

| Comando | Resultado |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0 (0 erros, 2 avisos de variável não usada em `features/ia/conhecimento/rotulos.ts` e `features/shell/app-shell.tsx`, arquivos que a Fase 19 não criou) |
| `npm run verificar:tokens` | exit 0 (446 definidos, 458 arquivos, 0 falhas) |
| `npm run test -w @n1/dominio` | 148 arquivos, 2.858 testes, passaram |
| `npm run test -w @n1/web` | 180 arquivos, 2.031 testes, passaram |
| `META_APP_SECRET= npx vitest run` em `apps/api`, contra o Postgres 16 do contêiner próprio (001 a 017) | 301 arquivos passaram, 2 pulados (303); 4.374 testes passaram, 22 pulados, 1 `todo`, 2 falhas esperadas; nenhuma falha, nem as ambientais conhecidas |
| `git diff 229826a -- apps/api/migracoes` | vazio |

Os 2 arquivos inteiros pulados são `dois-servicos` e `falhas-injetadas` (dependem do repositório irmão `financeiro-tria`, que não está
na máquina); os outros 5 testes pulados são de 5 arquivos (um em cada) que se desligam sozinhos sem o ambiente (Evolution de homologação, importações do ClickUp, contrato da integração). `operacoes-docs.test.ts` rodou com banco (10 testes) e `custo-do-corpo-do-doc.test.ts` também (2).

## Medidas

**Onde:** `apps/api/src/persistencia/custo-do-corpo-do-doc.test.ts`, sem banco. **Ambiente:** Node 24.14.0, macOS arm64
(Apple M4), notebook do desenvolvedor. A VM de produção é outra máquina (A7): vale a razão, não os milissegundos.

Cenário: o seed mais 20 Documentos num Espaço, cada um com corpo de 100.000 caracteres (o teto do D-19-04).
Uma execução, `--disableConsoleIntercept`, mediana de 7 repetições:

```
[19-08 custo do corpo] 20 Docs x 100000 caracteres (Node v24.14.0, darwin/arm64)
  estado com os corpos: 2.23 MiB (2340709 caracteres)
  gravar um corpo: 2 registros, 100338 caracteres de JSON
  planejarGravacao (mediana): 4.65 ms
  structuredClone do estado (mediana): 2.29 ms
  JSON.stringify do estado (mediana): 1.58 ms
[19-08 custo do corpo] estrutura: 200886 caracteres com os 20 corpos e 200886 sem eles
```

Leitura dos números:

- Gravar UM corpo escreve exatamente dois registros (o do corpo e o do Doc), nunca os outros 19 corpos: o diff de
  `planejarGravacao` é por registro, então o custo do banco é o tamanho do texto editado, não o do Espaço.
- Os 20 corpos somam ~2 MiB de JSON no estado em memória; clonar, serializar e comparar esse estado leva poucos
  milissegundos neste notebook. Isso é o que o cache e `executar()` pagam a cada gravação de qualquer coisa no Espaço
  enquanto os corpos estão no estado hidratado. Não pesa nesta escala.
- A estrutura que viaja a cada carga tem o mesmo tamanho com os 20 corpos e sem eles (200.886 caracteres): a Fase 18 não foi desfeita.
- **Efeito aceito do D-19-06:** cada salvamento é uma gravação de `POST /operacoes/updateDoc`, que sobe a revisão do Espaço;
  as outras abas releem a estrutura em até 5 s. A pausa de 2 s antes de gravar é o que mantém isso raro.
- **A medida que decide a tabela própria** (`plataforma.documentos_de_trabalho`, migração 018, Deferred no D-19-03) é a da
  produção: a linha `"gravacao medida"` de `updateDoc` no log da api, com um Documento grande. Para ler:
  `sudo journalctl --no-pager -u n1-crm-api.service -n 80 | grep "gravacao medida"` (o `journalctl` só aceita `-n 80` exato).
  Se a linha mostrar o tempo da gravação de um corpo grande pesando, a tabela própria entra numa fase seguinte; se não, o
  desenho atual fica. **Ainda não foi medida em produção**: ver o passo 10 do roteiro.

## Roteiro do dono

Para fazer num navegador autenticado, em produção ou homologação, **depois da publicação**. Tudo abaixo está **não feito**: o
assistente não abriu nenhum navegador, e nada aqui foi visto numa tela.

| # | O que fazer | O que deve acontecer | Feito |
|---|---|---|---|
| 1 | Criar um Documento num Espaço pelo "+" da barra lateral, escrever um texto, esperar o "Salvo" e apertar F5 | O Documento abre sozinho na página dele; o indicador passa por "Salvando…" até "Salvo"; depois do F5 o texto continua | não feito |
| 2 | Criar outro Documento numa Subpasta pelo menu "Criar nesta Subpasta" | O Documento aparece na seção "Documentos" da Subpasta e na árvore, depois das Listas | não feito |
| 3 | Abrir o mesmo Documento em duas abas. Salvar na A; depois escrever na B | A B mostra "Este Documento foi alterado por outra pessoa. Recarregue para continuar." com "Copiar meu texto" e "Recarregar"; nada da A é sobrescrito em silêncio | não feito |
| 4 | Usar a barra: título, negrito, lista, lista numerada e link. Digitar um link `javascript:alert(1)` | A sintaxe entra no texto; na leitura o `javascript:` aparece como texto e não é clicável; um link `https://` é clicável | não feito |
| 5 | Pela linha da árvore: Renomear, Mover para…, Subir e Descer | O título muda e o nome completo aparece no `title` (passar o mouse); Mover recusa título repetido no destino; Subir e Descer mudam só entre Documentos irmãos | não feito |
| 6 | Arquivar o Documento; ligar "Mostrar arquivados"; Restaurar | Arquivado some da árvore; com o interruptor aparece com o selo; Restaurar o devolve | não feito |
| 7 | Mandar a Pasta do Documento à Lixeira; abrir a página de Lixeira; tentar restaurar o Documento antes da Pasta; depois restaurar a Pasta | O Documento vai junto e aparece na Lixeira; restaurar só o Documento recusa (a Pasta segue na lixeira); restaurar a Pasta o traz de volta | não feito |
| 8 | Entrar com um Membro que não alcança o Espaço (por exemplo, o Espaço de Marketing, que é privado) e abrir o endereço do Documento | O Documento não aparece na árvore; o endereço mostra "Documento não encontrado." (a mesma tela de um endereço inventado) | não feito |
| 9 | Abrir a Auditoria e filtrar por tipo | Existe "Documento da equipe" e ele não repete a opção "Documento" do Conhecimento; as linhas "Documento criado", "renomeado", "movido", "arquivado", "enviado à Lixeira" e "restaurado" aparecem; salvar o corpo não gera linha | não feito |
| 10 | Num Documento com texto grande (perto dos 100.000 caracteres), gravar e ler a linha `"gravacao medida"` de `updateDoc` no log da api | Anotar aqui o tempo e as idas ao banco. Se o tempo pesar, a decisão de abrir a tabela própria (018) fica com o dono | não feito |

Também fica para o navegador: o Chrome renderizando a barra do editor sem corte em tela estreita, e o aviso do
`beforeunload` (sair da página com o texto ainda sem gravar).

## Publicação

- Vai **junto da publicação única da Fase 18** (mesmo ramo, `fase-18/lentidao-do-crm`), na mesma ordem: **a api primeiro,
  depois a web logo em seguida**.
- **Sem migração nesta fase.** `git diff 229826a -- apps/api/migracoes` está vazio: nada de `migrar` por causa da Fase 19, nem backup extra.
- Web nova contra api velha: a web lê `docs ?? []`, então a barra lateral não quebra; as rotas de Documento
  (`createDoc`, `updateDoc`, `GET /docs/:docId/corpo`) respondem 404 até a api subir, e o Documento não cria nem abre nesse intervalo.
- Web velha contra api nova: a coleção nova `docs` vem em `GET /estado` e a web velha a ignora; o Documento não aparece, nada quebra.
- Abas abertas com a web velha precisam de F5.
- Quem publica é o dono (`publicar.sh`); o assistente não publicou nem tocou em produção.

## O que NÃO foi provado

- Nenhuma tela foi aberta num navegador autenticado.
- O conflito entre duas abas **reais** (a prova do servidor existe; a da tela, só em teste de componente).
- O `beforeunload` num navegador de verdade, e a barra e o link `javascript:` renderizados no Chrome.
- O custo na VM e o Documento grande dentro do cache de produção (o número acima é do notebook).
- O Documento no Safari e em tela estreita.
- A cascata da lixeira com um Espaço de dados reais (testada no seed, não com os dados de produção).

## Decisões que o dono ainda pode trocar

Decisões tomadas pelo planejador ou pelo executor, que valem até o dono dizer outra coisa:

- **A1:** `trashDoc` e `restoreDoc` valem para quem constrói no pai (`mayBuild`); o contêiner exige "excluir".
- **A2:** `restoreDoc` também desarquiva; não existe `unarchiveDoc`.
- **A3:** `updatedAt` e `updatedByMemberId` carimbam só o corpo; renomear, mover e arquivar não os mudam.
- **Prefixo `dcm`** nos ids do Documento (`dcm_` mais seis caracteres).
- **"Documento da equipe"** como rótulo só na Auditoria, para não repetir "Documento" do Conhecimento.
- **Sem ícone por Documento** (Discretion): a linha usa um ícone fixo.
- **Deferred do CONTEXT** (fora desta fase): ligar o Documento a Tarefas; editor visual (Tiptap ou Lexical, exige dependência nova);
  tabela própria `plataforma.documentos_de_trabalho` (migração 018, só se a medida em produção pedir); importar os Docs do
  ClickUp; link público; histórico de versões; ordem unificada entre Pasta, Lista e Documento; arrastar na árvore.
