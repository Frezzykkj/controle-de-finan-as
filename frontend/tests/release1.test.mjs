import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf-8");

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : /\.(tsx?|js)$/.test(name) ? [path] : [];
  });
}

test("nenhum selo Alpha, piloto ou aviso interno chega à interface", () => {
  for (const file of sourceFiles(root.pathname.replace(/^\/([A-Z]:)/, "$1"))) {
    const content = readFileSync(file, "utf-8");
    assert.doesNotMatch(content, /\bAlpha\b|piloto|revisão jurídica|distribuídos pelo backend/, file);
  }
});

test("versão 1.0.0 vem do package.json", () => {
  assert.equal(JSON.parse(read("../package.json")).version, "1.0.0");
  assert.match(read("../vite.config.ts"), /__APP_VERSION__: JSON\.stringify\(version\)/);
  assert.match(read("../src/components/layout/PublicFooter.tsx"), /__APP_VERSION__/);
});

test("página inicial pública, cadastro direto e 404 para visitantes", () => {
  const router = read("../src/app/router.tsx");
  assert.match(router, /path: "\/", element: <PublicRoute><LandingPage \/><\/PublicRoute>/);
  assert.match(router, /path: "\/signup"/);
  assert.match(router, /path: "\/contact"/);
  assert.match(router, /<Loaded><PublicNotFoundPage \/><\/Loaded>/);
  assert.match(router, /errorElement: <RouteErrorPage \/>/);
  assert.match(read("../src/pages/LandingPage.tsx"), /Criar conta grátis/);
});

test("todas as páginas são carregadas sob demanda", () => {
  const router = read("../src/app/router.tsx");
  assert.doesNotMatch(router, /^import \{ \w+Page \} from "\.\.\/pages/m);
});

test("cadastro confirma a senha e exige aceitar os termos", () => {
  const auth = read("../src/views/AuthView.tsx");
  assert.match(auth, /Confirmar senha/);
  assert.match(auth, /registerConfirm !== registerPassword/);
  assert.match(auth, /checked=\{acceptedTerms\}/);
  assert.match(auth, /!acceptedTerms/);
});

test("Lumi só aparece no menu para quem tem acesso", () => {
  const navigation = read("../src/components/layout/navigation.ts");
  assert.match(navigation, /items\.filter\(\(item\) => item\.path !== "\/lumi"\)/);
  assert.match(read("../src/components/layout/Sidebar.tsx"), /visibleItems\(primaryNavigation, lumi\.status === "enabled"\)/);
  assert.match(read("../src/components/layout/MobileNavigation.tsx"), /visibleItems\(mobileMoreFinanceNavigation, lumi\.status === "enabled"\)/);
});

test("conexão bancária ao vivo só carrega onde está ligada", () => {
  const accounts = read("../src/pages/AccountsPage.tsx");
  assert.doesNotMatch(accounts, /^import \{ OpenFinanceConnectCard \}/m);
  assert.match(accounts, /lazy\(\(\) => import\("\.\.\/components\/finance\/OpenFinanceConnectCard"\)/);
  assert.match(accounts, /publicInfo\?\.conexao_bancaria \?/);
});

test("cada página define o título da aba", () => {
  const pages = ["DashboardPage", "TransactionsPage", "AccountsPage", "CardsPage", "BudgetsPage", "GoalsPage", "InstallmentsPage", "SettingsPage", "settings/SecurityPage", "settings/CategoriesPage", "LandingPage", "TermsPage", "PrivacyPage", "ContactPage"];
  for (const page of pages) assert.match(read(`../src/pages/${page}.tsx`), /usePageTitle\(/, page);
});

test("conta: excluir, baixar dados, editar nome e tema", () => {
  const security = read("../src/pages/settings/SecurityPage.tsx");
  assert.match(security, /api\.deleteAccount\(password, typed\.trim\(\)\)/);
  assert.match(security, /Digite EXCLUIR para confirmar/);
  const settings = read("../src/pages/SettingsPage.tsx");
  assert.match(settings, /api\.exportMyData\(\)/);
  assert.match(settings, /api\.updateProfile\(/);
  assert.match(settings, /setPreference\(option\.value\)/);
});

test("marca, ícones e compartilhamento", () => {
  const html = read("../index.html");
  for (const tag of [/rel="icon" href="\/favicon\.svg"/, /rel="apple-touch-icon"/, /rel="manifest"/, /property="og:image"/, /media="\(prefers-color-scheme: dark\)"/, /nivrafinancas\.vercel\.app/]) {
    assert.match(html, tag);
  }
  assert.equal(JSON.parse(read("../public/manifest.webmanifest")).short_name, "Nivra");
});
