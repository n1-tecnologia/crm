# Deploy do apps/api

O backend roda numa VPS **compartilhada** com outros projetos (Auton,
ai-first, testa-ai, sdr-auton, vip-ia, dashroberth, boxia, o `automation/`
do financeiro-tria). Tudo aqui foi feito para não encostar neles: usuário,
pasta, Node, serviço, site do nginx e certificado próprios.

| Peça | Onde |
|---|---|
| Processo | serviço systemd `n1-crm-api`, usuário `n1crm`, `127.0.0.1:3020` |
| Código | `/opt/n1-crm/current` → `/opt/n1-crm/releases/<sha>` (as 5 últimas ficam) |
| Ambiente | `/opt/n1-crm/shared/api.env` (vira o `apps/api/.env` de cada versão, por link) |
| Node | `/opt/n1-crm/node` (24, só do N1 CRM — o global da máquina é 20 e é dos outros) |
| Público | `https://crm-n1-api.85.155.186.214.nip.io` — site `n1-crm-api` do nginx + Let's Encrypt |
| Interface | Vercel, que publica a web sozinha pela integração com o GitHub |

## O caminho de uma mudança

PR aberta → `check` (tipos, lint, testes) → merge na `main` → `check` de novo,
no commit da `main` → `deploy-api` (só se o `check` passou) → `publicar.sh`
→ na VPS, `instalar-release.sh`:

0. confere o `api.env` (Pitfall 9: `n1_api` em `DATABASE_URL` exige `DATABASE_URL_MIGRACAO`);
1. extrai o pacote do commit (`git archive`: só o que está commitado);
2. `npm ci` só do `@n1/api` (e do `@n1/dominio`, que ele usa);
3. `npm run migrar` — as migrações são aditivas; quase sempre "Nada a aplicar" — e `npm run banco:conceder` (as concessões do `n1_api`; sem o papel no banco, não faz nada);
4. troca o link `current` e reinicia o serviço;
5. espera `/saude` responder; se não responder em 40 s, volta o link para a
   versão anterior e reinicia de novo (o deploy fica vermelho no GitHub).

Um merge que não mexe em `apps/api`, `packages/dominio` nem no lockfile não
reinicia o backend.

## Segredos do GitHub

Em *Settings → Secrets and variables → Actions* (podem ficar no ambiente
`production`, que o workflow usa — ali dá para exigir aprovação antes de cada deploy):

| Nome | Tipo | Valor |
|---|---|---|
| `VPS_HOST` | segredo | `85.155.186.214` |
| `VPS_USER` | segredo | `n1crm` |
| `VPS_SSH_KEY` | segredo | a chave privada de deploy (feita só para isto; entra na VPS com `restrict`) |
| `VPS_KNOWN_HOSTS` | segredo | a linha do `known_hosts` da VPS — fixa a identidade do servidor |
| `API_URL_PUBLICA` | variável | `https://crm-n1-api.85.155.186.214.nip.io` (o CI confere `/saude` por ela) |

## O `api.env`

O mesmo formato do `apps/api/.env`: uma `CHAVE=valor` por linha, sem aspas e
sem valor em várias linhas (é o `carregarEnv()` que lê). Dono `n1crm`, modo 600.

**Não vão nele** — o serviço já define, e o que o serviço define vence o
arquivo: `HOST`, `PORT`, `TRUST_PROXY`, `TZ`, os três workers
(`AGENTE_CONTAS_A_PAGAR_ATIVO`, `OUTBOX_WORKER_ATIVO`, `AUTOMACOES_WORKER_ATIVO`) e os
três da mensageria (`MENSAGERIA_WORKER_ATIVO`, `COLETA_DE_ORFAOS_ATIVA` e, desde a Fase 17, `EMAIL_LEITOR_ATIVO`).

**Muda em relação ao do notebook:**

- `DATABASE_CA_PATH=/opt/n1-crm/shared/supabase-ca.crt` — a CA do Supabase
  (*Project Settings → Database → SSL Configuration → Download certificate*).
  Nunca `DATABASE_SSL_INSECURE` em produção.
- `WEB_ORIGIN` — a URL da Vercel; aceita várias, separadas por vírgula
  (`https://crm-n1.vercel.app,https://crm.dominio.com.br`).
- As URLs do `automation/` (`FINANCEIRO_LEITURAS_URL`, `OUTBOX_DESTINO_URL`,
  `AGENTE_CONTAS_A_PAGAR_URL`): na VPS, `127.0.0.1:4100` é o `automation/` de
  **produção**, não o do notebook. A plataforma sobe antes do `automation/`.

Mudou o arquivo? Reinicie (como root): `systemctl restart n1-crm-api`.

## Operar

| Para | Comando (na VPS, como root) |
|---|---|
| Ver se está de pé | `systemctl status n1-crm-api` · `curl -s 127.0.0.1:3020/saude` |
| Ler o log | `journalctl -u n1-crm-api -f` |
| Conferir o bucket de anexos (PIPE-07) | como `n1crm`: `cd /opt/n1-crm/current && npm run storage:conferir -w @n1/api` — variáveis, bucket privado e ticket de envio, sem subir arquivo |
| Qual versão está no ar | `cat /opt/n1-crm/current/REVISION` |
| Voltar uma versão | `ln -sfn /opt/n1-crm/releases/<sha> /opt/n1-crm/current && systemctl restart n1-crm-api` |
| Ligar os workers | `systemctl edit n1-crm-api` → `[Service]` + `Environment=OUTBOX_WORKER_ATIVO=true` (e desligar no notebook: dois processando o mesmo outbox duplicam envio) |
| Ligar a mensageria | drop-in `mensageria.conf`, como root, só do dono: ver "Mensageria (Fase 16)", abaixo |
| Ligar o leitor de e-mail | drop-in `email.conf`, como root, só do dono, DEPOIS da mensageria: ver "E-mail (Fase 17)", abaixo |
| Reiniciar | `systemctl restart n1-crm-api`: a api sai sozinha, em menos de 20 s, e o `journalctl` mostra as linhas `encerramento: …` (ver "O desligamento", abaixo) |

**O desligamento (Fase 16, 16-18, T-16-28).** O SIGTERM do `systemctl restart`/`stop` (e o SIGINT) roda um tratador
único (`src/encerramento.ts`): deixa o tempo real indisponível e fecha os fluxos SSE, espera cada worker terminar a volta
em voo, fecha o servidor, encerra o pool e sai com `0`. O journal mostra, nessa ordem, `encerramento: sinal SIGTERM`,
`encerramento: fluxos`, `paradas`, `servidor` e `pool`. O encerramento tem teto de 15 s, abaixo dos 20 s de
`TimeoutStopSec`: se uma etapa pendurar, o processo registra `encerramento: teto estourado` e sai com `1`, em vez de
esperar o SIGKILL. O que se confere num `restart` saudável é a ausência de `State 'stop-sigterm' timed out. Killing` no
`journalctl`. **A PRIMEIRA publicação desta versão ainda é desligada pelo processo antigo**, que não tem o tratador, e pode
levar o SIGKILL uma última vez: confira o tempo num `restart` seguinte.

