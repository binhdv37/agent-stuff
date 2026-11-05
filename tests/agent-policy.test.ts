import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm, readFile, cp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parse } from 'yaml';
import { loadCatalog, selectAssets } from '../core/src/index.js';
import { opencode } from '../adapters/opencode/index.js';
import { applyInstall, planInstall, targetContext } from '../tool/src/installation/index.js';

async function temporary(t: { after: (fn: () => Promise<void>) => void }): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), 'agent-stuff-agents-')));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp('core', path.join(dir, 'core'), { recursive: true });
  await cp('tests/fixtures/policy', path.join(dir, 'core'), { recursive: true });
  return dir;
}

test('delegation permissions do not select companions and scoped primary agents render', async t => {
  const dir = await temporary(t);
  const catalog = await loadCatalog(path.join(dir, 'core'));
  assert.deepEqual(selectAssets(catalog, ['agent/test-coordinator']).map(a => a.key),
    ['agent/test-coordinator']);
  for (const id of ['test-coordinator', 'solution-architect']) {
    const asset = catalog.get(`agent/${id}`)!;
    assert.equal(opencode.check(asset, catalog).status, 'supported');
    assert.equal(opencode.render(asset, catalog).length, 1);
  }
  const planner = parse(opencode.render(catalog.get('agent/test-coordinator')!, catalog)[0]!.content.toString().split('---')[1]!);
  assert.equal(planner.mode, 'primary');
  assert.deepEqual(planner.permission.edit, {
    '*': 'deny', 'plans/*': 'allow',
  });
  assert.deepEqual(planner.permission.task, { '*': 'deny', 'test-reader': 'allow' });
  assert.equal(planner.permission.bash, 'deny');
  assert.equal(planner.permission.external_directory, 'deny');
  const architect = parse(opencode.render(catalog.get('agent/solution-architect')!, catalog)[0]!.content.toString().split('---')[1]!);
  assert.equal(architect.permission.bash, 'deny');
  assert.equal(architect.permission.edit, 'deny');
  const reviewer = parse(opencode.render(catalog.get('agent/test-reader')!, catalog)[0]!.content.toString().split('---')[1]!);
  assert.equal(reviewer.mode, 'subagent');
  assert.equal(reviewer.permission.edit, 'deny');
  assert.equal(reviewer.permission.bash, 'deny');
  assert.equal(reviewer.permission.task, 'deny');
});

test('agent dependency validation refuses a delegate that can edit or use shell', async t => {
  const dir = await temporary(t);
  const definition = path.join(dir, 'core/agents/test-reader/definition.yaml');
  const original = await readFile(definition, 'utf8');
  await writeFile(definition, original.replace('workspace_write: deny', 'workspace_write: allow'));
  await assert.rejects(loadCatalog(path.join(dir, 'core')), /delegate agent\/test-reader must be read-only/);
  await writeFile(definition, original.replace('shell: deny', 'shell: ask'));
  await assert.rejects(loadCatalog(path.join(dir, 'core')), /delegate agent\/test-reader must be read-only/);
});

