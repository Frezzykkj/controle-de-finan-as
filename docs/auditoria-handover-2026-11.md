# Nivra — Relatório final de engenharia (20/11/2026)

Escopo: branch `codex/p7-1-notification-foundation` (base `359b8d9`) com P10,
P11 e duas passadas desta auditoria, ainda **não commitadas**. Nada foi
commitado, enviado, mesclado ou implantado; Production não foi alterada; custo
adicional R$ 0,00. O checkout de trabalho agora fica em
`D:\projetos\controle_de_financas` (ver §1).

## 1. Incidente: pendrive corrompido e reconstrução

O projeto ficava em `F:`, um pendrive USB de 8 GB em FAT32. Durante a última
rodada de testes o volume corrompeu (`HealthStatus: Warning`,
`OperationalStatus: Full Repair Needed`): arquivos de código, `.venv` e `.git`
passaram a conter entradas de diretório FAT e bytes nulos. Nada foi gravado no
pendrive depois disso.

A cópia em `C:` foi reconstruída assim:

1. clone limpo do GitHub em `359b8d9` (`git fsck` sem problemas) e ponteiro
   local `release/p6-5a` → `4a1d6ce` (já contido em `main`);
2. P10/P11: os 25 patches aplicados pelo Codex em 17/10 (o 23º falhou na época
   e foi ignorado) reaplicados em ordem; 15 de 16 arquivos conferidos byte a
   byte contra cópias anteriores às minhas edições (o 16º difere só pelas duas
   linhas que eu mesmo adicionei);
3. edições desta auditoria: 44 arquivos da última cópia limpa dos checkpoints
   do Claude Code (21h35, antes da falha) e as demais reaplicadas a partir dos
   scripts registrados nesta sessão, cada substituição verificada;
4. ambiente recriado: `.venv` com `requirements.txt` e `npm ci`.

Prova de completude: `git diff --stat` dá exatamente o mesmo resumo registrado
antes da falha (107 entradas, 80 arquivos, +1350/−276).

**Ação sua:** recriar `.env` em `C:` (não foi copiado por conter segredos) e
parar de usar o pendrive para o projeto. Se quiser recuperar algo dele, faça
uma imagem antes de qualquer "verificar e corrigir".

## 2. Resultados de testes

Rodada final em 03/12/2026, sobre o código com o refinamento do site
(checkout em `D:`):

| Execução | Resultado |
|---|---|
| Frontend (`npm test`) | 70 de 70; typecheck e build aprovados |
| Backend completo, SQLite, modo normal | 446 de 446 |
| Backend completo, SQLite, `NIVRA_TEST_POSTGRES_NUMERIC=1` | 446 de 446 |
| Migrations PostgreSQL 16 (upgrade, check, downgrade, re-upgrade) | aprovadas |
| Job PostgreSQL 16 (21 módulos) | 155 de 155 |
| 10 gates PostgreSQL 16 | 10 de 10 |
| `git diff --check` e varredura de segredos | limpos (só exemplos e URLs fictícias de teste) |

PostgreSQL local e descartável (pgserver, bancos `nivra_ci*`); nenhum banco
remoto foi usado.

## 2a. Refinamento do site (03/12/2026)

Detalhado no `CHANGELOG.md`. Em resumo: novo card **Gastos por categoria** no
Início; "Resultado do mês"/"Déficit do mês" com sinal; confirmações próprias no
lugar de `window.confirm`; erros dentro dos modais; "Tentar novamente" em toda
falha de carregamento; queda da API não desloga mais o usuário; "Transações"
como termo único; filtros por URL; Primeiros passos com progresso real; base
visual em tokens e ajustes de acessibilidade. Conferido no navegador em
desktop e 375 px, temas claro e escuro, com usuário com dados e usuário novo.

## 3. O que muda para o usuário (18 commits + trabalho local)