Publicar à mão, da raiz do repositório (o mesmo passo do CI):

```bash
VPS_HOST=85.155.186.214 VPS_USER=n1crm SSH_KEY=~/.ssh/n1_crm_deploy_ci \
  apps/api/deploy/publicar.sh [commit]      # FORCAR=1 publica mesmo sem mudança
```

Preparar uma VPS do zero (como root, uma vez; rodar de novo não estraga nada):

```bash
scp -r apps/api/deploy root@VPS:/tmp/n1-crm-deploy
ssh root@VPS 'bash /tmp/n1-crm-deploy/preparar-vps.sh crm-n1-api.<ip>.nip.io /tmp/n1-crm-deploy/chave.pub'
```

## Limite e máscara no nginx (Fase 9)

Dois arquivos, e só `/v1/public/` (rotas sem login: Formulário e Tarefa por
link e, desde a Sessão 6, o endereço do Link de Captação, `/v1/public/captacao/<slug>`, que já entra no mesmo
`location` sem mudar o nginx) é limitado na borda:

| Arquivo (repositório) | Onde fica na VPS | O que tem |
|---|---|---|
| `deploy/n1-crm-limites.conf` | `/etc/nginx/conf.d/n1-crm-limites.conf` (contexto `http`) | as zonas `n1_publico` (`POST`) e `n1_publico_leitura` (`GET`/`HEAD`), o `map $n1_uri_mascarada` e o `log_format n1_mascarado` |
| `deploy/nginx-n1-crm-api.conf` | `/etc/nginx/sites-available/n1-crm-api` | o `access_log … n1_mascarado` e o `location /v1/public/` |

- **`POST` por IP, `GET` com teto próprio (D-20).** Uploads e submissões vêm do
  navegador de quem preenche, com o IP do visitante: 30 por minuto, burst 10
  (o primeiro `429` é a 12ª chamada seguida). O `GET` de `/f/` e `/p/` é feito
  pelo servidor da Vercel, duas vezes por visita (`generateMetadata` e a
  página), por um IP só: com 30/min todos os visitantes dividiriam um balde de
  umas 15 visitas por minuto. Por isso o `GET`/`HEAD` tem zona própria a
  120/min, burst 60, acima dos limites em memória do `apps/api` — o nginx só
  corta enxurrada antes do Node.
- **Segredo fora dos logs (D-18).** O `log_format` troca o segmento depois de
  `/v1/public/forms/` e `/v1/public/tasks/` por `***` e não usa `$request` nem
  `$http_referer`. Mascarar o `access_log` não basta: com `limit_req` ativo o
  `error_log` grava a linha do pedido (com o segredo) a cada `429`. Por isso o
  `location /v1/public/` tem `limit_req_log_level info` **e** `error_log
  …publico.error.log crit`. **Custo:** um erro de proxy dessas rotas (502,
  timeout) não aparece no log do nginx; a api registra os dela
  (`journalctl -u n1-crm-api`).
- **O arquivo da VPS é a fonte.** Depois da primeira emissão do certificado o
  `preparar-vps.sh` não reescreve o site. Ele instala `n1-crm-limites.conf` só
  se ainda não existir (se existir e diferir, avisa e não sobrescreve) e, se o
  `nginx -t` falhar, tira o que essa rodada pôs e não recarrega.

**Prova local, antes de ir à VPS** (precisa de Docker; sobe um `nginx:stable-alpine`
com os arquivos do repositório, roda as provas e remove tudo):

```bash
bash apps/api/deploy/provar-nginx.sh      # PORTA_DE_PROVA=18609 por padrão
```

Saem cinco linhas `ok`: 50 `POST` seguidos (39 `429`, o primeiro na 12ª
chamada), 50 `GET` sem nenhum `429`, nenhum log com o segredo, e o fluxo SSE do
tempo real atravessando o `location /` com o primeiro quadro em menos de 1 s. A
quarta prova mostra que o **caminho** funciona, não que o `X-Accel-Buffering: no`
é o que o faz funcionar: o mesmo fluxo sem o cabeçalho também passou no nginx 1.30
do contêiner (medido só como informação). A verificação de verdade é a repetição
na VM, no passo 15 de `16-PROVA-AO-VIVO.md`. A quinta prova é a do gzip de JSON (seção seguinte).

**Roteiro à mão na VPS de produção** (como root; cada passo que muda o nginx
só segue se o `nginx -t` passar — um `reload` com configuração inválida não
deve ser tentado):

1. Copie o arquivo novo: `install -m 644 n1-crm-limites.conf /etc/nginx/conf.d/n1-crm-limites.conf`.
2. No site que o certbot já reescreveu (`/etc/nginx/sites-available/n1-crm-api`):
   troque o `access_log` para `/var/log/nginx/n1-crm-api.access.log n1_mascarado;`
   e acrescente o `location /v1/public/` do modelo (`nginx-n1-crm-api.conf`)
   **antes** do `location /`, trocando `__SITE__` por `n1-crm-api` e `__PORTA__`
   por `3020`. Se o certbot abriu um bloco `443`, o `location` vai nele também.
3. `nginx -t` — se falhar, **pare** e cole a saída; não recarregue.
4. `systemctl reload nginx`.
5. Do notebook, o laço de 50 chamadas (use um segredo qualquer, ele não precisa existir):
   `for i in $(seq 1 50); do curl -s -o /dev/null -w '%{http_code}\n' -X POST https://crm-n1-api.85.155.186.214.nip.io/v1/public/forms/teste123/submissions; done | sort | uniq -c`
   — esperado: `429` em 30 ou mais, o primeiro na 11ª–20ª chamada. Repita com `GET` (sem `-X POST`): nenhum `429`.
6. `grep -c teste123 /var/log/nginx/n1-crm-api*.log` — esperado: `0` em todos —
   e `grep '/v1/public/forms/' /var/log/nginx/n1-crm-api.access.log | tail -3` mostra `***`.

