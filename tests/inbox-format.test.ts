import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const inboxPath = 'inbox/inbox.md';
const title = '# External Stuff Inbox';
const fields = ['Source', 'Summary', 'Try'];

function checkInbox(markdown: string): void {
  const lines = markdown.split(/\r?\n/);
  assert.equal(lines[0], title, `${inboxPath}:1 must start with "${title}"`);

  const content = lines.map((text, index) => ({ text, number: index + 1 }))
    .slice(1)
    .filter(({ text }) => text.trim())
    .values();
  const names = new Set<string>();
  let previous = '';

  for (const heading of content) {
    const name = /^## (\S.*)$/.exec(heading.text)?.[1]?.trim();
    const location = `${inboxPath}:${heading.number}`;
    const context = previous ? ` after "${previous}"` : '';
    assert.ok(name, `${location} expected a candidate heading${context}`);
    const key = name.toLowerCase();
    assert.ok(!names.has(key), `${location} duplicate candidate heading "${name}"`);
    names.add(key);

    for (const field of fields) {
      const line = content.next().value;
      const prefix = `- **${field}** `;
      assert.ok(
        line?.text.startsWith(prefix) && line.text.slice(prefix.length).trim(),
        `${inboxPath}:${line?.number ?? lines.length} "${name}" expected a nonempty ${field} field`,
      );
    }
    previous = name;
  }
}

const example = [
  '## Example candidate',
  '',
  '- **Source** Original idea',
  '- **Summary** Example summary',
  '- **Try** Example trial',
].join('\n');

test('the external stuff inbox uses the required entry format', async () => {
  checkInbox(await readFile(inboxPath, 'utf8'));
});

test('the inbox format accepts a new candidate and rejects malformed entries', () => {
  const withEntry = `${title}\n\n${example}`;
  assert.doesNotThrow(() => checkInbox(withEntry));
  assert.throws(() => checkInbox(withEntry.replace(title, '# Bookmarks')), /inbox\.md:1/);
  assert.throws(() => checkInbox(withEntry.replace('- **Summary** Example summary\n', '')), /inbox\.md:6 "Example candidate" expected a nonempty Summary/);
  assert.throws(() => checkInbox(withEntry.replace('Example trial', ' ')), /expected a nonempty Try/);
  assert.throws(() => checkInbox(withEntry.replace('**Source**', '**Try**')), /expected a nonempty Source/);
  assert.throws(() => checkInbox(`${withEntry}\n- **Try** Another trial`), /expected a candidate heading after "Example candidate"/);
  assert.throws(() => checkInbox(`${withEntry}\n\n${example.toLowerCase()}`), /duplicate candidate heading "example candidate"/);
});
