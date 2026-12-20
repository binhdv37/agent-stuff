import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, cp, mkdtemp, readFile, realpath, rm, symlink, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import { getContract, loadCatalog, type Asset } from '../core/src/index.js';
import { adapters, getAdapter, defineAdapter, compatibility, AdapterContractError } from '../adapters/index.js';
import { readManifest, targetContext, planUninstall } from '../tool/src/installation/index.js';

async function temporary(t: { after: (fn: () => Promise<void>) => void }): Promise<string> {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'agent-stuff-adapter-contract-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('contract version and field vocabulary drift block both check and direct render', async () => {
  const catalog = await loadCatalog('core');
  const asset = catalog.get('skill/bdv-teach')!;
  let calls = 0;
  for (const mutate of [
    (c: ReturnType<typeof getContract>) => { c.contractVersion = 99; },
    (c: ReturnType<typeof getContract>) => { c.definitionSchemaVersion = 2; },
    (c: ReturnType<typeof getContract>) => { c.kinds.skill.fields.future_behavior = { category: 'behavior', description: 'New behavior' }; },
    (c: ReturnType<typeof getContract>) => { c.kinds.skill.schema.properties!.future_behavior = { type: 'boolean' }; },
  ]) {
    const contract = getContract();
    mutate(contract);
    const adapter = defineAdapter({ id: 'codex', version: 3, supportedContractVersions: [7],
      directories: { global: '.agents', project: '.agents' }, mappedFields: {},
      check(a) { calls++; return compatibility(a, 'should not run'); },
      render() { calls++; return []; },
    }, () => contract);
    assert.throws(() => adapter.check(asset, catalog), AdapterContractError);
    const render = adapter.render;
    assert.throws(() => render(asset, catalog), /expected core contract \[7\], actual/);
  }
  assert.equal(calls, 0);
});

test('unknown definition fields and unmapped behavior cannot be silently rendered', async () => {
  const catalog = await loadCatalog('core');
  const original = catalog.get('skill/bdv-teach')!;
  for (const adapter of adapters) {
    const asset = structuredClone(original);
    Object.assign(asset.definition, { future_behavior: true });
    const result = adapter.check(asset, catalog);
    assert.equal(result.status, 'unsupported');
    assert.equal(result.issues[0]!.field, 'future_behavior');
    assert.throws(() => adapter.render(asset, catalog), /future_behavior/);
  }
  let rendered = false;
  const adapter = defineAdapter({ id: 'codex', version: 3, supportedContractVersions: [7],
    directories: { global: '.agents', project: '.agents' },
    mappedFields: { skill: ['schema_version', 'kind', 'id', 'description', 'instructions', 'resources'] },
    check(a) { return compatibility(a, 'native output'); },
    render() { rendered = true; return []; },
  });
  assert.equal(adapter.check(original, catalog).issues.find(i => i.field === 'activation')!.status, 'unsupported');
  assert.throws(() => adapter.render(original, catalog), /activation/);
  assert.equal(rendered, false);
});

test('skill metadata omissions are notices and policy combinations aggregate blockers', async () => {
  const catalog = await loadCatalog('core');
  const asset = catalog.get('skill/bdv-handoff')!;
  const expected = {
    codex: ['argument_hint'],
    'claude-code': ['display_name', 'short_description'],
    opencode: ['argument_hint', 'short_description'],
    pi: ['argument_hint', 'display_name', 'short_description'],
  };
  for (const adapter of adapters) {
    const result = adapter.check(asset, catalog);
    assert.equal(result.status, 'supported');
    assert.deepEqual(result.issues, []);
    assert.deepEqual(result.notices.map(notice => notice.field).sort(), expected[adapter.id].sort());
    assert.ok(result.notices.every(notice => notice.reason && notice.effect));
    assert.ok(adapter.render(asset, catalog).length);
    for (const item of catalog.values()) {
      if (item.definition.kind === 'skill') assert.equal(adapter.check(item, catalog).status, 'supported', item.key);
    }
  }
  const agent = structuredClone(catalog.get('agent/solution-architect')!);
  if (agent.definition.kind !== 'agent') throw new Error('Expected agent');
  agent.definition.policy!.shell = 'ask';
  agent.definition.policy!.delegation = 'ask';
  agent.definition.resources.push('extra.md');
  agent.resources.set('extra.md', Buffer.from('supporting resource'));
  const result = getAdapter('opencode').check(agent, catalog);
  assert.equal(result.status, 'unsupported');
  assert.deepEqual(result.issues.map(i => i.field).sort(), ['policy.delegation', 'policy.shell', 'resources']);
  assert.throws(() => getAdapter('opencode').render(agent, catalog), /Cannot render/);
});

