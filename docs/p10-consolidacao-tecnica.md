# P10 — Consolidação técnica e estabilização

Data da auditoria: 17/10/2026  
Branch auditada: `codex/p7-1-notification-foundation`  
Commit-base: `359b8d9a503daeba9f8986db7a26e52b1fa4ffc5`  
Gate: **APROVADO COM RESSALVAS**

## Escopo e método

A auditoria foi feita no checkout local, sem deploy, push, alteração de variáveis remotas, conexão ao Neon ou chamadas reais a Groq, OpenAI, Pluggy/Open Finance, Resend ou Vercel. Os testes de backend usaram um banco SQLite descartável e as integrações externas permaneceram desabilitadas ou substituídas pelos doubles já existentes na suíte.

## A. Inventário técnico

- Estado Git inicial: checkout limpo, branch sincronizada com o upstream (`0` commits à frente e `0` atrás). O commit conhecido no pedido (`7c0aace`) já havia sido sucedido por `986776c` e `359b8d9`.
- Backend: Python 3.12, FastAPI, Pydantic, SQLAlchemy 2, Psycopg 3 e Alembic. A organização efetiva é `backend` (rotas, schemas, dependências e middleware), `services` (46 arquivos) e `repositories` (28 arquivos, contando `__init__.py`), com metadados SQLAlchemy centralizados em `database/models.py`.
- Frontend: React 18 + TypeScript 5 + Vite 5; o repositório não usa Next.js. Há 63 arquivos sob `frontend/src` e scripts para desenvolvimento, build e testes. Não existe script/configuração de lint.
- API: OpenAPI gerado com 77 caminhos e 103 operações. A superfície cobre autenticação, contas, transações, transferências, cartões/faturas, vendas/parcelas, parcelamentos, dashboard, insights, orçamentos, metas, notificações, Lumi, Open Finance e jobs internos.
- Banco: 34 tabelas de aplicação nos metadados, valores monetários definidos como `NUMERIC(14,2)`, chaves estrangeiras, constraints de unicidade e índices de consulta/deduplicação por usuário e domínio.
- Migrations: 22 revisões Alembic de aplicação em uma única cadeia, da base `13ecd0272470` até o único head `f5a6b7c8d9e0`.
- Testes: 75 arquivos no diretório `tests`, incluindo gates de integração PostgreSQL protegidos, autenticação/CSRF, IDOR/BOLA, transações, transferências, cartões, parcelamentos, orçamentos, metas, Lumi, notificações e Open Finance. O frontend possui 37 testes Node.
- Configuração: os nomes necessários estão documentados em `.env.example`; arquivos `.env` e `.env.local` estão ignorados. Nenhum valor secreto foi incluído nesta auditoria.
- Autenticação: sessão opaca persistida no servidor, token de sessão armazenado em cookie `HttpOnly`, cookie CSRF separado e validação por `X-CSRF-Token`; `Secure` depende do ambiente. Operações de escrita usam dependências autenticadas com CSRF.
- Flags: Lumi possui kill switch e rollout `off/internal/allowlist/all`; propostas e execução de ações são separadas. Jobs periódicos, alertas financeiros e manutenção de notificações são opt-in. Configuração ausente ou inválida da Lumi fecha em `off`.
- Integrações: Lumi suporta provedores OpenAI e Groq; Open Finance usa contrato Pluggy com persistência, reconciliação e inbox de webhooks; Resend fica atrás do serviço de e-mail; Vercel e Neon são configurações de execução, não dependências chamadas durante a auditoria.

Não foram confirmados endpoints duplicados, dependências circulares ou módulos paralelos concorrendo pelo mesmo domínio. Permanecem serviços legados de vendas/parcelas ao lado do domínio mais novo de parcelamentos; eles atendem contratos diferentes e, por isso, não foram fundidos sem uma migração funcional explícita.

## B. Problemas encontrados

