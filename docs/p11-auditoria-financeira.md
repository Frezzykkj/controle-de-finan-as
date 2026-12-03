# NIVRA — P11: Auditoria Financeira e Integridade de Dados

Data da auditoria: 17/10/2026  
Responsável técnico: Codex  
Escopo: núcleo financeiro local, sem produção, Preview, deploy, push ou APIs externas

## A. Estado inicial

- Branch: `codex/p7-1-notification-foundation`.
- Commit base: `359b8d9a503daeba9f8986db7a26e52b1fa4ffc5`.
- A árvore já continha alterações não commitadas da P10. Elas foram preservadas e não foram revertidas: `.gitignore`, schemas monetários de contas/cartões/vendas/transações, `backend/schemas/money.py`, serviços de cartão/conta/transação/vendas, `tests/test_money_validation.py` e `docs/p10-consolidacao-tecnica.md`.
- Baseline reexecutada antes das alterações P11:
  - backend: 403 testes executados, 403 aprovados, 0 reprovados, 0 ignorados, em 795,810 s;
  - frontend: 37 executados, 37 aprovados, 0 reprovados, 0 ignorados;
  - TypeScript/Vite: build aprovado, 1.949 módulos transformados.
- Ambiente: Windows/PowerShell, Python no `.venv`, Node/NPM e SQLite descartável.
- `psql`, `pg_isready`, Docker e serviço PostgreSQL local não estavam disponíveis. Nenhum componente foi instalado e nenhuma conexão remota foi usada.
- Credenciais externas foram removidas do ambiente dos testes e Lumi/Open Finance foram desabilitados.

## B. Inventário financeiro

| Domínio | Fonte canônica | Dependências e efeito financeiro |
|---|---|---|
| Contas | `contas.saldo_inicial` e cálculo em `repositories/conta_repo.py` | Soma transações efetivas, entradas e saídas de transferências e pagamentos de fatura até a data atual. Conta Open Finance vinculada pode exibir o saldo sincronizado externo como fonte preferencial. |
| Transações | `transacoes` | Receitas e despesas manuais, parcelas canônicas e recebimentos de vendas. Datas futuras permanecem no histórico, fora de saldo/resumo atual. |
| Transferências | `transferencias` | Movimento neutro entre duas contas do mesmo usuário; não integra receita/despesa. A criação agora aceita chave idempotente por usuário. |
| Cartões | `cartoes`, `compras_cartao`, `faturas`, `pagamentos_fatura` | Compra consome limite e integra a despesa uma vez; pagamento reduz a conta e libera limite, mas não cria outra despesa. |
| Parcelamentos canônicos | `parcelamentos` e `transacoes` vinculadas | O total é distribuído em centavos exatos; cada parcela possui competência mensal e só afeta o presente quando sua data é atingida. |
| Vendas legadas | `vendas` e `parcelas` | Parcela paga representa receita; a transição para paga gera uma entrada. Criação já no estado pago agora gera a mesma entrada atomicamente. |
| Orçamentos | `budgets` + agregação canônica de despesas por categoria/período | Exclui transferências e evita dupla contagem de compra de cartão após pagamento da fatura. |
| Metas | `goals` e `goal_movements` | Ledger lógico independente das contas bancárias; apenas movimentos com data efetiva atingida compõem o saldo atual da meta. |
| Precisão | `Numeric(14,2)`, `Decimal` e `backend/schemas/money.py` | Entradas públicas rejeitam zero/negativo quando aplicável, excesso de escala e valores acima do contrato. Conversão para `float` ocorre somente na borda de resposta legada. |

## C. Invariantes verificadas

