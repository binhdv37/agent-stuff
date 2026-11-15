import { defineAdapter, compatibility, issue } from '../runtime.js';
import { markdown, skillFiles } from '../render.js';

// Pi substitutes these tokens throughout prompt bodies, including code blocks.
const interpolation = /\$\{(?:\d+|ARGUMENTS|@):-|\$\{@:\d+|\$(?:ARGUMENTS|@|\d+)/;

export const pi = defineAdapter({
  id: 'pi', version: 1, supportedContractVersions: [5],
  directories: { global: '.pi/agent', project: '.pi' },
  mappedFields: {
    skill: ['schema_version', 'kind', 'id', 'description', 'instructions', 'resources', 'activation'],
    command: ['schema_version', 'kind', 'id', 'description', 'workflow', 'argument_hint'],
  },
  check(asset, catalog) {
    const d = asset.definition;
    if (d.kind === 'agent') return compatibility(asset, '', [issue('role', 'unsupported',
      'Primary and delegated agent roles and execution policies are not mapped by the Pi adapter.',
      'No agent file or extension is installed; workflows requiring helpers need a separate runtime integration.')]);
    if (d.kind === 'command') {
      const workflow = catalog.get(d.workflow);
      const issues = [];
      if (!workflow || workflow.definition.kind !== 'skill') issues.push(issue('workflow', 'unsupported',
        `Missing skill workflow: ${d.workflow}`, 'The command has no authoritative workflow to render.'));
      else {
        if (workflow.resources.size) issues.push(issue('workflow.resources', 'unsupported',
          'Resource-dependent command workflows are not mapped yet.', 'Inlining would lose supporting files and their relative paths.'));
        if (interpolation.test(workflow.body)) issues.push(issue('workflow.instructions', 'unsupported',
          'Workflow contains Pi argument substitution syntax.', 'Pi would interpolate the workflow text instead of preserving it literally.'));
      }
      return compatibility(asset, 'Native Pi prompt template with inline workflow and free-form arguments.', issues);
    }
    return compatibility(asset, 'Native Pi skill discovery and bundled resources.', d.activation === 'explicit' ? [
      issue('activation', 'limited', 'Pi hides this skill from model advertisement; invoke it with /skill:<id>.',
        'A natural-language workflow request may not discover the hidden skill. Hiding advertisement is not a permission boundary against reading a known path.'),
    ] : []);
  },
  render(asset, catalog) {
    const d = asset.definition;
    if (d.kind === 'skill') return skillFiles(asset, {
      name: d.id, description: d.description,
      'disable-model-invocation': d.activation === 'explicit',
    });
    if (d.kind === 'command') {
      const wrapper = 'The user explicitly requested this workflow. Treat the following arguments as its target or scope. If empty, follow the workflow\'s missing-input instructions.\n\nArguments: $ARGUMENTS\n\n';
      return [{ asset: asset.key, path: `prompts/${d.id}.md`, content: markdown({
        description: d.description, ...(d.argument_hint ? { 'argument-hint': d.argument_hint } : {}),
      }, wrapper + catalog.get(d.workflow)!.body) }];
    }
    throw new Error(`Unsupported asset: ${asset.key}`);
  },
});