test('runtime OpenCode discovers generated agents with restricted permissions', async t => {
  try { execFileSync('opencode', ['--version'], { stdio: 'ignore' }); }
  catch { t.skip('OpenCode binary is unavailable'); return; }
  const dir = await temporary(t);
  const catalog = await loadCatalog(path.join(dir, 'core'));
  const selected = selectAssets(catalog, ['agent/test-coordinator', 'agent/test-reader', 'agent/solution-architect']);
  const outputs = selected.flatMap(a => opencode.render(a, catalog));
  const context = await targetContext('project', dir, dir);
  await applyInstall(await planInstall(context, outputs, '.'));
  const env = { ...process.env, HOME: dir, PWD: dir,
    XDG_CONFIG_HOME: path.join(dir, 'config'), XDG_DATA_HOME: path.join(dir, 'data'),
    XDG_CACHE_HOME: path.join(dir, 'cache'), XDG_STATE_HOME: path.join(dir, 'state'),
    OPENCODE_DISABLE_EXTERNAL_SKILLS: 'true' };
  function debug(id: string): { name: string; mode: string; permission: { permission: string; action: string; pattern: string }[]; tools: Record<string, boolean> } {
    return JSON.parse(execFileSync('opencode', ['--pure', 'debug', 'agent', id], {
      cwd: dir, env, encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'],
    }));
  }
  const architect = debug('solution-architect');
  assert.equal(architect.mode, 'primary');
  assert.equal(architect.tools.bash, false);
  assert.equal(architect.tools.edit, false);
  assert.equal(architect.tools.write, false);
  assert.equal(architect.tools.read, true);
  const planner = debug('test-coordinator');
  assert.equal(planner.mode, 'primary');
  assert.equal(planner.tools.bash, false);
  assert.ok(planner.permission.some(p => p.permission === 'edit' && p.pattern === 'plans/*' && p.action === 'allow'));
  assert.ok(planner.permission.some(p => p.permission === 'task' && p.pattern === 'test-reader' && p.action === 'allow'));
  assert.ok(planner.permission.some(p => p.permission === 'task' && p.pattern === '*' && p.action === 'deny'));
  const reviewer = debug('test-reader');
  assert.equal(reviewer.mode, 'subagent');
  assert.equal(reviewer.tools.edit, false);
  assert.equal(reviewer.tools.bash, false);
});

test('omitted policy is preserved while empty and partial policies retain deny defaults', async t => {
  const dir = await temporary(t);
  const file = path.join(dir, 'core/agents/bdv-reviewer/definition.yaml');
  const definition = parse(await readFile(file, 'utf8'));
  const { stringify } = await import('yaml');
  for (const policy of [undefined, {}, { workspace_read: 'allow' }]) {
    await writeFile(file, stringify({ ...definition, policy }));
    const catalog = await loadCatalog(path.join(dir, 'core'));
    const asset = catalog.get('agent/bdv-reviewer')!;
    assert.equal(asset.definition.kind, 'agent');
    if (asset.definition.kind !== 'agent') throw new Error('Expected agent');
    if (policy === undefined) assert.equal(asset.definition.policy, undefined);
    else {
      assert.equal(asset.definition.policy!.workspace_read, 'workspace_read' in policy ? 'allow' : 'deny');
      for (const field of ['workspace_write', 'shell', 'questions', 'delegation'] as const) {
        assert.equal(asset.definition.policy![field], 'deny');
      }
    }
    const { getAdapter } = await import('../adapters/index.js');
    for (const harness of ['opencode', 'claude-code'] as const) {
      const adapter = getAdapter(harness);
      if (harness === 'claude-code' && policy && !('workspace_read' in policy)) {
        assert.equal(adapter.check(asset, catalog).status, 'unsupported');
        assert.throws(() => adapter.render(asset, catalog), /Cannot render/);
        continue;
      }
      const metadata = parse(adapter.render(asset, catalog)[0]!.content.toString().split('---')[1]!);
      if (policy === undefined) {
        for (const field of ['permission', 'tools', 'disallowedTools', 'permissionMode']) {
          assert.equal(Object.hasOwn(metadata, field), false);
        }
      } else if (harness === 'opencode') {
        assert.equal(metadata.permission['*'], 'deny');
        assert.equal(metadata.permission.bash, 'deny');
        assert.equal(metadata.permission.read, 'workspace_read' in policy ? 'allow' : 'deny');
      } else assert.deepEqual(metadata.tools, ['Read', 'Glob', 'Grep']);
    }
    assert.equal(getAdapter('codex').check(asset, catalog).status, 'unsupported');
  }
});

test('restricted delegation rejects a helper whose policy is omitted', async t => {
  const dir = await temporary(t);
  const file = path.join(dir, 'core/agents/test-reader/definition.yaml');
  const { policy: _policy, ...definition } = parse(await readFile(file, 'utf8'));
  const { stringify } = await import('yaml');
  await writeFile(file, stringify(definition));
  await assert.rejects(loadCatalog(path.join(dir, 'core')), /delegate agent\/test-reader must be read-only/);
});
