/**
 * Fechamento · Frente D (U-064) — `limparTextoDoDominio` contra as MENSAGENS REAIS que o domínio e a api mandam à
 * tela. Cada caso diz de onde a frase veio (arquivo e linha no dia da varredura); as interpolações (`${…}`) foram
 * preenchidas com valores de exemplo. Os poucos casos sintéticos estão marcados como tal: provam uma borda da regra
 * que nenhuma frase real exercita hoje.
 */

import { describe, expect, it } from "vitest";
import { limparMotivoDoDominio, limparPluralDoDominio, limparTextoDoDominio, recusaParaATela } from "./texto-do-dominio";

/** [de onde veio, o que chega, o que a tela mostra] */
type Caso = readonly [origem: string, chega: string, mostra: string];

const CODIGOS_DO_DOMINIO: readonly Caso[] = [
  [
    "packages/dominio/src/crm/negocios.ts:245",
    "Um Negócio arquivado é somente leitura. Restaure-o antes de editar (RN-NEG-16).",
    "Um Negócio arquivado é somente leitura. Restaure-o antes de editar.",
  ],
  [
    "packages/dominio/src/crm/empresas.ts:184",
    "Esta matriz já é filial desta Empresa; a hierarquia não pode fazer um ciclo (INV-EMP-05).",
    "Esta matriz já é filial desta Empresa; a hierarquia não pode fazer um ciclo.",
  ],
  ["packages/dominio/src/crm/negocios.ts:288", "Para trocar de Funil, escolha a Etapa de destino (RN-FUN-15).", "Para trocar de Funil, escolha a Etapa de destino."],
  [
    "packages/dominio/src/crm/empresas.ts:187 (o código no meio, antes do ponto)",
    "A matriz precisa estar ativa (RN-EMP-11). Restaure a Empresa ou escolha outra.",
    "A matriz precisa estar ativa. Restaure a Empresa ou escolha outra.",
  ],
  [
    "packages/dominio/src/operations/ferramentas/comunidades.ts:316 (o código antes do ponto e vírgula)",
    "Os Grupos continuam ativos, com a referência mantida (INV-COM-01); Captação e elegibilidade não mudam (RN-COM-12).",
    "Os Grupos continuam ativos, com a referência mantida; Captação e elegibilidade não mudam.",
  ],
  [
    "packages/dominio/src/operations/ferramentas/comunidades.ts:341 (dois códigos num parêntese)",
    "Nada muda no provedor nem nos Grupos (INV-ATV-05, INV-COM-01).",
    "Nada muda no provedor nem nos Grupos.",
  ],
  [
    "packages/dominio/src/operations/ferramentas/flows.ts:813 (o código e a seção da especificação)",
    "Canal publicador arquivado (RN-FLW-09, 20.3).",
    "Canal publicador arquivado.",
  ],
  [
    "packages/dominio/src/operations/ferramentas/comunidades.ts:275",
    "Enviar a cada Grupo comum é uma Automação com N Mensagens, não uma Ferramenta da Comunidade (DO-COM-05). Enviar à Comunidade fala no Grupo de avisos, que todos leem.",
    "Enviar a cada Grupo comum é uma Automação com N Mensagens, não uma Ferramenta da Comunidade. Enviar à Comunidade fala no Grupo de avisos, que todos leem.",
  ],
  [
    "packages/dominio/src/crm/normalizacao.ts:139",
    "gmail.com é um provedor público de e-mail e não identifica uma Empresa (RN-EMP-05). Use o domínio da própria organização.",
    "gmail.com é um provedor público de e-mail e não identifica uma Empresa. Use o domínio da própria organização.",
  ],
  [
    "packages/dominio/src/crm/permissoes.ts:90 (o código de uma letra com dígitos)",
    "Só Administrador ou Proprietário conecta, configura, simula conexão, desconecta e arquiva Canais (B35).",
    "Só Administrador ou Proprietário conecta, configura, simula conexão, desconecta e arquiva Canais.",
  ],
  [
    "packages/dominio/src/operations/ferramentas/comunidades.ts:302 (o plural já flexionado no domínio fica)",
    "Era administrador: irreversível. 2 Grupos comuns continuam com o Canal (RN-COM-08).",
    "Era administrador: irreversível. 2 Grupos comuns continuam com o Canal.",
  ],
  [
    "packages/dominio/src/operations/ia/habilidades.ts:433",
    "O rascunho tem 2 problemas de validação. Corrija antes de publicar (RN-HAB-06).",
    "O rascunho tem 2 problemas de validação. Corrija antes de publicar.",
  ],
  [
    "packages/dominio/src/operations/ia/agentes.ts:145 (o Registro de Atividade, sem ponto final)",
    "Agente “Lançador” liberado (RN-AGE-20)",
    "Agente “Lançador” liberado",
  ],
  [
    "packages/dominio/src/operations/ai.ts:603 (o nome entre aspas antes do código)",
    "Já existe um Agente chamado “Cobrança”: renomeie antes de restaurar (RN-AGE-02).",
    "Já existe um Agente chamado “Cobrança”: renomeie antes de restaurar.",
  ],
  [
    "packages/dominio/src/seed-financeiro.ts:200 (o código que divide o parêntese com texto)",
    "Quem paga (RN-CP-01: único obrigatório).",
    "Quem paga (único obrigatório).",
  ],
  [
    "packages/dominio/src/operations/ia/agentes.ts:513 (o código curto no fim)",
    "Escrita não aplicada: ensaio (B82)",
    "Escrita não aplicada: ensaio",
  ],
];

