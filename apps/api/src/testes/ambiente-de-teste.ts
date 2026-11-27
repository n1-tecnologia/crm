/**
 * Roda antes de cada arquivo de teste da api (`vitest.config.mts`, `setupFiles`). Liga o que o AMBIENTE DE TESTE precisa e
 * que produção não tem.
 *
 * `PERMITIR_CONEXAO_SIMULADA` (Sessão 4, 4.3.4): a simulação de conexão só existe onde a variável vale `true`
 * (desenvolvimento, testes, homologação). Os testes de Canal, de Mensagem e de e2e sempre simularam um Canal para ter um
 * conectado, então o ambiente de teste a liga. O que prova que PRODUÇÃO a tem desligada é o teste que tira a variável de
 * propósito (`rotas/crm/canais-simulacao.test.ts`), e a variável fica de fora aqui quando o ambiente já a define.
 *
 * `CACHE_DO_ESPACO` (Fase 18, 18-03): em produção o cache do Espaço por revisão vem LIGADO (só `off` desliga). Nos testes
 * nasce desligado: 43 arquivos escrevem em `plataforma.registros` direto no SQL entre dois pedidos, sem subir a revisão do
 * Espaço (um escritor fora de `executar()`), e um cache ligado serviria o estado de antes da escrita. O cache provado
 * tem teste próprio (`rotas/estado-cache.test.ts`, `persistencia/cache-do-espaco.test.ts`), que o liga explicitamente.
 *
 * `TZ` (Fase 18, 18-10): a unidade systemd da api roda com `America/Sao_Paulo`, e o digesto do Membro (o que está vencido
 * hoje) depende do dia local. `rotas/tarefas-digestos.test.ts` exige esse fuso e lançava no `beforeAll` quando o
 * `npm test` rodava sem a variável exportada, o que derrubava o arquivo inteiro. O ambiente de teste a fixa quando o
 * ambiente não a define.
 */

process.env.PERMITIR_CONEXAO_SIMULADA ??= "true";
process.env.CACHE_DO_ESPACO ??= "off";
process.env.TZ ??= "America/Sao_Paulo";