Production roda o estado de 02/10 (`e2d968a`), implantado fora de `main`
(`main` = `2aab7b4`, atrás de Production). Entram neste release: central de
notificações e preferências, orçamentos canônicos (os `limites` antigos são
copiados), metas, alertas (desligados por flag), correções financeiras
P10/P11, fuso horário por usuário, cookies `Secure` no Preview, limite de
conflitos no cadastro e documentação da API desligada em Production. São 10
migrations; só `c2d3e4f5a6b7` é destrutiva (apaga `limites` após copiar).

## 4. Correções desta auditoria

| Prioridade | Correção |
|---|---|
| P0 | "Hoje" financeiro no fuso do usuário (`services/civil_date.py`, `usuarios.fuso_horario`, migration `b7c8d9e0f1a2`); antes, das 21h à meia-noite itens de "amanhã" entravam no saldo (reproduzido ao vivo em PostgreSQL) |
| P1 | Frontend calcula "hoje" no mesmo fuso do perfil; escolha em Configurações → Perfil |
| P1 | Alerta de orçamento imediato ao gastar (com `FINANCIAL_ALERTS_ENABLED=true`) |
| P1 | Trava contra Preview usando o banco de Production (`PRODUCTION_DATABASE_FINGERPRINT`) |
| P1 | `scripts/release_preflight.py` somente leitura |
| P1 | Força bruta: 25 falhas por e-mail/15 min, independente do IP |
| P1 | Cadastro: 3 conflitos por IP/hora e aviso ao dono do e-mail |
| P1 | Cookies `Secure` em Preview |
| P1 | CI gratuito com PostgreSQL 16 e os 10 gates; gates atualizados |
| P2 | `/docs` desligado em Production; provider padrão da Lumi = Groq |
| P2 | Idempotência de metas; mensagens 422 em português |
| P2 | `tzdata` declarado; `constraints.txt` com versões validadas |
| P2 | Fallback do fuso quando o perfil não pode ser lido (a Lumi quebrava) |
| P3 | Saldo sem erro durante carregamento; "Novembro de 2026"; ações de metas; marca do menu |

## 5. Bugs remanescentes

| Prioridade | Item |
|---|---|
| P3 | Transações mostra "Gastos" sem compras de cartão; o Dashboard inclui |
| P3 | Jobs periódicos usam um fuso global, não o de cada usuário |
| P3 | Parcelamento não ligado a fatura; sem pagamento parcial de fatura |
| P3 | Aviso de depreciação do `TestClient`/httpx |

## 6. Segurança

Sem falha conhecida aberta. Risco aceito: o cadastro ainda responde 409 para
e-mail existente (eliminar exige verificar o e-mail antes da sessão). Atenção:
o `.env` antigo continha a URL do banco de Preview do Neon, e alguns gates a
usariam como alvo se rodados sem URL explícita; CI e runbook sempre usam URL
local explícita.

## 7. Riscos de deploy e sequência

Ver `docs/release-runbook.md`. Resumo: snapshot do Neon → preflight →
`alembic upgrade head` → promover o deploy na mesma janela. Voltar só o deploy
não basta (o código antigo lê `limites`). `main` está atrás de Production:
mesclar esta branch antes de qualquer deploy a partir de `main`. A Vercel
instala só `requirements.txt` (sem pins): decidir se Production deve usar as
versões de `constraints.txt`.

## 8. Precisa da sua aprovação

Commit, push, PR/merge, deploys, migrations remotas, snapshot/branch Neon,
variáveis na Vercel, Cron/flags e rollout da Lumi.

## 9. Rodar localmente (em `D:`)

```powershell
cd D:\projetos\controle_de_financas
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt -c constraints.txt
$env:APP_ENV="development"; $env:DATABASE_URL="<PostgreSQL de desenvolvimento>"
.venv\Scripts\alembic.exe upgrade head
.venv\Scripts\uvicorn.exe backend.main:app --reload
cd frontend; npm ci; npm run dev
```

Testes:

```powershell
.venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py"
cd frontend; npm test; npm run build
```