test('skill activation controls native settings without changing descriptions or workflow bytes', async () => {
  const reminder = 'Do not invoke automatically. Use this skill only when the user explicitly requests this workflow or names the skill.';
  for (const source of ['core', 'tests/fixtures/core']) {
    const catalog = await loadCatalog(source);
    const original = catalog.get('skill/bdv-teach')!;
    if (original.definition.kind !== 'skill') throw new Error('Expected skill');
    const { id, description, instructions } = original.definition;
    const sourceDir = path.join(source, 'skills', id);
    const body = await readFile(path.join(sourceDir, instructions));
    const resources = await Promise.all([...original.resources.keys()].map(async name =>
      ({ path: `skills/${id}/${name}`, bytes: await readFile(path.join(sourceDir, name)) })));
    assert.equal(description.includes(reminder), source !== 'core');
    assert.ok(resources.length > 0);

    for (const activation of ['explicit', 'matching-request'] as const) for (const adapter of adapters) {
      const asset: Asset = { ...original, definition: { ...original.definition, activation } };
      const explicit = activation === 'explicit';
      const context = `${source} / ${adapter.id} / ${activation}`;
      const files = adapter.render(asset, catalog);
      const skill = files.find(file => file.path === `skills/${id}/SKILL.md`)!.content;
      const boundary = '\n---\n\n';
      const boundaryAt = skill.indexOf(boundary);
      assert.ok(boundaryAt > 0, context);
      const metadata = parse(skill.subarray(4, boundaryAt).toString());
      assert.equal(metadata.description, description, context);
      assert.deepEqual(skill.subarray(boundaryAt + boundary.length), body, context);
      for (const resource of resources) {
        assert.deepEqual(files.find(file => file.path === resource.path)?.content, resource.bytes, context);
      }
      assert.ok(!adapter.check(asset, catalog).issues.some(issue => issue.field === 'activation'), context);
      if (adapter.id === 'codex') {
        const config = parse(files.find(file => file.path === `skills/${id}/agents/openai.yaml`)!.content.toString());
        assert.equal(config.policy.allow_implicit_invocation, !explicit, context);
      } else if (adapter.id === 'opencode') {
        assert.deepEqual(metadata.metadata, explicit ? { 'opencode/autoinvoke': false } : undefined, context);
      } else {
        assert.equal(metadata['disable-model-invocation'], explicit, context);
      }
    }
  }
});

test('every catalog skill keeps its authored description across all adapters', async () => {
  const catalog = await loadCatalog('core');
  for (const asset of catalog.values()) {
    if (asset.definition.kind !== 'skill') continue;
    for (const adapter of adapters) {
      const files = adapter.render(asset, catalog);
      const skill = files.find(file => file.path === `skills/${asset.definition.id}/SKILL.md`)!;
      const metadata = parse(skill.content.toString().split('\n---\n')[0]!.slice(4));
      assert.equal(metadata.description, asset.definition.description, `${adapter.id} / ${asset.key}`);
    }
  }
});

