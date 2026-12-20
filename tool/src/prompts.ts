import * as prompts from '@clack/prompts';
import { realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { Asset } from '../../core/src/index.js';
import { adapters, type Adapter, type Compatibility } from '../../adapters/index.js';
import type { Plan, InstallationStatus } from './installation/index.js';
import { formatConflict } from './conflicts.js';
import { formatSource } from './source.js';

export class Cancelled extends Error {}

export const harnessNames: Record<string, string> = {
  opencode: 'OpenCode', codex: 'Codex', 'claude-code': 'Claude Code', pi: 'Pi',
};

function answer<T>(value: T | typeof prompts.CANCEL_SYMBOL): T {
  if (prompts.isCancel(value)) throw new Cancelled();
  return value as T;
}

export type ProgressBar = {
  start(message: string): void;
  update(fraction: number): void;
  stop(message: string): void;
  error(message: string): void;
};

// A left-to-right fill bar rendered directly so we control the color (clack's
// `progress` hardcodes magenta). Colors respect NO_COLOR and non-TTY output.
const colorEnabled = process.env.NO_COLOR === undefined && (process.stdout.isTTY ?? false);
const paint = (code: string) => (text: string) => (colorEnabled ? `\u001b[${code}m${text}\u001b[0m` : text);
const cyan = paint('96');
const dim = paint('2');
const gray = paint('90');
const green = paint('32');
const red = paint('31');

export function createBar(out: NodeJS.WriteStream = process.stdout): ProgressBar {
  let message = '';
  let active = false;
  const render = (fraction: number): string => {
    const columns = out.columns ?? 80;
    const barWidth = Math.max(8, Math.min(28, columns - 18));
    const filled = Math.round(fraction * barWidth);
    const pct = `${String(Math.round(fraction * 100)).padStart(3)}%`;
    const bar = cyan('█'.repeat(filled)) + dim('░'.repeat(barWidth - filled));
    let label = message;
    const used = 2 + barWidth + 1 + pct.length + 1 + label.length;
    if (used > columns - 1) {
      const room = columns - 1 - (2 + barWidth + 1 + pct.length + 1);
      label = room > 0 ? `${label.slice(0, Math.max(0, room - 1))}…` : '';
    }
    return `${gray('│')} ${bar} ${pct} ${label}`;
  };
  return {
    start(msg) { message = msg; active = true; out.write(render(0)); },
    update(fraction) { if (active) out.write(`\r\u001b[K${render(fraction)}`); },
    stop(msg) { if (active) out.write(`\r\u001b[K${green('✓')} ${msg}\n`); active = false; },
    error(msg) { if (active) out.write(`\r\u001b[K${red('✖')} ${msg}\n`); active = false; },
  };
}

export function projectPath(value: string): string {
  const trimmed = value.trim();
  return path.resolve(trimmed === '~' ? homedir() : trimmed.startsWith('~/') ? path.join(homedir(), trimmed.slice(2)) : trimmed);
}

export function validateProject(value: string | undefined): string | undefined {
  if (!value?.trim()) return 'Enter the path to an existing project directory.';
  try {
    if (!statSync(projectPath(value)).isDirectory()) return 'This path is a file. Choose a project directory.';
  } catch {
    return 'Cannot open this directory. Check the path and permissions, then try again.';
  }
}

export function assetOptions(catalog: Map<string, Asset>, adapter: Adapter): Record<string, prompts.Option<string>[]> {
  const groups: Record<string, prompts.Option<string>[]> = {};
  const labels = { skill: 'Skills · workflows', command: 'Commands · shortcuts', agent: 'Agents · roles' };
  for (const asset of catalog.values()) {
    const compatibility = adapter.check(asset, catalog);
    const summary = assetSummary(asset);
    const hint = compatibility.status === 'unsupported'
      ? `Not supported: ${compatibility.reason || compatibility.issues.map(i => i.effect).join(' ')}`
      : `${compatibility.status === 'limited' ? 'Limited · ' : ''}${summary.length > 100 ? `${summary.slice(0, 97)}…` : summary}`;
    (groups[labels[asset.definition.kind]] ??= []).push({
      value: asset.key, label: asset.definition.display_name ?? asset.definition.id,
      hint, disabled: compatibility.status === 'unsupported',
    });
  }
  return groups;
}

export function assetSummary(asset: Asset): string {
  const description = asset.definition.short_description ?? asset.definition.description
    .replace(/\s*Do not invoke automatically\.[\s\S]*$/, '')
    .replace(/\s*Invoke explicitly as [\s\S]*$/, '');
  // Keep abbreviations such as "e.g." intact when selecting the first sentence.
  return description.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z])/)[0]!;
}

