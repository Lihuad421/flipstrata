import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = fileURLToPath(new URL('.', import.meta.url));
const go = (...args) => spawnSync(process.execPath, ['cli.js', ...args], { cwd: dir, encoding: 'utf8' });
function temp(t) {
  const d = mkdtempSync(join(tmpdir(), 'flipstrata-'));
  t.after(() => rmSync(d, { force: true, recursive: true, maxRetries: 4 }));
  return (k) => join(d, k);
}
test('CLI creates a real registration, exports a sample, replays and refuses to overwrite', (t) => {
  const path = temp(t),
    config = path('design.json'),
    draft = path('plan.json'),
    csv = path('observed.csv'),
    report = path('study.json');
  assert.equal(go('design', '--out', config).status, 0);
  assert.equal(go('register', '--design', config, '--out', draft).status, 0);
  assert.equal(go('register', '--design', config, '--out', draft).status, 1);
  assert.ok(go('schedule', '--plan', draft).stdout.startsWith('market,pair'));
  assert.equal(go('example', '--case', 'pressure', '--plan', draft, '--out', csv).status, 0);
  assert.equal(go('analyze', '--plan', draft, '--data', csv, '--out', report).status, 0);
  const doc = JSON.parse(readFileSync(report, 'utf8'));
  assert.equal(doc.origin, 'pressure');
  assert.match(go('memo', '--plan', draft, '--data', csv).stdout, /合成演练/);
  assert.equal(go('verify', '--input', report).status, 0);
  doc.result.proof.p = 0.75;
  writeFileSync(report, JSON.stringify(doc));
  assert.equal(go('verify', '--input', report).status, 1);
});
test('CLI rejects an unmatched plan, malformed commands and blocked samples', () => {
  assert.equal(go('analyze').status, 1);
  assert.equal(go('report', '--case', 'fault').status, 2);
  assert.equal(JSON.parse(go('report', '--case', 'spill').stdout).issues[0].type, 'spill');
  assert.equal(go('example', '--case', 'alien').status, 1);
  assert.equal(go('report', '--data', 'raw.csv').status, 1);
});
test('reference workload spans all 2^32 switch patterns', () => {
  const result = JSON.parse(go('benchmark').stdout);
  assert.deepEqual([result.pairs, result.space, result.extreme], [32, 4294967296, 36523114]);
  assert.deepEqual([result.interval.lo, result.interval.hi], [38, 228]);
});
