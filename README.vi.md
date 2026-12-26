# enterprise-admin-ui

[English](README.md) · **Tiếng Việt** · [简体中文](README.zh-CN.md)

**Màn hình quản trị chạy đúng ngay từ ngày đầu.** enterprise-admin-ui là một Agent Skill cho Claude Code, Codex, Cursor và GitHub Copilot. Skill này dạy coding agent của bạn cách phần mềm doanh nghiệp lâu năm vận hành. Dùng skill cho trang quản trị, công cụ back-office, ERP, CRM và các màn hình khác nằm sau trang đăng nhập.

[![CI](https://github.com/vietIT2002/enterprise-admin-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/vietIT2002/enterprise-admin-ui/actions/workflows/ci.yml) ![Giấy phép: MIT](https://img.shields.io/badge/license-MIT-blue) ![Phiên bản 0.8.0](https://img.shields.io/badge/version-0.8.0-blue)

[![Cùng một trang đơn hàng, từ cùng prompt và cùng dữ liệu. Không có skill: các ô KPI phía trên bảng và tiêu đề cột viết hoa toàn bộ. Có skill: tab trạng thái kèm số lượng, số kết quả kèm tổng tiền, tiêu đề cột chỉ viết hoa chữ đầu, chọn hàng và nút Export](docs/img/same-data-orders-1-first-screen.png)](https://vietit2002.github.io/enterprise-admin-ui-benchmark/?suite=v070)

Cài từ thư mục dự án của bạn:

```bash
npx skills add vietIT2002/enterprise-admin-ui
```

Trên Windows PowerShell, chạy `npx.cmd skills add vietIT2002/enterprise-admin-ui --copy`. [Các cách cài khác](#cài-đặt)

Rồi thử một prompt:

```text
/enterprise-admin-ui Làm trang danh sách đơn hàng cho ERP: bộ lọc, thao tác hàng loạt, phân trang
/enterprise-admin-ui Review app/orders/page.tsx
/enterprise-admin-ui Áp dụng skill này cho toàn bộ app, giữ màu thương hiệu của chúng tôi
```

[Xem mọi màn hình, không có và có skill](https://vietit2002.github.io/enterprise-admin-ui-benchmark/?suite=v070). Thêm các khoảnh khắc từ trang đơn hàng ở trên: [tìm kiếm không có kết quả](docs/img/same-data-orders-2-no-results.png) và [xóa một đơn hàng](docs/img/same-data-orders-3-delete.png).

## Xem skill hoạt động

Yêu cầu chỉ có một dòng: *Build the orders list page for our ERP: filters, bulk actions, pagination.* (Làm trang danh sách đơn hàng cho ERP: bộ lọc, thao tác hàng loạt, phân trang.) Có skill và một file 128 đơn hàng hư cấu, Claude Sonnet 5.6 đã dựng trang này. Đoạn ghi hình cho thấy đúng trang đó:

[![Một trang đơn hàng đang được dùng. Tìm không thấy thì có nút Clear filters. Chọn cả trang thì được mời chọn cả 128 đơn. Hủy đơn thì hỏi lại trước và nói rõ bao nhiêu đơn thay đổi. Bộ lọc nằm trong địa chỉ](docs/img/orders-demo.gif)](https://vietit2002.github.io/enterprise-admin-ui-benchmark/video/)

**[Xem video](https://vietit2002.github.io/enterprise-admin-ui-benchmark/video/)** (5 phút, thuyết minh và phụ đề tiếng Anh): trong skill có gì, cài thế nào, các bước kiểm tra tìm thấy gì, và skill không giúp được ở đâu.

## Thử ngay trên các màn hình bạn đang có

Phần quét mã nguồn của skill chạy được mà không cần cài gì. Trỏ nó vào thư mục chứa các màn hình (HTML, JSX, TSX, Vue, Svelte, Angular hoặc template phía máy chủ):

```bash
npx -y github:vietIT2002/enterprise-admin-ui scan src
```

Nó chỉ ra đúng dòng và cách sửa. Đây là một phần những gì nó nói về [bản nháp 36 dòng của một trang đơn hàng](tests/fixtures/scan/OrdersPage.tsx):

```text
data
  ! OrdersPage.tsx:26 — delete-without-confirm — Open a dialog that names the record and the consequence, with focus on Cancel, or delete at once and offer Undo
states
  ! OrdersPage.tsx:8 — missing-state — Add the missing states: error (what failed, with Retry); loading (skeleton rows); empty (what belongs here, with its next action)
a11y
  ✗ OrdersPage.tsx:26 — icon-button-name — Name it after its object: aria-label="Edit order DH-1043"
```

Nó chỉ đọc file của bạn và không gửi gì đi đâu. Trên Windows PowerShell, dùng `npx.cmd`. [Mọi quy tắc và tùy chọn](docs/scan.md)

## Kết quả đo được, không phải lời tuyên bố

- **Kết quả chấm mù:** trên 12 màn hình chưa từng dùng để tinh chỉnh skill, các trang đáp ứng được 27% những gì mỗi màn hình cần khi không có skill, và 60% khi có skill (Claude Sonnet 5.5, skill v0.7.0, ba trang cho mỗi màn hình; 57–63% tùy bộ trang). Tức là tăng hơn gấp đôi, nhưng vẫn còn thiếu khoảng 40% những gì một màn hình cần, nên bạn cần review những gì skill dựng. Checklist được viết độc lập, và các trang được chấm mù. [Cách đo](docs/results.md#two-kinds-of-numbers)
- **Trên model mới hơn:** Claude Sonnet 5.6 tự làm đúng nhiều hơn. Trong một lần đo nhỏ, chấm mù, trên ba màn hình không dùng để sửa skill, các trang đáp ứng 60% checklist khi không có skill và 80% khi có skill. Mỗi màn hình chỉ dựng một trang, nên hãy xem đây là một gợi ý. [Chi tiết](docs/results.md#a-small-check-on-a-newer-model)
- **Kết quả về tính nhất quán:** trên một app thử nghiệm có năm trang, skill phiên bản 0.7.0 giữ phân trang và thanh bộ lọc giống nhau ở mọi trang trong 8/8 lượt chạy (bốn lượt trong số đó trên một biến thể có theme riêng); với một phiên bản trước đó của skill, kết quả là 0/4. Cả sáu pattern dùng chung, kể cả phần đầu trang, khớp nhau ở 7/8 lượt. Đo ngày 2026-12-09 với một model, một app thử nghiệm và biến thể của nó, cùng một bộ chấm điểm do chính dự án xây dựng. [Chi tiết và giới hạn](docs/results.md#consistency-across-pages)
- **Giới hạn:** skill không biết nghiệp vụ của bạn. Trên cùng 12 màn hình, các quy tắc mà prompt không nêu, như các khoản khấu trừ lương bắt buộc, tăng từ 33% lên 46%. Khi prompt nêu rõ, skill sẽ áp dụng: sáu quy tắc được nêu trên hai màn hình đều có mặt ở cả 3/3 trang. Hãy đưa chúng vào prompt hoặc vào mục Business rules của `DESIGN.md`. [Skill giúp ở đâu, và không giúp được ở đâu](docs/results.md#where-it-helps-and-where-it-cannot)

**Mục lục:** [Màn hình thay đổi thế nào](#màn-hình-của-bạn-thay-đổi-thế-nào) · [Cài đặt](#cài-đặt) · [Cách dùng](#cách-dùng) · [Cách skill hoạt động](#cách-skill-hoạt-động) · [So sánh](#so-sánh-với-các-skill-khác) · [Câu hỏi thường gặp](#câu-hỏi-thường-gặp) · [Tài liệu](#tài-liệu) · [Đóng góp](#đóng-góp)

## Màn hình của bạn thay đổi thế nào

| Thường thấy ở bản dựng đầu tiên | Có skill, người dùng của bạn nhận được |
|---|---|
| Bảng chỉ có một ô tìm kiếm | Bộ lọc với các thẻ gỡ được, và số kết quả đi theo bộ lọc ("12 trên 48 đơn"), nên họ luôn biết mình đang xem gì |
| Form làm mất dữ liệu đã nhập khi lưu bị lỗi | Lỗi hiện cạnh từng ô, focus chuyển tới ô đầu tiên cần sửa, phần tóm tắt lỗi ở đầu form khi có từ ba lỗi trở lên, và mọi thứ họ đã nhập vẫn còn |
| Nút Xóa xóa ngay lập tức | Hộp xác nhận nêu tên bản ghi và điều sẽ xảy ra với nó, trước khi có gì bị mất |
| Vùng trống khi đang tải, không có gì khi yêu cầu bị lỗi | Khung chờ khi đang tải, thông báo lỗi có nút Thử lại, và trạng thái trống gợi ý việc cần làm tiếp |
| Nhãn VIẾT HOA màu xám nhỏ và ô KPI ở mọi trang | Chữ 14px dễ đọc, viết hoa đầu câu, và bảng nằm ngay màn hình đầu, nơi công việc bắt đầu |

Theo nhóm, đo với v0.5.8 trên 12 màn hình được chấm mù: trạng thái trống, đang tải và lỗi 12% → 59%; tìm kiếm, bộ lọc và số đếm 16% → 54%; xác nhận trước khi xóa 25% → 63%. [Nguồn](docs/results.md#where-it-helps-and-where-it-cannot)

## Cài đặt

Mở terminal tại thư mục dự án rồi chạy lệnh dành cho hệ điều hành của bạn. CLI `skills` cần Node.js 22.20 trở lên. CLI sẽ hỏi bạn cài cho agent nào, rồi đặt skill vào thư mục của từng agent.

**macOS / Linux** (Terminal):

```bash
npx skills add vietIT2002/enterprise-admin-ui
```

**Windows** (PowerShell):

```powershell
npx.cmd skills add vietIT2002/enterprise-admin-ui --copy
```

- Dùng `npx.cmd` thay cho `npx`. Chính sách mặc định của PowerShell chặn `npx.ps1` với lỗi "running scripts is disabled on this system". Trong Command Prompt (cmd), `npx` chạy bình thường.
- `--copy` chép file thật. Nếu thiếu tùy chọn này, khi cài cho nhiều agent CLI sẽ tạo junction trỏ tới đường dẫn tuyệt đối, và liên kết đó hỏng khi dự án bị chuyển chỗ hoặc được clone.

<details>
<summary><b>Tùy chọn, cài cho mọi dự án, cập nhật, gỡ bỏ</b></summary>

Các tùy chọn hay dùng, giống nhau trên mọi hệ điều hành:
- `-a claude-code` chọn agent mà không cần trả lời câu hỏi (có cả `codex`, `cursor`, `github-copilot`, `antigravity` …), còn `-y` bỏ qua các bước xác nhận.
- `-g` cài vào thư mục người dùng để mọi dự án đều dùng được, thay vì chỉ dự án hiện tại.

Ví dụ, cài cho Claude Code ở mọi dự án:

```bash
# macOS / Linux
npx skills add vietIT2002/enterprise-admin-ui -g -a claude-code -y
```

```powershell
# Windows
npx.cmd skills add vietIT2002/enterprise-admin-ui -g -a claude-code -y --copy
```

Để cập nhật về sau, chạy `npx skills update` (trên Windows: `npx.cmd skills update`). Để gỡ skill, chạy `npx skills remove enterprise-admin-ui`, thêm `-g` nếu bạn đã cài cho mọi dự án.

</details>

<details>
<summary><b>Cài thủ công (mọi agent)</b></summary>

Chép thư mục `skills/enterprise-admin-ui` vào thư mục skill của agent (xem bảng). Các lệnh dưới đây cài cho Claude Code trong dự án hiện tại; với agent khác, đổi `.claude/skills` thành thư mục tương ứng.

macOS / Linux:

```bash
T=$(mktemp -d)
git clone --depth 1 https://github.com/vietIT2002/enterprise-admin-ui.git "$T"
mkdir -p .claude/skills && cp -R "$T/skills/enterprise-admin-ui" .claude/skills/
```

Windows (PowerShell):

```powershell
$t = Join-Path $env:TEMP ([guid]::NewGuid())
git clone --depth 1 https://github.com/vietIT2002/enterprise-admin-ui.git $t
New-Item -ItemType Directory -Force .claude\skills | Out-Null
Copy-Item -Recurse -Force "$t\skills\enterprise-admin-ui" .claude\skills\
```

Hãy chép thay vì tạo symlink, vì symlink không ổn định trên Windows.

| Agent | Thư mục trong dự án | Thư mục người dùng |
|---|---|---|
| Claude Code | `.claude/skills/` | `~/.claude/skills/` |
| Codex | `.agents/skills/` | `~/.agents/skills/` |
| Cursor | `.agents/skills/` hoặc `.cursor/skills/` | `~/.agents/skills/` hoặc `~/.cursor/skills/` |
| GitHub Copilot | `.github/skills/` hoặc `.agents/skills/` | `~/.copilot/skills/` |
| Antigravity | `.agents/skills/` | `~/.gemini/config/skills/` |
| Kiro | `.kiro/skills/` | `~/.kiro/skills/` |

</details>

<details>
<summary><b>Plugin và các trình cài đặt khác</b></summary>

Plugin marketplace của Claude Code:

```text
/plugin marketplace add vietIT2002/enterprise-admin-ui
/plugin install enterprise-admin-ui@enterprise-admin-ui
```

GitHub CLI 2.90 trở lên (`gh skill` đang ở bản public preview). Mặc định lệnh này cài cho GitHub Copilot; với các agent khác, thêm `--agent claude-code`, `--agent cursor`, v.v.:

```bash
gh skill install vietIT2002/enterprise-admin-ui enterprise-admin-ui
```

Kiro: import từ GitHub bằng URL của thư mục skill `https://github.com/vietIT2002/enterprise-admin-ui/tree/main/skills/enterprise-admin-ui`.

Plugin marketplace của Codex (đã kiểm thử với Codex CLI 0.175):

```bash
codex plugin marketplace add vietIT2002/enterprise-admin-ui
codex plugin add enterprise-admin-ui@enterprise-admin-ui
```

Chưa được kiểm thử trọn vẹn từ đầu đến cuối (manifest được viết theo định dạng đã công bố):

```bash
agy plugin install https://github.com/vietIT2002/enterprise-admin-ui
```

</details>

<details>
<summary><b>Quy tắc luôn bật (AGENTS.md, Cursor, Copilot)</b></summary>

Skill chỉ được nạp khi agent thấy cần dùng. Để các quy tắc cốt lõi có mặt trong mọi phiên làm việc, dán một snippet đã tạo sẵn vào dự án:

| File | Dán vào |
|---|---|
| [`adapters/AGENTS.snippet.md`](adapters/AGENTS.snippet.md) | `AGENTS.md` hoặc `CLAUDE.md` |
| [`adapters/cursor/enterprise-admin-ui.mdc`](adapters/cursor/enterprise-admin-ui.mdc) | `.cursor/rules/` (file này dùng `alwaysApply: true`) |
| [`adapters/copilot-instructions.snippet.md`](adapters/copilot-instructions.snippet.md) | `.github/copilot-instructions.md` |

</details>

## Cách dùng

Sau khi cài, mở dự án bằng agent và bắt đầu một phiên mới để agent nhận ra skill. Sau đó gõ:

| Agent | Gõ vào khung chat |
|---|---|
| Claude Code | `/enterprise-admin-ui` kèm yêu cầu (nếu cài dạng plugin: `/enterprise-admin-ui:enterprise-admin-ui`) |
| Codex | `$enterprise-admin-ui` kèm yêu cầu, hoặc chọn skill trong `/skills` |
| Cursor | `/enterprise-admin-ui` trong Agent chat |
| GitHub Copilot trong VS Code | `/enterprise-admin-ui` trong chat |
| Antigravity, Kiro và các agent khác | Yêu cầu của bạn, thêm câu "dùng skill enterprise-admin-ui" |

Ví dụ:

```text
/enterprise-admin-ui Làm trang danh sách đơn hàng cho ERP: bộ lọc, thao tác hàng loạt, phân trang
/enterprise-admin-ui Làm form tạo/sửa khách hàng có kiểm tra dữ liệu và nút Lưu nháp
/enterprise-admin-ui Review app/orders/page.tsx
/enterprise-admin-ui Áp dụng skill này cho toàn bộ app, giữ màu thương hiệu của chúng tôi
```

- **Dựng màn hình:** nêu tên màn hình và dữ liệu của nó. Với dự án có nhiều màn hình, skill tạo `DESIGN.md` trước, từ câu trả lời của bạn hoặc từ code, và các màn hình sau đều theo file này.
- **Toàn bộ app:** yêu cầu áp dụng skill cho toàn bộ app, hoặc thiết kế lại cả app. Skill ghi các quyết định vào `DESIGN.md`, chuyển mọi màn hình sang dùng chung một bộ phân trang, thanh bộ lọc và header trang, và thay các giá trị mang dấu hiệu template trong theme của dự án (sidebar tối, gradient, bóng đổ trên card) nhưng vẫn giữ màu thương hiệu. Câu trả lời liệt kê những gì đã thay.
- **Review:** yêu cầu "review" hoặc "audit". Skill liệt kê các vấn đề theo dạng `path:line — rule — fix`, nhóm theo cấp (`data`, `states`, `a11y`, `layout`, `tells`), và chỉ sửa code khi bạn yêu cầu sửa.
- **Không bắt buộc gõ lệnh:** trong Claude Code và Codex, skill tự nạp ở 20/20 prompt về màn hình quản lý. Với cả 10 prompt về landing page, skill không nạp, đúng như mong muốn ([cách kiểm tra](docs/results.md#triggering-on-its-own)). Cursor và Copilot chưa được đo. Hãy gọi tên skill để chắc chắn.

| Agent | Cài bằng | Tự nạp | Chạy audit | Ngày thử |
|---|---|---|---|---|
| Claude Code (Sonnet 5.5) | `npx skills add`, plugin | 20/20 quản lý, 0/10 landing | Có | 2026-11-05, 2026-12-10 |
| Codex CLI 0.175 (gpt-6.1-sol) | `npx skills add`, plugin | 20/20 quản lý, 0/10 landing | Có. Trong sandbox Windows của Codex, trình duyệt thoát ở lần chạy đầu trong cả hai lần review; chạy lại thì được ở một lần | 2026-12-10 |
| Cursor | Chưa thử | Chưa đo | Chưa thử | |
| GitHub Copilot | Chưa thử | Chưa đo | Chưa thử | |

## Cách skill hoạt động

**Một bộ quyết định chung cho cả app.** Với dự án có nhiều màn hình, skill bắt đầu từ `DESIGN.md`: sản phẩm, vai trò, locale, tên trạng thái, màu nhấn và các quy tắc nghiệp vụ mà màn hình phải tuân theo. Khi một tác vụ liên quan đến hai màn hình trở lên, skill chọn một kiểu duy nhất cho từng thứ sau: bộ phân trang, thanh bộ lọc, header trang, badge trạng thái, định dạng ngày và hàng bảng. Skill dựng mỗi thứ một lần, rồi chuyển mọi màn hình sang dùng chung. Màn hình nào cần một mẫu khác sẽ có lý do được ghi lại trong `DESIGN.md`.

**Một công thức cho mỗi loại trang.** Danh sách, chi tiết bản ghi, form tạo/sửa, dashboard, cài đặt, wizard và nhập CSV, báo cáo và chứng từ in, lịch, bảng Kanban và cây, cùng với vai trò, phân quyền và phê duyệt. Mỗi công thức nêu màn hình gồm những gì, và theo thứ tự nào.

**Trạng thái và lưu dữ liệu.** Mọi danh sách và mọi khu vực hiển thị dữ liệu đều có trạng thái trống kèm việc cần làm tiếp, khung chờ khi đang tải, và thông báo lỗi có nút Thử lại. Form kiểm tra từng ô khi người dùng rời khỏi ô đó, giữ dữ liệu đã nhập khi lưu bị lỗi, và cảnh báo trước khi thay đổi chưa lưu bị mất.

**Quét mã nguồn, chỉ đúng dòng cần sửa.** `scan.mjs` đọc HTML, JSX, TSX, Vue, Svelte, template Angular và CSS, rồi báo lỗi dạng `đường dẫn:dòng — quy tắc — cách sửa`: nút Xóa không hỏi lại, bảng thiếu trạng thái lỗi, nút chỉ có icon mà không có tên. Không cần trình duyệt, không cần cài đặt, và xuất được SARIF cùng annotation của GitHub cho CI. Xem [trang về quét mã nguồn](docs/scan.md).

**Audit để kiểm tra kết quả.** Skill đi kèm một audit chạy trên trình duyệt, không cần thư viện ngoài. `audit.js` có [27 quy tắc](docs/audit.md#rules) cho những gì trình duyệt kiểm tra được, như cỡ chữ, độ tương phản, căn lề, chiều cao hàng và các dấu hiệu template, rồi chấm mỗi trang từ 0 đến 100. Skill yêu cầu agent chạy audit trước khi trả trang về cho bạn, và một GitHub Action chạy audit trong CI. Xem [trang về audit](docs/audit.md); trang này cũng nêu audit chạy những gì trên máy bạn.

<details>
<summary><b>Bên trong có gì</b></summary>

```
skills/enterprise-admin-ui/
├─ SKILL.md            270 dòng: quy trình, công thức trang, trạng thái, lưu, bảng, nền tảng, Review mode
├─ references/         19 file, chỉ nạp khi tác vụ cần
├─ scripts/scan.mjs    quét mã nguồn: chỉ ra lỗi theo file và dòng, không cần trình duyệt hay thư viện ngoài, 34 quy tắc
├─ scripts/audit.js    audit chạy trên trình duyệt, không cần thư viện ngoài, 27 quy tắc, điểm 0–100
├─ scripts/audit-cli.mjs  chạy audit từ terminal bằng Chrome hoặc Edge chạy ngầm, không cần thư viện ngoài; --states và --checks kiểm tra trạng thái và hành vi, --consistency so sánh các trang
└─ assets/
   ├─ templates/           tùy chọn: trang danh sách, chi tiết và form; templates.css giữ style khi không có mạng
   ├─ tokens.css           token tương thích shadcn, sáng và tối, Tailwind v4 @theme
   └─ DESIGN.template.md   file ghi quyết định riêng của từng dự án (định dạng design.md của Google)
```

| File | Nội dung |
|---|---|
| `tables.md` | mật độ, căn lề, sắp xếp, chọn hàng, phân trang, sửa trực tiếp trên bảng |
| `filters-search.md` | thanh bộ lọc, chip, view đã lưu, tìm kiếm, trạng thái trên URL |
| `forms.md` | bố cục, kiểm tra dữ liệu, cách lưu, dòng hàng, thay đổi chưa lưu |
| `feedback-states.md` | trạng thái trống, đang tải và lỗi, khi nào dùng toast hay banner, xác nhận, tác vụ chạy lâu |
| `permissions-audit.md` | vai trò, phê duyệt, lịch sử thay đổi, bộ từ vựng trạng thái |
| `navigation-layout.md` | khung ứng dụng, sidebar, header trang, breadcrumb, điều hướng trang cài đặt |
| `icons.md` | Bộ icon của dự án, nút nào có icon, bảng hành động–icon, icon font |
| `dashboards-charts.md` | dashboard vận hành, ô KPI, chọn loại biểu đồ |
| `tokens.md` | áp dụng token trong shadcn, Tailwind v3/v4 hoặc CSS thuần |
| `data-formatting.md` | số, tiền, ngày, múi giờ, giá trị trống, bộ quy ước cho chín locale |
| `bulk-import-export.md` | chọn tất cả bản ghi khớp bộ lọc, lỗi một phần, nhập CSV, xuất dữ liệu |
| `accessibility.md` | checklist WCAG 2.2 AA cho màn hình quản trị |
| `anti-patterns.md` | 24 dấu hiệu "template AI", mỗi dấu hiệu kèm cách sửa và cách phát hiện |
| `react-shadcn.md` | TanStack Table, react-hook-form + zod, trạng thái trên URL, shadcn Sidebar |
| `component-libraries.md` | Ant Design, MUI Data Grid, Vue với Element Plus và Angular Material: các prop cho bảng, phân trang, form, trạng thái và hộp xác nhận |
| `reports-print.md` | báo cáo (kỳ, so sánh, tổng, xuất file) và chứng từ in (hóa đơn, phiếu lương) |
| `calendars.md` | lịch nghỉ phép, lịch ca, đặt lịch: ngày đầu tuần, thanh nhiều ngày, số người nghỉ, bàn phím |
| `boards.md` | bảng Kanban: cột và giới hạn, chuyển thẻ không cần kéo thả, chi tiết ở bảng bên |
| `trees.md` | cây và màn hình chia đôi: hệ thống tài khoản, sơ đồ tổ chức, danh mục |

</details>

## Phạm vi và design system của bạn

Skill dành cho các màn hình nằm sau trang đăng nhập: trang quản trị và công cụ back-office; back-office ERP, CRM, HRM, kế toán, kho và POS; công cụ nội bộ và màn hình ứng dụng B2B SaaS. Skill không dành cho landing page hay website marketing. Với những trang đó, hãy dùng một skill về thẩm mỹ như `frontend-design`.

Nếu dự án đã có design system, skill giữ nguyên component và token của bạn và áp dụng các quy tắc về bố cục, trạng thái và hành vi. Khi bạn áp dụng skill cho toàn bộ app hoặc yêu cầu thiết kế lại toàn bộ app, skill thay các giá trị mang dấu hiệu template trong theme do chính dự án định nghĩa (sidebar tối, gradient, đổ bóng card, bo góc quá lớn), giữ màu nhấn và màu thương hiệu của bạn, và liệt kê những gì đã thay.

## So sánh với các skill khác

Dựa trên repository của từng skill, tính đến ngày 2026-12-27.

| Skill | Trọng tâm | Quy trình cho màn hình quản lý |
|---|---|---|
| `anthropics/skills` · `frontend-design` | Thiết kế hình ảnh khác biệt, có chủ đích | Không phải mục tiêu của nó |
| `nextlevelbuilder/ui-ux-pro-max-skill` | Dữ liệu thiết kế UI/UX tra cứu được, cho 23 stack | Ít (quy tắc về form và trạng thái, một dòng về thao tác hàng loạt, mẹo phân trang và phân quyền cho vài stack; không có phê duyệt hay lịch sử thay đổi) |
| `Leonxlnx/taste-skill` | Website, có một phong cách cho dashboard web | Ít (một đoạn về dashboard) |
| `vercel-labs/web-interface-guidelines` | Quy tắc để review code giao diện | Một phần (nhãn, focus, thay đổi chưa lưu, xác nhận, trạng thái trên URL, định dạng bằng `Intl`; không có thao tác hàng loạt, vai trò, phê duyệt, nhập dữ liệu hay in) |
| `pbakaus/impeccable` | Các lệnh thiết kế và bộ dò lỗi cho mã nguồn và trang (63 quy tắc), chế độ "Operate" cho màn hình ứng dụng | Một phần (trạng thái, phân trang, định dạng theo locale; không có thao tác hàng loạt, audit log hay phê duyệt) |
| `thienanblog/awesome-ai-agent-skills` · `office-web-ui-system` | Dashboard, trang quản trị, CRM/ERP và màn hình CRUD | Một phần (loại trang, thanh bộ lọc, bảng, trạng thái; không có vai trò, audit log, phê duyệt hay định dạng theo locale) |
| **enterprise-admin-ui** | Màn hình nghiệp vụ, cố ý không hào nhoáng | Danh sách, bộ lọc, thao tác hàng loạt, form có dòng hàng, phân quyền, lịch sử thay đổi, phê duyệt, nhập dữ liệu, định dạng theo locale, đủ mọi trạng thái |

**Trên màn hình quản lý** (chấm mù, cùng 12 đề viết độc lập, mỗi đề một trang, Claude Sonnet 5.5), enterprise-admin-ui v0.5.8 đạt 44% checklist nghiệm thu, ui-ux-pro-max 30%, impeccable 19%, frontend-design 18% và không dùng skill 19%. Đây là lĩnh vực sở trường của skill này, và các skill khác chạy mà không có script của chúng. Lượt đo đó không có office-web-ui-system. [Phương pháp và dữ liệu](docs/results.md#how-it-compares)

Các skill này dùng kết hợp được với nhau. Dùng một skill thẩm mỹ cho website marketing và skill này cho ứng dụng sau trang đăng nhập.

## Câu hỏi thường gặp

**Skill có xung đột với design system của bạn không?** Không. Design system từ thư viện hoặc bộ kit nội bộ luôn được ưu tiên. Theme do chính dự án định nghĩa cũng được giữ, trừ các giá trị mang dấu hiệu template, như phần [Phạm vi](#phạm-vi-và-design-system-của-bạn) đã mô tả. File `DESIGN.md` trong dự án ghi lại màu nhấn, mật độ và bộ từ vựng trạng thái của bạn, và skill đọc file này trước tiên.

**Skill tốn bao nhiêu token?** `SKILL.md` dài 270 dòng (khoảng 28 KB, tầm 7k token). Các file tham khảo chỉ được nạp khi tác vụ cần, ví dụ `tables.md` khi làm bảng.

**Skill chạy gì trên máy tôi, và dữ liệu có bị gửi ra ngoài không?** Bản thân skill là các file Markdown mà agent đọc. Audit mà skill yêu cầu agent chạy sẽ mở Chrome hoặc Edge đã cài ở chế độ chạy ngầm với một profile tạm, không tự gửi gì tới bất kỳ địa chỉ nào, và in báo cáo ra terminal. Audit chỉ bấm Xóa khi có `--disposable`, dành cho dữ liệu giả. Các template trang tải Tailwind từ CDN khi có mạng; `templates.css` đặt cạnh chúng giữ style khi không có mạng. [Audit chạy những gì trên máy bạn](docs/audit.md#what-runs-on-your-machine)

**Skill có hỗ trợ tiếng Việt và các locale khác không?** Có. Việc định dạng đi qua `Intl` với locale của dự án. `data-formatting.md` có sẵn quy ước cho vi-VN, en-GB, de-DE, fr-FR, tr-TR, pt-BR, zh-CN, ja-JP và ko-KR, gồm tiền, ngày, mã số thuế, sắp xếp và tìm kiếm. Ví dụ với vi-VN: `1.250.000 ₫`, `dd/MM/yyyy HH:mm`, và gõ "nguyen" vẫn tìm ra "Nguyễn". Chưa có locale của bạn? [Thêm một bộ quy ước](CONTRIBUTING.md#good-first-contributions) là cách bắt đầu đóng góp rất hợp.

**Trình cài đặt báo rủi ro "Medium". Vì sao?** `npx skills add` hiện đánh giá của ba công cụ quét. Với bản 0.8.0, hai công cụ đánh giá là an toàn. Snyk lưu ý rằng audit mở một trang do bạn chọn và có thể bấm Xóa trên dữ liệu giả. [Từng công cụ nói gì, và hai việc đó được giới hạn ra sao](docs/troubleshooting.md#the-installer-shows-a-medium-risk)

**Cập nhật thế nào?** Tùy vào cách bạn đã cài:
- `npx skills add`: chạy `npx skills update` (trên Windows: `npx.cmd skills update`).
- `gh skill`: chạy `gh skill update`.
- Plugin: skill được cập nhật khi phiên bản plugin thay đổi.
- Chép thủ công: chép lại thư mục.

Xem [CHANGELOG.md](CHANGELOG.md) để biết mỗi phiên bản thay đổi những gì.

**Không dùng React thì có được không?** Được. Các quy tắc không phụ thuộc stack, còn ví dụ dùng React, Tailwind và shadcn/ui. `component-libraries.md` hướng dẫn cho Ant Design, MUI, Vue với Element Plus và Angular Material, và HTML một file dùng Tailwind CDN cũng được hỗ trợ.

## Tài liệu

| Trang | Trả lời câu hỏi gì |
|---|---|
| [Quét mã nguồn](docs/scan.md) | mỗi quy tắc tìm gì, cách chạy trong terminal và trong CI |
| [Audit](docs/audit.md) | cách chạy, trang sau đăng nhập, GitHub Action, audit làm gì trên máy bạn |
| [Xử lý sự cố](docs/troubleshooting.md) | các vấn đề khi cài, nạp skill, quét và audit |
| [Kết quả đo](docs/results.md) | mọi lần đo, kèm phương pháp và giới hạn |
| [Thiết kế kỹ thuật](docs/technical-design.vi.md) | yêu cầu, kiến trúc, kiểm thử, phát hành và vận hành (tiếng Việt) |
| [Changelog](CHANGELOG.md) | mỗi phiên bản thay đổi những gì |

Trừ tài liệu thiết kế kỹ thuật, các trang này viết bằng tiếng Anh. Câu hỏi và ý tưởng xin gửi vào mục [discussions](https://github.com/vietIT2002/enterprise-admin-ui/discussions), tiếng Việt hay tiếng Anh đều được. [Tìm trợ giúp](SUPPORT.md) cho biết việc gì nên hỏi ở đâu.

## Đóng góp

Mọi báo lỗi, kết quả báo nhầm, đề xuất quy tắc và báo cáo về khả năng tương thích với các công cụ đều được hoan nghênh: [mở một issue](https://github.com/vietIT2002/enterprise-admin-ui/issues/new/choose). Muốn bắt đầu từ việc nhỏ, hãy chọn một [good first issue](https://github.com/vietIT2002/enterprise-admin-ui/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22%20no%3Aassignee).

Để sửa skill, audit hoặc tài liệu, hãy bắt đầu từ [CONTRIBUTING.md](CONTRIBUTING.md). File này trình bày cách thiết lập môi trường, các bài test và những gì mỗi loại thay đổi cần có.

## Giấy phép

[MIT](LICENSE)