| Regra | Cenário | Resultado | Evidência |
|---|---|---|---|
| Transferência é neutra | A=R$ 1.000,00, B=R$ 500,00, transferência de R$ 300,00 | A=R$ 700,00, B=R$ 800,00, consolidado=R$ 1.500,00 | `test_future_transfer_only_affects_balances_on_its_date` e `test_accounts` |
| Movimento futuro não altera o presente | Transferência e transações/parcelas com data posterior | Permanecem persistidas, fora de saldo, resumo e ranking de uso até a data | P11, contas, orçamentos e parcelamentos |
| Precisão monetária | R$ 0,01; 0,10; 999,99; 1.000.000,00 | Aceitos como `Decimal` exato | `MoneyBoundaryContractTests` e testes P10 |
| Fração de centavo | R$ 1,005 | Rejeitada; nenhum arredondamento silencioso | schemas monetários e `normalize_money` |
| Limites inválidos | zero, negativo, texto e valor >= R$ 1 tri | Rejeitados | P10/P11 e orçamento |
| Idempotência de transferência | Mesmo usuário, chave e payload repetidos, inclusive em duas threads | Um único registro e mesmo ID; reutilização com payload diferente retorna conflito | `test_transfer_idempotency_reuses_result_and_rejects_payload_change` e `test_concurrent_transfer_replay_persists_one_row` |
| Limite de cartão sob concorrência | Duas compras simultâneas de R$ 600,00 em limite de R$ 1.000,00 | Uma criada, uma rejeitada; total persistido R$ 600,00 | `test_concurrent_card_purchases_cannot_exceed_limit` |
| Edição e redução de limite concorrentes | Duas compras de R$ 400,00 editadas para R$ 600,00; redução para R$ 500,00 concorrendo com nova compra de R$ 200,00 | Apenas a combinação válida é confirmada; em todos os ordenamentos o utilizado permanece menor ou igual ao limite | `test_concurrent_purchase_updates_cannot_exceed_limit` e `test_concurrent_limit_reduction_and_purchase_preserve_limit` |
| Compra e pagamento concorrentes | Compra adicional durante pagamento da mesma fatura | Operações serializadas; pagamento usa o total efetivamente persistido | `test_invoice_payment_and_purchase_are_serialized` |
| Exclusão e pagamento concorrentes | Exclusão da única compra durante pagamento da fatura | Exatamente uma operação vence: ou a compra é excluída sem débito, ou a fatura é paga e a compra permanece imutável | `test_invoice_payment_and_purchase_deletion_are_serialized` |
| Fatura sem dupla despesa | Compra seguida de pagamento integral | Compra conta uma vez; pagamento reduz conta sem inflar consumo | P11, `test_phase3a` e `test_budgets` |
| Pagamento futuro | Tentativa com data posterior ao dia atual | Rejeitada antes de alterar conta, fatura ou limite | `test_future_invoice_payment_is_rejected_before_any_balance_change` |
| Parcelas residuais | R$ 100,00 em 3 parcelas | Política preservada: 33,34 + 33,33 + 33,33 = 100,00 | `test_installments` |
| Orçamento | Limite R$ 1.000,00; gastos R$ 800,00 e depois +R$ 250,00 | 80% e depois R$ 1.050,00/105%, sem duplicação | `test_budget_reference_scenario_updates_without_duplication` |
| Meta | Alvo R$ 5.000,00; +1.000, +500, -200 | Saldo R$ 1.300,00 e progresso 26% | `test_goal_reference_scenario_reaches_exact_balance_and_progress` |
| Venda já paga | 2 parcelas pagas de R$ 50,00 | Duas entradas, total R$ 100,00, na mesma transação de banco | `test_installments_created_as_paid_generate_income_exactly_once` |
| Isolamento | Dois usuários e IDs conhecidos do outro | Leitura/alteração/exclusão cruzadas bloqueadas sem exposição de dados | `test_idor_bola`, APIs de orçamento/metas e suites de domínio |
| Frontend financeiro | BRL, negativo, duas casas e reenvio de transferência | Formatação `pt-BR`/BRL e chave reutilizada apenas para a mesma tentativa | `frontend/tests/financialIntegrity.test.mjs` |

## D. Defeitos encontrados

| Severidade inicial | Defeito e causa | Reprodução | Correção | Teste associado |
|---|---|---|---|---|
| Alta | Transferências futuras eram somadas imediatamente ao saldo porque faltava limite superior de data nos subselects. | Transferência com data de amanhã alterava A e B hoje. | Aplicado `data <= CURRENT_DATE` a transferências e pagamentos no saldo e ao ranking de uso. | P11/future transfer |
| Alta | Transferências não tinham contrato idempotente nem constraint de unicidade. | Reenvio do mesmo POST criava nova linha. | Chave por usuário, `ON CONFLICT`, comparação de payload, resposta 409 e migration local. | P11/idempotency e migration |
| Alta | Criação/edição/exclusão de compra, redução de limite e pagamento podiam validar estados diferentes sob concorrência. | Duas threads passavam por verificações anteriores à escrita e podiam exceder limite ou alterar uma fatura durante o pagamento. | Lock financeiro por usuário, locks de cartão/fatura, revalidação dentro da transação e recálculo do total após lock. | P11/card concurrency |
| Alta | Parcelas de venda criadas diretamente como pagas não criavam receita. | 2 x R$ 50,00 pagas produziam R$ 0,00 de entrada. | Inserção de parcela e transação de receita na mesma transação, com rollback conjunto. | P11/paid installments |
| Média | O adaptador de banco convertia todo `Decimal` lido em `float`. | `Decimal("1234567890.10")` voltava como `1234567890.1`. | Preservação de `Decimal` no núcleo; conversão somente nas respostas legadas. | P11/money boundary |
| Média | Pagamento de fatura futuro reduzia saldo e liberava limite imediatamente. | Pagamento com data de amanhã era aceito. | Pagamento futuro rejeitado; pagamentos atuais e retroativos preservados. | P11/future invoice payment |
| Média | Serviço de orçamento arredondava `10.005` para `10.01`. | Chamada direta de `normalize_money`. | Comparação com o centavo normalizado e rejeição quando há fração material. | `test_budgets` |

