# Runbook de release controlado (Preview → Production)

Objetivo: publicar a branch `codex/p7-1-notification-foundation` com as 10
migrations pendentes sem perda de dados e com caminho de volta testado. Nada
aqui roda sozinho: cada etapa remota exige aprovação do responsável.

## O que muda no banco

| Revisão | Efeito | Destrutiva? |
|---|---|---|
| `e8f9a0b1c2d3` … `b1c2d3e4f5a6` | notificações, preferências, resumos periódicos | não (tabelas novas) |
| `c2d3e4f5a6b7` | copia `limites` para `budgets` e **apaga `limites`** | sim |
| `d3e4f5a6b7c8` … `f5a6b7c8d9e0` | metas, alertas, endurecimento de notificações | não |
| `a6b7c8d9e0f1` | chave de idempotência em transferências | não (coluna nova) |
| `b7c8d9e0f1a2` | `usuarios.fuso_horario`, padrão `America/Sao_Paulo` | não (coluna nova) |

`c2d3e4f5a6b7` preserva `id`, mês e valor de cada limite válido (verificado em
PostgreSQL 16 pelo gate `budget_postgres_gate`: `800.25` preservado, downgrade
recria `limites` com as mesmas linhas, re-upgrade íntegro). Uma única linha
inválida (mês malformado, categoria de outro usuário, valor fora de centavos)
aborta a migration inteira; o PostgreSQL desfaz tudo, mas o release para.

## Antes de qualquer migration

1. CI verde no push, incluindo o job PostgreSQL e os 10 gates.
2. No ambiente-alvo, confirmar o fingerprint público (`/api/health` →
   `database_target_fingerprint`). Preview e Production precisam ser diferentes.
3. No Preview, definir `PRODUCTION_DATABASE_FINGERPRINT=<fingerprint de Production>`.
   Com isso o app e o Alembic recusam conectar no banco de Production.
4. Criar o ponto de restauração: uma branch Neon a partir do estado atual
   (gratuito). Anotar o nome da branch e o horário.
5. Rodar o preflight somente leitura com a URL direta do alvo:

   ```powershell
   $env:APP_ENV = "production"            # ou "preview"
   $env:DATABASE_URL_UNPOOLED = "<URL direta do alvo>"
   .venv\Scripts\python.exe -m scripts.release_preflight --expect-fingerprint <fingerprint do alvo>
   ```

   Código 0 = pode migrar. Código 1 = linhas de `limites` inválidas (o relatório
   lista só os IDs): corrigir esses registros antes, com aprovação. Código 2 =
   configuração errada ou fingerprint diferente; nada foi lido.

## Migração e publicação

1. `alembic upgrade head` e depois `alembic check` (deve dizer "No new upgrade
   operations detected").
2. Promover o deploy do mesmo commit, na mesma janela: o código novo exige o
   schema novo.
3. Smoke: cadastro, login, `/api/auth/me` com `fuso_horario`, conta,
   transação, transferência, orçamento do mês, meta, notificações, Lumi interna.

## Voltar atrás

| Situação | Ação |
|---|---|
| Migration falhou | Nada mudou (transação desfeita). Ler o preflight, corrigir, repetir. |
| Bug no código, schema bom | Reverter o deploy para o anterior **não funciona** sozinho: o código antigo lê `limites`, que não existe mais. Corrigir para frente, ou usar a linha abaixo. |
| Precisa voltar código e schema | `alembic downgrade b1c2d3e4f5a6` recria `limites` a partir de `budgets` (testado em PostgreSQL), depois reverter o deploy. Dados das tabelas novas (metas, notificações) são perdidos nesse caminho. |
| Dados corrompidos | Restaurar a partir da branch Neon criada no passo 4 e reverter o deploy. Perde tudo escrito depois do ponto de restauração. |

## Política de data (fuso horário)

Todo "hoje" financeiro (saldo, futuras, parcelas atingidas, fatura vencida,
pagamento futuro, mês do orçamento, metas) usa `services.civil_date.user_today`,
isto é, a data no fuso do usuário (`usuarios.fuso_horario`). Nunca
`date.today()` nem `CURRENT_DATE`, que seguem o relógio UTC do servidor e do
banco. O frontend calcula "hoje" no mesmo fuso do perfil, então uma
movimentação marcada como "Futura" na tela nunca entra no saldo do backend.
Usuários existentes recebem `America/Sao_Paulo`; novos recebem o fuso detectado
pelo navegador; a escolha fica em Configurações → Perfil. Jobs periódicos
continuam usando `PERIODIC_SUMMARY_TIMEZONE` para o período do lote.
