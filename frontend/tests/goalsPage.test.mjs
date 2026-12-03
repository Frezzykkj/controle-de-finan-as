import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
// The page is split into the page plus its goal components; check them together.
const page = [
  read("../src/pages/GoalsPage.tsx"),
  read("../src/components/goals/GoalCard.tsx"),
  read("../src/components/goals/GoalModals.tsx"),
].join("\n");
const styles = read("../src/styles.css");

test("tela cobre loading vazio erro e sucesso",()=>{assert.match(page,/aria-busy=\{loading\}/);assert.match(page,/Nenhuma meta criada/);assert.match(page,/<Feedback onDismiss=[\s\S]{0,80}?onRetry=\{loadFailed \? \(\) => void load\(\) : undefined\}>\{error\}/);assert.match(page,/tone="success"/);});
test("erros de formulário aparecem dentro do modal",()=>{assert.match(page,/<Modal error=\{error\}[\s\S]{0,80}?title=\{isNew \? "Nova meta"/);assert.match(page,/<Modal error=\{error\}[\s\S]{0,80}?title=\{`Movimentar/);assert.match(page,/setModalError\(errorMessage\(err, "Não foi possível salvar a meta\."\)\)/);});
test("formulário cria e edita metas",()=>{assert.match(page,/api\.createGoal/);assert.match(page,/api\.updateGoal/);assert.match(page,/Valor-alvo/);assert.match(page,/Data-limite opcional/);});
test("aportes e retiradas usam idempotência",()=>{assert.match(page,/contribution/);assert.match(page,/withdrawal/);assert.match(page,/idempotency_key: keyForAttempt\(movementAttemptRef/);assert.match(page,/movementAttemptRef\.current = null/);});
test("histórico e movimentos futuros permanecem visíveis",()=>{assert.match(page,/api\.getGoalMovements/);assert.match(page,/· futura/);assert.match(page,/Reserva lógica/);assert.match(page,/movements === null && !error \? \[1, 2, 3\]/);});
test("progresso mostra percentual real e limita apenas barra",()=>{assert.match(page,/progress_percentage/);assert.match(page,/clampProgress\(percentage\)/);assert.match(page,/role="progressbar"/);});
test("ações destrutivas confirmam e preservam histórico",()=>{assert.doesNotMatch(page,/window\.confirm/);assert.match(page,/await confirm\(\{/);assert.match(page,/Metas com histórico serão arquivadas/);assert.match(page,/if \(!ok\) return;/);});
test("layout responde nos breakpoints mobile e tablet",()=>{assert.match(styles,/\.goal-grid \{ display: grid; grid-template-columns: repeat\(3/);assert.match(styles,/@media \(max-width: 1100px\)[\s\S]*\.goal-grid \{ grid-template-columns: repeat\(2/);assert.match(styles,/@media \(max-width: 700px\)[\s\S]*\.goal-grid \{ grid-template-columns: minmax\(0, 1fr\)/);});
test("tokens de tema e textos longos são seguros",()=>{assert.match(styles,/background: var\(--neutral-soft\)/);assert.match(styles,/overflow-wrap: anywhere/);assert.match(styles,/color: var\(--text-secondary\)/);});
