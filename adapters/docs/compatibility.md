# Tương thích adapter

Trạng thái dưới đây là implementation hiện tại: OpenCode revision **5**,
Claude Code revision **6**, Codex revision **5**, Pi revision **1**, core contract **7**, YAML schema **1**. Supported mapping không đồng nghĩa workflow đã
verified; kết quả từng stuff nằm ở [verification](../../verification/README.md).

## Hỗ trợ

| Harness | Skills | Commands | Agents |
|---|---|---|---|
| OpenCode V2 | Skills/resources, display_name, tắt tự gọi skill | Command riêng inline skill | Primary và delegated, không policy hoặc policy được mapping |
| Codex | Skills/resources, UI metadata, invocation policy | Dùng skill tương ứng; command riêng unsupported | Delegated, kế thừa quyền của phiên cha |
| Claude Code | Skills/resources, slash entry, invocation policy | Dùng skill slash command; command riêng unsupported | Primary và delegated, không policy hoặc policy chỉ đọc; primary có thể hỏi user |
| Pi 1.5.2 | Skills/resources, tắt tự gọi skill | Prompt templates inline workflow không resources/placeholder | Unsupported |

Unsupported ở đây phản ánh adapter, không khẳng định harness thiếu capability.
`install_with` được installer xử lý trước render và có thể bị user bỏ chọn; không
thay đổi native permissions. Compatibility của từng companion vẫn được kiểm riêng.

| Field đã khai báo nhưng chưa mapping | Hệ quả |
|---|---|
| Codex skill: argument_hint | Báo notice cho input hint bị bỏ |
| Codex agent: display_name, short_description | Báo limited cho metadata hiển thị bị bỏ |
| Pi skill: display_name, short_description, argument_hint | Báo notice cho metadata bị bỏ |
| Pi command: display_name, short_description | Báo limited |
| Claude Code skill: display_name, short_description | Báo notice cho metadata bị bỏ |
| Claude Code agent: display_name, short_description | Báo limited |
| OpenCode skill: short_description, argument_hint | Báo notice cho metadata bị bỏ |
| OpenCode agent/command: display_name, short_description; command: argument_hint | Không render UI/input hint; báo limited; command argument wrapper giữ nguyên |

Adapter OpenCode V2 giữ nguyên `description` từ core. Skill explicit dùng
`metadata.opencode/autoinvoke: false` để ẩn khỏi danh sách quảng bá. Người dùng
có thể gọi bằng `@<skill-id>` khi quyền cho phép. Skill matching-request không
sinh flag này và vẫn được quảng bá
khi quyền cho phép. Target đã kiểm là 2.2.7; không duy trì tương thích V1,
CLI installer chưa gate client version.
Notice không đổi trạng thái support. Limited cần chấp nhận trước apply. `--yes` không chấp nhận thay; `--compatible-only`
chỉ chủ động bỏ selection unsupported, không vượt contract mismatch. Installer
không sửa shared config. Xem [CLI](../../tool/README.md) cho lifecycle/conflict.

## Pi activation và commands

Pi revision 1 dùng `disable-model-invocation: true` cho explicit skills, giữ nguyên
ID, description, body và resources. Skill bị ẩn khỏi model advertisement nhưng
`/skill:<id>` vẫn nạp được. Matching-request skills được advertise, không bảo đảm
model tự chọn.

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

## Codex agents

Revision 5 map delegated agents không policy hoặc resources sang TOML trong
`.codex/agents/` ở project và `~/.codex/agents/` ở global. Các agent
`bdv-implementer`, `bdv-reviewer` và `bdv-review-refuter` kế thừa quyền của phiên
cha. Primary agents như `solution-architect` và agent có policy tường minh bị
chặn vì mapping này không bảo toàn role primary hoặc quyền riêng.

Repository tests kiểm hai bundle `bdv-code-review` và `bdv-implement` ở cả hai
scope. Việc Codex thực sự giao việc cho helper thuộc owner testing.

## Agent policy Claude Code

Revision 6 render primary và delegated agents vào `.claude/agents/<id>.md` ở
project hoặc `~/.claude/agents/<id>.md` ở global. Chạy primary agent bằng
`claude --agent <id>`. Agent không khai báo policy dùng quyền theo harness và môi trường.

Policy tường minh yêu cầu `workspace_read: allow`, `workspace_write: deny`,
`shell: deny`, `delegation: deny`; `write_paths` và `delegation_targets` phải rỗng.
Allowlist gồm `Read`, `Glob`, `Grep`. `questions: allow` chỉ hỗ trợ cho primary
agent và thêm `AskUserQuestion`; delegated agent yêu cầu `questions: deny`.
Agent resources và tổ hợp policy khác bị chặn, kể cả policy rỗng vì mặc định cấm đọc.

Repository tests kiểm file, allowlist và cài đặt `solution-architect` ở cả hai
scope. Chưa chạy Claude Code CLI để kiểm quyền thực tế hoặc workflow.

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