**Pendência do dono (Pitfall 8).** O limite em memória por IP do `apps/api`
(`limite-de-taxa.ts`: 30/min no Formulário, 60/min na Tarefa pública) também
junta num balde só todos os visitantes de `/f/` e `/p/` que vêm da Vercel, e
cada visita chama a api duas vezes. A Fase 9 não mudou esse limite (D-19 o
mantém): para o tráfego da Vercel é ele que manda, não o nginx. Decisão para
uma sessão futura: subir o teto por IP do `GET` em memória, ou contar por
segredo em vez de por IP.

## gzip de JSON (Fase 18)

O modelo `nginx-n1-crm-api.conf` passa a comprimir `application/json` no
`location /`: `gzip on; gzip_proxied any; gzip_min_length 1024; gzip_types
application/json; gzip_vary on;`. O motivo é o tamanho: `GET /estado` e as
fatias de Lista são JSON de megabytes (a de Contas a pagar tem ~9,5 MB sem
compressão), e sem gzip "trocar de Lista em menos de 1 s" depende da rede de quem
usa. O `text/event-stream` (o fluxo `GET /eventos`) fica de fora **de propósito**:
`gzip_types` lista só o JSON, e comprimir o fluxo o seguraria no buffer até
encher um bloco. Como o arquivo da VPS é a fonte depois do certbot (ver acima),
**quem aplica é o dono, à mão, se quiser** — nenhum script o faz.

**Antes de mexer, confira se já comprime** (a pesquisa da fase só supôs que não).
`GET /estado/revisao` é pequeno demais (abaixo de `gzip_min_length`) para mostrar
algo; a conferência que vale é num JSON grande, lendo só os cabeçalhos:

```bash
curl -s -D - -o /dev/null -H 'Accept-Encoding: gzip' -H "authorization: Bearer <token>" https://crm-n1-api.85.155.186.214.nip.io/estado | grep -i -E '^(content-encoding|vary|content-length)'
```

Sem `Content-Encoding: gzip` na resposta, aplique:

1. No site que o certbot reescreveu (`/etc/nginx/sites-available/n1-crm-api`),
   copie o bloco `gzip …` do `location /` do modelo para o `location /` dele (o do
   bloco `443`, se o certbot abriu um). Nada mais muda.
2. `nginx -t` — se falhar, **pare** e cole a saída; não recarregue.
3. `systemctl reload nginx`.
4. Repita o `curl` acima: agora deve vir `Content-Encoding: gzip` e
   `Vary: Accept-Encoding`. Abra a tela do CRM e confira que o tempo real
   continua chegando (o fluxo SSE não pode ter `Content-Encoding`).

**Desfazer:** apague as cinco linhas `gzip…` do `location /`, `nginx -t`,
`systemctl reload nginx`. Nada de dado muda.

**Prova local** (Docker, a prova 5 de `provar-nginx.sh`): um JSON de ~200 KB servido
pelo mesmo upstream de prova sai com `Content-Encoding: gzip` (245 KB viram 6 KB),
sai cru sem `Accept-Encoding`, e o fluxo SSE da prova 4 segue com o primeiro quadro
em ~100 ms e sem `Content-Encoding`. Prova que o **bloco** funciona no nginx do
contêiner; não prova nada sobre o nginx da VPS, que é o que o `curl` acima confere.

**Risco aceito (T-18-19, classe BREACH):** comprimir resposta autenticada abre a
classe de ataque que adivinha um segredo refletido junto de entrada do atacante. O
token vai em `authorization`, não em cookie, e nenhuma resposta da api reflete
entrada de quem pede junto de segredo; por isso a decisão é do dono, sem
mitigação extra.

## Homologação (Fase 9)

Um segundo ambiente na **mesma VPS**, com a api ligada a um **segundo projeto
Supabase** (D-08), para testar antes da `main`. Os mesmos scripts montam os
dois, escolhidos por `AMBIENTE` (`producao`, o padrão, ou `homologacao`); nada
é compartilhado além da máquina (D-09, D-23):

| Peça | Produção | Homologação |
|---|---|---|
| Usuário de sistema | `n1crm` | `n1crm-hml` |
| Pasta | `/opt/n1-crm` | `/opt/n1-crm-hml` |
| Porta | `127.0.0.1:3020` | `127.0.0.1:3021` |
| Serviço systemd | `n1-crm-api` | `n1-crm-api-hml` |
| Site do nginx | `n1-crm-api` | `n1-crm-api-hml` |
| Domínio | `crm-n1-api.85.155.186.214.nip.io` | `crm-n1-api-hml.85.155.186.214.nip.io` |
| `sudoers` | `/etc/sudoers.d/n1-crm-api` | `/etc/sudoers.d/n1-crm-api-hml` (só reinicia e lê o próprio serviço) |
| Chave de deploy | a de produção | **outra**, só da homologação (entra no `authorized_keys` do `n1crm-hml`, com `restrict`) |
| Branch que publica | `main` | `homologacao` |

Quem comprometer a homologação (o ambiente da passada exploratória, de login
mais frouxo) não lê o `api.env` de produção: usuário, pasta (750/700), `sudoers`
e chave são outros, e o `api.env` de cada ambiente é de dono e modo próprios.

**Preparar a VPS** (como root, uma vez; é o roteiro de 09-17 e é do dono).
Antes de rodar de verdade, **confira** — `--conferir` não pede root e não muda
nada, só imprime o usuário, a pasta, a porta, o serviço e o site, e o serviço e
o site já renderizados:

```bash
AMBIENTE=homologacao bash apps/api/deploy/preparar-vps.sh crm-n1-api-hml.85.155.186.214.nip.io --conferir
# conferido:
scp -r apps/api/deploy root@VPS:/tmp/n1-crm-deploy
ssh root@VPS 'AMBIENTE=homologacao bash /tmp/n1-crm-deploy/preparar-vps.sh crm-n1-api-hml.85.155.186.214.nip.io /tmp/n1-crm-deploy/chave-hml.pub'
```

**Segredos do GitHub.** No ambiente `homologacao` (Settings → Environments),
com os mesmos nomes dos de produção e valores próprios: `VPS_HOST`, `VPS_USER`
(`n1crm-hml`), `VPS_SSH_KEY` (a chave de homologação), `VPS_KNOWN_HOSTS` e a
variável `API_URL_PUBLICA` (`https://crm-n1-api-hml.85.155.186.214.nip.io`).

**O `api.env` de homologação** (`/opt/n1-crm-hml/shared/api.env`, dono
`n1crm-hml`, modo 600): as mesmas chaves do de produção, com valores próprios.

