// Parte g do plano (ver dados/index.mjs): o que entrou FORA do plano de sessões. Edite aqui e rode `node docs/09-planejamento/gerar.mjs`.
// Não é uma sessão: é uma trilha de datas fixas, como as da IA, e não move nenhuma data das sessões. Cada subtarefa é marcada em
// `dados/andamento.mjs` (chaves `X.1.1` em diante).
export const SESSOES = [
  {
    id: "X",
    sigla: "FP",
    selo: "Fora do plano",
    n: "Fora do plano: Fases 18 e 19 e o front do colaborador",
    trilha: true,
    inicioFixo: "2026-11-26",
    fimFixo: "2026-12-02",
    dep: [],
    legendaDoPeriodo: "O que entrou no meio do caminho e não está nas Sessões 0 a 20. Não move nenhuma data das sessões; os números de feitas e de total passam a contar estas subtarefas também.",
    desc: "Três coisas que o plano de sessões não previa. A Fase 18 atacou a lentidão que o time relatou em 23/11 (abrir o CRM rápido e trocar de Lista sem travar). A Fase 19 criou o Documento, uma folha de texto num Espaço ou numa Pasta. E o colaborador do front entregou uma passada de interface por tela, que foi mesclada sobre a `main`. Em todas, o código está pronto e provado em testes e em Postgres local; o que falta é o passo seu: publicar, abrir no navegador e medir.",
    partida: [
      "A Fase 17 (E-mail, Sessão 9) estava publicada em 23/11 e o time relatou a lentidão do CRM nesse dia.",
      "O Documento não existia: só havia o Documento de Conhecimento da IA, que é outra coisa.",
      "O colaborador subiu o branch `FRONT-MENUS-E-DIAGRAMAÇÃO` com a passada de interface por tela.",
    ],
    pronto: "A api e a web publicadas na ordem certa, a medida do dono em produção da Fase 18, os roteiros do Documento passados no navegador e o front do colaborador no ar depois de uma passada nas telas de maior risco.",
    tarefas: [
      {
        id: "X.1",
        n: "Fase 18: abrir o CRM rápido e trocar de Lista sem travar",
        objetivo: "Tirar a espera de abrir o CRM e de trocar de Lista num Espaço com milhares de Tarefas, sem mudar o que a pessoa vê.",
        pronto: "Abrir em até 3 s e trocar de Lista em menos de 1 s em Contas a pagar, Solicitações de pagamento, Contas a receber e Backlog, medido pelo dono em produção.",
        subs: [
          { n: "Medir antes de cortar", cam: ["api", "infra"], hoje: "—", fazer: "Um Espaço sintético na escala do relato, um comando só-leitura para medir um Espaço real e a guarda de quem escreve em `plataforma.registros`.", pronto: "Os gates de escala rodam sobre um Espaço de cerca de 6.500 Tarefas e o dono consegue medir o dele." },
          { n: "Degrau 1: a api deixa de reler o Espaço inteiro", cam: ["dom", "api"], hoje: "—", fazer: "Guardar o Espaço hidratado em processo, por revisão, e tirar de `GET /estado` o que está arquivado ou na lixeira.", pronto: "Com a revisão igual, `GET /estado` lê 0 linhas, e a gravação fica em 2 idas ao banco." },
          { n: "Degrau 2: a casca não espera o estado e as Tarefas chegam por onde a tela as usa", cam: ["dom", "api", "web"], hoje: "—", fazer: "A casca sobe com a estrutura e as Tarefas vêm por Lista, por id, pela Busca, pelo digesto e pelas contagens; as tabelas grandes desenham 200 linhas por grupo.", pronto: "Nenhuma tela supõe o Espaço inteiro na memória, e a página da Lista mostra o esqueleto na hora." },
          { n: "O gate de escala e a guarda dos leitores de Tarefa", cam: ["web", "api"], hoje: "—", fazer: "O gate local do Degrau 2 e a guarda por teste dos leitores de Tarefa.", pronto: "O gate passa na escala do relato e uma tela nova que leia `state.tasks` inteiro faz o teste falhar." },
          { n: "Publicar e medir em produção", cam: ["voce", "infra"], hoje: "—", fazer: ["Publicar a api.", "Publicar a web logo em seguida.", "Abrir as quatro Listas do relato e cronometrar o abrir e o trocar de Lista."], pronto: "Os tempos de D-18-12 foram medidos por você e anotados em `18-PROVAS.md`." },
        ],
      },
      {
        id: "X.2",
        n: "Fase 19: o Documento nos Espaços e nas Pastas",
        objetivo: "Uma folha de texto pendurada num Espaço ou numa Pasta, ao lado das Listas, com edição, organização e Lixeira.",
        pronto: "Você cria, escreve, move e arquiva um Documento no navegador, e o texto continua depois de recarregar.",
        subs: [
          { n: "O Documento no domínio e nas operações", cam: ["dom", "api"], hoje: "—", fazer: "O tipo `Doc`, as operações de criar, editar, mover, ordenar, arquivar, lixeira e restaurar, e o acesso herdado do pai.", pronto: "As operações passam nos testes de domínio, com a recusa por versão e a cascata da Lixeira." },
          { n: "O corpo do Documento por recurso", cam: ["api"], hoje: "—", fazer: "`GET /docs/:docId/corpo`, do mesmo cache por revisão, com o corpo fora de `GET /estado`.", pronto: "O corpo nunca viaja fora dessa rota e o 404 é o mesmo para o que não existe e o que a pessoa não alcança." },
          { n: "A página, o editor e o autosave", cam: ["web"], hoje: "—", fazer: "A página do Documento, um editor de fonte em Markdown e a gravação 2 s depois de parar de digitar, com o aviso de conflito.", pronto: "O texto salva sozinho e uma gravação de outra pessoa nunca é sobrescrita em silêncio." },
          { n: "Criar, achar e organizar o Documento", cam: ["web"], hoje: "—", fazer: "Criar pelo + e pelo menu da Subpasta, a árvore, a seção Documentos, o menu da linha e a Lixeira.", pronto: "O Documento aparece onde a pessoa o espera e volta da Lixeira." },
          { n: "A prova de ponta a ponta e a revisão", cam: ["api", "web"], hoje: "—", fazer: "Provar o caminho inteiro contra o Postgres local, medir o custo do corpo e corrigir o que a revisão de código achou.", pronto: "A verificação da fase passa, e os pontos humanos ficam listados." },
          { n: "Passar o roteiro no navegador", cam: ["voce"], hoje: "—", fazer: "Rodar os roteiros de `19-UAT.md` num navegador autenticado.", pronto: "Cada roteiro anotado como passou ou falhou." },
        ],
      },
      {
        id: "X.3",
        n: "O front do colaborador (menus e diagramação)",
        objetivo: "Trazer a passada de interface por tela do colaborador para a `main` sem perder o que as Fases 18 e 19 fizeram.",
        pronto: "O front no ar, depois de uma passada sua nas telas de maior risco.",
        subs: [
          { n: "Mesclar o front do colaborador sobre a `main`", cam: ["web", "dom"], hoje: "—", fazer: "Mesclar o branch, resolver os conflitos e rodar o mesmo `check` do CI.", pronto: "Sem marcador de conflito, e os testes e o build passam." },
          { n: "Publicar o front e passar as telas", cam: ["voce", "infra"], hoje: "—", fazer: ["Commitar o merge e subir o branch para o Preview da Vercel.", "Passar as telas de maior risco.", "Publicar a api e depois a web."], pronto: "As telas conferidas no Preview e o front no ar." },
        ],
      },
    ],
  },
];
