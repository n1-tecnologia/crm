-- A Conversa de um Grupo do WhatsApp nas tabelas do CRM (Sessao 6, decisao 6.6.5 escolha A, e 6.6.6).
--
-- Ate aqui a Conversa de grupo era do modelo antigo: uma linha `conversations` (com `groupIdentifier`) em
-- `plataforma.registros`, com as Mensagens dentro dela, que ia inteira em todo `GET /estado` e nunca falava com
-- o WhatsApp. Agora ela e uma linha de `plataforma.conversas`, como a Conversa com um Contato, e reaproveita o
-- fio, o tempo real, a midia, a fila de saida e as rotas da Caixa.
--
-- O QUE MUDA:
--   `plataforma.conversas.contato_id` aceita nulo e entra `grupo_id` (o id do Grupo, da colecao `grupos` de
--   `plataforma.registros`; sem FK, porque o Grupo nao tem tabela propria, 6.6.4). Exatamente um dos dois existe
--   (`conversas_contato_ou_grupo_ck`). A FK do Contato (008) nao confere linha com `contato_id` nulo.
--   `conversas_do_grupo_uq`: uma Conversa por (Grupo, Canal) fora da lixeira, em qualquer situacao. O indice da
--   Conversa com Contato (`conversas_nao_resolvida_uq`, 008) nao alcanca a de grupo: nulos nao colidem.
--
-- OS DADOS (6.6.6, passo 3), nesta ordem e na mesma transacao:
--   1. toda Conversa de grupo antiga vai INTEIRA, byte a byte, para `plataforma.registros_crm_antigo` (011), a
--      copia de seguranca que so os scripts leem;
--   2. a que ainda tem Canal em `plataforma.canais` e Grupo vivo em `registros` (mesmo Canal e mesmo identificador
--      do WhatsApp) vira linha de `plataforma.conversas`, com o id antigo, e as Mensagens dela viram linhas de
--      `plataforma.mensagens`, tambem com o id antigo. Os anexos, os rascunhos, as Tags, os Campos, a estrela e a
--      leitura de cada Membro nao passam (a tabela nao os tem para a Conversa); continuam na copia do passo 1;
--   3. as linhas antigas saem de `registros`. A que nao tinha para onde ir (Canal ou Grupo que nao existem mais)
--      so existe na copia do passo 1.
--   A Mensagem antiga recebida sem identificador do provedor ganha `antigo-<id>` (a 008 exige um na recebida); a
--   enviada sem status de entrega valido fica `enviada`; a sem texto fica `(sem texto)`.
--
-- Sem `grant`: a 009 concede DML ao `n1_api` por `alter default privileges`, e `npm run banco:conceder` e a rede.
-- Roda inteira dentro da transacao de `migrar()`. Idempotente: constraint precedida de `drop constraint if exists`,
-- `create ... if not exists`, `on conflict do nothing`; rodar de novo nao acha mais Conversa de grupo em
-- `registros` e nao muda nada. Migracao aplicada e imutavel: ajuste e a seguinte (`019`).

alter table plataforma.conversas alter column contato_id drop not null;
alter table plataforma.conversas add column if not exists grupo_id text;

alter table plataforma.conversas drop constraint if exists conversas_contato_ou_grupo_ck;
alter table plataforma.conversas add constraint conversas_contato_ou_grupo_ck
  check ((contato_id is null) <> (grupo_id is null));

alter table plataforma.conversas drop constraint if exists conversas_grupo_id_ck;
alter table plataforma.conversas add constraint conversas_grupo_id_ck
  check (grupo_id is null or length(btrim(grupo_id)) > 0);

create unique index if not exists conversas_do_grupo_uq
  on plataforma.conversas (workspace_id, grupo_id, canal_id)
  where grupo_id is not null and estado = 'ativo';

-- (1) A copia de seguranca: toda Conversa de grupo antiga, como estava.
insert into plataforma.registros_crm_antigo (workspace_id, colecao, id, dados, ordem)
select r.workspace_id, r.colecao, r.id, r.dados, r.ordem
  from plataforma.registros r
 where r.colecao = 'conversations' and r.dados ? 'groupIdentifier'
on conflict (workspace_id, colecao, id) do nothing;

-- (2a) A Conversa: so a que tem Canal na tabela e Grupo vivo com o mesmo Canal e o mesmo identificador.
with antigas as (
  select r.workspace_id, r.id, r.dados,
         r.dados->>'channelId' as canal_id,
         r.dados->'groupIdentifier'->>'externalId' as identificador,
         coalesce(r.dados->>'lifecycle', 'ativo') = 'naLixeira' as na_lixeira
    from plataforma.registros r
   where r.colecao = 'conversations' and r.dados ? 'groupIdentifier'
),
com_destino as (
  select a.*, g.id as grupo_id, g.dados->>'nome' as grupo_nome
    from antigas a
    join plataforma.canais c on c.workspace_id = a.workspace_id and c.id = a.canal_id
    join lateral (
      select gr.id, gr.dados
        from plataforma.registros gr
       where gr.workspace_id = a.workspace_id and gr.colecao = 'grupos'
         and gr.dados->>'canalId' = a.canal_id
         and gr.dados->>'identificadorExterno' = a.identificador
         and coalesce(gr.dados->>'lifecycle', 'ativo') <> 'naLixeira'
       order by gr.id
       limit 1
    ) g on true
)
insert into plataforma.conversas
  (workspace_id, id, canal_id, contato_id, grupo_id, titulo, titulo_editado, situacao, estado, na_lixeira_em,
   fila_id, atribuido_tipo, atribuido_id, participantes, resolvida_em, reaberta_em, reaberturas,
   criado_por_tipo, criado_por_id, criado_em)