- `DATABASE_URL` — o papel `n1_api.<ref-hml>` do projeto de homologação, e
  `DATABASE_URL_MIGRACAO` — o dono do banco, que migra. **As duas linhas mudam
  juntas** (Pitfall 9): com `n1_api` em `DATABASE_URL` e sem
  `DATABASE_URL_MIGRACAO`, o `migrar` rodaria como `n1_api` e falharia em DDL.
  O `instalar-release.sh` agora confere isso **antes de extrair** e para com
  "nada foi instalado". Para conferir à mão: `INSTALAR_SO_CONFERIR=1
  API_ENV=<arquivo> bash instalar-release.sh <sha> homologacao` (sai 0 se
  passa, 1 se falha).
- `COFRE_CHAVE` — **própria** da homologação, nunca a de produção.
- `WORKSPACE_ID` e os `SUPABASE_*` do projeto de homologação.
- `WEB_ORIGIN` — a URL de **Preview** da Vercel da branch `homologacao`. O CORS
  é por allowlist: sem essa URL aqui, a interface de Preview não consegue chamar
  a api.
- `DATABASE_CA_PATH=/opt/n1-crm-hml/shared/supabase-ca.crt` — a CA do Supabase.
- Não vão nele o que o serviço já define (`HOST`, `PORT`, `TRUST_PROXY`, `TZ` e
  os três workers, que ficam desligados).

**A Vercel.** As três `NEXT_PUBLIC_*` do ambiente **Preview** apontam para a
homologação (api e projeto Supabase de homologação); as de Production seguem
em produção.

**Nenhum dado de produção vai para a homologação (D-21).** CPF e dados
bancários do Financeiro são reais; a homologação é onde se faz a passada
exploratória. A restauração de backup é provada no Mac do dono (09-18), nunca
no projeto de homologação.

**Como publica.** Push na branch `homologacao` → `check` → job `homologacao` do
`deploy-api.yml` (`environment: homologacao`) → `AMBIENTE=homologacao
publicar.sh` → `instalar-release.sh <sha> homologacao`. A cada deploy, depois do
`migrar`, roda `npm run banco:conceder -w @n1/api` (barato e idempotente; cobre
o papel `n1_api` criado depois da `009`; aborta antes de trocar o `current`).
Cada ambiente tem o seu grupo de concorrência (`deploy-api-producao`,
`deploy-api-homologacao`, sem cancelar): um deploy de homologação pendente
nunca cancela um de produção pendente. À mão:

```bash
AMBIENTE=homologacao VPS_HOST=85.155.186.214 VPS_USER=n1crm-hml SSH_KEY=~/.ssh/n1_crm_deploy_hml \
  apps/api/deploy/publicar.sh [commit]
```

Voltar uma versão na homologação: o mesmo da produção, trocando a pasta e o
serviço (`ln -sfn /opt/n1-crm-hml/releases/<sha> /opt/n1-crm-hml/current &&
systemctl restart n1-crm-api-hml`).

## Backup diário (Fase 9)

Um backup cifrado do schema `plataforma` por dia, **só de produção** (D-10,
D-21): a homologação não tem dado real e não ganha timer. O Supabase guarda os
dele (diário; 7 dias no Pro, e o Free não tem) e este é o complemento, fora do
Supabase e com retenção própria.

| Peça | Onde |
|---|---|
| O que roda | `n1-crm-backup.sh`: `pg_dump -Fc --schema=plataforma --no-owner --no-acl` → `age -R` → `rclone rcat --s3-no-check-bucket`. Um pipe, **sem arquivo no disco** da VPS |
| Quando | `n1-crm-backup.timer`, todo dia 06:30 UTC (03:30 em Brasília), `Persistent=true`, até 15 min de atraso aleatório |
| Quem | `n1-crm-backup.service`, `oneshot` como `n1crm`, com o endurecimento do `n1-crm-api.service` |
| Script na VPS | `/opt/n1-crm/bin/n1-crm-backup.sh` — cópia do **root** (o `n1crm` não a altera; existe antes de a fase chegar à `main`) |
| Ambiente | `api.env` (`DATABASE_URL_MIGRACAO`, `DATABASE_CA_PATH`) e `/opt/n1-crm/shared/backup.env` (`BACKUP_DESTINO`, `BACKUP_RECIPIENT`, `RCLONE_CONFIG`; dono `n1crm`, 600) |
| Chave pública | `/opt/n1-crm/shared/backup.recipient` — o `age1…` do dono |
| Bucket | `rclone.conf` em `/opt/n1-crm/shared/` (o `ProtectHome` esconde o `~/.config`). Chave **só de escrita** (B2) e expiração de **14 dias** como regra do bucket |
| Instalar (root, uma vez) | `bash instalar-backup.sh` (antes, `--conferir`: não pede root nem muda nada) |
| Provar antes (Docker) | `bash apps/api/deploy/provar-backup.sh` |

**Dois arquivos por backup**, com o mesmo nome-base
`n1-crm-plataforma-<AAAAMMDDTHHMMSSZ>`: `.dump.age` e `.contagem`
(`registros_antes=N` e `registros_depois=M`, a contagem de
`plataforma.registros` imediatamente antes e depois do dump). O `.contagem` sai
por último: **dump sem `.contagem` é um backup incompleto** e não serve.

**Com quem fica o quê.** A chave **privada** `age` nasce e fica com o dono, no
Mac, fora do repositório e fora da VPS: a VPS só tem o recipient público
(T-09-70). A cópia da `COFRE_CHAVE` de produção também é do dono, fora da VPS e
fora do bucket: sem ela, o dump restaurado traz a coluna cifrada do Cofre e
nenhuma forma de lê-la.

**O `pg_dump` da VPS não pode ser mais velho que o servidor** (Pitfall 10): o
script lê `show server_version_num`, compara com `pg_dump --version` e para com
mensagem clara antes de enviar qualquer coisa. Se parar, instale o
`postgresql-client-<versão>` do PGDG e aponte `PG_DUMP` para ele.

**Restaurar — no Mac do dono, nunca na homologação (D-21).** Baixe do bucket os
dois arquivos do mesmo nome-base e rode:

```bash
bash apps/api/deploy/restaurar-backup.sh <arquivo.dump.age> <arquivo.contagem> <chave-privada-age>
# PG_IMAGEM=postgres:17 troca a versão (use a do servidor do Supabase ou maior)
```

Ele sobe um Postgres descartável em Docker (`postgres:16`, porta 55699), decifra
com a chave privada, restaura, conta `plataforma.registros` e compara com o
`.contagem`: igual ao número quando antes = depois, ou dentro do intervalo
quando houve escrita no meio. Só então diz `RESTAURAÇÃO OK — registros=N`; do
contrário, `RESTAURAÇÃO DIVERGE` e sai 1. O contêiner é apagado no fim. O script
não recebe URL: não há como apontá-lo para a homologação. Depois de restaurar de
verdade em outro banco, redefina a senha do papel `n1_api` (o backup do Supabase
não guarda senha de papel) e rode `conceder-n1-api.sql`.

