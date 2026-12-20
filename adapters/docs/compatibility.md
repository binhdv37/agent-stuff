# Tương thích adapter

Trạng thái dưới đây là implementation hiện tại: OpenCode/Claude Code revision **5**,
Codex revision **4**, Pi revision **1**, core contract **5**, YAML schema **1**. Supported mapping không đồng nghĩa workflow đã
verified; kết quả từng stuff nằm ở [verification](../../verification/README.md).

## Hỗ trợ

| Harness | Skills | Commands | Agents |
|---|---|---|---|
| OpenCode V2 | Skills/resources, display_name; explicit activation limited | Command riêng inline skill | Primary và delegated, không policy hoặc policy được mapping |
| Codex | Skills/resources, UI metadata, invocation policy | Dùng skill tương ứng; command riêng unsupported | Unsupported |
| Claude Code | Skills/resources, slash entry, invocation policy | Dùng skill slash command; command riêng unsupported | Delegated không policy hoặc policy chỉ đọc được mapping; primary và policy khác unsupported |
| Pi 1.5.2 | Skills/resources; explicit activation limited | Prompt templates inline workflow không resources/placeholder | Unsupported |

Unsupported ở đây phản ánh adapter, không khẳng định harness thiếu capability.
`install_with` được installer xử lý trước render và có thể bị user bỏ chọn; không
thay đổi native permissions. Compatibility của từng companion vẫn được kiểm riêng.

| Field đã khai báo nhưng chưa mapping | Hệ quả |
|---|---|
| Codex: argument_hint | Không render input hint; báo limited |
| Pi skill: display_name, short_description, argument_hint; command: display_name, short_description | Không render UI/input metadata tương ứng; báo limited |
| Claude Code: display_name, short_description | Không render UI metadata; báo limited |
| OpenCode skill: short_description, argument_hint | Không render summary/input hint; báo limited |
| OpenCode agent/command: display_name, short_description; command: argument_hint | Không render UI/input hint; báo limited; command argument wrapper giữ nguyên |

Adapter OpenCode V2 giữ nguyên `description` từ core. Skill explicit dùng
`metadata.opencode/autoinvoke: false` để ẩn khỏi danh sách quảng bá. Skill vẫn
có thể được nạp bằng ID chính xác nếu quyền cho phép, nên activation vẫn
`limited`. Skill matching-request không sinh flag này và vẫn được quảng bá
khi quyền cho phép. Target đã kiểm là 2.2.7; không duy trì tương thích V1,
CLI installer chưa gate client version.
Limited cần chấp nhận trước apply. `--yes` không chấp nhận thay; `--compatible-only`
chỉ chủ động bỏ selection unsupported, không vượt contract mismatch. Installer
không sửa shared config. Xem [CLI](../../tool/README.md) cho lifecycle/conflict.

## Pi activation và commands

Pi revision 1 dùng `disable-model-invocation: true` cho explicit skills, giữ nguyên
ID, description, body và resources. Skill bị ẩn khỏi model advertisement nhưng
`/skill:<id>` vẫn nạp được. Báo limited vì yêu cầu workflow bằng ngôn ngữ tự nhiên
có thể không discover skill; ẩn advertisement không cấm đọc path đã biết.
Matching-request skills được advertise, không bảo đảm model tự chọn.

Commands render thành `prompts/<id>.md`, inline body của skill với `$ARGUMENTS` và
`argument-hint` nếu khai báo. Chặn workflow có resources hoặc cú pháp substitution
của Pi để không mất file hoặc nội dung literal. Không cần cài skill kèm để command
resource-free hoạt động. Agents/policy chưa mapping; companion unsupported vẫn
chặn selection theo quy tắc chung, không suy skill cài được thành workflow đủ helper.
Baseline, paths, trust và discovery checks: [Pi](harnesses/pi.md). Chưa owner-tested.

## Agent policy OpenCode

Khi khai báo policy, V2 dùng ordered `permissions: [{action, resource, effect}]`,
catch-all deny trước exceptions. `edit` kiểm ghi/sửa/patch, `shell` kiểm shell và
`subagent` kiểm delegation; `external_directory` bị deny:

- `solution-architect`: cấm ghi và shell; cho đọc workspace và hỏi user.
- `bdv-reviewer`, `bdv-review-refuter`, `bdv-implementer`: delegated không policy;
  không sinh permission overrides, quyền do harness/môi trường. Hướng dẫn reviewer
  không sửa file là hành vi, không phải enforcement.

`experimental-plan` và `bdv-plan-reviewer` đã retire khỏi catalog.
`delegation_targets` giới hạn helper mà agent được phép gọi, không tự cài helper.

OpenCode 2.2.7 đã nạp role và ordered permissions ở project/global qua API,
kể cả scoped writes và restricted delegation trong fixtures. Đây là kiểm
configuration, chưa có model run V2 chứng minh runtime enforcement hoặc workflow.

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
| [OpenCode V2 2026-11-10](harnesses/opencode.md) | 2.2.7: tests kiểm skill/command/agent discovery và permissions ở cả scopes; runner discover đủ explicit/matching-request với body và autoinvoke đúng. Không gọi model hoặc xác nhận owner-tested. |
| [Activation 2026-09-30](../../verification/adapters/activation-2026-09-30.json) | Codex 0.157.1/gpt-6-astra, project/global: explicit và matching control trả marker, implicit-explicit không trả marker. OpenCode 1.18.33/deepseek-flash: implicit-explicit nạp skill ở project; global không nạp trong ca đã thử. Không suy rộng thành enforcement hoặc khác biệt scope chắc chắn. |
| [Discovery 2026-10-09](../../verification/system/core-module-boundary-2026-10-09.md) | Codex 0.162.0 và OpenCode 1.18.35 cài/discover probe ở cả scopes và activation; Claude blocked vì thiếu binary. Không có model behavior mới. |
| Claude manual 2026-09-30 | User xác nhận chạy được, nhưng thiếu CLI version/scope/skill/procedure; không đủ xác nhận mọi workflow hoặc activation. |

Các lượt OpenCode V1 ở trên là lịch sử, không xác nhận model behavior của V2.
Probe không kiểm chứng từng workflow. Codex discovery không trả policy, null
không chứng minh thiếu policy. Report activation giữ cả network/quota failures;
các lượt đó không dùng để kết luận behavior. Evidence cũ không được đổi fingerprint
để thành lượt mới. Historical render hashes được giữ nguyên; test vẫn đối chiếu
paths và bytes không đổi, còn output OpenCode V2 có assertions riêng.

Nguồn/native baseline: [Codex](harnesses/codex.md),
[Claude Code](harnesses/claude-code.md), [OpenCode](harnesses/opencode.md),
[Pi](harnesses/pi.md).
Các version đã thử không là range tương thích được bảo đảm; CLI chưa gate version.