select d.workspace_id,
       d.id,
       d.canal_id,
       null,
       d.grupo_id,
       coalesce(nullif(btrim(d.dados->>'title'), ''), nullif(btrim(d.grupo_nome), ''), 'Grupo'),
       coalesce((d.dados->>'titleEdited')::boolean, false),
       case when d.na_lixeira then 'resolvida'
            when d.dados->>'state' in ('aberta', 'pendente', 'resolvida') then d.dados->>'state'
            else 'aberta' end,
       case when d.na_lixeira then 'na_lixeira' else 'ativo' end,
       case when d.na_lixeira then now() else null end,
       nullif(d.dados->>'queueId', ''),
       case d.dados->'assignee'->>'kind' when 'member' then 'membro' when 'agent' then 'agente' end,
       case when d.dados->'assignee'->>'kind' in ('member', 'agent') then d.dados->'assignee'->>'id' end,
       '[]'::jsonb,
       case when d.na_lixeira or d.dados->>'state' = 'resolvida'
            then coalesce((d.dados->>'resolvedAt')::timestamptz, now()) end,
       (d.dados->>'reopenedAt')::timestamptz,
       greatest(coalesce((d.dados->>'reopenCount')::int, 0), 0),
       coalesce(d.dados->'createdBy'->>'kind', 'system'),
       coalesce(d.dados->'createdBy'->>'id', 'migracao-018'),
       coalesce((d.dados->>'createdAt')::timestamptz, now())
  from com_destino d
on conflict do nothing;

-- (2b) As Mensagens das Conversas que passaram no (2a).
insert into plataforma.mensagens
  (workspace_id, id, conversa_id, canal_id, direcao, ator_tipo, ator_id, delegante_tipo, delegante_id,
   conteudo, id_externo, status_entrega, status_entrega_em, motivo_falha, marcacao_exclusao, criado_em, registrado_em)
select r.workspace_id,
       m->>'id',
       c.id,
       c.canal_id,
       m->>'direction',
       case when m->'actor'->>'kind' in ('member', 'agent', 'automation', 'integration', 'system')
            then m->'actor'->>'kind' else 'integration' end,
       case when m->'actor'->>'kind' in ('member', 'agent', 'automation', 'integration', 'system')
            then coalesce(m->'actor'->>'id', c.canal_id) else c.canal_id end,
       case when m->'delegate'->>'kind' in ('member', 'agent', 'automation', 'integration', 'system')
             and m->'delegate'->>'id' is not null then m->'delegate'->>'kind' end,
       case when m->'delegate'->>'kind' in ('member', 'agent', 'automation', 'integration', 'system')
             and m->'delegate'->>'id' is not null then m->'delegate'->>'id' end,
       coalesce(nullif(btrim(m->>'content'), ''), '(sem texto)'),
       case m->>'direction'
            when 'recebida' then coalesce(nullif(m->>'externalId', ''), 'antigo-' || (m->>'id'))
            when 'interna' then null
            else nullif(m->>'externalId', '') end,
       case when m->>'direction' = 'enviada'
            then case when m->>'deliveryStatus' in ('pendente', 'enviada', 'entregue', 'lida', 'falhou')
                      then m->>'deliveryStatus' else 'enviada' end end,
       case when m->>'direction' = 'enviada' then coalesce((m->>'createdAt')::timestamptz, now()) end,
       case when m->>'direction' = 'enviada' and m->>'deliveryStatus' = 'falhou' then m->>'deliveryFailureReason' end,
       case when jsonb_typeof(m->'deletionMark') = 'object' then m->'deletionMark' end,
       coalesce((m->>'createdAt')::timestamptz, now()),
       coalesce((m->>'createdAt')::timestamptz, now())
  from plataforma.registros r
  join plataforma.conversas c on c.workspace_id = r.workspace_id and c.id = r.id and c.grupo_id is not null
  cross join lateral jsonb_array_elements(coalesce(r.dados->'messages', '[]'::jsonb)) m
 where r.colecao = 'conversations' and r.dados ? 'groupIdentifier'
   and m->>'id' is not null
   and m->>'direction' in ('recebida', 'enviada', 'interna')
on conflict do nothing;

-- (3) O modelo antigo da Conversa de grupo sai de `registros` (a copia do passo 1 fica).
delete from plataforma.registros
 where colecao = 'conversations' and dados ? 'groupIdentifier';

-- Decisao F7 da 009: sem RLS ate a Sessao 12. Bloco copiado da 017: desliga em toda tabela de `plataforma` que
-- nasceu com RLS ligada pelo event trigger `ensure_rls` (esta migracao nao cria tabela; o bloco e a rede de sempre).
do $$
declare
  t record;
begin
  for t in
    select c.relname
      from pg_class c
     where c.relnamespace = 'plataforma'::regnamespace
       and c.relkind in ('r', 'p')
       and c.relrowsecurity
  loop
    execute format('alter table plataforma.%I disable row level security', t.relname);
  end loop;
end $$;
