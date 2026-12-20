import { defineAdapter, compatibility, issue } from '../runtime.js';
import { markdown, skillFiles } from '../render.js';
export const claudeCode = defineAdapter({
  id: 'claude-code', version: 6, supportedContractVersions: [7], directories: { global: '.claude', project: '.claude' },
  mappedFields: {
    skill: ['schema_version', 'kind', 'id', 'description', 'instructions', 'resources',
      'activation', 'argument_hint'],
    agent: ['schema_version', 'kind', 'id', 'description', 'instructions', 'resources', 'role', 'policy',
      'policy.workspace_read', 'policy.workspace_write', 'policy.shell', 'policy.questions',
      'policy.delegation', 'policy.delegation_targets', 'policy.write_paths'],
  },
  check(asset) {
    const d = asset.definition;
    if (d.kind === 'agent') {
      const issues = [];
      const primary = d.role === 'primary';
      const use = primary ? `Launch as the main session with claude --agent ${d.id}.` : 'Native delegated agent.';
      if (asset.resources.size) issues.push(issue('resources', 'unsupported',
        'Agent resources are not mapped yet.', 'Supporting files would be missing from this agent installation.'));
      if (!d.policy) return compatibility(asset, `${use} Permissions follow the harness.`, issues);
      if (d.policy.workspace_read !== 'allow') issues.push(issue('policy.workspace_read', 'unsupported',
        'The agent mapping requires workspace_read: allow.',
        'The Read/Glob/Grep tool allowlist does not preserve denied or ask-on-read access.'));
      for (const field of ['workspace_write', 'shell', 'delegation'] as const) {
        if (d.policy[field] !== 'deny') issues.push(issue(`policy.${field}`, 'unsupported',
          `The agent mapping requires ${field}: deny.`,
          'The read-only tool allowlist cannot preserve the requested permission.'));
      }
      if (d.policy.questions === 'ask' || (!primary && d.policy.questions === 'allow')) {
        issues.push(issue('policy.questions', 'unsupported',
          primary ? 'The primary-agent mapping cannot ask for approval before using AskUserQuestion.'
            : 'Claude Code filters AskUserQuestion out of delegated agents.',
          'The requested user-question permission cannot be preserved.'));
      }
      if (d.policy.write_paths.length) issues.push(issue('policy.write_paths', 'unsupported',
        'Path-scoped writes are not mapped.', 'The tool allowlist excludes all file-editing tools.'));
      if (d.policy.delegation_targets.length) issues.push(issue('policy.delegation_targets', 'unsupported',
        'Delegation targets are not mapped.', 'The tool allowlist excludes delegation.'));
      return compatibility(asset, `${use} Native read-only tool allowlist.`, issues);
    }
    return compatibility(asset, 'Native skill, also available through /<skill-name>.', d.kind === 'skill' ? [] : [
      issue('workflow', 'unsupported',
        'Use the corresponding skill slash command; a duplicate command is not installed.',
        'This kind cannot be installed with its core contract; use the documented alternative explicitly.'),
    ]);
  },
  render(asset, catalog) {
    const d = asset.definition;
    if (d.kind === 'agent') {
      const tools = ['Read', 'Glob', 'Grep'];
      if (d.policy?.questions === 'allow') tools.push('AskUserQuestion');
      return [{
        asset: asset.key,
        path: `agents/${d.id}.md`,
        content: markdown({ name: d.id, description: d.description, ...(d.policy ? { tools } : {}) }, asset.body),
      }];
    }
    if (d.kind !== 'skill') throw new Error(`Unsupported kind: ${d.kind}`);
    return skillFiles(asset, { name: d.id, description: d.description,
      'disable-model-invocation': d.activation === 'explicit',
      ...(d.argument_hint ? { 'argument-hint': d.argument_hint } : {}),
    });
  },
});