const CODIGOS_DA_API: readonly Caso[] = [
  ["apps/api/src/servicos/crm/negocios.ts:110", "Um Negócio arquivado é somente leitura. Restaure-o antes (RN-NEG-16).", "Um Negócio arquivado é somente leitura. Restaure-o antes."],
  ["apps/api/src/servicos/crm/negocios.ts:228", "Um Funil arquivado ou na lixeira não recebe Negócios (RN-FUN-14).", "Um Funil arquivado ou na lixeira não recebe Negócios."],
  ["apps/api/src/servicos/crm/negocios.ts:243", "A Etapa de destino não é do Funil escolhido (INV-FUN-06).", "A Etapa de destino não é do Funil escolhido."],
  [
    "apps/api/src/bootstrap/contas-a-receber.ts:235 (a decisão da fase e a regra no mesmo parêntese; o travessão não é desta função)",
    "O Saque de plataforma exige Valor > 0 (D5-14, RN-CR-03) — informe --valor maior que zero.",
    "O Saque de plataforma exige Valor > 0 — informe --valor maior que zero.",
  ],
];

const PLURAIS_DO_DOMINIO: readonly Caso[] = [
  [
    "packages/dominio/src/operations/configuration.ts:830 (o exemplo do achado)",
    "2 Tarefa(s) são deste Tipo. Troque o Tipo delas antes de removê-lo.",
    "2 Tarefas são deste Tipo. Troque o Tipo delas antes de removê-lo.",
  ],
  [
    "packages/dominio/src/operations/configuration.ts:830 com uma só (o verbo, sem marca, não concorda: é do domínio)",
    "1 Tarefa(s) são deste Tipo. Troque o Tipo delas antes de removê-lo.",
    "1 Tarefa são deste Tipo. Troque o Tipo delas antes de removê-lo.",
  ],
  ["packages/dominio/src/operations/chat-folders.ts:113", "3 Sessão(ões) voltaram a ficar soltas", "3 Sessões voltaram a ficar soltas"],
  [
    "packages/dominio/src/operations/members.ts:636 (duas palavras ligadas por «ou»)",
    "2 Agente(s) ou Automação(ões) têm este Papel e precisam de um Papel de destino.",
    "2 Agentes ou Automações têm este Papel e precisam de um Papel de destino.",
  ],
  [
    "packages/dominio/src/operations/members.ts:709 (cada número com a sua palavra; «/» liga as duas)",
    "1 Membro(s) e 3 Agente(s)/Automação(ões) receberam novo Papel",
    "1 Membro e 3 Agentes/Automações receberam novo Papel",
  ],
  ["packages/dominio/src/operations/tasks.ts:1047 com um item", "1 Item(ns) removido(s) com ele: Conferir o boleto", "1 Item removido com ele: Conferir o boleto"],
  ["packages/dominio/src/operations/tasks.ts:1047 com três", "3 Item(ns) removido(s) com ele: a; b; c", "3 Itens removidos com ele: a; b; c"],
  [
    "packages/dominio/src/operations/lote.ts:227 (o zero vai no plural; «já estava(m)» não tem número logo antes e fica)",
    "2 alterada(s), 1 já estava(m), 0 recusada(s), 1 parcial(is)",
    "2 alteradas, 1 já estava(m), 0 recusadas, 1 parcial",
  ],
  ["packages/dominio/src/operations/lote.ts:227 com duas parciais", "0 alterada(s), 0 já estava(m), 0 recusada(s), 2 parcial(is)", "0 alteradas, 0 já estava(m), 0 recusadas, 2 parciais"],
  [
    "packages/dominio/src/operations/members.ts:624",
    "2 titular(es) são Proprietários de registros e não podem passar a um Papel de base Convidado sem transferir antes.",
    "2 titulares são Proprietários de registros e não podem passar a um Papel de base Convidado sem transferir antes.",
  ],
  [
    "packages/dominio/src/operations/equipes.ts:150 com uma",
    "A Equipe tem 1 concessão(ões) de acesso. Revogue-as antes de excluir a Equipe.",
    "A Equipe tem 1 concessão de acesso. Revogue-as antes de excluir a Equipe.",
  ],
  [
    "packages/dominio/src/operations/equipes.ts:150 com quatro",
    "A Equipe tem 4 concessão(ões) de acesso. Revogue-as antes de excluir a Equipe.",
    "A Equipe tem 4 concessões de acesso. Revogue-as antes de excluir a Equipe.",
  ],
  [
    "packages/dominio/src/seed.ts:1697 e operations/ia/agentes.ts:527 (o adjetivo marcado concorda com o mesmo número)",
    "Ensaio concluído: 3 passo(s), 1 escrita(s) simulada(s).",
    "Ensaio concluído: 3 passos, 1 escrita simulada.",
  ],
  [
    "packages/dominio/src/operations/ia/agentes.ts:596 (o complemento «de Aprovação» no meio)",
    "Cancelada por quem delegou · 2 Solicitação(ões) de Aprovação cancelada(s)",
    "Cancelada por quem delegou · 2 Solicitações de Aprovação canceladas",
  ],
  [
    "packages/dominio/src/operations/ia/integracoes.ts:113",
    "2 Ferramenta(s) operante(s); 1 Habilidade(s) com Concessão disponível de novo; 0 Fonte(s) de Conhecimento reativada(s)",
    "2 Ferramentas operantes; 1 Habilidade com Concessão disponível de novo; 0 Fontes de Conhecimento reativadas",
  ],
  [
    "packages/dominio/src/operations/structure.ts:1271 (o «foram junto» do Registro)",
    "1 Pasta(s), 3 Lista(s), 47 Tarefa(s) foram junto.",
    "1 Pasta, 3 Listas, 47 Tarefas foram junto.",
  ],
  [
    "packages/dominio/src/operations/members.ts:377 (o número com o ponto do milhar, se o domínio passar a formatá-lo)",
    "1.234 registro(s) transferido(s); 1 responsabilidade(s) liberada(s).",
    "1.234 registros transferidos; 1 responsabilidade liberada.",
  ],
  [
    "packages/dominio/src/operations/financeiro.ts:1924",
    "Ana Souza: entrada + 3 parcela(s) de R$ 1.500,00",
    "Ana Souza: entrada + 3 parcelas de R$ 1.500,00",
  ],
  ["packages/dominio/src/operations/financeiro.ts:1924 com uma", "Ana Souza: 1 parcela(s) de R$ 1.500,00", "Ana Souza: 1 parcela de R$ 1.500,00"],
  ["packages/dominio/src/operations/planning.ts:270", "1 Checklist(s), 0 Subtarefa(s)", "1 Checklist, 0 Subtarefas"],
  ["packages/dominio/src/operations/ia/conhecimento.ts:509", "12 Fragmento(s) · processamento pendente", "12 Fragmentos · processamento pendente"],
  [
    "packages/dominio/src/operations/members.ts:603",
    "2 Membro(s) têm este Papel e precisam de um Papel de destino.",
    "2 Membros têm este Papel e precisam de um Papel de destino.",
  ],
];

