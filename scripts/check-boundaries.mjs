import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eslintBin = path.join(root, 'node_modules/eslint/bin/eslint.js');
const tscBin = path.join(root, 'node_modules/typescript/bin/tsc');
const requireHook = path.join(root, 'scripts/eslint-ts6-compat.cjs');

const fixtures = [
  ['phaser-import.ts', 'no-restricted-imports'],
  ['content-import.ts', 'no-restricted-imports'],
  ['game-import.ts', 'no-restricted-imports'],
  ['ui-import.ts', 'no-restricted-imports'],
  ['platform-import.ts', 'no-restricted-imports'],
  ['window-global.ts', 'no-restricted-globals'],
  ['document-global.ts', 'no-restricted-globals'],
  ['local-storage-global.ts', 'no-restricted-globals'],
  ['indexed-db-global.ts', 'no-restricted-globals'],
  ['navigator-global.ts', 'no-restricted-globals'],
  ['crypto-global.ts', 'no-restricted-globals'],
  ['date-global.ts', 'no-restricted-globals'],
  ['math-random.ts', 'no-restricted-properties'],
  ['dynamic-restricted-import.ts', 'no-restricted-syntax'],
  ['relative-parent-import.ts', 'no-restricted-syntax'],
  ['dom-global-probe.ts', 'no-restricted-globals'],
];

function run(command, args, options = {}) {
  return spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    ...options,
  });
}

let failed = false;

function fail(message) {
  failed = true;
  console.error(`FAIL: ${message}`);
}

const coreTypecheck = run(process.execPath, [tscBin, '-p', 'tsconfig.core.json', '--noEmit']);
if (coreTypecheck.status !== 0) {
  fail('clean src/core does not typecheck without DOM');
  if (coreTypecheck.stdout) console.error(coreTypecheck.stdout.trim());
  if (coreTypecheck.stderr) console.error(coreTypecheck.stderr.trim());
}

const coreLint = run(process.execPath, [
  '--require',
  requireHook,
  eslintBin,
  'src/core',
  '--max-warnings=0',
]);
if (coreLint.status !== 0) {
  fail('clean src/core does not pass boundary lint');
  if (coreLint.stdout) console.error(coreLint.stdout.trim());
  if (coreLint.stderr) console.error(coreLint.stderr.trim());
}

const domTypecheckProbe = run(process.execPath, [
  tscBin,
  '-p',
  path.join('tests/fixtures/boundary-violations/tsconfig.dom-probe.json'),
  '--noEmit',
]);
const domProbeOutput = `${domTypecheckProbe.stdout ?? ''}\n${domTypecheckProbe.stderr ?? ''}`;
if (domTypecheckProbe.status === 0) {
  fail('DOM-free core typecheck probe unexpectedly accepted window/document');
} else if (!domProbeOutput.includes('window') || !domProbeOutput.includes('document')) {
  fail('DOM-free core typecheck probe failed, but did not report window/document errors');
}

const siblingLint = run(process.execPath, [
  '--require',
  requireHook,
  eslintBin,
  'tests/fixtures/boundary-clean',
  '--max-warnings=0',
]);
if (siblingLint.status !== 0) {
  fail('clean sibling ./ import fixture does not pass boundary lint');
  if (siblingLint.stdout) console.error(siblingLint.stdout.trim());
  if (siblingLint.stderr) console.error(siblingLint.stderr.trim());
}

for (const [fixture, expectedRule] of fixtures) {
  const fixturePath = path.join('tests/fixtures/boundary-violations', fixture);
  const lint = run(process.execPath, [
    '--require',
    requireHook,
    eslintBin,
    '--format',
    'json',
    fixturePath,
  ]);

  if (lint.status === 0) {
    fail(`${fixture} unexpectedly passed boundary lint (expected ${expectedRule})`);
    continue;
  }

  let results;
  try {
    results = JSON.parse(lint.stdout || '[]');
  } catch {
    fail(`${fixture} did not produce parseable ESLint output`);
    continue;
  }

  const matched = results.some((result) =>
    result.messages.some((message) => message.ruleId === expectedRule),
  );
  if (!matched) {
    fail(`${fixture} failed lint, but not with expected rule ${expectedRule}`);
  }
}

if (failed) {
  process.exit(1);
}

console.log(
  `Boundary check passed: clean src/core and sibling import pass; DOM-free typecheck rejects DOM globals; ${fixtures.length}/${fixtures.length} violation fixtures rejected.`,
);
