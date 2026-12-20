# CLI và shared installer

Dành cho người cần dùng CLI chi tiết hoặc sửa installer/build. [README](../README.md)
là hướng dẫn end user. Tool điều phối public API core/adapter; installer quản lý
filesystem, selection/confirmation, manifest và recovery. Không định nghĩa lại
contract core hoặc native mapping.

## Chạy từ npm hoặc checkout

Node.js 22+ và npm; Git chỉ cần khi dùng checkout. Filesystem installer đã test trên macOS; launcher/sync
hướng tới macOS/Linux, chưa hỗ trợ Windows native.

Package chưa publish. Sau release đầu tiên, dùng CLI đã build sẵn, không cần clone
hoặc compiler trên máy người dùng:

```bash
npx agent-stuff@latest
npx agent-stuff@latest list
npx agent-stuff@latest update --agent codex --scope global --dry-run
```

Thay `@latest` bằng `@<version>` để chọn release cụ thể. Từ checkout, dùng:

```bash
npm ci
npm run build
npm test
npm run cli -- validate --source .
npm run cli -- list
npm run cli -- install
```

`bash install.sh` chuẩn bị dependencies/build rồi gọi CLI; bỏ build khi fingerprint
inputs và outputs không đổi. Npm logs chỉ hiện trên stderr nếu preparation thất bại,
không trộn vào stdout JSON. CLI dùng `@clack/prompts`
cho menu harness/scope và checkbox asset theo nhóm, có mô tả ngắn; unsupported bị
disable kèm lý do. Arrow keys di chuyển, Space chọn, Enter tiếp tục; mặc định không
chọn asset nào, A chọn tất cả compatible một cách chủ động. Project path phải nhập
rõ (hỗ trợ `~/`); path sai được nhập lại, chọn source checkout cần confirm riêng.
Preview và limitations vẫn cần review/accept trước apply. Escape/Ctrl+C hoặc từ
chối confirm báo `Cancelled. No files changed.`; install thành công gợi ý cách dùng
item đã chọn. Không có terminal hoặc dùng `--yes` thì truyền đủ flags.
`list` và `status` không prompt; `bash install.sh --help` liệt kê commands cho end
user trước commands contributor. `<command> --help` nêu flags, defaults và ví dụ
riêng.
CLI báo các flags bắt buộc còn thiếu cùng lúc; lỗi input nêu flag/value và cách sửa.
`--only` thiếu kind hoặc gõ sai gợi ý full key gần nhất; tên trùng giữa các kind
được liệt kê để người dùng chọn rõ.

Compatibility ở cả interactive và script dùng bảng Item/Support/Notes, hoặc từng dòng
khi terminal hẹp. Cột Notes chỉ hiện số tham chiếu. Phần Notes bên dưới giải thích
ảnh hưởng và liệt kê các field liên quan; giải thích chung chỉ xuất hiện một lần.
Mục **Full** vẫn có thể trỏ tới notice về metadata hiển thị bị bỏ. Notice không
cần chấp nhận trước khi cài.

Preview nêu target, tổng số file create/update/remove/unchanged và nhóm theo thư
mục đích thay vì liệt kê từng
file; conflicts luôn hiện đầy đủ nguyên nhân và cách xử lý. `--verbose` hiện từng
file với path tương đối với target và đầy đủ reason/effect cho mỗi field compatibility.
Compatibility vẫn chỉ in một lần. Apply dùng progress bar tự
render (cyan `█` fill + `░` empty, kèm %) fill từ trái sang phải với ease-out (~900ms)
để install nhanh vẫn có cảm giác hoàn tất; màu tôn trọng `NO_COLOR` và output không
TTY. Success báo số item và file created/updated/removed/unchanged trước location
và Next step. Failure dừng bar rồi giữ lỗi gốc.

```bash
npm run cli -- build --agent codex --compatible-only --out dist/codex-preview
npm run cli -- install --agent codex --scope project --project /path/to/project \
  --only skill/bdv-handoff --dry-run
```

- `--out` phải là thư mục mới. Build không cài vào personal config.
- `--source` là directory checkout/package có core; khi truyền rõ, installer ghi
  directory đó làm local source cho cả các lần update sau. Install mặc định dùng
  source cùng CLI; project đích độc lập. Tool resolve `<source>/core`; thư viện core
  chỉ nhận core root. Quy tắc source mặc định cho update ở phần lifecycle bên dưới.
- `--only` lặp được, dùng `skill/id`, `command/id`, `agent/id`. Install/build mở rộng
  `install_with` theo hướng, gồm cả companions bắc cầu và loại trùng/vòng lặp.
  Interactive cho bỏ chọn từng companion; `--no-install-with` chỉ lấy selection
  được chỉ định. Preview nêu item được chọn, đi kèm từ đâu và item bị bỏ. Thiếu helper
  trong lượt cài không chứng minh nó chưa có; workflow vẫn kiểm availability khi chạy.
  Unsupported companions chặn như item khác; user phải bỏ chọn hoặc dùng
  `--compatible-only` một cách rõ ràng. Quan hệ cài kèm không cấp quyền delegation.