const PLURAIS_DA_API: readonly Caso[] = [
  ["apps/api/src/automacoes/invocar-agente.ts:1511", "faltam 2 Campo(s).", "faltam 2 Campos."],
  ["apps/api/src/automacoes/invocar-agente.ts:1511 com um", "faltam 1 Campo(s).", "faltam 1 Campo."],
  [
    "apps/api/src/bootstrap/canal-ligar-evolution.ts:344 (três palavras do mesmo número; o espaço de antes fica)",
    "  Fila        3 Mensagem(ns) pendente(s) reenfileirada(s)",
    "  Fila        3 Mensagens pendentes reenfileiradas",
  ],
  [
    "apps/api/src/migracao-crm/relatorio.ts:85",
    'Pasta "Clientes": todas as 2 Lista(s) estão vazias, então a Pasta sai, com as Listas e as Visualizações delas.',
    'Pasta "Clientes": todas as 2 Listas estão vazias, então a Pasta sai, com as Listas e as Visualizações delas.',
  ],
];

/** Sem número logo antes, a marca fica: o gênero e o verbo sem sujeito contado não se adivinham. */
const SEM_NUMERO: readonly Caso[] = [
  ["packages/dominio/src/operations/configuration.ts:166 (o gênero)", "Pasta não encontrado(a).", "Pasta não encontrado(a)."],
  ["apps/api/src/relatorios/ensaio-do-agente.ts:397", "Portão(ões) não atendido(s): taxa-de-acerto.", "Portão(ões) não atendido(s): taxa-de-acerto."],
];

