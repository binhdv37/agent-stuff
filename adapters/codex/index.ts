import { stringify } from 'yaml';
import { defineAdapter, compatibility, issue } from '../runtime.js';
import { skillFiles } from '../render.js';

// JSON string escapes also work in TOML basic strings. TOML additionally escapes DEL.
const tomlString = (value: string): string => JSON.stringify(value).replace(/\u007f/g, '\\u007f');

export const codex = defineAdapter({
  id: 'codex', version: 5, supportedContractVersions: [7], directories: { global: '.agents', project: '.agents' },
  agentDirectory: '.codex',
  mappedFields: {
    skill: ['schema_version', 'kind', 'id', 'description', 'instructions', 'resources',
      'activation', 'display_name', 'short_description'],
    agent: ['schema_version', 'kind', 'id', 'description', 'instructions', 'resources', 'role', 'policy'],
  },
  check(asset) {
    const d = asset.definition;
    if (d.kind === 'agent') {
      const issues = [];
      if (d.role !== 'delegated') issues.push(issue('role', 'unsupported',
        'Codex custom agent files define spawned helpers.', 'A primary agent cannot be installed in its declared role.'));
      if (d.policy) issues.push(issue('policy', 'unsupported',
        'Codex custom agents inherit the parent session permissions.', 'The agent’s explicit permissions cannot be preserved.'));
      if (asset.resources.size) issues.push(issue('resources', 'unsupported',
        'Agent resources are not mapped.', 'Supporting files would be missing from this agent installation.'));
      for (const [field, value] of [['description', d.description], ['instructions', asset.body]] as const) {
        if (/[\uD800-\uDFFF]/u.test(value)) issues.push(issue(field, 'unsupported',
          'Codex agent TOML requires valid Unicode.', 'The supplied text cannot be written without changing it.'));
      }
      return compatibility(asset, 'Native Codex helper with parent-session permissions.', issues);
    }
    return compatibility(asset, 'Native skill with invocation policy in agents/openai.yaml.', d.kind === 'skill' ? [] : [
      issue('workflow', 'unsupported', 'Standalone commands are not implemented; invoke the corresponding skill explicitly.',
        'This kind cannot be installed with its core contract; use the documented alternative explicitly.'),
    ]);
  },
  render(asset, catalog) {
    const d = asset.definition;
    if (d.kind === 'agent') {
      const content = [
        `name = ${tomlString(d.id)}`,
        `description = ${tomlString(d.description)}`,
        `developer_instructions = ${tomlString(asset.body)}`,
      ].join('\n');
      return [{ asset: asset.key, path: `agents/${d.id}.toml`, content: Buffer.from(`${content}\n`) }];
    }
    if (d.kind !== 'skill') throw new Error(`Unsupported kind: ${d.kind}`);
    const config: Record<string, unknown> = { policy: { allow_implicit_invocation: d.activation === 'matching-request' } };
    if (d.display_name || d.short_description) config.interface = {
      ...(d.display_name ? { display_name: d.display_name } : {}),
      ...(d.short_description ? { short_description: d.short_description } : {}),
    };
    return [...skillFiles(asset, { name: d.id, description: d.description }), {
      asset: asset.key, path: `skills/${d.id}/agents/openai.yaml`,
      content: Buffer.from(stringify(config, { defaultStringType: 'QUOTE_DOUBLE', defaultKeyType: 'PLAIN' })),
    }];
  },
});
