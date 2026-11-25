/**
 * WP6a (U-138, no que é da IA, das Ferramentas e dos Painéis) — a frase que
 * chega do domínio (a recusa de uma operação, o motivo de um controle
 * desligado) ainda carrega o código interno da regra entre parênteses:
 * "(RN-AGE-07)", "(INV-AGE-11)", "(B94)", "(7.7)", "(24, 12.1)". É vocabulário
 * de quem escreveu a regra, não de quem lê a tela. O domínio é outra camada (as
 * recusas da Estrutura já saíram de lá, `recusas-sem-codigo.test.ts`); até as
 * da IA saírem também, a tela tira o código na hora de mostrar.
 *
 * Mora na casca (e sai pelo barril, `features/shell/ui`) desde a fusão do WP6a
 * com o WP6b: o mesmo Registro de Atividade aparecia limpo na ficha da IA e com
 * "(RN-GRP-04)" na Auditoria das Configurações, que agora também passa por aqui.
 *
 * Só o parêntese cujo conteúdo é INTEIRO código sai: "(v2)", "(3 itens)" e
 * "(a publicada)" ficam. A seção tem um ou dois dígitos depois de cada ponto
 * ("(7.5)", "(12.1)"): o número com o ponto do milhar ("(1.024)") fica.
 *
 * Fechamento · Frente D (U-064): os três nomes daqui passaram a ser o sanitizador
 * inteiro de `texto-do-dominio.ts` (`limparTextoDoDominio`), que é onde a lista
 * de códigos mora agora. Além do código, ele resolve o plural de máquina com
 * número logo antes ("2 Tarefa(s)" vira "2 Tarefas"), junta as duas pontas sem
 * espaço sobrando nem pontuação pendurada e não toca no que está entre aspas
 * curvas (o nome que o usuário deu). Os chamadores de antes ganharam isso sem
 * mudar; código novo importa `limparTextoDoDominio` direto.
 */

import { limparMotivoDoDominio, limparTextoDoDominio } from "./texto-do-dominio";

export function semCodigoDeRegra(frase: string): string {
  return limparTextoDoDominio(frase);
}

/** O mesmo, num motivo opcional (o `disabledReason` que pode não existir). */
export const motivoSemCodigo = (motivo: string | undefined): string | undefined => limparMotivoDoDominio(motivo);

/**
 * O Registro de Atividade com o `detail` sem o código: o domínio grava no registro a
 * frase com a regra ("…a partir da publicada (DO-FLW-03)."), e a ficha a mostra.
 *
 * Fechamento · Frente D (U-064): a `action` também ("Agente “Lançador” liberado
 * (RN-AGE-20)", `operations/ia/agentes.ts:145`): é frase do domínio, e o nome do
 * usuário nela vem entre aspas curvas, que o sanitizador não toca. O `before` e o
 * `after` ficam como estão: guardam o valor do usuário (um título, um Campo), em que
 * "(7.5)" pode ser dele. O registro sem nada a limpar é o MESMO objeto.
 *
 * A exceção (Fechamento · Frente D, portão): os do Registro de Equipe com contagem
 * ("3 Membro(s)", "4 Membro(s), com Ana", `operations/equipes.ts`) são texto do
 * domínio, e a Auditoria os passa por `limparPluralDoDominio`, só o plural, porque o
 * nome do Membro vem no fim. O lado que é só o travessão do domínio diz "vazio"
 * (`design/lado-do-registro.ts`) onde quer que a linha seja desenhada.
 */
export function atividadesSemCodigo<T extends { readonly action?: string; readonly detail?: string }>(registros: readonly T[]): T[] {
  return registros.map((registro) => {
    const action = registro.action === undefined ? undefined : semCodigoDeRegra(registro.action);
    const detail = registro.detail ? semCodigoDeRegra(registro.detail) : registro.detail;
    if (action === registro.action && detail === registro.detail) return registro;
    return { ...registro, ...(action === undefined ? {} : { action }), ...(detail === undefined ? {} : { detail }) };
  });
}