const NAO_E_CODIGO: readonly Caso[] = [
  ["packages/dominio/src/crm/conversas.ts:304 (o formato da data)", "Informe a data de leitura em ISO 8601, com hora (AAAA-MM-DDTHH:MM:SSZ).", "Informe a data de leitura em ISO 8601, com hora (AAAA-MM-DDTHH:MM:SSZ)."],
  ["packages/dominio/src/operations/tasks.ts:1711", "Vencimento precisa ser uma data (AAAA-MM-DD).", "Vencimento precisa ser uma data (AAAA-MM-DD)."],
  [
    "packages/dominio/src/operations/configuration.ts:733 (o parêntese com número que não é código)",
    "3 Tarefa(s) estão em Status que só existem aqui (2 na lixeira).",
    "3 Tarefas estão em Status que só existem aqui (2 na lixeira).",
  ],
];

/**
 * A revisão da base: o que tem cara de código curto mas é do usuário ou é dado. O nome que o domínio interpola sem
 * aspas vem antes de uma palavra; o código de Categoria do Omie tem o zero à esquerda, ou a forma do Omie
 * ("9.99.99"); o decimal pt-BR não tem espaço depois da vírgula. Antes da correção, o sanitizador mexia em todos.
 */
const DO_USUARIO_OU_DADO: readonly Caso[] = [
  ["packages/dominio/src/operations/tasks.ts:1670 com o Campo “Sala (B12)”", "Sala (B12) é obrigatório.", "Sala (B12) é obrigatório."],
  ["packages/dominio/src/operations/tasks.ts:1694 com o Campo “Bloco (A10)”", "Bloco (A10) precisa ser um número.", "Bloco (A10) precisa ser um número."],
  [
    "packages/dominio/src/operations/tarefa-conversacional-nas-tabelas.ts:71 com o Canal “Loja (B2)”",
    "O Canal Loja (B2) está desconectado: escolha outro Canal ou reconecte-o.",
    "O Canal Loja (B2) está desconectado: escolha outro Canal ou reconecte-o.",
  ],
  [
    "packages/dominio/src/operations/equipes.ts:172 com a Equipe “Time (A10)” (antes: …chamada \"Time \".)",
    'Já existe uma Equipe chamada "Time (A10)".',
    'Já existe uma Equipe chamada "Time (A10)".',
  ],
  [
    "packages/dominio/src/operations/papeis.ts:130 com o Papel “Plantão (B12): noite” (as aspas retas guardam o nome)",
    'Já existe um Papel chamado "Plantão (B12): noite" neste Espaço de Trabalho.',
    'Já existe um Papel chamado "Plantão (B12): noite" neste Espaço de Trabalho.',
  ],
  [
    "packages/dominio/src/operations/financeiro.ts:502 (o código de Categoria do Omie, com o zero à esquerda)",
    'Não lancei no Omie: a Categoria "Impostos" resolveu para "Impostos e taxas" (2.06.01) com similaridade 0,82, abaixo do corte de confiança — nome parecido. Confirme a categoria e a próxima rodada tenta de novo.',
    'Não lancei no Omie: a Categoria "Impostos" resolveu para "Impostos e taxas" (2.06.01) com similaridade 0,82, abaixo do corte de confiança — nome parecido. Confirme a categoria e a próxima rodada tenta de novo.',
  ],
  [
    "packages/dominio/src/operations/financeiro.ts:517 (o código do Omie no fim do texto do ensaio)",
    "Ensaio — lançaria: TRIA · Prestação serviços - ADM (2.04.08)",
    "Ensaio — lançaria: TRIA · Prestação serviços - ADM (2.04.08)",
  ],
  [
    "packages/dominio/src/operations/financeiro.ts:531 (o “9.99.99” de “A classificar”: sem zero, mas na forma do Omie)",
    "Lançado: TRIA · A classificar (9.99.99)",
    "Lançado: TRIA · A classificar (9.99.99)",
  ],
  [
    "packages/dominio/src/seed-financeiro.ts:305 (a única saída dos literais reais que muda com a correção)",
    "Categoria Omie e código: Prestação de Serviços → Prestação serviços - ADM (2.04.08); Impostos → Impostos e taxas (2.06.01); Aluguel → Aluguel e condomínio (2.03.01); Contas de consumo → Energia, água e telefone (2.03.05); Ferramentas → Software e assinaturas (2.05.02); Comissão → Comissões (2.02.03); Salário → Folha de pagamento (2.01.01); demais em `CATEGORIA_OMIE`.",
    "Categoria Omie e código: Prestação de Serviços → Prestação serviços - ADM (2.04.08); Impostos → Impostos e taxas (2.06.01); Aluguel → Aluguel e condomínio (2.03.01); Contas de consumo → Energia, água e telefone (2.03.05); Ferramentas → Software e assinaturas (2.05.02); Comissão → Comissões (2.02.03); Salário → Folha de pagamento (2.01.01); demais em `CATEGORIA_OMIE`.",
  ],
  ["sintético: o decimal pt-BR entre parênteses", "Alíquota (2,5) fora da faixa.", "Alíquota (2,5) fora da faixa."],
  ["sintético: o decimal pt-BR no fim da frase", "Alíquota fora da faixa (2,5).", "Alíquota fora da faixa (2,5)."],
  ["sintético: o zero à esquerda depois do ponto, fora da forma do Omie, também não é seção", "Conferido no lote (10.05).", "Conferido no lote (10.05)."],
  [
    "apps/api/src/migracao-crm/relatorio.ts:85 com a Pasta “Clientes (2 Item(ns))” (nada se resolve entre as aspas retas; fora delas, sim)",
    'Pasta "Clientes (2 Item(ns))": todas as 2 Lista(s) estão vazias, então a Pasta sai (vai para a cópia e é removida de registros), com as Listas e as Visualizações delas.',
    'Pasta "Clientes (2 Item(ns))": todas as 2 Listas estão vazias, então a Pasta sai (vai para a cópia e é removida de registros), com as Listas e as Visualizações delas.',
  ],
];