| Problema | Severidade | Causa | Impacto | Correção/decisão | Evidência |
|---|---|---|---|---|---|
| Entradas monetárias aceitavam precisão superior a centavos e eram convertidas inicialmente para `float` | Alta, resolvida | Schemas Pydantic declaravam dinheiro como `float` | Arredondamentos binários e valores incompatíveis com `NUMERIC(14,2)` poderiam chegar aos cálculos e ao banco | Criados tipos `Decimal` comuns com `max_digits=14` e `decimal_places=2`; contratos de contas, transferências, transações, cartões, compras, vendas e parcelas foram migrados | Teste novo falhou antes da correção em 8 asserções e passou depois; suíte financeira focada 38/38 |
| Cálculos de limite, fatura, resumo e vendas usavam conversões intermediárias para `float` e tolerâncias mágicas de `0.005` | Alta, resolvida | Conversão precoce na camada de serviço | Comparações de pagamento/limite e somas poderiam divergir por representação binária | Cálculo canônico alterado para `Decimal` quantizado; conversão para `float` mantida apenas na borda de resposta para preservar o contrato atual | Testes de contas, cartões, API, parcelamentos, vendas e validação monetária: 38/38 |
| Arquivos transitórios `storage/*.db-journal` apareciam após interrupção de testes | Baixa, resolvida | Padrão ausente no `.gitignore` | Ruído e risco de inclusão acidental de artefato local | Adicionado padrão específico, sem apagar arquivos do usuário | `git check-ignore` identifica o padrão novo |
| O alvo operacional informado é Groq, mas o fallback do provider da Lumi no código ainda é OpenAI | Média, aberta | `DEFAULT_LUMI_PROVIDER = "openai"` | Uma implantação com rollout habilitado e provider omitido pode selecionar o provedor divergente do objetivo de custo | Não alterado sem decisão operacional; manter `LUMI_PUBLIC_ENABLED=false` e configurar explicitamente `LUMI_PROVIDER=groq` antes de qualquer liberação | Inspeção de `services/lumi_provider_factory.py` e do rollout fail-closed |
| Não existe lint configurado no frontend | Baixa, aberta | `package.json` não define script de lint | Uma classe de problemas de estilo/qualidade não possui gate automatizado | Registrar para P13 ou manutenção técnica, sem introduzir ferramenta/dependência nesta fase | Scripts disponíveis: `dev`, `build`, `preview` e testes |
| FastAPI TestClient emite aviso de depreciação da integração atual com `httpx` | Baixa, aberta | Compatibilidade transitória de dependências | Possível quebra em atualização futura, sem falha atual | Planejar atualização compatível e isolada; não instalar dependência nova sem necessidade | Aviso reproduzido na suíte backend |
| Validação real de PostgreSQL/Neon e integrações externas não foi executada | Média, ressalva de validação | Restrições de segurança/custo e ausência de PostgreSQL local descartável configurado | SQLite não prova integralmente diferenças de dialeto, concorrência e contratos externos | Manter gates PostgreSQL guardados e executá-los em branch descartável autorizada antes do beta; usar sandboxes/mocks nas fases próprias | Gates existem em `tests/integration`; nenhum serviço remoto foi acessado |

Não restou defeito crítico ou alto conhecido dentro do escopo local da P10.

## C. Alterações realizadas

- `backend/schemas/money.py`: contrato monetário reutilizável em `Decimal`, limitado a duas casas e à precisão do banco.
- `backend/schemas/accounts.py`, `cards.py`, `sales.py` e `transactions.py`: entradas financeiras migradas de `float` para o contrato monetário; schemas de resposta continuam numéricos e retrocompatíveis.
- `services/cartao_service.py`: limites, valores pagos, totais e disponibilidade passam por aritmética decimal exata.
- `services/conta_service.py`: saldo de entrada aceita `Decimal` e o bloqueio de desativação usa comparação monetária exata.
- `services/transacao_service.py`: resumo conserva `Decimal` até montar a resposta.
- `services/vendas_service.py`: total vendido, parcelado, pago e restante são calculados em `Decimal`.
- `tests/test_money_validation.py`: regressões para preservação decimal e rejeição de milésimos em sete contratos financeiros.
- `.gitignore`: inclusão de `storage/*.db-journal`.

Não foi necessária migration de dados: as colunas já eram `NUMERIC(14,2)` e a mudança endurece a entrada antes da persistência.

## D. Evidências de testes

Ambiente comum do backend: Python 3.12.14, `APP_ENV=test`, `DATABASE_URL=sqlite:///./storage/test_database.db`, banco recriado pelas fixtures, credenciais externas removidas e flags de Lumi/e-mail/Open Finance desligadas.

| Verificação | Comando | Quantidade | Aprovados | Reprovados | Resultado |
|---|---|---:|---:|---:|---|
| Regressão antes da correção | `python -m unittest tests.test_money_validation` | 2 testes / 8 falhas registradas (1 caso + 7 subtestes) | 0 | 8 | Falha esperada, confirmou o defeito |
| Regressão monetária depois da correção | `python -m unittest tests.test_money_validation -v` | 2 | 2 | 0 | Aprovado |
| Backend financeiro afetado | `python -m unittest tests.test_money_validation tests.test_accounts tests.test_phase3a tests.test_api_phase2 tests.test_installments -v` | 38 | 38 | 0 | Aprovado |
| Backend completo final | `python -m unittest discover -s tests -p 'test_*.py'` | 403 | 403 | 0 | Aprovado em 774,924 s |
| Frontend | `npm test` | 37 | 37 | 0 | Aprovado |
| Typecheck + build | `npm run build` (`tsc && vite build`) | 1 build, 1.949 módulos | 1 | 0 | Aprovado |
| Dependências Python | `python -m pip check` | ambiente instalado | sem conflitos | 0 | Aprovado |
| Dependências frontend | `npm ls --depth=0` | árvore direta | sem pacotes inválidos | 0 | Aprovado |
| Imports/sintaxe Python | `python -m compileall -q backend services tests` | arquivos dos três módulos | sem erros | 0 | Aprovado |
| Integridade do diff | `git diff --check` | diff local | sem erros | 0 | Aprovado; apenas aviso informativo LF/CRLF |
| Lint frontend | indisponível | — | — | — | Não executado: projeto não fornece script/configuração |

