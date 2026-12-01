// Les tests de bout en bout (Playwright, projets dev et prod) tournent en CI : un e2e en échec fait échouer
// le check et il n'est plus possible de ne s'en apercevoir que des semaines plus tard.
// Aucun appel au vrai projet Firebase : émulateurs (projet demo-) et doubles du réseau, comme en local.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, readPackageJson } from '../helpers/run.mjs';
import { parseSteps, parseTriggers } from '../helpers/workflow.mjs';

const WORKFLOW = '.github/workflows/e2e.yml';

const texteWorkflow = () => {
  const f = join(ROOT, WORKFLOW);
  if (!existsSync(f)) throw new Error(`${WORKFLOW} est absent`);
  return readFileSync(f, 'utf8');
};

function commandeE2e() {
  const md = readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8');
  const section = md.split(/^## /m).find((s) => s.startsWith('Commands')) ?? '';
  const m = section.match(/^- Tests de bout en bout[^:\n]*:\s*`([^`]+)`/m);
  assert.ok(m, 'CLAUDE.md « ## Commands » ne documente pas la commande des tests de bout en bout');
  return m[1];
}

test('given CLAUDE.md, when on lit « Commands », then la commande des e2e est npm run test:e2e', () => {
  assert.equal(commandeE2e(), 'npm run test:e2e');
  assert.ok(readPackageJson().scripts?.['test:e2e'], 'le script npm "test:e2e" n\'existe pas');
});

test('given une pull request ou un push sur main, when le CI tourne, then le workflow e2e se déclenche', () => {
  const t = parseTriggers(texteWorkflow());
  assert.ok(t.pull_request, 'le workflow ne se déclenche pas sur pull_request');
  assert.ok(t.push, 'le workflow ne se déclenche pas sur push (main)');
});

test('given le workflow e2e, when on le lit, then Java, les dépendances et le navigateur sont installés avant les tests', () => {
  const steps = parseSteps(texteWorkflow());
  const iTest = steps.findIndex((s) => s.run?.trim().startsWith(commandeE2e()));
  assert.notEqual(iTest, -1, `aucune étape ne lance « ${commandeE2e()} »`);
  const iJava = steps.findIndex((s) => s.uses?.startsWith('actions/setup-java'));
  assert.ok(iJava !== -1 && iJava < iTest, 'actions/setup-java doit précéder les tests (l\'émulateur Firebase demande Java)');
  const iInstall = steps.findIndex((s) => s.run?.trim() === 'npm ci');
  assert.ok(iInstall !== -1 && iInstall < iTest, 'npm ci doit précéder les tests');
  const iNavigateur = steps.findIndex((s) => /playwright install\b.*\bchromium\b/.test(s.run ?? ''));
  assert.ok(iNavigateur !== -1 && iNavigateur < iTest, 'le navigateur Playwright (chromium) doit être installé avant les tests');
});

test('given l\'étape des e2e, when on la lit, then elle est lancée sans condition et un échec fait échouer le job', () => {
  const steps = parseSteps(texteWorkflow());
  const s = steps.find((x) => x.run?.trim().startsWith(commandeE2e()));
  assert.ok(s, `aucune étape ne lance « ${commandeE2e()} »`);
  assert.equal(s['continue-on-error'], undefined, 'continue-on-error ferait passer un échec');
  assert.equal(s.if, undefined, 'l\'étape ne doit pas être conditionnelle');
  assert.doesNotMatch(s.run, /\|\||;\s*true/, 'l\'étape masque un échec');
  assert.doesNotMatch(s.run, /--retries/, 'des reprises masqueraient les tests instables');
});

test('given le workflow e2e, when on le lit, then le job a un délai maximal et le rapport est gardé quand un e2e échoue', () => {
  const texte = texteWorkflow();
  assert.match(texte, /timeout-minutes:\s*\d+/, 'le job n\'a pas de timeout-minutes');
  const steps = parseSteps(texte);
  const rapport = steps.find((s) => s.uses?.startsWith('actions/upload-artifact'));
  assert.ok(rapport, 'aucun envoi du rapport (actions/upload-artifact) en cas d\'échec');
  assert.match(String(rapport.if ?? ''), /failure\(\)|always\(\)/, 'le rapport doit être envoyé quand les tests échouent');
});

test('given la configuration Playwright et les émulateurs, when on les lit, then aucun vrai projet Firebase n\'est visé', () => {
  const config = readFileSync(join(ROOT, 'playwright.config.ts'), 'utf8');
  assert.match(config, /--project\s+demo-[\w-]+/, 'les émulateurs ne tournent pas sur un projet demo-');
  assert.doesNotMatch(config, /--token|GOOGLE_APPLICATION_CREDENTIALS/);
  assert.doesNotMatch(texteWorkflow(), /secrets\./, 'le workflow e2e ne doit utiliser aucun secret');
});
