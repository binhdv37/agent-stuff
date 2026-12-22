# Agent Stuff

Reusable workflows and agent roles for OpenCode, Codex, Claude Code, and Pi.

This is my personal collection of workflows and agent roles, including ones I create and ones I adopt or adapt from other creators.

Choose skills for repeatable tasks, commands for shortcuts to workflows, or
agents for specialized roles. The installer converts your selections into files
your existing AI coding tool can use and installs them for a single project or
globally. Your tool loads the installed files and runs the workflows in your
session.

## Get started

On macOS or Linux, you need Bash, Git, Node.js 22 or newer, npm, and the AI coding
tool you want to use. The filesystem installer has been tested on macOS.

```bash
git clone https://github.com/binhdv37/agent-stuff.git
cd agent-stuff
bash install.sh
```

Follow the prompts to choose your tool, installation scope, and the items you
want. Review the preview and confirm the installation.

## What you can use it for

- [Code Review](core/skills/bdv-code-review/instructions.md) reviews code changes before merging and can verify the findings.
- [Grill Me](core/skills/bdv-grill-me/instructions.md) pressure-tests a plan or design with focused questions.

List the available skills, commands, and agents from the checkout.

```bash
bash install.sh list
```

## Use an installed workflow

1. In the installer, choose Codex and project scope, then enter the target
   project's path.
2. Select `skill/bdv-grill-me`, review the preview, and confirm.
3. Open a new Codex session in that project and try this request.

   > Use `$bdv-grill-me` to grill me on my plan to move email delivery to a background queue. Ask one question at a time.

For invocation in each tool, see the [compatibility guide](adapters/docs/compatibility.md).

## Supported tools

- OpenCode V2
- Codex
- Claude Code
- Pi

Support for skills, commands, and agent roles varies by tool. See the
[compatibility guide](adapters/docs/compatibility.md).

## Manage installed workflows

The installer can preview changes, check installation status, update or remove
installed items, and recover interrupted operations. See the
[CLI and recovery guide](tool/README.md).