test('unchanged output bytes and all paths retain the historical refactor baseline', async () => {
  const catalog = await loadCatalog('core');
  const baseline = JSON.parse(await readFile('tests/fixtures/adapter-render-baseline.json', 'utf8'));
  const outputs = [];
  for (const adapter of adapters) for (const asset of catalog.values()) {
    if (adapter.check(asset, catalog).status === 'unsupported') continue;
    for (const file of adapter.render(asset, catalog)) outputs.push({ adapter: adapter.id, asset: asset.key, path: file.path,
      sha256: createHash('sha256').update(file.content).digest('hex') });
  }
  // Preserve historical hashes; retirement removes outputs, not their history.
  const retired = new Set(['skill/bdv-api-handoff', 'skill/bdv-brainstorm-first',
    'skill/bdv-change-report', 'skill/bdv-explain-code', 'skill/bdv-product-brief', 'command/bdv-change-report', 'command/bdv-explain-code',
    'agent/experimental-plan', 'agent/bdv-plan-reviewer']);
  // Later catalog additions have their own installation tests.
  const additions = new Set(['skill/bdv-code-review', 'agent/bdv-reviewer',
    'skill/bdv-implement', 'agent/bdv-implementer', 'agent/bdv-review-refuter',
    'skill/bdv-aip-rest']);
  // Claude Code agent mappings added after the baseline have separate tests.
  const newMappings = new Set(['claude-code:agent/bdv-plan-reviewer', 'claude-code:agent/solution-architect']);
  // Pi is a new adapter, not a revision of the historical three-adapter output.
  // Its native files and bytes are asserted independently in pi.test.ts.
  const current = outputs.filter(output => output.adapter !== 'pi' && !additions.has(output.asset) && !newMappings.has(`${output.adapter}:${output.asset}`));
  const historical = baseline.outputs.filter((output: { asset: string }) => !retired.has(output.asset));
  const identity = ({ adapter, asset, path }: { adapter: string; asset: string; path: string }) => ({ adapter, asset, path });
  assert.deepEqual(current.map(identity), historical.map(identity));
  // V2 intentionally changes skill frontmatter and explicit agent permissions.
  // Keep old hashes intact; native V2 behavior is covered by adapter/policy tests.
  // The activation-description migration changes explicit skill frontmatter on
  // Codex and Claude Code. The render test above checks the new description and
  // preserves body/resource checks without replacing the historical hashes.
  const unchanged = (output: { adapter: string; asset: string; path: string }) => {
    if (output.adapter === 'opencode') return !output.path.endsWith('/SKILL.md') && output.asset !== 'agent/solution-architect';
    const definition = catalog.get(output.asset)?.definition;
    return !(output.path.endsWith('/SKILL.md') && definition?.kind === 'skill' && definition.activation === 'explicit');
  };
  assert.deepEqual(current.filter(unchanged), historical.filter(unchanged));
});

test('adapters operate independently with core and dependencies, without tool files', async t => {
  const root = await temporary(t);
  await writeFile(path.join(root, 'package.json'), '{"type":"module"}\n');
  await cp('dist/core', path.join(root, 'core'), { recursive: true });
  await cp('dist/adapters', path.join(root, 'adapters'), { recursive: true });
  await symlink(path.resolve('node_modules'), path.join(root, 'node_modules'));
  const api = await import(pathToFileURL(path.join(root, 'adapters/index.js')).href);
  const catalog = await loadCatalog('core');
  const asset = catalog.get('skill/bdv-teach')!;
  for (const adapter of api.adapters) {
    assert.deepEqual(adapter.supportedContractVersions, [7]);
    assert.notEqual(adapter.check(asset, catalog).status, 'unsupported');
    assert.ok(adapter.render(asset, catalog).length);
  }
});