/** O código de regra continua saindo: a seção sem zero, o documento com a seção, o fim do texto, o código forte. */
const AINDA_SAI: readonly Caso[] = [
  ["packages/dominio/src/operations/ferramentas/flows.ts:808 (o detalhe guardado na sincronização)", "O Canal publicador foi arquivado (20.3).", "O Canal publicador foi arquivado."],
  ["packages/dominio/src/operations/ferramentas/flows.ts:460 (a seção de três níveis)", "O Rodapé fica no nível raiz da Tela (7.5.6).", "O Rodapé fica no nível raiz da Tela."],
  [
    "packages/dominio/src/operations/ferramentas/grupos.ts:873 (o documento e a seção, com espaço depois da vírgula)",
    "Grupos não habilitados no Canal: nasce resolvida (14, 20.18).",
    "Grupos não habilitados no Canal: nasce resolvida.",
  ],
  [
    "packages/dominio/src/operations/ia/conhecimento.ts:160 (no fim do texto, sem ponto)",
    "Só o Proprietário age nela; as Concessões a Agentes permanecem (17.3)",
    "Só o Proprietário age nela; as Concessões a Agentes permanecem",
  ],
  [
    "packages/dominio/src/operations/ferramentas/comunidades.ts:354 (o detalhe guardado na sincronização)",
    "Restaurada da lixeira: sincronize antes de qualquer Ferramenta externa (RN-ATV-08).",
    "Restaurada da lixeira: sincronize antes de qualquer Ferramenta externa.",
  ],
  ["sintético: o código curto antes de dois-pontos fecha a frase", "Escolhido na criação (C40): entrou como administrador.", "Escolhido na criação: entrou como administrador."],
  ["sintético: o código curto antes de ponto e vírgula fecha a frase", "Sem Ferramenta (A9.3); peça a um Administrador.", "Sem Ferramenta; peça a um Administrador."],
  ["sintético: o código forte sai também antes de uma palavra", "O Contato mesclado (RN-CON-14) não recebe nota.", "O Contato mesclado não recebe nota."],
  ["sintético: o código curto que divide o parêntese com um forte sai junto, onde estiver", "O Modelo (RN-AGE-06, D8) é obrigatório.", "O Modelo é obrigatório."],
  ["sintético: o mesmo com o forte depois do curto", "Duas regras (C40, RN-GRP-05) valem aqui.", "Duas regras valem aqui."],
  ["sintético: o curto que sobra do forte com dois-pontos fecha a frase e sai na mesma passada", "Escolha um Canal (RN-CNL-02: B35).", "Escolha um Canal."],
  ["sintético: o código curto que fecha a frase de um parêntese de fora", "Nada muda (veja a seção 7 (7.5)) no provedor.", "Nada muda (veja a seção 7) no provedor."],
];