**Última restauração provada: —** (09-18 preenche com a data, o nome do backup e
o `registros=N` que o Mac mostrou.)

**O que a prova local cobre e o que não.** `provar-backup.sh` troca `age` e
`rclone` por substitutos de teste e prova o resto: o pipe, a contagem
antes/depois, a recusa de `pg_dump` mais velho, a restauração e a recusa de uma
contagem adulterada. O `age` e o `rclone` **reais**, o bucket e a chave de só
escrita o dono prova em 09-18.

## Evolution API (Fase 9)

A Evolution API (o provedor de WhatsApp não oficial) roda numa **VPS própria**
(D-12), não na compartilhada. Os arquivos estão em `deploy/evolution/`:

| Arquivo | O que é |
|---|---|
| `docker-compose.yml` | `evolution-api` (tag de versão fixa, nunca `latest`), `postgres` e `redis` próprios — os três `restart: unless-stopped`, volume próprio cada. **Só a api publica porta, e em `127.0.0.1:8080`** |
| `evolution.env.example` | o modelo do `/opt/evolution/evolution.env`; nenhum valor secreto |
| `nginx-evolution.conf` | o site do nginx (`proxy_pass` para `127.0.0.1:8080`); o certbot acrescenta o 443 |
| `preparar-vps-evolution.sh` | o roteiro do root na VPS nova |

**O que fica de pé** com `preparar-vps-evolution.sh <domínio>`: firewall `ufw`
ligado com só SSH, 80 e 443 (o Docker fura o `ufw` com porta publicada em
`0.0.0.0`; por isso nada além do loopback publica); os três contêineres; o site
do nginx com HTTPS por `certbot`. O `evolution.env` nasce modo 600 com
`AUTHENTICATION_API_KEY` e `POSTGRES_PASSWORD` gerados por `openssl rand -hex 32`
— o script diz onde estão e **nunca os imprime**. Rodar de novo não os regera.
Pré-requisitos que o script exige e não instala: Docker com o plugin compose
(repositório oficial do Docker), nginx, certbot e ufw.

```bash
bash apps/api/deploy/evolution/preparar-vps-evolution.sh evolution.exemplo.com --conferir   # imprime o plano, não muda nada
scp -r apps/api/deploy/evolution root@VPS-DA-EVOLUTION:/tmp/evolution
ssh root@VPS-DA-EVOLUTION 'bash /tmp/evolution/preparar-vps-evolution.sh <domínio>'
```

**O dono confere no checkpoint de 09-19, antes do primeiro `up`** (A11): a tag
da imagem (a existência de `v2.3.7` foi conferida no registro, mas a versão a
usar é do dono) e os nomes das variáveis do `evolution.env`, que vêm de fontes
de terceiros.

**O que a Fase 16 puxou da Sessão 4:** ligar um Canal a uma instância que o dono
já conectou na Evolution (guardar a chave da INSTÂNCIA no cofre do CRM e apontar o
webhook dela para o `apps/api`) é o comando `npm run canal:ligar-evolution` (ver
"Mensageria (Fase 16)", abaixo). **A Sessão 4 trouxe:** o QR code e o botão
"Conectar" na ficha do Canal, `CONNECTION_UPDATE` e a conferência da conexão
(ver "Conectar pelo CRM (Sessão 4)", abaixo). Nada disso é feito pelos scripts desta pasta.

**Conectar pelo CRM (Sessão 4).** Para o botão "Conectar" funcionar em produção faltam três
coisas no `api.env` do servidor (o `n1crm` o edita; reinicie com `sudo systemctl restart n1-crm-api`):

| Variável | Para quê |
|---|---|
| `EVOLUTION_API_KEY` | a chave GLOBAL da Evolution (o `AUTHENTICATION_API_KEY` do `evolution.env` da instalação da Evolution, modo 600, que só o root lê). A api a usa para criar a instância de cada Canal e apagá-la ao arquivar. Ela apaga QUALQUER instância, inclusive a `numeropvmarcos` do Financeiro: o CRM só cria e apaga `n1-<espaço>-<canal>`, mas é uma chave de poder total, então ela só vive nesse arquivo (modo 600) |
| `EVOLUTION_CONFERENCIA_ATIVA=true` | liga a conferência de 5 min (opcional; sem ela, só o webhook atualiza a conexão) |
| `GRUPOS_CONFERENCIA_ATIVA=true` | Sessão 6: liga a conferência diária dos Grupos (opcional; de hora em hora relê na Evolution, um por vez, os Grupos não conferidos nas últimas 24 h; sem ela, só os avisos de grupo do webhook os atualizam) |
| `PERMITIR_CONEXAO_SIMULADA` | **não defina em produção.** Sem ela, "Simular conexão" não existe (a rota responde 404). Se algum Canal de demonstração precisar dela, defina `true` e reinicie |

**Antes do primeiro "Conectar", rode a fumaça** (com `EVOLUTION_API_KEY` já no `api.env`):

```bash
cd /opt/n1-crm/current && npm run evolution:fumaca -w @n1/api
```

Ela cria UMA instância descartável `n1-fumaca-<aleatório>` (sem número: nenhum WhatsApp é tocado), confere cada chamada que o
"Conectar" faz (criar, achar, estado, QR, sair da sessão) contra a Evolution REAL, apaga a instância e confere que sumiu. A
saída só diz passou ou falhou e fatos sem segredo; sai 0 se tudo respondeu como o CRM espera, 1 se algum passo falhou e 2 se
faltou configuração. É a única prova do formato real das respostas da Evolution 2.4.0 (os testes usam um servidor falso).
Rodada na VM em 2026-11-11, confirmou todos os passos; o último ("conferir que a instância sumiu") falhou na primeira vez
porque, depois de um `connect`, a Evolution 2.4.0 ainda lista a instância (`close`) por ~1 s depois do `DELETE`: por isso
o passo confere por até ~10 s antes de reprovar. Para rodá-la na VM carregue o `api.env` antes
(`set -a; . /opt/n1-crm/shared/api.env; set +a`): o comando lê `EVOLUTION_URL`, `EVOLUTION_API_KEY` e `API_URL_PUBLICA` do ambiente.

**Depois de publicar uma versão que muda os eventos do webhook (4.4.5: tique, apagada e editada; Sessão 6: os avisos de grupo
`GROUPS_UPSERT`, `GROUP_UPDATE` e `GROUP_PARTICIPANTS_UPDATE`)**, a instância que já estava conectada continua com a lista velha. Reaplique-a, sem novo QR code e sem trocar o segredo:

