# Codex: native baseline

Target: Codex local, global/project. Adapter `codex`, revision **5**;
code `adapters/codex/index.ts`, core contract **7**. Baseline skill đọc docs
**2026-09-30**. Đọc lại docs custom agent ngày **2026-12-20**; chưa pin client
version cho agent mapping.

## Mapping đang dùng

- `SKILL.md` cần name/description. Project quét `.agents/skills` từ CWD lên repo
  root; global `~/.agents/skills`. Trùng tên không merge, có thể hiện cả hai.
- Explicit qua `/skills` hoặc `$skill`. `agents/openai.yaml` chứa UI metadata và
  `policy.allow_implicit_invocation`: false ngăn implicit, vẫn cho explicit;
  default true. `skills.config.enabled = false` là tắt skill, khác manual-only.
- Core activation dịch chung trong adapter; resources giữ nguyên. argument_hint
  chưa mapping và báo notice; display_name/short_description được render.
- Delegated agent không policy hoặc resources render `name`, `description` và
  `developer_instructions` thành một file TOML trong `.codex/agents/` ở project
  hoặc `~/.codex/agents/` ở global. Helper dùng quyền của phiên cha.
- Primary agent, agent có policy/quyền riêng và command riêng chưa mapping.

Nguồn: [Build skills](https://learn.chatgpt.com/docs/build-skills),
[Custom agents và quyền kế thừa](https://learn.chatgpt.com/docs/agent-configuration/subagents).
`tests/install-with.test.ts` kiểm hai bundle ở project/global, gồm preview, update,
uninstall và conflict. `tests/lifecycle.test.ts` kiểm rollback qua cả hai thư mục.
Việc Codex giao việc cho agent thuộc owner testing. Xem [compatibility](../compatibility.md).

## Lưu ý khi mở rộng

Những capability đã research dưới đây **chưa được adapter implement**:

- Quyền riêng và primary role cần mapping khác. Custom agent TOML kế thừa sandbox
  và approval của phiên cha.
- [Config](https://learn.chatgpt.com/docs/config-file/config-basic): project cần
  trust; ưu tiên CLI → project → profile → user → cloud defaults → system → built-in.
- [Permissions](https://learn.chatgpt.com/docs/permissions): profiles beta không
  trộn sandbox settings cũ; network domain rules phụ thuộc proxy.
- [Rules](https://learn.chatgpt.com/docs/agent-configuration/rules): prefix_rule
  allow/prompt/forbidden dùng quyết định chặt nhất, không last-match-wins.
- [Guidance](https://learn.chatgpt.com/docs/agent-configuration/agents-md):
  AGENTS.override ưu tiên AGENTS; project đọc root xuống CWD, budget mặc định 32 KiB.

Mở lại nguồn khi đổi mapping. Trang slash-command đã đọc là UI desktop, không là
bằng chứng command file CLI. Giữ core semantics khi thử cơ chế native khác.

## Mốc cũ

Baseline revision 1 ghi ngày 2026-10-01, docs 2026-09-30; runtime Codex 0.157.1.
Revision 2 (2026-10-09) giữ mapping, báo argument_hint limited, gate core contract 3.
Discovery mới: CLI 0.162.0, không model run. [Hồ sơ đầy đủ trước cleanup](https://github.com/binhdv37/agent-stuff/blob/0cbbc14/docs/harnesses/codex.md).
