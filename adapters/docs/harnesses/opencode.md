# OpenCode: native baseline

Target: **V2**, project `.opencode`, global `~/.config/opencode`.
Adapter `opencode`, revision **5**, core contract **5**;
code `adapters/opencode/index.ts`. Docs/source đọc **2026-11-10**; binary đã kiểm
**2.2.7**, upstream commit `fedc6f208aa2bd54c1019227214568083f6380ad`.
Không duy trì tương thích V1. Version đã kiểm không là range bảo đảm;
CLI installer chưa gate client version, runtime tests/runner yêu cầu V2.

## Mapping đang dùng

- [Skills](https://opencode.ai/docs/skills/): giữ `skills/<id>/SKILL.md` và resources
  bên cạnh. ID từ path; `name` là display label, render từ `display_name` hoặc ID.
  Project có precedence cao hơn global; compatibility discovery còn nhận
  `.claude/skills` và `.agents/skills`, nên tests dùng contexts tạm.
- Adapter giữ nguyên `description` từ core, nơi giới hạn độ dài là 1–1024 ký tự.
  Skill explicit render `metadata: {opencode/autoinvoke: false}` để ẩn khỏi danh
  sách quảng bá. Skill vẫn có thể được nạp bằng ID chính xác nếu quyền cho phép,
  nên activation vẫn `limited`. Skill matching-request không sinh flag này và
  vẫn được quảng bá khi quyền cho phép.
  Xem [parser đã pin](https://github.com/anomalyco/opencode/blob/fedc6f208aa2bd54c1019227214568083f6380ad/packages/core/src/config/plugin/skill-file.ts).
- [Agents](https://opencode.ai/docs/agents/): giữ `agents/<id>.md`, body là system
  instructions; core primary/delegated map sang native primary/subagent.
  Agent không policy không sinh permission overrides; quyền do harness/môi trường.
  Agent resources chưa mapping, bị chặn. Native format và việc nạp permissions:
  [source đã pin](https://github.com/anomalyco/opencode/blob/fedc6f208aa2bd54c1019227214568083f6380ad/packages/core/src/config/plugin/agent.ts).
- [Commands](https://opencode.ai/docs/commands/): filename thành slash entry,
  `$ARGUMENTS`, `$1` và interpolation native. Adapter inline workflow/wrapper,
  chặn skill có resources hoặc native interpolation trong đường command.
- [Permissions](https://opencode.ai/docs/permissions/): ordered array
  `permissions: [{action, resource, effect}]`, last-match-wins. Adapter đặt
  catch-all deny trước read/glob/grep, edit, shell, question và subagent rules;
  write-path/helper exceptions theo sau rule mặc định. `external_directory` deny.
  `read` cũng đọc directory; không sinh action `list` cũ. `edit` gate write/edit/patch,
  `shell` thay bash, `subagent` thay task. Scoped writes vẫn yêu cầu shell deny;
  delegation allow chỉ nhận helper chỉ đọc, không shell/delegation.

Skill short_description/argument_hint và agent/command UI metadata chưa mapping,
báo limited. Trạng thái đầy đủ ở [compatibility](../compatibility.md).

## Kiểm chứng và giới hạn

Ngày **2026-11-10**, 2.2.7 đã discover skills/commands/agents ở project/global và
nạp ordered permissions, gồm scoped writes/restricted delegation trong fixtures.
Runner đã discover body và autoinvoke đúng cho explicit/matching-request ở cả scopes.
Không gọi model; chưa xác nhận V2 workflow behavior hoặc runtime enforcement.

Tests: `tests/core-adapter.test.ts`, `tests/agent-policy.test.ts`,
`tests/code-review.test.ts`, `tests/lifecycle.test.ts`, `tests/adapter-contract.test.ts`.
Runner `scripts/check-activation.mjs` dùng private server, đợi catalog và đọc API;
không dùng V1 `--pure debug skill/agent`. Cách chạy và isolation ở
[testing guide](../../../docs/testing.md#activationdiscovery-smoke-opt-in).
Installer không sửa shared OpenCode config; tests không dùng config/plugin cá nhân.

## Mốc cũ

Revision 4 target V1/core 5, dùng singular permission và description guard;
không map display_name, giới hạn rendered description 1024. Baseline skills/commands
đọc 2026-09-30; agents đọc lại 2026-11-05. Revision 5 đổi các mapping này sang V2,
giữ instructions/resources và đường dẫn. [Baseline trước V2](https://github.com/binhdv37/agent-stuff/blob/1e7418f7a771d3aa3ecc1827400ad328292d02de/adapters/docs/harnesses/opencode.md)
giữ các mốc V1 và nguồn lịch sử; [compatibility](../compatibility.md) giữ giới hạn evidence.