- `--dry-run` chỉ preview. Bỏ flag để confirm/apply; script dùng `--yes`.
- Limited cần `--accept-limitations` sau review. `--yes` không chấp nhận thay,
  không vượt conflict/unsupported/contract mismatch. `--compatible-only` chủ động
  bỏ unsupported, báo lý do; không dùng cho update để âm thầm bỏ asset đã cài.
  Non-interactive thiếu acceptance dừng trước preview thay đổi, nhưng vẫn hiện
  compatibility; `--dry-run` vẫn preview và conflicts luôn được hiện để xử lý.

## Lifecycle và state

`list` nhóm Skills/Commands/Agents, căn cột và rút gọn mỗi item thành một dòng theo
terminal width. Summary ưu tiên `short_description`, fallback mô tả đầu tiên không
kèm activation boilerplate; không sửa portable content. `--agent` đánh dấu supported,
limited hoặc unsupported và vẫn giữ toàn bộ catalog. `list --json` trả
`{schema_version: 1, agent, items}` với description nguyên vẹn, summary và compatibility
đầy đủ, gồm `issues` và `notices` (null khi không chọn agent), cùng `install_with`. Text list ghi companions
trước summary, vẫn rút gọn theo terminal width.

`status` chỉ đọc managed manifests và so sánh hashes của tracked files; không cần
source còn tồn tại, không thay đổi files/state, locks hoặc recovery journals. Mặc
định kiểm tất cả harnesses ở project hiện tại và global; `--agent`, `--scope`,
`--project` thu hẹp/chọn đích. Output nêu target, source đã ghi, asset keys và số file
unchanged/modified/missing/unreadable, kèm path tương đối của file khác unchanged.
`--verbose` hiện mọi tracked file; file ngoài manifest không được kiểm kê.
`status --json` trả `{schema_version: 1, installations}`, gồm scope, agent, target,
manifest, source, adapter_version, assets, files và errors. `source` là path string,
object `{kind: 'package', name, version}`, hoặc null khi chưa cài. Không có manifest là
kết quả bình thường; manifest rỗng vẫn được phân biệt với chưa cài. File modified
hoặc missing không làm exit lỗi; unreadable files hoặc manifest lỗi trả exit 1 và
giữ kết quả các installation khác.

```bash
npm run cli -- list --agent claude-code
npm run cli -- status --scope project --project /path/to/project
npm run cli -- status --json
npm run cli -- update --agent codex --scope global --dry-run
npm run cli -- uninstall --agent codex --scope global --only skill/bdv-handoff --dry-run
npm run cli -- recover --agent codex --scope global --yes
```

Install thêm/cập nhật selection, không gỡ phần ngoài selection. Update mặc định dùng
selection đã ghi; `--only` chọn trong các item đã cài. Source phụ thuộc installation:

Update không mở rộng `install_with`: companions chưa có trong selection chỉ là đề
xuất; dùng install để thêm. Uninstall không tự gỡ companions khi gỡ item cha.

- Local source: đọc directory đã ghi, kể cả khi CLI được gọi qua npm. Pull thay đổi
  trong checkout trước khi update.
- Package source: dùng content của package đang được gọi, kiểm tra cùng package
  name và ghi version mới. `npx agent-stuff@latest update` chọn release mới nhất;
  CLI không tự tải release, không cần path cache cũ. CLI từ checkout yêu cầu gọi
  đúng package hoặc truyền `--source` để chủ động chuyển sang local source.
- `--source <directory>` luôn ưu tiên và chuyển source sang directory đó.

File/resource hoặc asset biến mất được lên kế hoạch remove sau preview. Catalog
rỗng là lỗi validate; muốn gỡ tất cả dùng uninstall.