function conferir(casos: readonly Caso[]): void {
  for (const [origem, chega, mostra] of casos) expect(limparTextoDoDominio(chega), origem).toBe(mostra);
}

describe("limparTextoDoDominio: o código de regra sai", () => {
  it("nas recusas e Registros do domínio, sem espaço duplo nem pontuação solta", () => conferir(CODIGOS_DO_DOMINIO));
  it("nas recusas da api", () => conferir(CODIGOS_DA_API));
});

describe("limparTextoDoDominio: o plural de máquina se resolve com número logo antes", () => {
  it("nas frases do domínio: 1 (e só 1) no singular, o zero no plural", () => conferir(PLURAIS_DO_DOMINIO));
  it("nas frases da api", () => conferir(PLURAIS_DA_API));
  it("sem número logo antes, a marca fica", () => conferir(SEM_NUMERO));
});

describe("limparTextoDoDominio: o que não é código nem plural de máquina fica igual", () => {
  it("o formato de data, o parêntese com número e a frase já limpa", () => {
    conferir(NAO_E_CODIGO);
    for (const frase of ["Publicar a v2 (a vigente).", "Agentes (3 itens)", "Restaurar (v4)", "Mínimo de 2 (dois) itens.", "Parcela (C)", "A Capacidade (1.024)", "Vence em (12 dias)", "Sem parêntese nenhum."]) {
      expect(limparTextoDoDominio(frase)).toBe(frase);
    }
  });

  it("o que está entre aspas curvas é do usuário e nunca é tocado (configuration.ts:634, flows-validacao.ts:123)", () => {
    expect(limparTextoDoDominio("2 Tarefa(s) estão em “Revisão (2 Item(ns))”: escolha o Status de destino.")).toBe(
      "2 Tarefas estão em “Revisão (2 Item(ns))”: escolha o Status de destino.",
    );
    expect(limparTextoDoDominio("O Nome “Lote (B12)” se repete na Versão (INV-FLW-04).")).toBe("O Nome “Lote (B12)” se repete na Versão.");
  });

  it("é idempotente: passar duas vezes dá o mesmo texto", () => {
    const todos = [...CODIGOS_DO_DOMINIO, ...CODIGOS_DA_API, ...PLURAIS_DO_DOMINIO, ...PLURAIS_DA_API, ...SEM_NUMERO, ...NAO_E_CODIGO, ...DO_USUARIO_OU_DADO, ...AINDA_SAI];
    for (const [, chega] of todos) {
      const uma = limparTextoDoDominio(chega);
      expect(limparTextoDoDominio(uma)).toBe(uma);
    }
  });
});