Antes das correções, a bateria P11 inicial executou 5 testes: 4 falharam e 1 terminou em erro, reproduzindo transferência futura, pagamento futuro, receita ausente, perda de `Decimal` e ausência do contrato idempotente. Após as correções, esses casos e os cenários ampliados passaram.

## E. Correções implementadas

- Contrato e API: `backend/schemas/accounts.py` e `backend/routers/accounts.py`.
- Precisão e locks permitidos: `database/connection.py`.
- Modelo e migration: `database/models.py` e `migrations/versions/a6b7c8d9e0f1_transfer_idempotency.py`.
- Saldos/datas: `repositories/conta_repo.py`.
- Transferências idempotentes: `repositories/transferencia_repo.py` e `services/transferencia_service.py`.
- Cartões/faturas concorrentes, incluindo criação, edição, exclusão, limite, status e pagamento: `repositories/cartao_repo.py` e `services/cartao_service.py`.
- Vendas pagas atômicas: `repositories/parcela_repo.py`.
- Orçamento sem arredondamento silencioso: `services/budget_service.py`.
- Retry idempotente na interface: `frontend/src/services/api.ts`, `AccountsPage.tsx` e `TransactionsPage.tsx`.
- Regressões: `tests/test_p11_financial_integrity.py`, `tests/test_transfer_idempotency_migration.py`, testes de migration/orçamento e `frontend/tests/financialIntegrity.test.mjs`.

As mudanças P10 continuaram identificáveis separadamente pelo estado inicial e por `docs/p10-consolidacao-tecnica.md`.

## F. Testes

| Execução | Aprovados | Reprovados | Ignorados | Observação |
|---|---:|---:|---:|---|
| Baseline backend | 403 | 0 | 0 | Antes de qualquer alteração P11 |
| Reprodução P11 pré-correção | 0 | 5 | 0 | 4 falhas + 1 erro esperados e documentados |
| P11 direcionado final | 13 | 0 | 0 | Inclui precisão, datas, idempotência e cinco cenários concorrentes |
| Financeiro relacionado final | 73 | 0 | 0 | Contas, cartões, orçamento, metas, parcelas, monetário, P11 e migration idempotente |
| Migrations direcionadas | 5 | 0 | 0 | Upgrade, check, unicidade, downgrade e reupgrade |
| Backend completo final | 417 | 0 | 0 | SQLite descartável; 890,111 s |
| Frontend final | 40 | 0 | 0 | Inclui 3 regressões P11 |
| TypeScript/Vite | 1 build | 0 | 0 | 1.949 módulos transformados |

Também passaram `compileall` e `git diff --check`. Permanece o aviso herdado de depreciação do `TestClient`/httpx. O frontend continua sem script de lint, conforme ressalva P10.

## G. Banco de dados

### SQLite local descartável

- 23 revisões Alembic em cadeia linear.
- Único head: `a6b7c8d9e0f1`.
- 34 tabelas de aplicação coerentes com `database.models`.
- `alembic check`: sem novas operações detectadas.
- Migration P11 exercitada com upgrade desde `f5a6b7c8d9e0`, unicidade efetiva, downgrade para `f5a6b7c8d9e0` e reupgrade.
- Rollbacks, constraints e concorrência local exercitados com dados fictícios.

### PostgreSQL local

- Não disponível (`psql`, `pg_isready`, Docker e serviço local ausentes).
- Não testado. Locks `FOR UPDATE`, concorrência MVCC, tipos/constraints e migration no dialeto PostgreSQL não recebem aprovação nesta P11.

