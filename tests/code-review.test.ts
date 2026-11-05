import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parse } from 'yaml';
import { loadCatalog, selectAssets } from '../core/src/index.js';
import { getAdapter } from '../adapters/index.js';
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
    const refuter = await readFile(path.join(context.target, 'agents/bdv-review-refuter.md'), 'utf8');
    assert.equal(parse(refuter.split('---')[1]!).permission, undefined);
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

test('OpenCode discovers code review and uses environment tool defaults for its reviewer', async t => {
  try { execFileSync('opencode', ['--version'], { stdio: 'ignore' }); }
  catch { t.skip('OpenCode binary is unavailable'); return; }
  const { directory, context } = await install(t);
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: directory, PWD: directory,
    XDG_CONFIG_HOME: path.join(directory, 'config'), XDG_DATA_HOME: path.join(directory, 'data'),
    XDG_CACHE_HOME: path.join(directory, 'cache'), XDG_STATE_HOME: path.join(directory, 'state'),
    OPENCODE_DISABLE_EXTERNAL_SKILLS: 'true', OPENCODE_DISABLE_CLAUDE_CODE: '1' };
  for (const key of Object.keys(env)) {
    if (key.startsWith('OPENCODE_') && !['OPENCODE_DISABLE_EXTERNAL_SKILLS', 'OPENCODE_DISABLE_CLAUDE_CODE'].includes(key)) {
      delete env[key];
    }
  }
  const debug = (...args: string[]) => JSON.parse(execFileSync('opencode', ['--pure', 'debug', ...args], {
    cwd: directory, env, encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'],
  }));
  const skills = debug('skill') as { name: string; location: string; content: string }[];
  const skill = skills.find(item => item.name === 'bdv-code-review');
  assert.ok(skill);
  assert.equal(skill.location, path.join(context.target, 'skills/bdv-code-review/SKILL.md'));
  assert.ok(skill.content.includes('## Step 2 — Fan out'));
  const reviewer = debug('agent', 'bdv-reviewer');
  assert.equal(reviewer.mode, 'subagent');
  for (const tool of ['read', 'glob', 'grep']) assert.equal(reviewer.tools[tool], true, tool);
  for (const tool of ['edit', 'write', 'bash']) assert.equal(reviewer.tools[tool], true, tool);
});
