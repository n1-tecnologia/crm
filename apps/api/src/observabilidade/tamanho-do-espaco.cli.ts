/**
 * `npm run espaco:tamanho -w @n1/api -- --workspace=<id> [--json]`
 *
 * A composição de um Espaço de Trabalho (Fase 18, D-18-13): Tarefas, Listas, Pastas e Espaços por ciclo de vida, Tarefas e
 * bytes por Lista, a Atividade de Tarefa contra o total e o peso de `links` e `files`. SÓ LÊ (transação `read only`,
 * `rollback` no fim); o dono roda em produção, com o `api.env`; não grava `ZZ-MEDICAO` (esse é o `gravacao:medir`).
 * Imprime só números e ids de Lista: nunca título, descrição, nome, e-mail nem valor.
 *
 * `--workspace=<id>` é obrigatório: não existe Espaço padrão. Sem ele, ou com argumento desconhecido, sai com código 2 ANTES
 * de ler o ambiente ou abrir conexão. Saída: 0 ok; 2 argumento inválido; 1 erro.
 */

import { carregarEnv, encerrar } from "../persistencia/conexao";
import { ArgumentoInvalido, formatarComposicao, lerArgumentosDoTamanho, medirComposicao } from "./tamanho-do-espaco";

let codigo = 0;
try {
  const { workspaceId, json } = lerArgumentosDoTamanho(process.argv.slice(2));
  carregarEnv();
  const composicao = await medirComposicao(workspaceId);
  console.log(json ? JSON.stringify(composicao, null, 2) : formatarComposicao(composicao));
} catch (erro) {
  codigo = erro instanceof ArgumentoInvalido ? 2 : 1;
  console.error(erro instanceof Error ? erro.message : String(erro));
} finally {
  await encerrar();
}
process.exit(codigo);
