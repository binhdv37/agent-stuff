import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { parse } from 'yaml';
import { loadCatalog, type Asset } from '../core/src/index.js';
import { getAdapter } from '../adapters/index.js';
import { applyInstall, planInstall, readManifest, recoverInstall, targetContext, validateOutputs } from '../tool/src/installation/index.js';

const adapter = getAdapter('pi');
async function temporary(t: { after: (fn: () => Promise<void>) => void }) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'agent-stuff-pi-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

function metadata(asset: Asset, catalog: Map<string, Asset>) {
  return parse(adapter.render(asset, catalog)[0]!.content.toString().split('---')[1]!);
}

test('Pi preserves skills/resources and distinguishes activation from display metadata', async () => {
  const catalog = await loadCatalog('core');
  const asset = structuredClone(catalog.get('skill/bdv-handoff')!);
  if (asset.definition.kind !== 'skill') throw new Error('Expected skill');
  const report = adapter.check(asset, catalog);
  assert.equal(report.status, 'supported');
  assert.deepEqual(report.notices.map(notice => notice.field).sort(), ['argument_hint', 'display_name', 'short_description']);
  assert.equal(metadata(asset, catalog)['disable-model-invocation'], true);
  assert.equal(metadata(asset, catalog).name, asset.definition.id);
  assert.equal(metadata(asset, catalog).description, asset.definition.description);
  assert.ok(adapter.render(asset, catalog)[0]!.content.toString().endsWith(asset.body));
  for (const [name, bytes] of asset.resources) {
    assert.deepEqual(adapter.render(asset, catalog).find(f => f.path === `skills/${asset.definition.id}/${name}`)!.content, bytes);
  }
  delete asset.definition.display_name;
  delete asset.definition.short_description;
  delete asset.definition.argument_hint;
  asset.definition.description = 'x'.repeat(1024);
  assert.equal(adapter.check(asset, catalog).status, 'supported');
  assert.equal(metadata(asset, catalog)['disable-model-invocation'], true);
  asset.definition.activation = 'matching-request';
  assert.equal(adapter.check(asset, catalog).status, 'supported');
  assert.equal(metadata(asset, catalog)['disable-model-invocation'], false);
  assert.equal(metadata(asset, catalog).description.length, 1024);
  for (const agent of catalog.values()) if (agent.definition.kind === 'agent') {
    assert.equal(adapter.check(agent, catalog).status, 'unsupported');
    assert.throws(() => adapter.render(agent, catalog), /Cannot render/);
  }
});

test('Pi commands inline the authoritative workflow, map hints and reject unsafe dependencies', async () => {
  const catalog = await loadCatalog('tests/fixtures/core');
  const command = structuredClone(catalog.get('command/bdv-change-report')!);
  if (command.definition.kind !== 'command') throw new Error('Expected command');
  command.definition.argument_hint = '[target]';
  assert.equal(adapter.check(command, catalog).status, 'supported');
  const file = adapter.render(command, catalog)[0]!;
  assert.equal(file.path, 'prompts/bdv-change-report.md');
  assert.equal(metadata(command, catalog)['argument-hint'], '[target]');
  assert.match(file.content.toString(), /Arguments: \$ARGUMENTS/);
  const workflow = catalog.get(command.definition.workflow)!;
  assert.ok(file.content.toString().endsWith(workflow.body));
  workflow.resources.set('reference.md', Buffer.from('reference'));
  assert.equal(adapter.check(command, catalog).issues[0]!.field, 'workflow.resources');
  assert.throws(() => adapter.render(command, catalog), /Cannot render/);
  workflow.resources.clear();
  for (const token of ['$0', '$1', '$10', '$@', '$ARGUMENTS', '${1:-default}', '${@:-default}', '${ARGUMENTS:-default}', '${@:2}', '${@:2:3}']) {
    workflow.body = `Literal code: ${token}`;
    assert.equal(adapter.check(command, catalog).status, 'unsupported', token);
    assert.throws(() => adapter.render(command, catalog), /workflow.instructions/);
  }
  workflow.body = 'Literal $HOME and ${name} remain unchanged.';
  assert.equal(adapter.check(command, catalog).status, 'supported');
  catalog.delete(command.definition.workflow);
  assert.throws(() => adapter.render(command, catalog), /Missing skill workflow/);
});

