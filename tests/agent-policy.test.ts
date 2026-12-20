import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm, readFile, cp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { loadCatalog, selectAssets } from '../core/src/index.js';
import { opencode } from '../adapters/opencode/index.js';
import { openCodeEnvironment, startOpenCode, type OpenCodeAgent } from '../tool/src/verification/opencode.js';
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
  assert.equal(planner.permission, undefined);
  assert.deepEqual(planner.permissions, [
    { action: '*', resource: '*', effect: 'deny' },
    ...['read', 'glob', 'grep'].map(action => ({ action, resource: '*', effect: 'allow' })),
    { action: 'edit', resource: '*', effect: 'deny' },
    { action: 'edit', resource: 'plans/*', effect: 'allow' },
    { action: 'shell', resource: '*', effect: 'deny' },
    { action: 'question', resource: '*', effect: 'allow' },
    { action: 'subagent', resource: '*', effect: 'deny' },
    { action: 'subagent', resource: 'test-reader', effect: 'allow' },
    { action: 'external_directory', resource: '*', effect: 'deny' },
  ]);
  for (const id of ['solution-architect', 'test-reader']) {
    const metadata = parse(opencode.render(catalog.get(`agent/${id}`)!, catalog)[0]!.content.toString().split('---')[1]!);
    assert.equal(metadata.mode, id === 'solution-architect' ? 'primary' : 'subagent');
    for (const action of ['shell', 'edit', 'subagent', 'external_directory']) {
      assert.ok(metadata.permissions.some((rule: { action: string; effect: string }) => rule.action === action && rule.effect === 'deny'));
    }
  }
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

for (const scope of ['project', 'global'] as const) test(`OpenCode V2 discovers restricted agents in ${scope}`, async t => {
  const dir = await temporary(t);
  const catalog = await loadCatalog(path.join(dir, 'core'));
  const selected = selectAssets(catalog, ['agent/test-coordinator', 'agent/test-reader', 'agent/solution-architect']);
  const context = await targetContext(scope, dir, dir);
  await applyInstall(await planInstall(context, selected.flatMap(a => opencode.render(a, catalog)), '.'));
  let server;
  try { server = await startOpenCode('opencode', dir, openCodeEnvironment(dir, dir)); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as Error).message === 'opencode-v2-required') {
      t.skip('OpenCode V2 binary is unavailable'); return;
    }
    throw error;
  }
  try {
    const agents = await server.waitFor<OpenCodeAgent>('agent.list', items => selected.every(asset =>
      items.some(agent => agent.id === asset.definition.id)));
    for (const asset of selected) {
      const agent = agents.find(agent => agent.id === asset.definition.id)!;
      const metadata = parse(opencode.render(asset, catalog)[0]!.content.toString().split('---')[1]!);
      assert.equal(agent.mode, metadata.mode);
      // V2 prepends environment defaults; the declared rules must retain their order.
      const first = agent.permissions.findIndex(rule => rule.action === '*' && rule.effect === 'deny');
      assert.ok(first >= 0);
      assert.deepEqual(agent.permissions.slice(first, first + metadata.permissions.length), metadata.permissions);
    }
  } finally { await server.close(); }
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
        for (const field of ['permission', 'permissions', 'tools', 'disallowedTools', 'permissionMode']) {
          assert.equal(Object.hasOwn(metadata, field), false);
        }
      } else if (harness === 'opencode') {
        assert.deepEqual(metadata.permissions[0], { action: '*', resource: '*', effect: 'deny' });
        assert.ok(metadata.permissions.some((rule: { action: string; effect: string }) => rule.action === 'shell' && rule.effect === 'deny'));
        assert.ok(metadata.permissions.some((rule: { action: string; effect: string }) => rule.action === 'read' && rule.effect === ('workspace_read' in policy ? 'allow' : 'deny')));
      } else assert.deepEqual(metadata.tools, ['Read', 'Glob', 'Grep']);
    }
    const codex = getAdapter('codex').check(asset, catalog);
    assert.equal(codex.status, policy === undefined ? 'supported' : 'unsupported');
    if (policy !== undefined) assert.deepEqual(codex.issues.map(issue => issue.field), ['policy']);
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
