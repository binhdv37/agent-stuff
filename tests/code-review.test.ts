import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { loadCatalog, selectAssets } from '../core/src/index.js';
import { getAdapter } from '../adapters/index.js';
import { openCodeEnvironment, startOpenCode, type OpenCodeAgent, type OpenCodeSkill } from '../tool/src/verification/opencode.js';
import { applyInstall, planInstall, planUninstall, targetContext } from '../tool/src/installation/index.js';

async function install(t: { after: (fn: () => Promise<void>) => void }, harness: 'opencode' | 'claude-code' = 'opencode', scope: 'project' | 'global' = 'project') {
  const directory = await realpath(await mkdtemp(path.join(tmpdir(), 'agent-stuff-code-review-')));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const catalog = await loadCatalog(path.resolve('core'));
  const selected = selectAssets(catalog, ['skill/bdv-code-review']);
  const adapter = getAdapter(harness);
  const context = await targetContext(scope, directory, directory, harness);
  await applyInstall(await planInstall(context, selected.flatMap(asset => adapter.render(asset, catalog)), '.'));
  return { directory, context, catalog, adapter };
}

// Intentional content revision: import the portable bundle with optional finding
// refutation and environment-managed helper permissions; historical migration hashes stay intact.
for (const harness of ['opencode', 'claude-code'] as const) for (const scope of ['project', 'global'] as const) {
  test(`code review installs its six rubrics and harness-managed helpers in ${harness} ${scope}`, async t => {
    const { context, catalog, adapter } = await install(t, harness, scope);
    const skill = catalog.get('skill/bdv-code-review')!;
    const reviewer = catalog.get('agent/bdv-reviewer')!;
    assert.equal(adapter.check(skill, catalog).status, harness === 'opencode' ? 'limited' : 'supported');
    assert.equal(adapter.check(reviewer, catalog).status, 'supported');
    assert.equal(skill.definition.kind === 'skill' && skill.definition.activation, 'explicit');
    assert.equal(skill.resources.size, 6);
    for (const [resource, bytes] of skill.resources) {
      assert.deepEqual(await readFile(path.join(context.target, 'skills/bdv-code-review', resource)), bytes);
    }
    const agent = await readFile(path.join(context.target, 'agents/bdv-reviewer.md'), 'utf8');
    const metadata = parse(agent.split('---')[1]!);
    assert.equal(harness === 'opencode' ? metadata.mode : metadata.name, harness === 'opencode' ? 'subagent' : 'bdv-reviewer');
    assert.equal(metadata.permission, undefined);
    assert.equal(metadata.permissions, undefined);
    const refuter = await readFile(path.join(context.target, 'agents/bdv-review-refuter.md'), 'utf8');
    assert.equal(parse(refuter.split('---')[1]!).permission, undefined);
    assert.equal(parse(refuter.split('---')[1]!).permissions, undefined);
    const files = selectAssets(catalog, [skill.key]).flatMap(asset => adapter.render(asset, catalog));
    assert.ok((await planInstall(context, files, '.')).changes.every(change => change.action === 'unchanged'));
    const updated = files.map(file => file.path.endsWith('agents/bdv-reviewer.md')
      ? { ...file, content: Buffer.from(file.content.toString() + '\nUpdated review instructions\n') } : file);
    const update = await planInstall(context, updated, '.');
    assert.equal(update.changes.filter(change => change.action === 'update').length, 1);
    await applyInstall(update);
    assert.match(await readFile(path.join(context.target, 'agents/bdv-reviewer.md'), 'utf8'), /Updated review instructions/);
    const { writeFile } = await import('node:fs/promises');
    const keep = path.join(context.target, 'keep.txt');
    await writeFile(keep, 'user content\n');
    await applyInstall(await planUninstall(context));
    for (const file of files) await assert.rejects(readFile(path.join(context.target, file.path)), { code: 'ENOENT' });
    assert.equal(await readFile(keep, 'utf8'), 'user content\n');
  });
}

for (const scope of ['project', 'global'] as const) test(`OpenCode V2 discovers code review and helper defaults in ${scope}`, async t => {
  const { directory, context } = await install(t, 'opencode', scope);
  let server;
  try { server = await startOpenCode('opencode', directory, openCodeEnvironment(directory, directory)); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as Error).message === 'opencode-v2-required') {
      t.skip('OpenCode V2 binary is unavailable'); return;
    }
    throw error;
  }
  try {
    const skills = await server.waitFor<OpenCodeSkill>('skill.list', items => items.some(item => item.id === 'bdv-code-review'));
    const skill = skills.find(item => item.id === 'bdv-code-review')!;
    assert.equal(skill.path, path.join(context.target, 'skills/bdv-code-review/SKILL.md'));
    assert.ok(skill.content.includes('## Step 2 — Fan out'));
    assert.equal(skill.autoinvoke, false);
    const agents = await server.waitFor<OpenCodeAgent>('agent.list', items => ['bdv-reviewer', 'bdv-review-refuter'].every(id =>
      items.some(item => item.id === id)));
    for (const id of ['bdv-reviewer', 'bdv-review-refuter']) {
      const agent = agents.find(item => item.id === id)!;
      assert.equal(agent.mode, 'subagent');
      assert.ok(agent.permissions.some(rule => rule.action === '*' && rule.effect === 'allow'));
      assert.ok(!agent.permissions.some(rule => rule.action === '*' && rule.effect === 'deny'));
    }
  } finally { await server.close(); }
});
