import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const pagesDir = new URL("../src/pages/", import.meta.url);
const formatters = readFileSync(new URL("../src/utils/formatters.ts", import.meta.url), "utf8");

test("datas padrão dos formulários usam o fuso do usuário, não UTC", () => {
  for (const name of readdirSync(pagesDir).filter((file) => file.endsWith(".tsx"))) {
    const source = readFileSync(new URL(name, pagesDir), "utf8");
    assert.doesNotMatch(source, /toISOString\(\)\.slice\(0,\s*10\)/, `${name} usa a data UTC`);
  }
});

test("todayISO acerta o dia em todos os fusos do Brasil, inclusive à noite", () => {
  const moduleUrl = new URL("../src/utils/formatters.ts", import.meta.url).href;
  const script = [
    "process.env.TZ = process.argv[1];",
    `const { todayISO } = await import(${JSON.stringify(moduleUrl)});`,
    "console.log(todayISO(new Date(process.argv[2])));",
  ].join("\n");
  const cases = [
    // [fuso, instante UTC, dia local esperado]
    ["America/Noronha", "2026-11-21T01:30:00Z", "2026-11-20"],
    ["America/Sao_Paulo", "2026-11-21T02:30:00Z", "2026-11-20"],
    ["America/Sao_Paulo", "2026-11-21T03:05:00Z", "2026-11-21"],
    ["America/Manaus", "2026-11-21T03:30:00Z", "2026-11-20"],
    ["America/Rio_Branco", "2026-11-21T04:30:00Z", "2026-11-20"],
    ["America/Sao_Paulo", "2026-12-31T23:30:00Z", "2026-12-31"],
  ];
  for (const [tz, instant, expected] of cases) {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", script, tz, instant], {
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), expected, `${tz} em ${instant}`);
  }
});

test("o dia segue o fuso do perfil (o mesmo do backend), não o do navegador", () => {
  const moduleUrl = new URL("../src/utils/formatters.ts", import.meta.url).href;
  const script = [
    "process.env.TZ = 'Asia/Tokyo';",
    `const f = await import(${JSON.stringify(moduleUrl)});`,
    "const instant = new Date('2026-11-21T01:00:00Z');",
    "const browserOnly = f.todayISO(instant);",
    "f.setUserTimeZone('America/Manaus');",
    "const profile = f.todayISO(instant);",
    "f.setUserTimeZone('Invalid/Zone');",
    "const invalid = f.todayISO(instant);",
    "console.log([browserOnly, profile, invalid].join(' '));",
  ].join("\n");
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  // Tokyo browser: Nov 21; Manaus profile: Nov 20; unknown zone falls back to the browser.
  assert.equal(result.stdout.trim(), "2026-11-21 2026-11-20 2026-11-21");
});

test("perfil aplica o fuso antes de renderizar e cadastro envia o fuso do navegador", () => {
  const providers = readFileSync(new URL("../src/app/providers.tsx", import.meta.url), "utf8");
  const auth = readFileSync(new URL("../src/views/AuthView.tsx", import.meta.url), "utf8");
  const settings = readFileSync(new URL("../src/pages/SettingsPage.tsx", import.meta.url), "utf8");
  assert.match(providers, /setUserTimeZone\(next\?\.fuso_horario\);\s*setUserState\(next\)/);
  assert.match(auth, /fuso_horario: browserTimeZone\(\)/);
  assert.match(settings, /<TimezoneSetting \/>/);
  assert.doesNotMatch(settings, /serão adicionadas posteriormente/);
});

test("todayISO monta a data com getters locais", () => {
  assert.match(formatters, /export function todayISO/);
  assert.match(formatters, /getFullYear\(\)[\s\S]*getMonth\(\)[\s\S]*getDate\(\)/);
});
