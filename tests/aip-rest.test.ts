import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { loadCatalog } from '../core/src/index.js';
import { getAdapter } from '../adapters/index.js';
import { applyInstall, planInstall, targetContext } from '../tool/src/installation/index.js';

const targets = {
  codex: { project: '.agents', global: '.agents', limited: ['argument_hint'] },
  'claude-code': { project: '.claude', global: '.claude', limited: [] },
  opencode: { project: '.opencode', global: '.config/opencode', limited: ['activation', 'argument_hint'] },
  pi: { project: '.pi', global: '.pi/agent', limited: ['activation', 'argument_hint'] },
} as const;

for (const harness of ['codex', 'claude-code', 'opencode', 'pi'] as const) {
  test(`AIP REST installs its explicit skill and all references in ${harness}`, async t => {
    const root = await realpath(await mkdtemp(path.join(tmpdir(), 'agent-stuff-aip-rest-')));
    t.after(() => rm(root, { recursive: true, force: true }));
    const id = 'bdv-aip-rest';
    const source = path.join('core', 'skills', id);
    const catalog = await loadCatalog('core');
    const skill = catalog.get(`skill/${id}`)!;
    if (skill.definition.kind !== 'skill') throw new Error('Expected skill');
    assert.equal(skill.definition.activation, 'explicit');
    assert.equal(skill.definition.argument_hint, '<task, e.g. design an API for X / review openapi.yaml>');
    const adapter = getAdapter(harness);
    const target = targets[harness];
    const report = adapter.check(skill, catalog);
    assert.equal(report.status, target.limited.length ? 'limited' : 'supported');
    assert.deepEqual(report.issues.map(issue => issue.field).sort(), target.limited);
    const references = (await readdir(path.join(source, 'references'))).sort();
    assert.equal(references.length, 9);
    assert.deepEqual([...skill.resources.keys()].sort(), references.map(file => `references/${file}`));
    const files = adapter.render(skill, catalog);
    const prefix = `skills/${id}`;
    assert.deepEqual(files.map(file => file.path).sort(), [
      `${prefix}/SKILL.md`,
      ...(harness === 'codex' ? [`${prefix}/agents/openai.yaml`] : []),
      ...references.map(file => `${prefix}/references/${file}`),
    ].sort());

    const project = path.join(root, 'project');
    const home = path.join(root, 'home');
    await Promise.all([mkdir(project), mkdir(home)]);
    for (const scope of ['project', 'global'] as const) {
      const context = await targetContext(scope, project, home, harness);
      assert.equal(context.target, path.join(scope === 'project' ? project : home, target[scope]));
      await applyInstall(await planInstall(context, files, '.'));
      const installed = path.join(context.target, prefix);
      const markdown = await readFile(path.join(installed, 'SKILL.md'), 'utf8');
      const boundary = '\n---\n\n';
      const boundaryAt = markdown.indexOf(boundary);
      assert.ok(boundaryAt > 0);
      const metadata = parse(markdown.slice(4, boundaryAt));
      assert.equal(metadata.name, id);
      assert.equal(markdown.slice(boundaryAt + boundary.length), skill.body.toString());
      assert.equal(metadata['argument-hint'], harness === 'claude-code' ? skill.definition.argument_hint : undefined);
      if (harness === 'codex') {
        const config = parse(await readFile(path.join(installed, 'agents/openai.yaml'), 'utf8'));
        assert.equal(config.policy.allow_implicit_invocation, false);
      } else if (harness === 'opencode') {
        assert.deepEqual(metadata.metadata, { 'opencode/autoinvoke': false });
      } else {
        assert.equal(metadata['disable-model-invocation'], true);
      }
      for (const file of references) {
        const relative = path.join('references', file);
        assert.deepEqual(await readFile(path.join(installed, relative)), await readFile(path.join(source, relative)));
      }
    }
  });
}