test('Pi prompt ownership is narrow in output, manifest and recovery validation', async t => {
  const root = await temporary(t);
  const context = await targetContext('project', root, root, 'pi');
  const file = { asset: 'command/example', path: 'prompts/example.md', content: Buffer.from('original') };
  validateOutputs([file], 'pi');
  assert.throws(() => validateOutputs([file], 'opencode'), /Path does not belong/);
  for (const bad of ['commands/example.md', 'prompts/other.md', 'prompts/example.md/nested', '../prompts/example.md']) {
    assert.throws(() => validateOutputs([{ ...file, path: bad }], 'pi'));
  }
  await applyInstall(await planInstall(context, [file], root));
  const before = await readFile(context.manifest);
  const update = await planInstall(context, [{ ...file, content: Buffer.from('replacement') }], root);
  // An external edit prevents automatic rollback and retains a journal.
  await assert.rejects(applyInstall(update, async () => {
    await writeFile(path.join(context.target, file.path), 'external edit');
    throw new Error('interrupted');
  }), /journal retained/);
  await assert.rejects(recoverInstall(context), /Recovery conflict/);
  assert.equal(await readFile(path.join(context.target, file.path), 'utf8'), 'external edit');
  await writeFile(path.join(context.target, file.path), 'replacement');
  assert.match(await recoverInstall(context), /rolled back/);
  assert.deepEqual(await readFile(context.manifest), before);
  assert.equal(await readFile(path.join(context.target, file.path), 'utf8'), 'original');
  const manifest = JSON.parse(before.toString());
  manifest.files[0].path = 'commands/example.md';
  await writeFile(context.manifest, JSON.stringify(manifest));
  await assert.rejects(readManifest(context), /Path does not belong/);
});

for (const scope of ['project', 'global'] as const) test(`Pi CLI lifecycle protects user files in ${scope} scope`, async t => {
  const root = await temporary(t);
  const home = path.join(root, 'home');
  const project = path.join(root, 'project');
  const source = path.join(root, 'source');
  await mkdir(home); await mkdir(project);
  await cp('tests/fixtures/core', path.join(source, 'core'), { recursive: true });
  const context = await targetContext(scope, project, home, 'pi');
  assert.equal(context.target, path.join(scope === 'global' ? home : project, scope === 'global' ? '.pi/agent' : '.pi'));
  const destination = ['--agent', 'pi', '--scope', scope, '--project', project];
  const selection = ['--only', 'skill/bdv-teach', '--only', 'command/bdv-change-report'];
  const run = (...args: string[]) => execFileSync(process.execPath, [path.resolve('dist/tool/src/cli.js'), ...args], {
    cwd: project, env: { ...process.env, HOME: home, NO_COLOR: '1' }, encoding: 'utf8', stdio: 'pipe', timeout: 30000,
  });
  const install = [...destination, '--source', source, ...selection];
  assert.match(run('install', ...install, '--dry-run'), /Info:/);
  await assert.rejects(access(context.target));
  await assert.rejects(access(context.manifest));
  for (const harness of ['codex', 'pi'] as const) {
    for (const asset of ['skill/bdv-code-review', 'skill/bdv-implement']) {
      assert.throws(() => run('install', '--agent', harness, '--scope', scope, '--project', project,
        '--source', path.resolve('.'), '--only', asset, '--yes'), /unsupported assets.*agent\/bdv-/);
    }
    await assert.rejects(access((await targetContext(scope, project, home, harness)).manifest));
  }
  const unmanaged = path.join(context.target, 'prompts/bdv-change-report.md');
  await mkdir(path.dirname(unmanaged), { recursive: true });
  await writeFile(unmanaged, 'unmanaged command');
  assert.throws(() => run('install', ...install, '--yes'), /conflicts/);
  assert.equal(await readFile(unmanaged, 'utf8'), 'unmanaged command');
  await assert.rejects(access(context.manifest));
  await rm(unmanaged);
  run('install', ...install, '--yes');
  const manifest = (await readManifest(context))!;
  assert.ok(manifest.files.some(f => f.path === 'prompts/bdv-change-report.md'));
  const catalog = await loadCatalog(path.join(source, 'core'));
  for (const asset of ['skill/bdv-teach', 'command/bdv-change-report']) {
    for (const f of adapter.render(catalog.get(asset)!, catalog)) assert.deepEqual(await readFile(path.join(context.target, f.path)), f.content);
  }
  run('install', ...install, '--yes');
  assert.deepEqual(await readManifest(context), manifest);
  const status = JSON.parse(run('status', ...destination, '--json'));
  assert.ok(status.installations[0].files.every((f: { status: string }) => f.status === 'unchanged'));
  const workflowPath = path.join(source, 'core/skills/bdv-change-report/instructions.md');
  await writeFile(workflowPath, await readFile(workflowPath, 'utf8') + '\nUpdated workflow.\n');
  run('update', ...destination, '--yes');
  const prompt = path.join(context.target, 'prompts/bdv-change-report.md');
  assert.match(await readFile(prompt, 'utf8'), /Updated workflow/);
  const original = await readFile(prompt);
  await writeFile(prompt, 'personal edits');
  assert.throws(() => run('update', ...destination, '--yes'), /conflicts/);
  assert.throws(() => run('uninstall', ...destination, '--yes'), /conflicts/);
  assert.equal(await readFile(prompt, 'utf8'), 'personal edits');
  await writeFile(prompt, original);
  const userFile = path.join(context.target, 'prompts/user.md');
  await writeFile(userFile, 'user prompt');
  const build = path.join(root, 'preview');
  run('build', '--agent', 'pi', '--source', source, '--only', 'command/bdv-change-report', '--out', build);
  assert.match(await readFile(path.join(build, 'prompts/bdv-change-report.md'), 'utf8'), /Updated workflow/);
  run('uninstall', ...destination, '--yes');
  for (const f of manifest.files) await assert.rejects(access(path.join(context.target, f.path)));
  assert.equal(await readFile(userFile, 'utf8'), 'user prompt');
  assert.equal((await readManifest(context))!.files.length, 0);
});

