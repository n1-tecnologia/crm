# Phase 19: Code review disposition

**Review:** `19-REVIEW.md` (depth deep, 44 arquivos, 0 críticos, 5 avisos, 7 informações).
**Written:** 2026-11-27, pelo orquestrador. Só registra o que aconteceu com cada achado; não substitui o REVIEW.md.

| Id | Severidade | Disposição | Onde / commit | Nota |
|----|------------|------------|---------------|------|
| WR-01 | Warning | fixed | `9c5554a4` | `descendantsOf` e as três leituras de Doc de `derive.ts` aceitam `state.docs` ausente. Teste "A9" no domínio (falha sem a correção). |
| WR-02 | Warning | fixed | `2b700ca1` | O autosave não fica preso quando `runConfirmado` lança ou a confirmação falha; três testes novos. |
| WR-03 | Warning | fixed | `4a8cdf1d` | Rascunho em `sessionStorage` (por Membro e Documento) quando o editor sai em `erro` ou `conflito`; avisa ao reabrir e nunca sobrescreve sozinho; nove testes novos. Só provado em jsdom. |
| WR-04 | Warning | fixed | `4420c621` | `Cache-Control: no-store` no 200 e no 404 de `GET /docs/:docId/corpo`; teste novo. |
| WR-05 | Warning | open | — | O filtro `semCorposDeDoc` existe em três camadas (api: `resposta-recortada.ts` e `leitura-do-espaco.ts`; web: `fatias.ts`) mais dois `corposDeDoc: []` no domínio. É refactor de consistência, sem falha hoje (cada cópia tem teste). Proposta: exportar do domínio e reusar. Não feito nesta fase. |
| IN-01 | Info | open | — | `markdown.ts` importa `partesDoTextoRico` do componente de timeline da Tarefa; extrair para arquivo próprio é limpeza futura. |
| IN-02 | Info | open | — | Recusas de Documento reaproveitam frases de contêiner de `mayBuild`. |
| IN-03 | Info | open | — | "Documento movido" grava o nome do pai antigo na Atividade (pode ser de um pai que o leitor não alcança). |
| IN-04 | Info | open | — | `visibilidadePara` resolve as Execuções antes de os Docs entrarem em `ocultos`; frágil só se um dia houver âncora em Doc. |
| IN-05 | Info | open | — | `linkSeguro` aceita credenciais na URL (risco de phishing, não de execução). |
| IN-06 | Info | open | — | Docs levados pela cascata mostram "Restaurar" ligado com recusa garantida; as dicas de Espaço e Pasta não citam Documentos. |
| IN-07 | Info | open | — | Renomear o título na página: Enter e Escape também passam por `onBlur`; não provado sem navegador. |

**Suítes depois das correções:** domínio 148 arquivos e 2.859 testes; web 180 arquivos e 2.043 testes; typecheck dos três workspaces limpo; lint 0 erros e 2 avisos antigos; tokens 0 falhas.