```bash
cd /opt/n1-crm/current && set -a && . /opt/n1-crm/shared/api.env && set +a \
  && PATH=/opt/n1-crm/node/bin:$PATH npm run canal:atualizar-webhook-evolution -w @n1/api -- --todos --seco   # só mostra
  # e, sem o --seco, aplica
```

Ele chama `POST /webhook/set/<instância>` com o token da instância que está no cofre; não escreve no banco, não usa a chave
global e nunca toca a `numeropvmarcos`. Uma instância ligada depois dessa versão já nasce com a lista nova.

`EVOLUTION_URL`, `API_URL_PUBLICA` e `COFRE_CHAVE` já são exigidos desde a Fase 16. Sem `EVOLUTION_API_KEY`
o botão responde 503 dizendo o que falta, e `npm run canal:ligar-evolution` continua ligando uma instância
que o dono criou à mão. A conferência e o webhook de uma instância assim funcionam igual.

## Mensageria (Fase 16)

O `apps/api` ganha, nesta fase, a entrada e a saída de mensagens, o tempo real e a
mídia (ver `src/mensageria/CONTEXT.md`). **Nada disso liga sozinho em produção:** a
unidade `n1-crm-api.service` fixa `MENSAGERIA_WORKER_ATIVO=false` e
`COLETA_DE_ORFAOS_ATIVA=false`, como os três workers de antes, e a `013` só entra
quando o dono publica.

**Publicar a `013` (só o dono, com backup antes).**

1. Backup manual do schema `plataforma` (`pg_dump -Fc --schema=plataforma --no-owner --no-acl`),
   restaurado num Postgres descartável para conferir as contagens, como foi feito antes do corte da Fase 15.
2. `npm run migrar -w @n1/api -- --seco` primeiro: lista cada migração como `aplicada` ou `pendente`
   sem escrever nada. Só a `013` deve aparecer `pendente`.
3. `publicar.sh` (o `instalar-release.sh` roda `migrar` e `banco:conceder`). A `013` cria
   `plataforma.webhooks_recebidos` e o índice do `mensagem.enviar.v1`; `banco:conceder` dá ao `n1_api`
   o que ele precisa sobre a tabela nova.

**Ligar os workers em produção (só o dono, como root, na VPS).** O drop-in não mexe no arquivo da
unidade, então um `publicar.sh` depois não o desfaz:

```bash
install -d /etc/systemd/system/n1-crm-api.service.d
printf '[Service]\nEnvironment=MENSAGERIA_WORKER_ATIVO=true\n' > /etc/systemd/system/n1-crm-api.service.d/mensageria.conf
systemctl daemon-reload && systemctl restart n1-crm-api
journalctl -u n1-crm-api -n 30   # esperado: "processador de entrada da mensageria ativo" e "worker de saída da mensageria ativo"
```

Uma flag liga o processador de entrada e o worker de saída. `MENSAGERIA_WORKER_ID` (opcional) dá o nome
do de entrada; o de saída é `<nome>-saida`. A coleta de órfãos (`COLETA_DE_ORFAOS_ATIVA=true`) é outra linha do
mesmo drop-in, e só faz sentido com o bucket configurado. Para desligar, troque para `false` (ou apague o
arquivo) e `systemctl restart n1-crm-api` (o restart sai limpo, em menos de 20 s: ver "O desligamento" em "Operar").
Duas instâncias do processo não duplicam trabalho (a fila usa
`for update skip locked`), mas o worker de um notebook ligado ao MESMO banco competiria com a VPS: desligue o do notebook.

**O tempo real e o orçamento de conexões.** O ouvinte `LISTEN` (`TEMPO_REAL_ATIVO`, ligado por padrão) é uma
conexão a mais por processo, fora do pool: o orçamento é **10 do pool + 1 do ouvinte**. O `GET /eventos` é um
fluxo SSE longo e depende de dois detalhes da borda:

- `X-Accel-Buffering: no`, que a própria rota manda: sem ele o nginx seguraria o fluxo em buffer e a aba não
  receberia nada até o fechamento. Nenhum `location` novo é preciso (a rota passa pelo `location /`).
- A batida de 25 s do servidor (`: batida`) fica abaixo do `proxy_read_timeout 120s` do nginx, então a conexão
  não cai por silêncio. O servidor fecha o fluxo em 45 min e a aba reconecta sozinha.

**Ainda não provado em produção (suposição A9):** que o pooler do Supabase em modo sessão (porta 5432) com o papel
`n1_api` entrega `LISTEN/NOTIFY`. Se não entregar, o ouvinte conecta mas nada chega: a tela continua correta pela
releitura de 5 s da revisão do Espaço. A prova é do dono: `npm run tempo-real:provar -w @n1/api`, com o
`DATABASE_URL` do papel `n1_api` (pré-voo do 16-15, passo 6 de `16-PROVA-AO-VIVO.md`), e depois o SSE ao vivo em `16-16`.

**O webhook por Canal.** `POST /webhooks/mensageria/:canalId` passa pelo `location /` e não tem máscara no log do
nginx: o `canalId` na URL não é segredo, e o segredo do Canal vai no cabeçalho `x-n1-webhook-segredo`, que o
`access_log` (`n1_mascarado`) não registra. O limite de 300 por minuto por IP é da própria API.

**Ligar um Canal à Evolution** (depois de a instância existir e estar conectada na Evolution, o que o dono faz
fora daqui): `EVOLUTION_URL`, `API_URL_PUBLICA` e `COFRE_CHAVE` do runtime, mais a chave GLOBAL da Evolution só na
linha de comando, rodando primeiro com `--seco`:

```bash
cd /opt/n1-crm/current && EVOLUTION_API_KEY=<chave global> \
  npm run canal:ligar-evolution -w @n1/api -- --canal <id> --instancia <nome> --seco
```

O comando escreve no banco do `DATABASE_URL` com a `COFRE_CHAVE` do ambiente: para o Canal de produção, rode-o com
as de produção. A chave global nunca entra no `api.env` nem no cofre.

## WhatsApp oficial (Sessão 7): a primeira conexão de verdade

O WhatsApp oficial (a Cloud API da Meta) **nunca falou com a Meta real**: tudo foi provado contra um servidor falso. Este roteiro é a
primeira vez, e a ordem importa: a fumaça vem antes de conectar qualquer Canal. As partes da Meta (empresa verificada, número
dedicado, app ao vivo, token do usuário do sistema) são o item 7.1 do plano e são do dono.

**No `api.env` do servidor** (o `n1crm` o edita; reinicie com `sudo systemctl restart n1-crm-api`):