Pi dùng `--agent pi`: global target `~/.pi/agent`, project target `<project>/.pi`.
Installer chưa target custom `PI_CODING_AGENT_DIR`, không sửa shared settings hoặc
cài extension. Skills ở `skills/<id>/`, commands ở `prompts/<id>.md`; ownership
validation chỉ cho command Pi dùng đường dẫn prompt này, gồm cả manifest/recovery.
Pi cần project trust để load project resources; dùng `/reload` sau khi cài trong
session đang mở. Invocation và giới hạn mapping: [README](../README.md#use-an-installed-workflow)
và [compatibility](../adapters/docs/compatibility.md).

Manifest: `<base>/.agent-stuff/installations/<scope>/<harness>.json`, base là home
hoặc project. Nó lưu target, source, adapter revision, file hashes và owner. Manifest
schema 1 giữ source path string như trước; schema 2 ghi package source object, không
ghi npm cache path. Version/source mới vẫn được commit khi file contents không đổi.
Một installation dùng một catalog, không lưu source riêng từng asset. Manifest cũ
và adapter revision 1 vẫn đọc được; uninstall/recover không cần source còn tồn tại.

Codex lưu skill trong `.agents/skills/` và agent trong `.codex/agents/`, dưới
project hoặc home theo scope. Một manifest và journal theo dõi cả hai thư mục.
`target` vẫn là `.agents` để đọc manifest skill cũ. File `agents/<id>.toml` của
Codex được định tuyến đến `.codex`. Preview và `status` hiển thị đích agent khi
có agent liên quan; `status --json` có thêm `agent_target` cho file agent đã cài.

Conflict phân biệt file đã sửa từ lúc cài, file unmanaged có sẵn (kể cả cùng nội
dung), hoặc path được ghi dưới owner khác. Preview nêu nguyên nhân, item, path tương
đối với target và cách xử lý. Một conflict chặn toàn bộ selection: không đổi file
hay state cài đặt; `--yes` không bỏ qua và không tự overwrite/adopt.

Khi chạy `install` tương tác, chọn **Back to selection** để giữ đích cài đặt và
các lựa chọn hiện tại. Bỏ chọn mục được đánh dấu `(file conflict)` trong danh sách
chính hoặc danh sách mục đi kèm, rồi xem lại preview. Installer chỉ ghi file sau
khi preview hết conflict và bạn xác nhận. Chọn **Cancel installation** để thoát
mà không thay đổi file hay trạng thái cài đặt.

Để giữ nội dung, di chuyển file conflict ra ngoài target rồi retry; với file đã
sửa, có thể khôi phục đúng nội dung lúc cài thay thế. Chỉ copy backup không giải
quyết conflict vì file gốc vẫn còn. Uninstall có thể dùng `--only` chọn item không
conflict để gỡ trước; item đã sửa vẫn được cài và tracked. Uninstall chỉ gỡ tracked
chưa sửa, giữ file lạ; có thể còn folder rỗng.

## Transaction và recovery

Installer check paths/symlinks và lock PID/host trước apply. Journal giữ file và
manifest trước/sau; ghi bằng temp + rename và sync, commit manifest cuối. Lỗi được
bắt rollback; external edit khiến rollback dừng và giữ journal.

Recover chỉ gỡ lock của process đã kết thúc trên cùng host. Manifest mới đã commit
thì hoàn tất transaction; chưa commit thì restore trạng thái trước. External edit
sau crash được giữ cùng journal để xử lý thủ công. PID tái sử dụng/host khác bị từ
chối thay vì đoán. Tests kill process thật; chưa kiểm mất điện, network filesystem
hoặc chống process cố ý đổi path giữa check/write.

## Phát triển và đóng gói

- `tool/src/cli.ts`: tương tác/dispatch; `tool/src/installation/index.ts`: plan,
  state, transaction/recovery. Test filesystem trong context tạm, không personal config.
- `tool/src/prompts.ts`: terminal UI/validation; `tests/interactive.test.ts` kiểm
  selection, cancellation, target và regression flag-driven. Smoke terminal thật
  cần kiểm phím điều hướng, Enter khi selection rỗng, path sai rồi nhập lại,
  từ chối source checkout, Escape/Ctrl+C và install thành công trong project tạm.
- Test core/adapter/lifecycle thuộc trách nhiệm tương ứng. Runtime/E2E theo
  [testing](../docs/testing.md); [verification tooling](docs/verification.md)
  quản lý hồ sơ, không chạy harness hay thay đổi file đã cài.
- Build dọn riêng output TypeScript core/adapters/tool/tests trước compile, giữ
  dist previews khác; copy core docs để API getDocs chạy độc lập.

```bash
npm pack --pack-destination /path/to/output
```

Prepack build. Gói gồm compiled modules, core skills/agents/commands, core docs qua
compiled API, adapter docs và README; không đóng gói TypeScript sources, tests,
verification records hoặc output chạy tạm. Chưa publish package.

`tests/distribution.test.ts` kiểm tarball, install/update cho mọi harness đã đăng ký ở hai
scopes, xóa source package cũ, source override và legacy path updates. Test dùng
dependency symlink để không cần registry; không chứng minh fresh npm install.
Smoke npm thật trong context tạm: chạy tarball qua `npm exec --yes --package=/path/to/agent-stuff-<version>.tgz -- agent-stuff`,
install vào project tạm, xóa cache riêng rồi chạy update từ tarball lần nữa. Dùng
HOME và `npm_config_cache` riêng để không đụng personal config/cache.

## Dùng bản cũ

Installer cũ không có manifest: file trùng đích gây conflict, cần backup/di chuyển;
không tự nhận ownership hoặc xóa cả folder skill. State thử nghiệm không có segment
`<scope>` không được tự nhập. Không dùng `npx skills add` hoặc installer cũ tải main;
chọn tag/commit bằng Git rồi chạy launcher, hoặc dùng tgz local.