test('CLI requires acceptance for limited command metadata alongside skill notices and retains legacy manifest compatibility', async t => {
  const root = await temporary(t);
  const cli = path.resolve('dist/tool/src/cli.js');
  const args = ['install', '--agent', 'opencode', '--scope', 'project', '--project', root,
    '--source', path.resolve('tests/fixtures'), '--only', 'skill/bdv-handoff',
    '--only', 'command/bdv-change-report', '--yes'];
  assert.throws(() => execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8', stdio: 'pipe' }),
    (error: unknown) => {
      const e = error as { stdout: string; stderr: string };
      assert.match(e.stdout, /argument_hint/);
      assert.match(e.stdout, /skill\/bdv-handoff\s+\| Full\s+\| \[\d+\]/);
      assert.match(e.stdout, /command\/bdv-change-report\s+\| Limited\s+\| \[\d+\]/);
      assert.match(e.stdout.replace(/\s+/g, ' '), /supplied display\/input hint metadata is omitted/);
      assert.doesNotMatch(e.stdout, /Review changes/);
      assert.doesNotMatch(e.stdout, /^(create|update|remove|unchanged) /m);
      return /accept-limitations/.test(e.stderr);
    });
  await assert.rejects(access(path.join(root, '.opencode')));
  await assert.rejects(access(path.join(root, '.agent-stuff')));
  execFileSync(process.execPath, [cli, ...args, '--accept-limitations'], { stdio: 'pipe' });
  const context = await targetContext('project', root, root, 'opencode');
  const manifest = (await readManifest(context))!;
  assert.equal(manifest.adapter_version, 5);
  await writeFile(context.manifest, JSON.stringify({ ...manifest, adapter_version: 1 }));
  assert.equal((await readManifest(context))!.adapter_version, 1);
  assert.ok((await planUninstall(context)).changes.every(c => c.action === 'remove'));
});

test('CLI acceptance cannot override unsupported assets or write installation files', async t => {
  const root = await temporary(t);
  assert.throws(() => execFileSync(process.execPath, [path.resolve('dist/tool/src/cli.js'),
    'install', '--agent', 'codex', '--scope', 'project', '--project', root,
    '--source', path.resolve('tests/fixtures'), '--only', 'agent/solution-architect',
    '--yes', '--accept-limitations'], { encoding: 'utf8', stdio: 'pipe' }),
  (error: unknown) => {
    const e = error as { stdout: string; stderr: string };
    assert.match(e.stdout, /agent\/solution-architect/);
    assert.match(e.stdout, /Not supported/);
    assert.match(e.stdout, /role/);
    return /Selection contains unsupported assets/.test(e.stderr);
  });
  await assert.rejects(access(path.join(root, '.agents')));
  await assert.rejects(access(path.join(root, '.agent-stuff')));
});

test('CLI contract mismatch is blocked before writes in both scopes, even with bypass flags', async t => {
  const root = await temporary(t);
  const source = path.join(root, 'source');
  const home = path.join(root, 'home');
  const project = path.join(root, 'project');
  await mkdir(home); await mkdir(project);
  await cp('dist', path.join(source, 'dist'), { recursive: true });
  await cp('tests/fixtures/core', path.join(source, 'core'), { recursive: true });
  await writeFile(path.join(source, 'package.json'), '{"type":"module"}\n');
  await symlink(path.resolve('node_modules'), path.join(source, 'node_modules'));
  const file = path.join(source, 'dist/core/src/contract.js');
  const before = await readFile(file, 'utf8');
  assert.match(before, /contractVersion: 7/);
  await writeFile(file, before.replace('contractVersion: 7', 'contractVersion: 99'));
  for (const scope of ['global', 'project']) {
    assert.throws(() => execFileSync(process.execPath, [path.join(source, 'dist/tool/src/cli.js'),
      'install', '--agent', 'codex', '--scope', scope, '--project', project, '--source', source,
      '--only', 'skill/bdv-api-handoff', '--yes', '--compatible-only', '--accept-limitations'],
    { env: { ...process.env, HOME: home }, encoding: 'utf8', stdio: 'pipe' }), /expected core contract \[7\], actual 99/);
    const target = scope === 'global' ? home : project;
    await assert.rejects(access(path.join(target, '.agents')));
    await assert.rejects(access(path.join(target, '.agent-stuff')));
  }
});
