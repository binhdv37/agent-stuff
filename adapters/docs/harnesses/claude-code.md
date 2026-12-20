# Claude Code: native baseline

Target: local `.claude/skills` và `.claude/agents`, global/project. Adapter
`claude-code`, revision **6**; code `adapters/claude-code/index.ts`. Nhận
core contract 7, YAML schema 1. Revision 6 thêm primary agent chạy qua `--agent`.
Skills giữ baseline **2026-09-30**; tài liệu main session và tool được đối chiếu
**2026-12-20**, không pin release. Chưa có owner workflow test cho primary agent.

## Mapping đang dùng

- Project `.claude/skills/<id>/SKILL.md`, global `~/.claude/skills/`.
- `disable-model-invocation: true` giữ explicit `/name`, ngăn tự load.
  `user-invocable: false` chỉ ẩn user entry, vẫn cho model gọi: khác semantics.
- Skill có resources, argument-hint và slash entry; command riêng vẫn là native
  capability nhưng adapter dùng skill, không sinh bản trùng.
- `allowed-tools` cấp quyền không hỏi trong turn, không là allowlist giới hạn.
  Field lạ bị bỏ qua. Không dùng nó để chứng minh read-only.
- Skill render argument_hint; display_name/short_description chưa mapping, báo notice.

Nguồn: [Skills — invocation, arguments, command equivalence](https://code.claude.com/docs/en/skills).
Tests: `tests/core-adapter.test.ts`, `tests/lifecycle.test.ts`,
`tests/adapter-contract.test.ts`. Runtime: [compatibility](../compatibility.md).

### Primary và delegated agents

- Project `.claude/agents/<id>.md`, global `~/.claude/agents/<id>.md`.
  Frontmatter có `name`, `description`; body giữ nguyên core instructions.
  Khi không policy, bỏ `tools`, `disallowedTools`, `permissionMode`: native mặc
  định kế thừa tools và permission mode theo môi trường/parent. Không cam kết
  bộ quyền giống nhau giữa các phiên.
- Chạy primary agent ở main session bằng `claude --agent <id>`. File agent dùng
  cùng thư mục native với delegated agent. Claude Code lọc `AskUserQuestion` khỏi
  subagent thông thường, nên dùng main session cho agent cần hỏi user.
- Policy chỉ đọc render `tools: [Read, Glob, Grep]`. Primary agent có
  `questions: allow` được thêm `AskUserQuestion`. Điều kiện policy nằm ở
  [compatibility](../compatibility.md#agent-policy-claude-code). Adapter không ghi
  shared settings, không set model, permissionMode hay memory.

Nguồn: [Subagent files và scopes](https://code.claude.com/docs/en/sub-agents#choose-the-subagent-scope),
[tool allowlist](https://code.claude.com/docs/en/sub-agents#restrict-which-tools-a-subagent-can-use),
[main session](https://code.claude.com/docs/en/sub-agents#invoke-subagents-explicitly),
[AskUserQuestion](https://code.claude.com/docs/en/tools-reference#askuserquestion-tool-behavior).
Repository tests kiểm file và tool list ở project/global. Chưa kiểm runtime
primary agent bằng Claude Code CLI.

## Lưu ý khi mở rộng

Những capability đã research dưới đây **chưa được adapter implement**:

- [Subagents](https://code.claude.com/docs/en/sub-agents): policy tường minh ngoài
  subset chỉ đọc và agent resources chưa mapping. Delegation restrictions và
  permissionMode khác giữa main/subagent; không suy rộng subset đã hỗ trợ.
- [Permissions](https://code.claude.com/docs/en/permissions): deny → ask → allow;
  allow cụ thể không mở broad deny. Project allow cần trust. Không dịch máy móc
  catch-all deny/allow exceptions từ OpenCode.
- [Settings](https://code.claude.com/docs/en/settings): managed → CLI → project
  local → project → user; list có thể merge. Installer hiện không sửa shared settings.

## Guidance của repo

[Memory](https://code.claude.com/docs/en/memory) đã đọc mô tả AGENTS native từ
v2.1.277, có điều kiện không có CLAUDE.md/CLAUDE.local.md ở CWD/phía trên.
Wrapper `CLAUDE.md` với `@AGENTS.md` import cùng hướng dẫn, không sao chép body.
Mốc guidance không phải target version của skill adapter; `/context` mới xác nhận
guidance thực sự load. Không suy file đúng format thành runtime success.

## Mốc cũ

Baseline revision 1 ghi ngày 2026-10-01, docs 2026-09-30. User xác nhận thủ công
nhưng thiếu binary/scope/skill. Revision 2 (2026-10-09) giữ native format, báo UI
metadata limited và gate core contract 3; discovery blocked vì thiếu CLI.
Revision 5 thêm delegated agent không policy; subagent docs đọc ngày 2026-11-05.
[Hồ sơ đầy đủ trước cleanup](https://github.com/binhdv37/agent-stuff/blob/0cbbc14/docs/harnesses/claude-code.md).
