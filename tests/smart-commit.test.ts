import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { parse } from 'yaml';
import { loadCatalog } from '../core/src/index.js';
import { getAdapter } from '../adapters/index.js';

test('smart-commit stays explicit and renders without bundled helpers on every adapter', async () => {
  const catalog = await loadCatalog(path.join('.', 'core')); const skill = catalog.get('skill/bdv-smart-commit')!;
  assert.equal(skill.definition.kind === 'skill' && skill.definition.activation, 'explicit');
  assert.equal(skill.resources.size, 0);
  for (const id of ['codex', 'claude-code', 'opencode', 'pi']) {
    const adapter = getAdapter(id), output = adapter.render(skill, catalog);
    const instructions = output.find(f => f.path.endsWith('/SKILL.md'))!.content.toString();
    const metadata = parse(instructions.split('---')[1]!);
    if (id === 'opencode') assert.match(metadata.description, /Do not invoke automatically/);
    else assert.equal(metadata.description, skill.definition.description);
    assert.ok(!output.some(f => f.path.includes('/scripts/')));
    if (id === 'codex') assert.equal(parse(output.find(f => f.path.endsWith('/openai.yaml'))!.content.toString()).policy.allow_implicit_invocation, false);
    if (id === 'claude-code' || id === 'pi') assert.equal(metadata['disable-model-invocation'], true);
    if (id === 'opencode') assert.equal(adapter.check(skill, catalog).status, 'limited');
  }
});
