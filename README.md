# Agent Stuff

Reusable workflows and agent roles for OpenCode, Codex, Claude Code, and Pi.

Agent Stuff helps you give your AI coding tool a repeatable way to handle tasks
such as learning a concept or handing work over to another session. Choose the
workflows you need and install them into your tool, globally or for a specific
project.

The reusable components are called **stuff**: skills provide workflows, commands
provide shortcuts to workflows, and agents provide specialized roles and working
boundaries. Your AI tool runs them using the code and context you provide.

## What you can use it for

A few examples from the collection:

| When you need to… | Try | Expected result |
|---|---|---|
| Learn a new concept | [bdv-teach](core/skills/bdv-teach/instructions.md) | Guided learning in your workspace |
| Continue work in another session | [bdv-handoff](core/skills/bdv-handoff/instructions.md) | A concise handoff document with sensitive information redacted |

These are examples, rather than a complete catalog. To see the available stuff
and descriptions from a local repository copy, run:

```bash
bash install.sh list
bash install.sh list --agent claude-code
```

You can also browse the [skills](core/skills/) and [agents](core/agents/)
before installing. With `--agent`, the catalog marks each
item as supported, limited, or unsupported for your chosen tool. Add `--json` for
complete machine-readable output.

## Supported tools

| Tool | Skills | Commands | Agents |
|---|---|---|---|
| OpenCode V2 | Supported, including display names and automatic invocation control | Separate commands | Primary and delegated agents, including implementation helpers |
| Codex | Supported, including native invocation policy | Use the corresponding skills | Delegated helpers that inherit the parent session’s permissions |
| Claude Code | Supported, also available as slash commands | Use skill slash commands | Primary and delegated agents, including read-only Solution Architect |
| Pi | Skills/resources with automatic invocation control | Native prompt templates for resource-free workflows without argument placeholders | Not mapped by this adapter |

Support describes the current adapters. The installer shows compatibility
limitations before you apply changes. OpenCode V2 hides explicit skills from
automatic discovery. Load one manually with `@<skill-id>`. The adapter targets
V2, checked with 2.2.7; V1 compatibility is not maintained.

See [compatibility](adapters/docs/compatibility.md) for details and version baselines, and
[owner-testing records](verification/README.md) for confirmed use and known issues.
Installation checks and owner workflow testing are separate; an absent owner record
does not mean installation is unsupported.

## Get started

You need **Node.js 22+**, **npm**, and the AI tool you want to use.
The filesystem installer is tested on macOS; its launcher and filesystem
operations are intended for macOS/Linux.

**npm publication is pending.** After the first release, install without cloning
or building the repository:

```bash
npx agent-stuff@latest
```

Until then, or to work from a local repository copy, you also need Git:

```bash
git clone https://github.com/binhdv37/agent-stuff.git
cd agent-stuff
bash install.sh
```

Follow the prompts to choose your AI tool, where to install, and the stuff you
want, then confirm installation.

Some items declare companions through `install_with`. The installer selects these
by default and shows which item brought them in; you can deselect any companion.
For flag-driven installs, use `--no-install-with` to install only your explicit
selection. Omitting a helper does not make a workflow standalone: it must already
be available when that workflow runs. Installation does not grant delegation rights.

For a specific published version, replace `@latest` with `@<version>`. For a local
repository copy, check out the desired tag or commit before running the launcher.
The launcher reuses an up-to-date build and only shows npm logs if preparation fails.

## Use an installed workflow

For example, to hand work over to a new session with Codex:

1. Run the installer using either method above, choose `codex` and `project`, and
   enter the path to your project.
2. Select `skill/bdv-handoff`, review the preview, and confirm installation.
3. Open a new Codex session in that project. When you're ready to hand off work
   from that session, make an explicit request:

```text
Use bdv-handoff to summarize this conversation for a new session that will finish
the API migration.
```

For other skills, explicitly name the workflow and describe the target or outcome
you want. Most skills require explicit invocation; check the selected skill's
`definition.yaml` for its activation policy. Claude Code also exposes skills as
slash commands; OpenCode supports separately defined commands.