export function catalogItems(catalog: Map<string, Asset>, adapter?: Adapter) {
  return [...catalog.values()].map(asset => ({
    key: asset.key, kind: asset.definition.kind,
    description: asset.definition.description, summary: assetSummary(asset),
    install_with: asset.definition.install_with,
    compatibility: adapter ? adapter.check(asset, catalog) : null,
  }));
}

export function formatList(items: ReturnType<typeof catalogItems>, width: number): string {
  width = Math.max(1, width);
  const shorten = (text: string, size: number): string => text.length <= size ? text
    : size <= 1 ? '…' : `${text.slice(0, size - 1)}…`;
  const labels = { skill: 'Skills', command: 'Commands', agent: 'Agents' };
  const statuses = { supported: 'Supported', limited: 'Limited', unsupported: 'Not supported' };
  const lines: string[] = [];
  for (const kind of ['skill', 'command', 'agent'] as const) {
    const group = items.filter(item => item.kind === kind);
    if (!group.length) continue;
    if (lines.length) lines.push('');
    lines.push(shorten(labels[kind], width));
    const keyWidth = Math.max(...group.map(item => item.key.length));
    const hasCompatibility = group.some(item => item.compatibility);
    for (const item of group) {
      const support = item.compatibility ? statuses[item.compatibility.status] : '';
      const prefix = hasCompatibility && width < keyWidth + 20 ? `${support}  ${item.key}`
        : `${item.key.padEnd(keyWidth)}${hasCompatibility ? `  ${support.padEnd(13)}` : ''}`;
      lines.push(shorten(`${prefix}  ${item.install_with.length ? `[with ${item.install_with.join(', ')}] ` : ''}${item.summary}`, width));
    }
  }
  return lines.join('\n');
}

function displayPath(file: { asset: string; path: string }, agentTarget?: string): string {
  return agentTarget && file.asset.startsWith('agent/') ? `${path.basename(agentTarget)}/${file.path}` : file.path;
}

export function formatStatus(installations: (InstallationStatus & { scope: string })[], verbose = false): string {
  return installations.map(installation => {
    const lines = [`${harnessNames[installation.agent]} · ${installation.scope}`, `Target: ${installation.target}`];
    if (installation.error) return [...lines, `Error: ${installation.error}`].join('\n');
    if (!installation.installed) return [...lines, 'No managed installation found.'].join('\n');
    if (installation.agent_target) lines.push(`Agent target: ${installation.agent_target}`);
    lines.push(`Source: ${formatSource(installation.source!)}`, `Assets (${installation.assets.length}):`,
      ...installation.assets.map(asset => `  ${asset}`));
    const counts = ['unchanged', 'modified', 'missing', 'unreadable'].flatMap(status => {
      const count = installation.files.filter(file => file.status === status).length;
      return count ? [`${count} ${status}`] : [];
    });
    lines.push(`Files: ${counts.join(' · ') || 'none'}`);
    for (const file of installation.files) {
      if (verbose || file.status !== 'unchanged') {
        lines.push(`  ${file.status}  ${displayPath(file, installation.agent_target)}${file.error ? `: ${file.error}` : ''}`);
      }
    }
    return lines.join('\n');
  }).join('\n\n');
}