| Variável | Para quê |
|---|---|
| `META_APP_SECRET` | **obrigatória**: a chave secreta do app (painel › Configurações › Básico). Liga o provedor `whatsapp-cloud` e confere a assinatura `X-Hub-Signature-256` do webhook. Sem ela, o Canal oficial não tem provedor e o webhook só escuta |
| `META_WEBHOOK_VERIFY_TOKEN` | o texto que se digita no painel da Meta ao cadastrar o webhook (a rota o confere no `GET`). Sem ela, a Meta não consegue cadastrar o endereço |
| `META_GRAPH_VERSAO` | opcional, `v26.0` por padrão (a versão do app da Meta): a versão fixada da Graph API |
| `WHATSAPP_MODELOS_SINCRONIZACAO_ATIVA` | opcional, `true` liga a sincronização dos modelos de mensagem de hora em hora (rede de segurança: o aviso da Meta, a conexão e o botão da ficha já sincronizam). Desligada por padrão |

O **token de cada número NÃO vai ao `api.env`**: entra pelo formulário de conectar na ficha do Canal e fica cifrado no cofre.
A chave secreta e o token nunca vão por mensagem, e-mail nem captura de tela.

**A ordem do roteiro:**

1. **Publicar** a versão com a Sessão 7 (`publicar.sh`; a `015` e a `016` entram no `migrar`).
2. **A fumaça**, sem Canal nenhum e sem mandar mensagem, lendo o token sem eco para ele não ficar no histórico do shell:
   ```bash
   read -s WHATSAPP_FUMACA_TOKEN && export WHATSAPP_FUMACA_TOKEN
   WHATSAPP_FUMACA_PHONE_NUMBER_ID=<id> WHATSAPP_FUMACA_WABA_ID=<id> WHATSAPP_FUMACA_NUMERO='+55...' \
     npm run whatsapp-oficial:fumaca -w @n1/api        # só leitura; 0 passou, 1 falhou, 2 faltou configuração
   unset WHATSAPP_FUMACA_TOKEN
   ```
   Ela confere o número e a lista de modelos (estados, categorias e os componentes que a Meta devolve), diz quantos modelos o CRM
   envia e **falha se o formato não for o que o CRM assume**. A saída leva só fatos (nunca o token, os IDs, o número inteiro nem o
   texto de um modelo). `--inscrever` liga o único passo que escreve na Meta (inscrever o app na conta). **Se a fumaça falhar, pare e
   cole a saída: o código foi escrito contra a documentação, e é aqui que um nome de campo errado aparece.**
3. **O webhook no painel da Meta** (WhatsApp › Configuração): endereço `https://<api>/webhooks/meta/whatsapp`, o
   `META_WEBHOOK_VERIFY_TOKEN`, e assinar os campos `messages` e `message_template_status_update`. O botão "Verificar" da Meta chama o
   `GET` da rota (devolve o `hub.challenge`).
4. **O Canal no CRM**: criar o Canal com o provedor WhatsApp oficial e o número (com DDI); na ficha, "Conectar" e colar o ID do
   número, o ID da conta e o token. A conexão recusa um token de outro número.
5. **Os modelos**: a ficha do Canal lista os modelos (a conexão já os sincronizou); "Sincronizar com a Meta" repete.
6. **O roteiro com um celular** (o do 5.3.1, agora pelo oficial): mandar "oi" de um número de teste e ver a Tarefa/Conversa nascer;
   responder dentro das 24 h (texto livre) e ver "entregue"/"lida" chegarem; mandar mídia nos dois sentidos; fora das 24 h só sai
   modelo (a Caixa mostra o seletor); abrir uma Conversa nova pelo oficial só com modelo.

**Para desligar:** "Desconectar" na ficha apaga o token do cofre e o número; tirar `META_APP_SECRET` e reiniciar desliga a
integração inteira (o Canal oficial fica sem provedor, e nada é dado como enviado). Os modelos sincronizados ficam.

**Provado com a Meta real (2026-11-13, número de teste, Graph v26.0):** a leitura do número (`display_phone_number`, `verified_name`) e
a lista de modelos (cinco modelos, três enviáveis; componentes BODY, HEADER texto e imagem, FOOTER, BUTTONS e um CAROUSEL).
**Ainda não provado com a Meta real:** o envio e os códigos de erro dele, o webhook (nenhum chegou ainda), o download de mídia com o
token, o aviso `message_template_status_update` e a paginação dos modelos (a conta de teste cabe numa página). Modelos com cabeçalho de mídia ou variável em botão aparecem na lista mas o CRM ainda não os envia.

## E-mail (Fase 17)

O `apps/api` ganha o quarto provedor real da mensageria: ele **lê** a caixa por IMAP e **envia** por SMTP (ver
`src/mensageria/provedores/email/CONTEXT.md`). **Nada disso lê uma caixa sozinho em produção:** a unidade
`n1-crm-api.service` fixa `EMAIL_LEITOR_ATIVO=false`, e a `017` só entra quando o dono publica. Conectar uma caixa e enviar
já funcionam sem a flag; sem ela, **nada entra por e-mail**.

**As variáveis** (só os NOMES aqui; os valores ficam no `api.env` do servidor, modo 600, e nunca vão por conversa, e-mail nem captura de tela):

| Variável | Para quê |
|---|---|
| `EMAIL_LEITOR_ATIVO` | `true` liga o leitor (uma sessão IMAP em IDLE por Canal conectado). Fixada em `false` na unidade; ligar é o drop-in `email.conf`. Só tem efeito junto com `MENSAGERIA_WORKER_ATIVO=true`: sem o processador de entrada a fila só enche, e o `index.ts` avisa o motivo no log |
| `EMAIL_OAUTH_REDIRECT_URI` | a URI de retorno do login: `https://<web>/crm/caixa-de-entrada/configuracoes/canais/email/retorno`. Tem de ser IGUAL, letra por letra, à cadastrada no Google e na Microsoft (a api só aceita a desta variável). Sem ela, nenhum botão de login aparece (a conexão por senha de app segue valendo) |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | o par do cliente OAuth do Google (aplicativo da Web). Sem o par completo, o botão "Entrar com o Google" não aparece |
| `MICROSOFT_OAUTH_CLIENT_ID`, `MICROSOFT_OAUTH_CLIENT_SECRET` | o par do registro de aplicativo da Microsoft. Sem o par completo, o botão "Entrar com a Microsoft" não aparece |

A senha de cada caixa NÃO vai ao `api.env`: entra pelo formulário da ficha do Canal e fica cifrada no cofre (`COFRE_CHAVE`
é exigida para conectar e para o provedor existir). O mesmo vale para o token de renovação do login.