Falhas preexistentes finais: 0 na suíte válida. Falhas novas finais: 0.

Uma tentativa intermediária de executar dois grupos backend simultaneamente sobre o mesmo arquivo SQLite foi descartada: o Windows bloqueou a remoção do banco compartilhado. Ela não representa falha funcional e a execução válida foi refeita de forma serial e isolada.

## E. Migrations

- `alembic heads` retornou somente `f5a6b7c8d9e0`.
- `alembic history --verbose` confirmou uma cadeia linear, sem branches ou heads divergentes.
- O upgrade completo foi aplicado em `storage/p10_schema_audit.db`, banco descartável separado.
- Comparação do schema migrado com `database.models.metadata`: 34 tabelas esperadas e 34 encontradas (desconsiderando `alembic_version`), nenhuma tabela ausente/extra e nenhuma divergência de colunas.
- O banco descartável terminou em `f5a6b7c8d9e0` e foi removido após a inspeção.
- Tipos monetários são `NUMERIC(14,2)`. Há constraints e índices para ownership, relacionamentos, idempotência, períodos únicos, reconciliação e deduplicação.

Ressalva: nenhuma migration foi aplicada no Neon/Preview/produção. A compatibilidade PostgreSQL permanece coberta por código e gates guardados, não por uma execução remota nesta P10.

## F. Segurança

- Nenhum secret foi exibido, copiado ou enviado; apenas nomes de variáveis foram inventariados.
- Sessões server-side, cookie `HttpOnly`, CSRF, hashing de tokens, rate limiting e filtros de ownership foram preservados.
- A suíte existente inclui testes de IDOR/BOLA, autenticação segura, isolamento por usuário, idempotência e proteção dos gates PostgreSQL.
- Jobs internos exigem segredo próprio e os jobs/alertas/manutenção permanecem opt-in.
- Lumi permanece fail-closed quando a flag pública ou o modo são ausentes/inválidos; proposta e execução financeira têm controles separados.
- Não houve comando destrutivo, alteração de dados reais, deploy, push ou mudança de produção.

## G. Custo

Nenhuma despesa adicional foi provocada: a execução usou somente ferramentas locais, SQLite descartável, testes/mocks existentes e builds locais. Não houve chamada a API externa nem ativação de cron, Lumi pública, entrega de e-mail ou sincronização Open Finance.

O consumo/custo das contas já configuradas em Groq/OpenAI, Resend, Pluggy, Neon e Vercel não foi consultado e não é presumido como zero. Qualquer validação real futura deve ocorrer apenas com autorização e confirmação prévia de sandbox/cota gratuita.

## H. Pendências

### Antes ou no início da P11

- Executar os gates PostgreSQL em banco descartável autorizado, nunca em produção, cobrindo concorrência, isolamento, migrations e invariantes financeiras no dialeto real.
- Ampliar testes de propriedade/invariantes para transferências pareadas, alterações/exclusões retroativas, pagamentos de fatura repetidos, falhas intermediárias e reconciliação com parcelamentos.
- Decidir e documentar a política única de serialização monetária da API; hoje o cálculo é decimal e várias respostas continuam como JSON number para compatibilidade.

### P12

- Aprofundar revisão de autorização por endpoint, rotação/revogação de sessão, recuperação de conta, limites de abuso, política CORS e tratamento de logs/dados pessoais.
- Validar recuperação/backup com PostgreSQL descartável e simular falhas transacionais.

### Fases posteriores

- P13: configurar lint frontend e tratar o aviso de dependência do TestClient junto ao ciclo de atualização; revisar bundle principal de aproximadamente 404 kB (118 kB gzip).
- P14: alinhar explicitamente o provider padrão da Lumi com Groq e validar cotas/timeouts somente com autorização; não liberar publicamente nesta fase.
- P15: validar jobs/cron e manutenção em Preview antes de ativação.
- P16: validar contratos Pluggy, consentimento, assinatura de webhook e sincronização usando sandbox/mocks autorizados.
- P18/P19: manter beta e qualquer recurso pago condicionados aos gates próprios.

## I. Gate P10

**APROVADO COM RESSALVAS**

A P10 removeu os dois riscos altos confirmados de precisão monetária, não deixou defeito crítico ou alto conhecido, aprovou 403/403 testes backend e 37/37 testes frontend, além de build, imports, dependências, cadeia de migrations e comparação de schema locais. A classificação não é aprovação integral porque o dialeto PostgreSQL/Neon, a concorrência real e os contratos com provedores externos não foram exercitados; o frontend também ainda não possui lint e o provider fallback da Lumi precisa de decisão explícita antes de qualquer rollout.

A Nivra está tecnicamente preparada para iniciar a P11, desde que o primeiro gate da fase use PostgreSQL descartável autorizado e mantenha integrações pagas/públicas desabilitadas. Isso não autoriza deploy, mudança de produção, Lumi pública, cron ou consumo de API externa.

A P11 não foi iniciada. Seu começo depende da aprovação explícita deste gate pelo proprietário.