For Codex, `skill/bdv-code-review` and `skill/bdv-implement` select their helper
agents by default. Open a new session in the target project after installing and
ask Codex to use the workflow with its helpers. The helpers inherit the parent
session’s permissions. The Codex adapter does not install `agent/solution-architect`.

For Claude Code, install `agent/solution-architect`, then start a new session
with `claude --agent solution-architect`. For a project install, run it from the
target project. Solution Architect can read the workspace and ask structured
questions. Its tool list excludes writes, shell commands, and delegation.

For Pi (baseline 1.5.2), invoke a skill with `/skill:<id>`, for example
`/skill:bdv-handoff Finish the API migration.` Run `/reload`
if Pi is already open, and approve project trust when using a project installation.
Explicit-only skills are hidden from model advertisement, so a natural-language
request alone may not discover them. Commands use `/<id>` prompt templates.
Pi agents are not mapped; workflows requiring helpers need those helpers available
through a separate integration. Global installs target `~/.pi/agent`, not a custom
`PI_CODING_AGENT_DIR`; project installs target `.pi`.

## Preview, update, and remove

The following commands use npm after publication. From a local repository copy,
replace `npx agent-stuff@latest` with `bash install.sh`.

To see installed assets and locally modified or missing files in a project:

```bash
npx agent-stuff@latest status --scope project --project /path/to/backend
```

Without filters, `status` checks all tools in the current project and global scope.
Use `--agent codex` to narrow the tool, `--verbose` to show every tracked file, or
`--json` for scripts. Status only reads managed installation state and files; it
does not need the original source directory.

Preview a specific installation without changing the target project:

```bash
npx agent-stuff@latest install --agent codex --scope project \
  --project /path/to/backend --only skill/bdv-handoff --dry-run
```

For the same project, preview an update or removal:

```bash
npx agent-stuff@latest update --agent codex --scope project \
  --project /path/to/backend --dry-run

npx agent-stuff@latest uninstall --agent codex --scope project \
  --project /path/to/backend --dry-run
```

Remove `--dry-run` to review and confirm applying the changes. For a global
installation, use `--scope global` and omit `--project`.

- **npm installs:** update uses the content bundled with the package version you
  invoke. `@latest` selects the latest published release; `@<version>` selects a
  specific release. Clearing the npm cache does not break future updates.
- **Local-repository installs:** update reads the recorded directory, even when
  invoked through npm. Pull newer changes in that directory first.
- **Explicit source:** `--source /path/to/checkout` switches the installation to
  that local directory for this and future updates.

Update preserves the installed selection and suggests newly declared companions
without adding them. Run `install` to add companions. Removing an item does not
automatically remove its companions; select those separately if needed.

For scripted installation, provide the selection flags and `--yes`. Items
reported as limited also require `--accept-limitations` after you review them.
`--yes` does not accept limitations or bypass file conflicts. Run
`npx agent-stuff@latest --help` for available options.

### Common installation issues

- **Unsupported selection:** choose items supported by your tool, or use
  `--compatible-only` when installing to select only compatible items. Compatible
  items may still have limitations that need your acceptance.
- **File conflict:** existing unmanaged files, including files from the old
  installer, are preserved. Back up and move conflicting files before retrying;
  the installer does not automatically adopt them or overwrite local edits.
- **Locally edited installed files:** update and uninstall stop when they would
  overwrite or remove modified files. Preserve your edits before resolving the
  conflict. Unrelated files are left in place.
- **Interrupted installation:** run `npx agent-stuff@latest recover` (or
  `bash install.sh recover` from a local repository copy) with the same
  `--agent`, `--scope`, and project path as the interrupted operation.

## How it works

Agent Stuff keeps shared workflow content in `core/`. An adapter translates it
into files your chosen tool understands, and the installer places and tracks
those files in global or project scope. Your AI tool discovers the installed
content and runs the workflows. You can install only what you need and manage
those files later through the same CLI.

## Further reading

- [Compatibility and limits](adapters/docs/compatibility.md)
- [CLI and recovery details](tool/README.md)