// Opt-in native discovery, without a model or an installed Pi dependency in this repo.
// Point AGENT_STUFF_PI_PACKAGE at an installed @earendil-works/pi-coding-agent root.
test('Pi native loaders discover installed skills and expand commands without model calls', {
  skip: !process.env.AGENT_STUFF_PI_PACKAGE && 'Set AGENT_STUFF_PI_PACKAGE to run native Pi discovery',
}, async t => {
  const root = await temporary(t);
  const native = (file: string) => import(pathToFileURL(path.join(process.env.AGENT_STUFF_PI_PACKAGE!, 'dist/core', file)).href);
  const { loadSkills, formatSkillsForPrompt } = await native('skills.js');
  const { loadPromptTemplates, expandPromptTemplate } = await native('prompt-templates.js');
  const catalog = await loadCatalog('tests/fixtures/core');
  const explicit = catalog.get('skill/bdv-teach')!;
  const matching = structuredClone(catalog.get('skill/bdv-change-report')!);
  if (matching.definition.kind !== 'skill') throw new Error('Expected skill');
  matching.definition.activation = 'matching-request';
  const command = catalog.get('command/bdv-change-report')!;
  for (const scope of ['global', 'project'] as const) {
    const home = path.join(root, scope, 'home');
    const project = path.join(root, scope, 'project');
    await mkdir(home, { recursive: true }); await mkdir(project, { recursive: true });
    const context = await targetContext(scope, project, home, 'pi');
    await applyInstall(await planInstall(context, [explicit, matching, command].flatMap(a => adapter.render(a, catalog)), root));
    const options = { cwd: project, agentDir: path.join(home, '.pi/agent'), includeDefaults: true };
    const { skills, diagnostics } = loadSkills({ ...options, skillPaths: [] });
    assert.deepEqual(diagnostics, []);
    assert.equal(skills.length, 2);
    assert.equal(skills.find((s: { name: string }) => s.name === explicit.definition.id).disableModelInvocation, true);
    assert.doesNotMatch(formatSkillsForPrompt(skills), /<name>bdv-teach<\/name>/);
    assert.match(formatSkillsForPrompt(skills), /<name>bdv-change-report<\/name>/);
    const { templates, diagnostics: promptDiagnostics } = loadPromptTemplates({ ...options, promptPaths: [] });
    assert.deepEqual(promptDiagnostics, []);
    assert.equal(templates.length, 1);
    const expanded = expandPromptTemplate('/bdv-change-report "API changes" $1', templates);
    assert.match(expanded, /Arguments: API changes \$1/);
    // Pi strips surrounding whitespace when parsing Markdown frontmatter.
    assert.ok(expanded.endsWith(catalog.get('skill/bdv-change-report')!.body.trim()));
    assert.match(expandPromptTemplate('/bdv-change-report', templates), /Arguments: \n/);
  }
});