function wrap(value: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (let word of value.split(/\s+/)) {
    if (!word) continue;
    if (line && line.length + word.length + 1 > width) { lines.push(line); line = ''; }
    while (word.length > width) { lines.push(word.slice(0, width)); word = word.slice(width); }
    line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

export function formatCompatibility(results: Compatibility[], width: number, verbose = false): string {
  if (!results.length) return 'No items to review.';
  width = Math.max(16, width);
  const statuses = { supported: 'Full', limited: 'Limited', unsupported: 'Not supported', notice: 'Info' };
  const entries = results.map(result => ({
    ...result,
    details: [...result.issues, ...result.notices.map(notice => ({ ...notice, status: 'notice' as const }))],
  }));
  if (verbose) {
    return entries.map(result => [
      ...wrap(`${statuses[result.status]}: ${result.asset}${result.details.length ? '' : `: ${result.reason}`}`, width),
      ...result.details.flatMap(issue => [
        ...wrap(`${issue.field} [${issue.status}]: ${issue.reason}`, width - 2).map(line => `  ${line}`),
        ...wrap(`Effect: ${issue.effect}`, width - 4).map(line => `    ${line}`),
      ]),
    ].join('\n')).join('\n\n');
  }
  const notes = new Map<string, { id: number; text: string; fields: Map<string, Set<string>> }>();
  const reference = (status: string, text: string) => {
    const key = JSON.stringify([status, text]);
    if (!notes.has(key)) notes.set(key, { id: notes.size + 1, text: `${status}: ${text}`, fields: new Map() });
    return notes.get(key)!;
  };
  const rows = entries.map(result => {
    const references = new Set<number>();
    for (const issue of result.details) {
      const note = reference(statuses[issue.status], issue.effect || issue.reason);
      references.add(note.id);
      if (!note.fields.has(result.asset)) note.fields.set(result.asset, new Set());
      note.fields.get(result.asset)!.add(issue.field);
    }
    if (!result.issues.length && result.status !== 'supported') {
      references.add(reference(statuses[result.status], result.reason).id);
    }
    return [result.asset, statuses[result.status], [...references].map(id => `[${id}]`).join(' ') || '—'];
  });
  let lines: string[];
  if (width < 68) {
    lines = rows.flatMap(([asset, status, references]) => [
      ...wrap(asset!, width), ...wrap(`Support: ${status}`, width),
      ...(references === '—' ? [] : wrap(`Notes: ${references}`, width)), '',
    ]);
  } else {
    const longest = Math.max(4, ...rows.map(row => row[0]!.length));
    const statusWidth = Math.max(7, ...rows.map(row => row[1]!.length));
    const itemWidth = Math.min(longest, Math.max(4, width - statusWidth - 6 - 12));
    const noteWidth = Math.max(5, ...rows.map(row => row[2]!.length));
    const widths = [itemWidth, statusWidth, Math.min(noteWidth, width - itemWidth - statusWidth - 6)];
    const renderRow = (row: string[]): string[] => {
      const cells = row.map((cell, index) => wrap(cell, widths[index]!));
      return Array.from({ length: Math.max(...cells.map(cell => cell.length)) }, (_, index) =>
        cells.map((cell, column) => (cell[index] ?? '').padEnd(widths[column]!)).join(' | ').trimEnd());
    };
    lines = [
      ...renderRow(['Item', 'Support', 'Notes']), widths.map(w => '-'.repeat(w)).join('-+-'),
      ...rows.flatMap(renderRow),
    ];
  }
  if (notes.size) {
    lines.push('', 'Notes');
    for (const { id, text, fields } of notes.values()) {
      const prefix = `[${id}] `;
      const indent = ' '.repeat(prefix.length);
      const affected = [...fields].map(([asset, names]) => ({ asset, names: [...names].sort().join(', ') }));
      const common = affected[0]?.names;
      const sameFields = affected.every(entry => entry.names === common);
      const description = sameFields && common ? `${text} (${common})` : text;
      lines.push(...wrap(description, width - prefix.length).map((line, index) => `${index ? indent : prefix}${line}`));
      if (!sameFields) {
        for (const { asset, names } of affected) {
          lines.push(...wrap(`${asset}: ${names}`, width - indent.length).map(line => `${indent}${line}`));
        }
      }
    }
  }
  return lines.join('\n').trimEnd();
}

export function formatPreview(plan: Plan, command: string, verbose = false): string {
  const counts = (changes: Plan['changes']): string => ['create', 'update', 'remove', 'unchanged', 'conflict']
    .flatMap(action => {
      const count = changes.filter(change => change.action === action).length;
      return count ? [`${count} ${action}`] : [];
    }).join(' · ');
  const agentTarget = plan.context.agentTarget;
  const hasAgents = agentTarget && plan.changes.some(change => change.asset.startsWith('agent/'));
  const agentOnly = hasAgents && plan.changes.every(change => change.asset.startsWith('agent/'));
  const lines = [`Target: ${agentOnly ? agentTarget : plan.context.target}`];
  const changes = agentTarget ? plan.changes.map(change => ({ ...change, path: displayPath(change, agentTarget) })) : plan.changes;
  if (hasAgents && !agentOnly) lines.push(`Agent target: ${agentTarget}`);
  lines.push(`Files: ${counts(changes) || 'no changes'}`);
  if (verbose) {
    lines.push('', ...changes.map(change => change.action === 'conflict'
      ? formatConflict(change, command) : `${change.action}  ${change.path}`));
  } else {
    const directories = new Map<string, Plan['changes']>();
    for (const change of changes) {
      if (change.action === 'conflict') continue;
      const directory = agentTarget && change.asset.startsWith('agent/') ? `${path.basename(agentTarget)}/agents/`
        : change.path.includes('/') ? `${change.path.split('/')[0]}/` : './';
      if (!directories.has(directory)) directories.set(directory, []);
      directories.get(directory)!.push(change);
    }
    if (directories.size) {
      lines.push('', ...[...directories].map(([directory, changes]) => `${directory}: ${counts(changes)}`),
        'Use --verbose for individual files and full compatibility details.');
    }
    for (const change of changes) {
      if (change.action === 'conflict') lines.push('', formatConflict(change, command));
    }
  }
  return lines.join('\n').trimEnd();
}

export function completionSummary(command: string, plan: Plan): string {
  const titles: Record<string, string> = { install: 'Installation', update: 'Update', uninstall: 'Uninstall' };
  const kinds = ['skill', 'command', 'agent'];
  const assets = new Set(plan.changes.map(change => change.asset));
  const items = kinds.flatMap(kind => {
    const count = [...assets].filter(key => key.startsWith(`${kind}/`)).length;
    return count ? [`${count} ${kind}${count === 1 ? '' : 's'}`] : [];
  });
  const actions = { create: 'created', update: 'updated', remove: 'removed', unchanged: 'unchanged' } as const;
  const files = Object.entries(actions).flatMap(([action, label]) => {
    const count = plan.changes.filter(change => change.action === action).length;
    return count ? [`${count} file${count === 1 ? '' : 's'} ${label}`] : [];
  });
  return [`${titles[command] ?? command} complete`, ...items, ...(files.length ? files : ['no file changes'])].join(' · ');
}

// Inject the terminal boundary so validation, cancellation and selection can be tested without a TTY.
type PromptUI = Pick<typeof prompts, 'intro' | 'select' | 'text' | 'confirm' | 'multiselect' | 'note' | 'outro' | 'cancel'> & { bar: () => ProgressBar };

export class InteractiveFlow {
  constructor(private readonly ui: PromptUI = { ...prompts, bar: () => createBar() }) {}

  start(command: string): void { this.ui.intro(`Agent Stuff · ${command}`); }
  cancel(): void { this.ui.cancel('Cancelled. No files changed.'); }

  async harness(): Promise<string> {
    return answer(await this.ui.select({ message: 'Which AI tool do you use?',
      options: adapters.map(a => ({ value: a.id, label: harnessNames[a.id] })),
    }));
  }

  async scope(): Promise<string> {
    return answer(await this.ui.select({ message: 'Where should this be installed?', options: [
      { value: 'project', label: 'One project', hint: 'Choose an existing project directory' },
      { value: 'global', label: 'Globally', hint: 'Available across your projects' },
    ] }));
  }

  async project(source: string): Promise<string> {
    while (true) {
      const value = answer(await this.ui.text({ message: 'Project directory',
        placeholder: '/path/to/your/project (~/ is supported)', validate: validateProject,
      }));
      const directory = projectPath(value);
      if (realpathSync(directory) === realpathSync(source)) {
        const proceed = answer(await this.ui.confirm({
          message: 'This is the Agent Stuff source checkout. Install into this checkout?', initialValue: false,
        }));
        if (!proceed) continue;
      }
      return directory;
    }
  }

  async assets(catalog: Map<string, Asset>, adapter: Adapter, selected: string[] = [], conflicts: ReadonlySet<string> = new Set()): Promise<string[]> {
    const options = Object.entries(assetOptions(catalog, adapter)).flatMap(([group, items]) =>
      items.map(item => ({ ...item, label: `${group.split(' · ')[0]} › ${item.label}${conflicts.has(item.value) ? ' (file conflict)' : ''}` })));
    return answer(await this.ui.multiselect({
      message: 'Choose what to install (Space to toggle, A to select all, Enter to continue)',
      options, initialValues: selected.filter(key => options.some(item => item.value === key && !item.disabled)),
      required: true, maxItems: 12,
    }));
  }

  async companions(items: { key: string; from: string[] }[], catalog: Map<string, Asset>, adapter: Adapter,
    omitted: ReadonlySet<string> = new Set(), conflicts: ReadonlySet<string> = new Set()): Promise<string[]> {
    return answer(await this.ui.multiselect({
      message: 'Install accompanying items (deselect any to install only part)',
      options: items.map(item => ({ value: item.key, label: `${item.key}${conflicts.has(item.key) ? ' (file conflict)' : ''}`,
        hint: `with ${item.from.join(', ')} · ${adapter.check(catalog.get(item.key)!, catalog).status}` })),
      initialValues: items.map(item => item.key).filter(key => !omitted.has(key)), required: false,
    }));
  }

  async resolveInstallConflicts(): Promise<void> {
    const action = answer(await this.ui.select({ message: 'Some selected items have file conflicts', options: [
      { value: 'back', label: 'Back to selection', hint: 'Revise your selection and preview it again' },
      { value: 'cancel', label: 'Cancel installation' },
    ] }));
    if (action === 'cancel') throw new Cancelled();
  }

  compatibility(results: Compatibility[], verbose = false): void {
    this.ui.note(formatCompatibility(results, (process.stdout.columns ?? 100) - 6, verbose), 'Compatibility');
  }

  preview(plan: Plan, command: string, verbose = false): void {
    this.ui.note(formatPreview(plan, command, verbose), 'Review changes');
  }

  previewComplete(): void { this.ui.outro('Preview only. No files changed.'); }

  async confirm(message: string, initialValue = true): Promise<void> {
    if (!answer(await this.ui.confirm({ message, initialValue }))) throw new Cancelled();
  }

  async apply(command: string, plan: Plan, operation: () => Promise<void>, fillMs = 900): Promise<void> {
    const bar = this.ui.bar();
    const messages: Record<string, string> = { install: 'Installing selected items', update: 'Updating installed items', uninstall: 'Removing installed items' };
    const interrupt = () => {
      process.removeListener('SIGINT', interrupt);
      process.removeListener('SIGTERM', interrupt);
      bar.error('Operation interrupted. Run recover before retrying.');
      process.kill(process.pid, 'SIGINT');
    };
    process.on('SIGINT', interrupt);
    process.on('SIGTERM', interrupt);
    bar.start(messages[command] ?? 'Applying changes');
    const filling = this.fill(bar, fillMs);
    try {
      await operation();
      await filling;
      bar.stop(completionSummary(command, plan));
    } catch (error) {
      bar.error('Could not apply changes');
      throw error;
    } finally {
      process.removeListener('SIGINT', interrupt);
      process.removeListener('SIGTERM', interrupt);
    }
  }

  // Animate the bar left to right with an ease-out so a fast install still reads as work.
  private fill(bar: ProgressBar, duration: number): Promise<void> {
    if (duration <= 0) { bar.update(1); return Promise.resolve(); }
    return new Promise<void>(resolve => {
      const started = Date.now();
      const timer = setInterval(() => {
        const fraction = Math.min(1, (Date.now() - started) / duration);
        const eased = 1 - Math.pow(1 - fraction, 3);
        bar.update(eased);
        if (fraction >= 1) { clearInterval(timer); resolve(); }
      }, 50);
    });
  }

  complete(command: string, plan: Plan, scope: string | undefined, project: string, selectedAssets: Asset[]): void {
    const agentTarget = plan.context.agentTarget;
    const hasAgents = agentTarget && plan.changes.some(change => change.asset.startsWith('agent/'));
    const agentOnly = hasAgents && plan.changes.every(change => change.asset.startsWith('agent/'));
    const locations = [`Location: ${agentOnly ? agentTarget : plan.context.target}`];
    if (hasAgents && !agentOnly) locations.push(`Agent location: ${agentTarget}`);
    if (command === 'install') {
      const definition = (selectedAssets.find(asset => asset.definition.kind === 'skill') ?? selectedAssets[0])?.definition;
      const { kind, id } = definition ?? {};
      const tool = harnessNames[plan.context.adapter];
      const location = scope === 'project' ? path.resolve(project) : 'your project';
      const next = kind === 'skill' && plan.context.adapter === 'pi' ? `Run /skill:${id}. If Pi is already open, run /reload first.`
        : kind === 'agent' ? `Select the ${id} agent.`
        : kind === 'command' || (kind === 'skill' && plan.context.adapter === 'claude-code') ? `Run /${id}.`
        : `Ask: Use ${id} to help with your task.`;
      const primaryLaunch = plan.context.adapter === 'claude-code' && definition?.kind === 'agent' && definition.role === 'primary';
      const guidance = primaryLaunch ? [] : [`Open ${tool} in ${location}.\n${next}`];
      if (plan.context.adapter === 'claude-code') {
        for (const { definition: item } of selectedAssets) {
          if (item.kind === 'agent' && item.role === 'primary') guidance.push(`Run claude --agent ${item.id} from ${location}.`);
        }
      }
      this.ui.note(`${locations.join('\n')}\n\n${guidance.join('\n')}`, 'Next step');
      this.ui.outro('Ready to use.');
    } else {
      this.ui.outro(locations.join('\n'));
    }
  }
}