### Preview, Neon e produção

- Não acessados.
- Nenhuma migration, leitura ou escrita remota executada.
- Nenhuma garantia de ambiente remoto foi inferida dos testes SQLite.

## H. Segurança financeira

- Duplicação: transferências possuem proteção opcional por chave no contrato e obrigatória nos fluxos atuais do frontend. A unicidade está no banco por usuário; payload divergente retorna conflito.
- Concorrência: criação/edição/exclusão de compras, redução de limite, status do cartão e pagamento de fatura são serializados por usuário e revalidados dentro da transação. A semântica PostgreSQL permanece pendente de teste real.
- Adulteração: valor, contas, categoria, cartão e propriedade são validados no serviço/API; constraints cobrem valor positivo e chaves idempotentes.
- Acesso cruzado: suites com dois usuários cobrem contas, transações, transferências, cartões, faturas, compras, vendas/parcelas, orçamentos, metas e movimentos.
- Precisão: o núcleo não transforma mais `Decimal` de banco em `float`; o contrato público rejeita frações de centavo.
- Atomicidade: transferência idempotente, compra concorrente, pagamento de fatura e criação de parcela paga possuem commit/rollback explícitos.
- POSTs comuns de transação continuam não idempotentes por desenho: duas requisições sem chave representam duas movimentações distintas. Não foi inventado contrato genérico.

## I. Custo

- Custo adicional: **R$ 0,00**.
- Novas contratações, créditos, planos ou dependências pagas: nenhuma.
- Consumo externo: nenhum; não houve chamada a OpenAI, Pluggy, Neon ou outra API.
- Instalações: nenhuma.
- Produção/Preview: nenhuma interação.

## J. Pendências

| Prioridade | Pendência | Consequência/ação recomendada |
|---|---|---|
| Alta antes de promover o código | Executar migration e testes concorrentes em PostgreSQL local/efêmero não produtivo quando houver ambiente gratuito. | SQLite não comprova `FOR UPDATE`, MVCC nem o comportamento do driver PostgreSQL. |
| Média | Parcelamento canônico de transações não está ligado a compras de cartão/faturas. | O cenário de R$ 1.200,00/6 é validado quanto à divisão genérica, mas não como seis faturas de cartão. Implementar somente em fase funcional autorizada. |
| Média | Pagamento parcial de fatura não é suportado; o contrato atual é pagamento integral único. | Não simular suporte inexistente. Exige regra de produto/migration futura. |
| Média | Edição estrutural/cancelamento de parcelas legadas de venda é limitada. | A integridade do fluxo existente foi corrigida, mas ampliar CRUD seria nova funcionalidade. |
| Média | Data atual combina `CURRENT_DATE` do banco com `date.today()` da aplicação, sem fuso por usuário. | Pode haver diferença na virada do dia entre servidor e usuário; definir política temporal antes de internacionalização. |
| Média | Ownership é garantido amplamente pela camada de serviço, mas várias tabelas não usam FKs compostas `(id, usuario_id)`. | Defesa em profundidade de banco pode ser avaliada em hardening futuro, após teste PostgreSQL. |
| Baixa | Frontend tem testes majoritariamente estruturais e não possui lint configurado. | Adicionar lint/E2E em fase própria, sem bloquear o núcleo local validado. |
| Baixa | Aviso de depreciação do `TestClient`/httpx. | Planejar atualização compatível de dependências. |

## K. Veredito

**APROVADO COM RESSALVAS**.

Justificativa:

- os defeitos materiais reproduzidos no escopo local foram corrigidos;
- os invariantes críticos de neutralidade, precisão, não duplicação, atomicidade, concorrência SQLite e isolamento multiusuário foram exercitados;
- migrations e schema locais estão coerentes;
- não há defeito crítico ou alto conhecido remanescente no comportamento local coberto;
- a ausência de PostgreSQL impede afirmar que locks e concorrência estão validados no dialeto oficial;
- parcelamento de cartão e pagamento parcial são capacidades não existentes, não defeitos introduzidos nesta fase.

Recomendação: a P12 não deve ser iniciada automaticamente. Tecnicamente, ela pode ser autorizada pelo proprietário após aceitar este relatório; antes de qualquer promoção de banco, recomenda-se executar um gate P11 específico em PostgreSQL isolado e gratuito. Nenhum push, deploy, commit ou avanço para P12 foi realizado.