**Nos painéis (só o dono).** Google Cloud Console: tela de consentimento externa com o escopo `https://mail.google.com/`,
os usuários de teste e a URI de retorno igual a `EMAIL_OAUTH_REDIRECT_URI`; **em modo de teste a conexão cai a cada 7
dias** até o Google verificar o app (escopo restrito), e a ficha mostra a queda com o motivo. Microsoft Entra: permissões
delegadas `IMAP.AccessAsUser.All`, `SMTP.Send` e `offline_access` do recurso Office 365 Exchange Online, e a URI de retorno
da Web igual a `EMAIL_OAUTH_REDIRECT_URI`.

**Publicar a `017` (só o dono, com backup antes).** A `017` cria `plataforma.email_contas`, `plataforma.cursores_de_canal` e a
coluna `plataforma.mensagens.corpo_html`; é aditiva e, depois de aplicada, imutável (voltar seria uma `018`).

1. Backup manual do schema `plataforma` (`pg_dump -Fc --schema=plataforma --no-owner --no-acl`), restaurado num Postgres
   descartável para conferir as contagens, como antes da `013`.
2. `npm run migrar -w @n1/api -- --seco`: lista cada migração como `aplicada` ou `pendente` sem escrever nada. Só a `017`
   deve aparecer `pendente`.
3. `publicar.sh` (o `instalar-release.sh` roda `migrar` e `banco:conceder`). **Só o `publicar.sh` do dono aplica a `017`
   em produção.**

**Ligar o leitor (só o dono, como root, na VPS), nesta ordem.** O drop-in não mexe no arquivo da unidade, então um
`publicar.sh` depois não o desfaz:

```bash
# 1. a mensageria precisa estar ligada ANTES (mensageria.conf, ver "Mensageria (Fase 16)")
# 2. o leitor de e-mail
install -d /etc/systemd/system/n1-crm-api.service.d
printf '[Service]\nEnvironment=EMAIL_LEITOR_ATIVO=true\n' > /etc/systemd/system/n1-crm-api.service.d/email.conf
systemctl daemon-reload && systemctl restart n1-crm-api
journalctl -u n1-crm-api -n 30   # esperado: "leitor de e-mail ativo"; sem MENSAGERIA_WORKER_ATIVO, um aviso diz o motivo
```

Para desligar, troque para `false` (ou apague o arquivo) e `systemctl restart n1-crm-api`.

**O orçamento de conexões.** Cada processo da api usa **10 do pool + 1 do ouvinte do tempo real + 1 do leitor de e-mail**
(a conexão dedicada que guarda a trava consultiva de cada Canal, fora do pool). Confira o limite do pooler do Supabase
antes de ligar. As sessões IMAP dos Canais são conexões de saída para o provedor da caixa, não do banco.

**O bucket e o HTML.** O corpo HTML de um e-mail recebido sobe ao bucket como objeto `text/html`. Antes de ligar o leitor,
como `n1crm`: `cd /opt/n1-crm/current && npm run storage:conferir -w @n1/api` diz se o bucket aceita o tipo. Se recusar, a
Mensagem entra só com o texto (o HTML não é guardado).

**A rede de saída.** A api só abre conexão de e-mail para as portas IMAP 993 e 143 e SMTP 465 e 587, e recusa qualquer
endereço interno, de nuvem ou de metadados (a lista está em `rede.ts`, `REDES_IPV4` e `REDES_IPV6`). Uma hospedagem de
e-mail cujo servidor resolva para um endereço dessas faixas é recusada.

**A confirmar na prova real (sem data):** a revogação do token da Microsoft ao desconectar (A9: a Microsoft não tem endpoint
de revogação, o token fica só apagado do nosso lado); se o SMTP do Microsoft 365 com senha ainda é aceito (A11: há uma
retirada anunciada do login básico, sem data confirmada aqui); a autoridade `common` do login da Microsoft para contas
pessoais e de trabalho (A12). O roteiro é o `17-PROVA-REAL.md` da fase.

## Conversas de grupo (Sessão 6)

A `018` leva a Conversa de um Grupo do modelo antigo (`plataforma.registros`, coleção `conversations`) para
`plataforma.conversas` e **apaga as linhas antigas de `registros`** depois de copiá-las para `plataforma.registros_crm_antigo`
(ver `src/persistencia/CONTEXT.md`). Depois de aplicada é imutável (voltar seria uma `019`, ou o backup).

1. Backup manual do schema `plataforma` (`pg_dump -Fc --schema=plataforma --no-owner --no-acl`), restaurado num Postgres
   descartável para conferir as contagens, como antes da `013` e da `017`.
2. `npm run migrar -w @n1/api -- --seco`: só as migrações ainda não aplicadas (a `018`, e a `017` se ainda não subiu) devem
   aparecer `pendente`.
3. `publicar.sh` (o `instalar-release.sh` roda `migrar` e `banco:conceder`). **Só o `publicar.sh` do dono aplica a `018` em
   produção.** A api e a web desta versão sobem juntas, api primeiro: a web velha procuraria a Conversa de grupo no estado, que
   já não a tem.
4. Depois: `npm run canal:atualizar-webhook-evolution -w @n1/api` para as instâncias já ligadas assinarem os avisos de grupo
   (ver "Evolution API"), e, se o dono quiser, o drop-in de `GRUPOS_CONFERENCIA_ATIVA=true`. Sem `MENSAGERIA_WORKER_ATIVO=true`
   nada de grupo entra nem sai.

## Por que assim

- **systemd, não pm2.** O pm2 da VPS é do root e de todos os projetos; aqui
  o processo roda como `n1crm`, com teto de memória (`MemoryMax`) para um
  vazamento não derrubar os vizinhos, e o `n1crm` só tem `sudo` para
  reiniciar e ler o próprio serviço.
- **Node privado.** `vitest`/`vite-node` pedem Node 22.12+; trocar o Node
  global quebraria os outros projetos.
- **`vite-node` em produção.** É como o processo roda desde a Fase 1 (sem
  etapa de build); o TypeScript é transpilado na subida.
- **Só `127.0.0.1`.** O firewall da VPS está desligado: uma porta em
  `0.0.0.0` estaria aberta para a internet sem passar pelo nginx.
- **`TRUST_PROXY=loopback`.** Sem ele, atrás do nginx todo `request.ip` é
  127.0.0.1 e o limite de taxa do Formulário público vira um balde só.
- **Todas as rotas passam pelo nginx.** O desenho da Fase 2 bloqueava
  `/estado` e `/operacoes` na borda, pensando numa interface servida pela
  mesma máquina; com a interface na Vercel, é o navegador que chama essas
  rotas. Quem barra é o JWT do Supabase, e o CORS por allowlist.
