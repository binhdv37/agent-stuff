# Tương thích adapter

Trạng thái dưới đây là implementation hiện tại: OpenCode/Codex revision **4**,
Claude Code revision **5**, core contract **5**, YAML schema **1**. Supported mapping không đồng nghĩa workflow đã
verified; kết quả từng stuff nằm ở [verification](../../verification/README.md).

## Hỗ trợ

| Harness | Skills | Commands | Agents |
|---|---|---|---|
| OpenCode V1 | Skills/resources; explicit activation limited | Command riêng inline skill | Primary và delegated, không policy hoặc policy được mapping |
| Codex | Skills/resources, UI metadata, invocation policy | Dùng skill tương ứng; command riêng unsupported | Unsupported |
| Claude Code | Skills/resources, slash entry, invocation policy | Dùng skill slash command; command riêng unsupported | Delegated không policy hoặc policy chỉ đọc được mapping; primary và policy khác unsupported |

Unsupported ở đây phản ánh adapter, không khẳng định harness thiếu capability.
`install_with` được installer xử lý trước render và có thể bị user bỏ chọn; không
thay đổi native permissions. Compatibility của từng companion vẫn được kiểm riêng.

| Field đã khai báo nhưng chưa mapping | Hệ quả |
|---|---|
| Codex: argument_hint | Không render input hint; báo limited |
| Claude Code: display_name, short_description | Không render UI metadata; báo limited |
| OpenCode: display_name, short_description, argument_hint | Không render UI/input hint; báo limited; command argument wrapper giữ nguyên |

OpenCode explicit-only dùng description guard, không có native enforcement trong
adapter. Một lượt model đã tự nạp skill dù explicit; không gọi guard là bảo đảm.
Limited cần chấp nhận trước apply. `--yes` không chấp nhận thay; `--compatible-only`
chỉ chủ động bỏ selection unsupported, không vượt contract mismatch. Installer
không sửa shared config. Xem [CLI](../../tool/README.md) cho lifecycle/conflict.

## Agent policy OpenCode

Khi khai báo policy, V1 dùng singular `permission`, catch-all deny trước exceptions:

- `solution-architect`: cấm ghi và shell; cho đọc workspace và hỏi user.
- `bdv-reviewer`, `bdv-review-refuter`, `bdv-implementer`: delegated không policy;
  không sinh permission overrides, quyền do harness/môi trường. Hướng dẫn reviewer
  không sửa file là hành vi, không phải enforcement.

`experimental-plan` và `bdv-plan-reviewer` đã retire khỏi catalog. Policy giới hạn
model delegation, không cấm user gọi helper trực tiếp.

OpenCode 1.18.32/1.18.33 đã nạp role/tool/permission qua debug runtime. Chưa có
phiên model đầy đủ chứng minh tạo plan và từ chối ghi ngoài plan directory.

## Agent policy Claude Code

Revision 5 render delegated agent thành `.claude/agents/<id>.md` ở project hoặc
`~/.claude/agents/<id>.md` ở global. Agent không policy không có tools allowlist,
disallowedTools hoặc permissionMode; quyền/tools theo harness và môi trường.
Với policy tường minh, chỉ hỗ trợ workspace_read allow; workspace_write, shell,
questions và delegation deny, không write_paths/delegation_targets/resources.
Subset này giữ `tools: [Read, Glob, Grep]`; tổ hợp khác vẫn bị chặn.

Bỏ policy không bảo đảm read-only hay cho phép mọi tool. Policy rỗng vẫn deny mặc
định và Claude Code chặn vì không cho đọc. Codex agent vẫn unsupported; skills
đơn lẻ có thể render nhưng không chứng minh workflow có đủ helper.
Mapping và installation checks không đồng nghĩa owner-tested workflow.

## Phạm vi bằng chứng

| Lượt | Quan sát và giới hạn |
|---|---|
| [Activation 2026-09-30](../../verification/adapters/activation-2026-09-30.json) | Codex 0.157.1/gpt-6-astra, project/global: explicit và matching control trả marker, implicit-explicit không trả marker. OpenCode 1.18.33/deepseek-flash: implicit-explicit nạp skill ở project; global không nạp trong ca đã thử. Không suy rộng thành enforcement hoặc khác biệt scope chắc chắn. |
| [Discovery 2026-10-09](../../verification/system/core-module-boundary-2026-10-09.md) | Codex 0.162.0 và OpenCode 1.18.35 cài/discover probe ở cả scopes và activation; Claude blocked vì thiếu binary. Không có model behavior mới. |
| Claude manual 2026-09-30 | User xác nhận chạy được, nhưng thiếu CLI version/scope/skill/procedure; không đủ xác nhận mọi workflow hoặc activation. |

Probe không kiểm chứng từng workflow. Codex discovery không trả policy, null
không chứng minh thiếu policy. Report activation giữ cả network/quota failures;
các lượt đó không dùng để kết luận behavior. Evidence cũ không được đổi fingerprint
để thành lượt mới. Refactor revision 2 giữ native bytes (67 hashes đối chiếu trong
test), nhưng render regression không phải runtime evidence.

Nguồn/native baseline: [Codex](harnesses/codex.md),
[Claude Code](harnesses/claude-code.md), [OpenCode](harnesses/opencode.md).
Các version đã thử không là range tương thích được bảo đảm; CLI chưa gate version.
