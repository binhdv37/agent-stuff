# Pi: native baseline

Adapter `pi`, revision **1**, core contract **5**, YAML schema **1**.
Baseline: installed `@earendil-works/pi-coding-agent` **1.5.2**; docs and compiled
loader source read **2026-11-15**. This version is a checked baseline, not a
promised version range; the CLI does not gate Pi versions.

## Native rules

- Global target `~/.pi/agent`, project target `<project>/.pi`. Skills use
  `skills/<id>/SKILL.md` and unchanged bundled resources. Pi also reads `.agents`
  skill locations, but this adapter uses Pi-specific paths to isolate ownership.
- `name` retains the core ID; `description` is unchanged, avoiding any added guard
  exceeding Pi's 1024-character limit. Names are limited to 64 characters.
- `disable-model-invocation: true` hides explicit skills from system-prompt
  advertisement. `/skill:<id> arguments` still loads them. This is limited against
  core's broader natural-language explicit request semantics and is not a read
  permission boundary. Matching-request uses `false`.
- Prompt filenames define `/<id>` commands. Templates consume `description` and
  `argument-hint`; `$ARGUMENTS` joins parsed arguments. Substitution is single-pass,
  including inside code blocks; the adapter rejects workflow bodies containing
  native placeholders and workflows with resources. Pi trims surrounding body
  whitespace on load; generated output preserves the source body bytes.
- Project resources require trust. `/reload` refreshes resources in an open
  session. The installer neither grants trust nor changes settings.
- Custom `PI_CODING_AGENT_DIR` destinations, extensions, Pi packages and agent
  runtimes are outside this revision. Do not translate roles into skills or policy
  into prompt instructions. Metadata omissions and support statuses live in
  [compatibility](../compatibility.md), not a separate support matrix here.

## Sources

Version-pinned package documents and implementation, inspected locally:

- [Skills](https://unpkg.com/@earendil-works/pi-coding-agent@1.5.2/docs/skills.md),
  [loader and advertisement filter](https://unpkg.com/@earendil-works/pi-coding-agent@1.5.2/dist/core/skills.js).
- [Prompt templates](https://unpkg.com/@earendil-works/pi-coding-agent@1.5.2/docs/prompt-templates.md),
  [argument substitution and discovery](https://unpkg.com/@earendil-works/pi-coding-agent@1.5.2/dist/core/prompt-templates.js).
- [Configuration](https://unpkg.com/@earendil-works/pi-coding-agent@1.5.2/docs/configuration.md),
  [project trust](https://unpkg.com/@earendil-works/pi-coding-agent@1.5.2/docs/security.md),
  [skill command expansion](https://unpkg.com/@earendil-works/pi-coding-agent@1.5.2/dist/core/agent-session.js).
- [Pi overview: subagents are not built in](https://unpkg.com/@earendil-works/pi-coding-agent@1.5.2/README.md).

## Checks and limits

`tests/pi.test.ts` covers rendering, activation flags, resource bytes, command
blockers, project/global CLI lifecycle, modified-file protection, prompt ownership
and journal recovery. Distribution and registry-driven CLI tests include Pi.

An opt-in test imports native loaders from a separately installed Pi package:

```bash
npm run build
AGENT_STUFF_PI_PACKAGE=/path/to/pi-coding-agent \
  node --test dist/tests/pi.test.js
```

The 1.5.2 loader check passed in both temporary scopes: explicit skills were
loaded but hidden from advertisement, matching-request skills were advertised,
and prompt commands expanded quoted/empty arguments without recursively
interpolating argument values. This check invokes no model and uses no personal
configuration. Direct loader calls do not exercise the interactive trust gate or
prove workflow behavior. Actual slash skill execution and owner workflows remain
unverified; no owner-tested claim is made.