describe("limparTextoDoDominio: o código curto só sai fechando a frase, e o que é dado nunca sai (revisão da base)", () => {
  it("o nome do usuário antes de uma palavra, o nome entre aspas retas, o código do Omie e o decimal ficam", () => conferir(DO_USUARIO_OU_DADO));
  it("o código de regra de verdade continua saindo", () => conferir(AINDA_SAI));

  it("o código curto antes de uma vírgula fica (sintético: a borda da regra; o domínio nunca o escreve aí)", () => {
    expect(limparTextoDoDominio("Canais (B35), Grupos e Flows.")).toBe("Canais (B35), Grupos e Flows.");
  });

  it("o limite: o nome sem aspas que termina num código curto e fecha a frase ainda perde o código", () => {
    // `packages/dominio/src/operations/planning.ts:179` com a Sprint “Sprint (B12)”: aqui não se sabe onde o nome começou.
    expect(limparTextoDoDominio("3 Tarefa(s) movida(s) para Sprint (B12)")).toBe("3 Tarefas movidas para Sprint");
  });
});

describe("limparPluralDoDominio: só o plural, para o texto do domínio que carrega valor do usuário sem aspas", () => {
  it("o `before` e o `after` do Registro de Equipe (equipes.ts:114, :115, :135, :136) e o `body` do Template de Tarefa (planning.ts:270)", () => {
    expect(limparPluralDoDominio("3 Membro(s)")).toBe("3 Membros");
    expect(limparPluralDoDominio("4 Membro(s), com Ana")).toBe("4 Membros, com Ana");
    expect(limparPluralDoDominio("1 Checklist(s), 0 Subtarefa(s)")).toBe("1 Checklist, 0 Subtarefas");
    // Nas frases reais de plural (nenhuma tem código), o mesmo que o sanitizador inteiro.
    for (const [origem, chega, mostra] of [...PLURAIS_DO_DOMINIO, ...PLURAIS_DA_API, ...SEM_NUMERO]) expect(limparPluralDoDominio(chega), origem).toBe(mostra);
  });

  it("não tira código nenhum: o nome no fim fica inteiro, onde o sanitizador inteiro o comeria", () => {
    expect(limparPluralDoDominio("1 Membro(s), com Ana (B12)")).toBe("1 Membro, com Ana (B12)");
    expect(limparTextoDoDominio("1 Membro(s), com Ana (B12)")).toBe("1 Membro, com Ana");
    // O `body` do Template de Lista (planning.ts:232) termina nos nomes; o Registro de Equipe criada guarda o nome e a
    // descrição dela (equipes.ts:184); a frase com código também passa igual.
    for (const texto of ["Status: A fazer, Feito · Campos: Prazo, Sala (B12)", "Time (A10) · Atende o plantão (7.5)", "Restaurada da lixeira (RN-ATV-08).", "Sem parêntese nenhum."]) {
      expect(limparPluralDoDominio(texto)).toBe(texto);
    }
  });

  it("guarda as aspas, curvas e retas, e é idempotente", () => {
    expect(limparPluralDoDominio('2 Tarefa(s) em "Revisão (2 Item(ns))"')).toBe('2 Tarefas em "Revisão (2 Item(ns))"');
    expect(limparPluralDoDominio("2 Tarefa(s) em “Revisão (2 Item(ns))”")).toBe("2 Tarefas em “Revisão (2 Item(ns))”");
    for (const [, chega] of [...PLURAIS_DO_DOMINIO, ...PLURAIS_DA_API, ...SEM_NUMERO]) {
      const uma = limparPluralDoDominio(chega);
      expect(limparPluralDoDominio(uma)).toBe(uma);
    }
  });
});

describe("limparTextoDoDominio: as bordas da junção (sintéticas)", () => {
  it("o código que abre o texto leva a pontuação dele, e a frase ganha a maiúscula", () => {
    expect(limparTextoDoDominio("(RN-AGE-07) escreva o objetivo antes de ativar.")).toBe("Escreva o objetivo antes de ativar.");
    expect(limparTextoDoDominio("(RN-AGE-07): escreva o objetivo antes de ativar.")).toBe("Escreva o objetivo antes de ativar.");
  });

  it("a pausa que ficaria pendurada sai, e a pontuação nunca dobra", () => {
    expect(limparTextoDoDominio("Só quem administra: (B35)")).toBe("Só quem administra");
    expect(limparTextoDoDominio("Só quem administra: (B35).")).toBe("Só quem administra.");
    expect(limparTextoDoDominio("Restaure-o antes. (RN-NEG-16). Depois edite.")).toBe("Restaure-o antes. Depois edite.");
    expect(limparTextoDoDominio("Primeiro, (RN-FUN-15), escolha a Etapa.")).toBe("Primeiro, escolha a Etapa.");
  });

  it("o parêntese vazio sai, inclusive o que sobra de um parêntese com código dentro de outro", () => {
    expect(limparTextoDoDominio("Vai junto: ().")).toBe("Vai junto.");
    expect(limparTextoDoDominio("Nada muda (veja (RN-GRP-04)) no provedor.")).toBe("Nada muda (veja) no provedor.");
    expect(limparTextoDoDominio("Nada muda ((RN-GRP-04)) no provedor.")).toBe("Nada muda no provedor.");
  });

  it("o código forte que fecha um parêntese com texto sai sem levar o texto", () => {
    expect(limparTextoDoDominio("Quem paga (único obrigatório, RN-CP-01).")).toBe("Quem paga (único obrigatório).");
  });

  it("o número que não conta (decimal, colado a uma letra) não resolve o plural, e a palavra com hífen resolve", () => {
    expect(limparTextoDoDominio("Faltam 1,5 hora(s).")).toBe("Faltam 1,5 hora(s).");
    expect(limparTextoDoDominio("A v2 Tarefa(s)")).toBe("A v2 Tarefa(s)");
    expect(limparTextoDoDominio("2 e-mail(s) sem resposta")).toBe("2 e-mails sem resposta");
  });

  it("um texto que era só código volta como chegou (o aviso vazio não aparece, e a recusa sumiria)", () => {
    expect(limparTextoDoDominio("(RN-NEG-16)")).toBe("(RN-NEG-16)");
    expect(limparTextoDoDominio("")).toBe("");
  });
});

describe("limparMotivoDoDominio e recusaParaATela", () => {
  it("o motivo que não existe passa como está", () => {
    expect(limparMotivoDoDominio(undefined)).toBeUndefined();
    expect(limparMotivoDoDominio("Só Administrador ou Proprietário configura Funis e Etapas (RN-FUN-17).")).toBe("Só Administrador ou Proprietário configura Funis e Etapas.");
  });

  it("a recusa sai limpa com o resto do resultado; o aceite e a recusa já limpa são o MESMO objeto", () => {
    const recusa = { ok: false as const, error: "Para trocar de Funil, escolha a Etapa de destino (RN-FUN-15).", field: "etapaId" };
    expect(recusaParaATela(recusa)).toEqual({ ok: false, error: "Para trocar de Funil, escolha a Etapa de destino.", field: "etapaId" });
    expect(recusa.error).toContain("(RN-FUN-15)");

    const aceite = { ok: true as const, value: { id: "tsk_1" } };
    expect(recusaParaATela(aceite)).toBe(aceite);
    const limpa = { ok: false as const, error: "Tarefa não encontrada." };
    expect(recusaParaATela(limpa)).toBe(limpa);
  });
});
