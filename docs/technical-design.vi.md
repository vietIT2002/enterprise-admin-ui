# enterprise-admin-ui: tài liệu thiết kế kỹ thuật

[English](technical-design.en.md) · **Tiếng Việt** · [README](../README.vi.md)

| | |
|---|---|
| **Hệ thống** | enterprise-admin-ui, một Agent Skill dành cho màn hình phần mềm nghiệp vụ |
| **Phạm vi tài liệu** | nhánh `main` ngày 27 tháng 12 năm 2026: bản 0.8.0 cộng với các thay đổi trong mục `[Unreleased]` của [changelog](../CHANGELOG.md) |
| **Người đọc** | lập trình viên muốn hiểu, sửa, kiểm tra hoặc vận hành dự án |
| **Nguồn** | mã nguồn, lịch sử git, changelog, [trang kết quả](results.md) và [kho benchmark](https://github.com/vietIT2002/enterprise-admin-ui-benchmark) công khai |

Tài liệu này mô tả những gì đang có. Chỗ nào mới là kế hoạch, chưa đo hoặc còn yếu thì tài liệu nói rõ.

## Mục lục

1. [Bối cảnh nghiệp vụ](#1-bối-cảnh-nghiệp-vụ)
2. [Phân tích nghiệp vụ](#2-phân-tích-nghiệp-vụ)
3. [Yêu cầu](#3-yêu-cầu)
4. [Thiết kế hệ thống](#4-thiết-kế-hệ-thống)
5. [Kiểm thử](#5-kiểm-thử)
6. [Phát hành](#6-phát-hành)
7. [Vận hành](#7-vận-hành)
8. [Rủi ro và giới hạn đã biết](#8-rủi-ro-và-giới-hạn-đã-biết)
9. [Thuật ngữ](#9-thuật-ngữ)

## 1. Bối cảnh nghiệp vụ

### 1.1 Vấn đề

Các coding agent như Claude Code, Codex, Cursor và GitHub Copilot có thể dựng một trang chỉ từ một câu. Với màn hình phần mềm nghiệp vụ (trang quản trị, ERP, CRM, HRM, kế toán, kho), kết quả thường trông như đã xong nhưng rất khó làm việc: một bảng chỉ có ô tìm kiếm, không có thông báo khi yêu cầu lỗi, nút Xóa xóa ngay lập tức, một dãy ô số liệu đẩy bảng xuống dưới màn hình đầu tiên.

Dự án đã đo điều này trước khi thay đổi bất cứ thứ gì. Ngày 4 tháng 11 năm 2026, một mô hình dựng các màn hình từ những bản yêu cầu viết sẵn mà không có trợ giúp nào. 73% số trang có nhãn nhỏ viết hoa toàn bộ, 68% có chữ thiếu độ tương phản, và ở ba màn hình, các trang chỉ đáp ứng 35% những gì bản yêu cầu cần. Lần đo mù với bản 0.5.8 trên mười hai màn hình khác cho thấy các trang dựng không có skill chỉ có 12% số trạng thái trống, đang tải và lỗi mà chúng cần, và 25% số bước xác nhận trước khi xóa.

Agent đủ sức dựng những phần còn thiếu. Nó bỏ qua vì không ai yêu cầu, và người yêu cầu thường không biết thiếu gì cho đến khi người dùng phàn nàn.

### 1.2 Ý tưởng

Agent Skill là một thư mục chứa hướng dẫn mà agent nạp vào khi công việc phù hợp. enterprise-admin-ui đặt những thói quen của phần mềm nghiệp vụ lâu năm vào một thư mục như vậy, kèm công cụ để agent tự kiểm tra việc mình làm. Người dùng giữ nguyên agent, framework và design system của họ.

### 1.3 Mục tiêu và cách đo thành công

Mục tiêu là bản nháp đầu tiên đã làm được việc mà màn hình cần, để người duyệt bắt đầu từ quy tắc nghiệp vụ chứ không phải từ những thứ cơ bản bị thiếu. Thành công được đo bằng danh sách nghiệm thu do một bên chưa đọc skill viết cho từng màn hình, và bằng người chấm không biết trang nào dùng skill. [Mục 5.4](#54-skill-có-hiệu-quả-không-benchmark) trình bày phương pháp và số liệu.

### 1.4 Phạm vi

| Trong phạm vi | Ngoài phạm vi |
|---|---|
| Màn hình sau đăng nhập: danh sách, bản ghi, form, dashboard, cài đặt, wizard, nhập dữ liệu, báo cáo, chứng từ in, lịch, bảng Kanban, cây | Landing page, trang marketing, portfolio |
| Bố cục, trạng thái, lưu dữ liệu, khả năng tiếp cận, câu chữ, định dạng số và ngày | Quy tắc nghiệp vụ mà prompt và dự án không nêu |
| Kiểm tra kết quả, trong mã nguồn và trong trình duyệt | Sinh backend, API hoặc cơ sở dữ liệu |

## 2. Phân tích nghiệp vụ

### 2.1 Các bên tham gia

| Đối tượng | Họ làm gì với skill |
|---|---|
| **Lập trình viên hoặc nhóm** | cài skill, yêu cầu agent dựng hoặc duyệt màn hình, quyết định về kết quả |
| **Coding agent** | nạp skill, làm theo, chạy công cụ, báo lại đã dựng gì và đã giả định gì |
| **Người dùng màn hình** | không bao giờ thấy skill. Mọi quy tắc đều viết vì họ |
| **CI** | chạy quét mã nguồn và audit trên trình duyệt với mỗi thay đổi trong dự án của người dùng |
| **Người bảo trì** (vietIT2002) | quyết định thay đổi, phát hành, phân loại issue |
| **Người đóng góp** | gửi hồ sơ định dạng theo ngôn ngữ, mục về thư viện, quy tắc và bản sửa qua pull request. Changelog ghi tên họ |

### 2.2 Công việc diễn ra thế nào khi không có và khi có skill

```mermaid
flowchart LR
  subgraph with["Có skill"]
    direction LR
    b1[Yêu cầu một màn hình] --> b2[Agent nạp công thức cho loại trang đó]
    b2 --> b3[Dựng màn hình cùng các trạng thái và cách lưu]
    b3 --> b4[Chạy scan và audit, sửa những gì chúng tìm ra]
    b4 --> b5[Trả lời: đã giả định gì, còn thiếu gì]
    b5 --> b6[Việc duyệt bắt đầu từ quy tắc nghiệp vụ]
  end
  subgraph without["Không có skill"]
    direction LR
    a1[Yêu cầu một màn hình] --> a2[Bản nháp trông như đã xong]
    a2 --> a3[Người duyệt hoặc người dùng phát hiện chỗ thiếu]
    a3 --> a4[Yêu cầu lại, mỗi lần một chỗ]
    a4 --> a3
  end
```

### 2.3 Ca sử dụng

| Mã | Ca sử dụng | Khởi đầu | Kết quả |
|---|---|---|---|
| UC-1 | Dựng một màn hình | "Build the orders list page for our ERP" | một trang có đủ trạng thái, đã qua scan và audit |
| UC-2 | Đưa cả ứng dụng về một chuẩn | "Apply this skill to the whole app and keep our brand colour" | một kiểu phân trang, thanh lọc và đầu trang ở mọi nơi, ghi trong `DESIGN.md` |
| UC-3 | Duyệt một màn hình | "Review app/orders/page.tsx" | các phát hiện dạng `path:line — rule — fix`, nhóm theo cấp; không sửa mã |
| UC-4 | Kiểm tra dự án không cần agent | `npx github:vietIT2002/enterprise-admin-ui scan src` | các phát hiện theo tệp và dòng |
| UC-5 | Giữ chất lượng dự án trong CI | một bước trong workflow GitHub | chú thích trên pull request, bản tóm tắt, mã thoát |

### 2.4 Các nguyên tắc sản phẩm tuân theo

Những nguyên tắc này đến từ các quyết định ghi trong `SKILL.md` và changelog.

- **Design system của dự án luôn thắng.** Skill giữ component và token, chỉ áp dụng bố cục, trạng thái và hành vi. Nó chỉ thay giá trị theme khi công việc bao trùm cả ứng dụng.
- **Không bịa.** Thao tác nào cần một trạng thái, endpoint hoặc quyền mà sản phẩm không có thì bị bỏ ra, và câu trả lời nói rõ còn thiếu gì.
- **Quy tắc nghiệp vụ đến từ người dùng.** Skill đọc chúng từ prompt và từ mục Business rules của `DESIGN.md`. Quy tắc không ai nêu thì được ghi là giả định trong câu trả lời.
- **Khẳng định phải có dữ liệu.** Con số nào công bố cũng kèm phạm vi và liên kết tới các trang và bản chấm đứng sau nó.

## 3. Yêu cầu

### 3.1 Yêu cầu chức năng

| Mã | Yêu cầu | Phần đáp ứng | Cách kiểm tra |
|---|---|---|---|
| FR-01 | Tự nạp với màn hình quản trị, không nạp với trang marketing | `description` trong `SKILL.md` | thử kích hoạt: 20/20 và 0/10 prompt, trên cả Claude Code và Codex |
| FR-02 | Nói rõ mỗi loại trang gồm những gì, theo thứ tự nào | Page recipes trong `SKILL.md`, các reference | danh sách nghiệm thu của benchmark |
| FR-03 | Vùng dữ liệu nào cũng có trạng thái trống, đang tải và lỗi | mục States, các trang mẫu | `audit-cli.mjs --states`, quy tắc scan `missing-state` |
| FR-04 | Không bao giờ làm mất những gì người dùng đã nhập | mục Saving, `forms.md` | danh sách nghiệm thu, test của trang mẫu |
| FR-05 | Cùng một chức năng thì mọi trang làm giống nhau | Shared patterns, `DESIGN.template.md` | `audit-cli.mjs --consistency`, một ứng dụng thử năm trang |
| FR-06 | Giữ design system sẵn có | Scope and precedence, adapters | `tests/consistency-theme.test.mjs`, `tests/adapters.test.mjs` |
| FR-07 | Duyệt màn hình mà không sửa | Review mode | các lượt duyệt trong kho benchmark |
| FR-08 | Tìm lỗi trong mã nguồn, không cần trình duyệt | `scripts/scan.mjs` | `tests/scan.test.mjs` |
| FR-09 | Đo trang đúng như trình duyệt vẽ và thử hành vi của nó | `scripts/audit.js`, `scripts/audit-cli.mjs` | fixture và test của CLI |
| FR-10 | Báo cáo ở nơi nhóm vẫn hay nhìn | định dạng text, JSON, Markdown và GitHub; SARIF từ scan | `tests/scan.test.mjs`, `tests/action.test.mjs` |
| FR-11 | Định dạng số, tiền và ngày theo ngôn ngữ của dự án | `data-formatting.md`, chín hồ sơ ngôn ngữ | hồ sơ được duyệt, kết quả của `Intl` |
| FR-12 | Cài bằng một lệnh trên các agent phổ biến | cấu trúc thư mục, plugin manifest | `tests/repo-facts.test.mjs`, cài thử vào thư mục sạch trước mỗi bản phát hành |
| FR-13 | Dùng được ở công cụ không hỗ trợ skill | các đoạn sinh sẵn trong `adapters/` | `tests/adapters.test.mjs` |

### 3.2 Yêu cầu chất lượng

| Mã | Yêu cầu | Cách đáp ứng |
|---|---|---|
| NFR-01 | **Không phụ thuộc khi chạy** | script chỉ dùng module có sẵn của Node.js và điều khiển trình duyệt đã cài trên máy |
| NFR-02 | **Tốn ít ngữ cảnh** | `SKILL.md` có khoảng 270 dòng. 19 reference chỉ được nạp khi công việc cần |
| NFR-03 | **Riêng tư** | không telemetry, không kiểm tra cập nhật, không tải gì lên. Trình duyệt dùng một hồ sơ tạm, trống |
| NFR-04 | **An toàn với dữ liệu thật** | audit chỉ bấm Xóa khi có `--disposable`, và khi đó chặn mọi yêu cầu có thể ghi dữ liệu |
| NFR-05 | **Đáng tin** | báo nhầm được xử lý như lỗi phần mềm. Mỗi quy tắc audit có một trang vi phạm nó, và trang sạch phải luôn sạch |
| NFR-06 | **Chạy được nhiều nơi** | Windows, macOS và Linux với Node.js 22 trở lên |
| NFR-07 | **Kết quả dễ tiếp cận** | các công thức theo WCAG 2.2 mức AA |
| NFR-08 | **Đủ nhanh để lần nào cũng chạy** | scan đọc 636 tệp nguồn của hai mẫu quản trị công khai trong 0,7 đến 0,9 giây trên laptop của lập trình viên; test của một pull request mất khoảng năm phút |

### 3.3 Ràng buộc

- Agent tự quyết định có nạp skill không và đọc reference nào. Vì vậy những quy tắc quan trọng nhất nằm ngay trong `SKILL.md`, gần đầu tệp.
- `npx skills add` cài từ nhánh mặc định. Những gì ở trên `main` đến thẳng tay người dùng, nên `main` phải luôn chạy được.
- Skill không tự chạy được mã. Nó yêu cầu agent chạy script, và một số sandbox không cho phép.

## 4. Thiết kế hệ thống

### 4.1 Bối cảnh hệ thống

```mermaid
flowchart TB
  dev([Lập trình viên]) -->|yêu cầu dựng hoặc duyệt màn hình| agent[Coding agent]
  agent -->|nạp| skill[Skill enterprise-admin-ui]
  agent -->|đọc và ghi| project[(Dự án của người dùng)]
  agent -->|chạy| tools[Script scan và audit]
  tools -->|đọc mã nguồn| project
  tools -->|khởi động, không cửa sổ| chrome[Chrome hoặc Edge có sẵn]
  chrome -->|mở| page[Trang cần kiểm tra]
  ci[CI] -->|chạy| tools
  repo[(Kho GitHub)] -->|npx skills add, plugin, sao chép| skill
  repo -->|GitHub Action| ci
```

### 4.2 Các khối

```mermaid
flowchart LR
  subgraph package["skills/enterprise-admin-ui (phần người dùng cài)"]
    SKILL[SKILL.md<br/>quy trình, công thức, quy tắc]
    REF[references/<br/>19 tệp, đọc khi cần]
    TPL[assets/templates<br/>danh sách, chi tiết, form]
    TOK[assets/tokens.css]
    DES[assets/DESIGN.template.md]
    SCAN[scripts/scan.mjs]
    AUD[scripts/audit.js]
    CLI[scripts/audit-cli.mjs]
  end
  subgraph dev["Gốc kho mã (phần phát triển)"]
    ADA[adapters/]
    TOOLS[tools/]
    TESTS[tests/]
    ACT[action.yml]
    DOCS[docs/, các README]
  end
  SKILL --> REF
  SKILL --> TPL
  SKILL --> SCAN
  SKILL --> CLI
  CLI --> AUD
  TOOLS -->|sinh từ SKILL.md| ADA
  TOOLS -->|sinh templates.css| TPL
  ACT --> SCAN
  ACT --> CLI
  TESTS -.kiểm tra.-> package
  TESTS -.kiểm tra.-> DOCS
```

| Phần | Nhiệm vụ | Ghi chú |
|---|---|---|
| `SKILL.md` | quy trình, công thức cho từng loại trang, trạng thái, cách lưu, bảng, nền tảng thị giác, chế độ duyệt, các bước kiểm tra | tệp duy nhất luôn được đọc |
| `references/` | mỗi tệp đi sâu một chủ đề: bảng, form, bộ lọc, phân quyền, dashboard, định dạng, thư viện… | bảng cuối `SKILL.md` nói khi nào đọc tệp nào |
| `assets/templates/` | ba trang hoàn chỉnh có dữ liệu mẫu để bắt đầu | `templates.css` chứa các lớp Tailwind mà chúng dùng, nên trang vẫn đúng giao diện khi không có Internet |
| `assets/tokens.css`, `DESIGN.template.md` | màu và kích thước cho dự án chưa có design system; tệp ghi quyết định của dự án | `DESIGN.md` được ghi vào dự án của người dùng |
| `scripts/` | scan và audit | không phụ thuộc gì |
| `adapters/` | bản quy tắc ngắn cho `AGENTS.md`, Cursor và Copilot | được sinh ra, không sửa tay |
| `tools/` | sinh adapter và style của trang mẫu, chạy Action, kiểm tra lời khuyên về Next.js, cung cấp lệnh `npx` | không cài cùng skill |

Mọi thứ người dùng cài đều nằm trong `skills/enterprise-admin-ui`. Test và công cụ phát triển ở bên ngoài, nên bản cài không chứa thứ gì thừa.

### 4.3 Khi agent dựng một màn hình

```mermaid
sequenceDiagram
  actor D as Lập trình viên
  participant A as Coding agent
  participant S as SKILL.md
  participant R as references
  participant P as Dự án
  participant T as Scan và audit
  D->>A: Dựng trang danh sách đơn hàng
  A->>S: nạp (khớp phần mô tả)
  A->>P: đọc DESIGN.md, component, bộ icon
  A->>R: đọc tables.md, filters-search.md
  A->>P: viết trang với đủ trạng thái
  A->>T: scan các tệp vừa sửa
  T-->>A: path:line — rule — fix
  A->>T: audit trang, kèm --states và --checks
  T-->>A: điểm, vi phạm, bước kiểm tra không đạt
  A->>P: sửa, rồi chạy lại cả hai
  A-->>D: đã dựng gì, đã giả định gì, còn thiếu gì
```

Thứ tự này có lý do. Đọc dự án trước thì mới giữ được design system. Dựng các trạng thái trước khi kiểm tra thì audit mới có thứ để mở. Câu trả lời tách sự thật khỏi giả định, vì trên màn hình không được có những chữ như "chờ xác nhận".

### 4.4 Quét mã nguồn

`scan.mjs` tìm những lỗi mà chỉ mã nguồn cũng cho thấy, và chỉ ra đúng dòng. Nó có 34 quy tắc trong năm cấp, giống các cấp của chế độ duyệt: dữ liệu, trạng thái, khả năng tiếp cận, bố cục và dấu hiệu rập khuôn.

```mermaid
flowchart TB
  files[Gom tệp<br/>bỏ node_modules, bản build, test] --> mask[Che chú thích<br/>giữ nguyên vị trí]
  mask --> split[Tách theo loại<br/>markup, script, CSS]
  split --> parse[Bộ đọc markup linh hoạt<br/>phần tử, thuộc tính, lớp]
  split --> css[Khai báo CSS]
  parse --> facts[Dữ kiện toàn dự án<br/>phiên bản Tailwind, cách ẩn, bộ icon]
  css --> facts
  facts --> rules[34 quy tắc]
  rules --> ignore[Áp dụng chú thích eaui-ignore]
  ignore --> out[text, JSON, Markdown, SARIF, GitHub]
```

Các lựa chọn thiết kế:

- **Bộ đọc linh hoạt thay cho trình biên dịch.** Một bộ đọc nhỏ xử lý HTML, JSX, Vue, Svelte, Angular và template phía máy chủ. Nó không cần thư viện hay cấu hình dự án, và chấp nhận cả tệp chưa biên dịch được. Đổi lại, nó không theo dõi giá trị đi qua nhiều tệp.
- **Không chắc thì im lặng.** Tên lớp ghép lúc chạy, thuộc tính trải ra không rõ nội dung, hay component từ tệp khác đều khiến quy tắc không báo.
- **Chỉ báo lỗi khi đã chứng minh được.** Bốn quy tắc là lỗi: nút chỉ có icon mà không có tên, ảnh thiếu `alt`, thao tác bấm mà bàn phím không tới được, và phần tử đã ẩn nhưng một lớp lại làm nó hiện ra. Còn lại là cảnh báo để người hoặc agent xem xét.
- **Đọc dữ kiện của cả dự án trước.** Tailwind 4 bảo vệ thuộc tính `hidden` còn Tailwind 3 thì không, nên cùng một dòng có thể sai ở dự án này và đúng ở dự án khác.
- **Ngoại lệ phải có lý do.** `eaui-ignore <rule>: <lý do>` giữ lại một chỗ. Không ghi lý do thì chính chú thích đó bị báo.

[docs/scan.md](scan.md) có mục riêng cho từng quy tắc.

### 4.5 Audit trên trình duyệt

Audit đo những gì chỉ trình duyệt mới biết: kích thước, độ tương phản, căn lề, vị trí, và cách trang phản ứng. Nó gồm hai phần.

- **`audit.js`** chạy bên trong trang. Nó đọc style đã tính và khung phần tử, áp dụng các quy tắc rồi trả về một đối tượng kết quả. Điểm bắt đầu từ 100, trừ 10 cho mỗi quy tắc mức lỗi bị vi phạm và 4 cho mỗi quy tắc mức cảnh báo. Mười ô sai cũng trừ bằng một ô: điểm số cho biết có bao nhiêu loại vấn đề.
- **`audit-cli.mjs`** chạy bên ngoài. Nó tìm Chrome, Edge hoặc Chromium đã cài, khởi động không cửa sổ và nói chuyện qua giao thức DevTools trên một đường ống, nên không mở cổng mạng nào và không cần gói điều khiển.

```mermaid
sequenceDiagram
  participant C as audit-cli.mjs
  participant B as Trình duyệt ẩn
  participant P as Trang
  C->>B: khởi động với hồ sơ tạm, trống
  loop từng trang
    C->>B: trang mới, 1440×900, giao diện sáng, cookie nếu có
    B->>P: mở URL hoặc tệp
    C->>P: chờ mạng, skeleton và bố cục ổn định
    C->>P: chạy audit.js
    P-->>C: điểm, vi phạm, những gì đã đo
    opt --states
      C->>P: mở ?state=empty, error, loading
      P-->>C: mỗi trạng thái hiện gì
    end
    opt --checks
      C->>P: tìm thứ không có, đọc nút Export, bản in, Delete, vùng thông báo
      P-->>C: đạt, không đạt hoặc chưa kiểm chứng
    end
  end
  C->>B: đóng, xóa hồ sơ tạm
  C-->>C: thoát với 0, 1 hoặc 2
```

| Chế độ | Trả lời câu hỏi |
|---|---|
| mặc định | Trang có theo những quy tắc mà trình duyệt đo được không? |
| `--states` | Có đủ trạng thái trống, lỗi, đang tải không, và chúng có lối đi tiếp không? |
| `--checks` | Tìm kiếm, xuất, in và xóa có hoạt động đúng không? |
| `--consistency` | Nhiều trang có dùng cùng kiểu phân trang, thanh lọc và đầu trang không? |

**Mã thoát.** 0 là không có lỗi, 1 là trang có lỗi, 2 là không kiểm tra được trang. Loại thứ ba quan trọng nhất: bị chuyển sang trang đăng nhập hay thiếu tệp CSS thì tuyệt đối không được trông như đã đạt.

**Xóa.** Một trang localhost vẫn có thể gọi API thật. Không có `--disposable` thì bước kiểm tra báo nút Xóa là chưa kiểm chứng. Có cờ này, nó bấm, tìm hộp thoại nêu tên bản ghi, và chặn mọi yêu cầu ngoài GET, HEAD và OPTIONS.

### 4.6 Dữ liệu

Dự án không có cơ sở dữ liệu. Đây là các cấu trúc dữ liệu của nó.

| Dữ liệu | Ở đâu | Nội dung |
|---|---|---|
| **Phát hiện** (scan) | đầu ra JSON | `file`, `line`, `rule`, `level`, `severity`, cách sửa, và lý do nếu được bỏ qua |
| **Kết quả audit** | đầu ra JSON | `version`, `score`, `violations` (quy tắc, mức độ, số lượng, ví dụ có selector, giá trị thực tế và giá trị mong đợi), `metrics` với những gì đã đo, cùng kết quả của các trạng thái và bước kiểm tra |
| **Quyết định của dự án** | `DESIGN.md` trong dự án của người dùng | sản phẩm, vai trò, ngôn ngữ, màu nhấn, bộ tên trạng thái, mẫu dùng chung, icon, quy tắc nghiệp vụ |
| **Kết quả mong đợi của fixture** | `<meta name="audit-expect">` trong mỗi trang thử | đúng những quy tắc audit phải báo trên trang đó |
| **Lượt benchmark** | kho benchmark | bản yêu cầu, danh sách nghiệm thu, trang được sinh, ảnh chụp, kết quả audit, bản chấm kèm bằng chứng |

### 4.7 Giao diện sử dụng

| Giao diện | Dạng |
|---|---|
| Skill | `SKILL.md` với `name`, `description` và `license` ở phần đầu, theo định dạng Agent Skills |
| `scan.mjs` | `<thư mục hoặc tệp>… [--format …] [--rule …] [--skip …] [--exclude …] [--strict] [--all]` |
| `audit-cli.mjs` | `<url hoặc tệp>… [--type …] [--states] [--checks] [--disposable] [--require …] [--not-applicable …] [--cookie-file …] [--expect-text …] [--format …] [--strict]`, hoặc `--consistency <trang> <trang> …` |
| `audit.js` | `enterpriseAdminAudit({ pageType })` trong console của trình duyệt hoặc qua Playwright |
| GitHub Action | các input `scan`, `scan-args`, `targets`, `type`, `states`, `checks`, `cookie`, `strict` và những input khác trong [action.yml](../action.yml) |
| `npx` | `npx github:vietIT2002/enterprise-admin-ui scan src` hoặc `… audit <url>` |

### 4.8 Bảo mật và quyền riêng tư

| Nguy cơ | Cách bảo vệ |
|---|---|
| Trang được kiểm tra tìm cách đọc phiên đăng nhập của người dùng | mỗi lần chạy dùng một hồ sơ trình duyệt mới, trống, và xóa sau đó |
| Một bước kiểm tra làm thay đổi dữ liệu thật | không làm gì phá hủy khi thiếu `--disposable`; yêu cầu ghi bị chặn trong lúc kiểm tra nút Xóa |
| Cookie lộ qua danh sách tiến trình hoặc log | cookie lấy từ tệp hoặc biến môi trường; Action cũng truyền qua biến môi trường |
| Input của Action bị chạy như lệnh shell | mọi input đến script dưới dạng biến môi trường, không bao giờ ghép vào câu lệnh |
| Trang mẫu dạy thói quen không an toàn | trang mẫu escape mọi giá trị từ URL và dữ liệu, có test kiểm tra |
| Báo cáo riêng tư bị công khai | [SECURITY.md](../SECURITY.md) đề nghị báo kín qua biểu mẫu advisory của GitHub |

### 4.9 Các quyết định và lý do

| Quyết định | Phương án khác | Vì sao |
|---|---|---|
| Hướng dẫn bằng Markdown | một thư viện component | dùng được với mọi framework và giữ component của dự án |
| Một tệp chính ngắn và nhiều reference | một tệp dài | agent chỉ đọc phần công việc cần |
| Tự viết phần nói chuyện với DevTools | Puppeteer hoặc Playwright khi chạy | người dùng sẽ phải cài một gói và một trình duyệt trước lần kiểm tra đầu tiên |
| Hai công cụ, scan và audit | chỉ một trong hai | mã nguồn chỉ ra dòng, trình duyệt cho thấy hệ quả. Không cái nào thay được cái kia |
| Hai loại số, điểm audit và danh sách nghiệm thu | một điểm số | một trang có thể đạt mọi quy tắc đo được mà vẫn thiếu thứ người dùng cần |
| Adapter sinh từ `SKILL.md` | viết tay | các bản sao không thể lệch nhau; lệch là test báo lỗi |
| Fixture tự khai báo quy tắc mong đợi | assertion trong mã test | người đóng góp chỉ cần thêm một tệp HTML để báo một chỗ báo nhầm |

## 5. Kiểm thử

### 5.1 Các mức

| Mức | Kiểm tra gì | Ở đâu |
|---|---|---|
| Đơn vị | số, màu, độ tương phản và bóng đổ trong `audit.js`; tham số, tìm trình duyệt và mã thoát của CLI; bộ đọc và từng quy tắc của scan | `tests/audit-internals.test.mjs`, `tests/audit-cli-unit.test.mjs`, `tests/scan.test.mjs` |
| Fixture | từng quy tắc audit trên trang nhỏ trong trình duyệt thật: cái gì phải báo, cái gì không | `tests/audit-fixtures.test.mjs`, `tests/fixtures/` |
| Đầu cuối | CLI như một câu lệnh: chuyển hướng, trang chậm và trang hỏng, trạng thái, bước kiểm tra, đăng nhập, dừng giữa chừng | `tests/audit-cli*.test.mjs` |
| Trang mẫu | ba trang mẫu: style, dùng khi không có mạng, bàn phím, hộp thoại, escape | `tests/template*.test.mjs` |
| Kho mã | số liệu, tên, liên kết và phiên bản trong README, tài liệu, manifest và changelog khớp với tệp thật | `tests/repo-facts.test.mjs`, `tests/adapters.test.mjs` |
| Lượt chạy agent | agent dựng được gì khi có skill, chấm bằng script hoặc bằng người chấm mù | `tests/agent-eval/`, kho benchmark |

### 5.2 CI chạy những gì

```mermaid
flowchart LR
  push[Pull request hoặc push vào main] --> g1[Test trên trình duyệt<br/>4 nhóm song song<br/>Ubuntu, Node 24]
  push --> win[Test không cần trình duyệt<br/>Windows, Node 22]
  push --> act[GitHub Action<br/>trên một trang sạch]
  g1 --> gate{Tests}
  win --> gate
  push -->|sau khi merge| mac[Test không cần trình duyệt<br/>macOS, Node 22]
  week[Thứ Hai hằng tuần] --> next[Build fixture Next.js<br/>với phiên bản mới nhất]
```

Test nào hỏng thì hiện thành chú thích ngay trên pull request, nhờ một reporter nhỏ trong `tests/github-reporter.mjs`. Có lịch chạy hằng tuần vì skill đưa ra lời khuyên về build Next.js, và một phiên bản mới có thể làm lời khuyên đó sai.

### 5.3 Giữ cho quy tắc trung thực

Quy tắc audit nào cũng cần một trang vi phạm nó, thiếu trang đó là test báo lỗi. Một báo nhầm được gửi về sẽ trở thành một trang sạch, và từ đó phải luôn đạt 100. Tệp test của scan cũng có từng cặp như vậy: đoạn mã mắc lỗi, và đoạn mã trông giống nhưng đúng.

### 5.4 Skill có hiệu quả không? Benchmark

Test đơn vị cho thấy công cụ đúng. Chúng không cho thấy agent dựng màn hình tốt hơn. Việc đó dự án đo bằng một cách riêng:

1. Một agent chưa đọc skill viết bản yêu cầu: một câu ngắn như người dùng thường viết, và một danh sách nghiệm thu.
2. Cùng một mô hình dựng màn hình hai lần, một lần như bình thường và một lần có skill.
3. Hai trang được đặt tên trung tính. Người chấm không biết trang nào là trang nào, dùng thử từng trang và đánh giá từng mục kèm bằng chứng.
4. Trang, ảnh chụp, kết quả audit và bản chấm được công bố.

| Lần đo | Không có skill | Có skill |
|---|---|---|
| 12 màn hình, mỗi bên ba trang cho mỗi màn hình, chấm mù, Claude Sonnet 5.5, skill 0.7.0 (tháng 12 năm 2026) | 27% | 60% |
| Ba loại chứng từ in, cùng phương pháp, skill 0.7.1 | 23% | 49% |
| Điểm audit của chính skill trên 12 màn hình, trung vị | 73 | 90 |
| Bảy màn hình, mỗi bên một trang cho mỗi màn hình, chấm mù, Claude Sonnet 5.6, skill trên `main` sau bản 0.8.0 (tháng 12 năm 2026) | 63% | 83% |

Bảy màn hình ở dòng cuối là lần đo mới nhất và cũng nhỏ nhất. Bốn màn hình trong số đó đã được dùng để cải thiện skill. Ở ba màn hình còn lại, kết quả là 60% khi không có skill và 80% khi có skill.

Chi tiết, giới hạn và các lần đo cũ hơn có trong [results.md](results.md). Khi đọc các con số này cần nhớ ba giới hạn: mẫu nhỏ, các trang do một họ mô hình dựng, và người chấm cũng là agent.

## 6. Phát hành

### 6.1 Phiên bản

Dự án theo semantic versioning và vẫn dưới 1.0. Số phiên bản nằm trong changelog, ba plugin manifest, huy hiệu của ba README và `VERSION` của `audit.js`. Một test so sánh chúng, nên bản phát hành quên cập nhật chỗ nào là test báo lỗi.

### 6.2 Các bước

```mermaid
flowchart TB
  b[Nhánh] --> pr[Pull request<br/>ghi thay đổi vào Unreleased]
  pr --> ci{CI xanh?}
  ci -->|không| b
  ci -->|có| m[Merge vào main]
  m --> v[Phát hành: số phiên bản trong manifest,<br/>huy hiệu, changelog]
  v --> tag[Tag vX.Y.Z và bản phát hành GitHub]
  tag --> pin[Ghim tag mới trong docs/audit.md]
  m -. merge làm hỏng main .-> rev[Revert bản merge]
```

Thay đổi nào ảnh hưởng tới thứ agent dựng ra và đủ lớn thì được đo trước khi phát hành. Bản 0.7.0 và 0.7.1 đã được đo; changelog ghi rõ bản 0.8.0 thì chưa.

### 6.3 Lịch sử

| Phiên bản | Ngày | Mang lại gì |
|---|---|---|
| 0.1.0 | 4/11/2026 | bản đầu tiên được đo, tám reference. Không phát hành |
| 0.5.0 đến 0.5.8 | 5 và 6/11/2026 | bản công khai đầu tiên; token, định dạng, nhập dữ liệu, chế độ duyệt; báo cáo, lịch, bảng Kanban và cây |
| 0.5.9, 0.5.10 | 8 và 9/11/2026 | `audit-cli.mjs`, CI cho mọi thay đổi; `--states` |
| 0.6.0 | 6/12/2026 | mẫu dùng chung cho cả ứng dụng, trang mẫu, `--checks`, trang sau đăng nhập |
| 0.7.0, 0.7.1 | 10/12/2026 | GitHub Action, `--consistency`; đo trên 12 màn hình; sửa phần chứng từ in sau khi lần đo cho thấy điểm yếu |
| 0.8.0 | 23/12/2026 | icon, Angular Material, hồ sơ ngôn ngữ của người đóng góp, plugin Codex cài được |
| Chưa phát hành | 27/12/2026 | quét mã nguồn, các định dạng báo cáo, CI nhanh hơn, sửa công thức, trang mẫu và audit |

## 7. Vận hành

### 7.1 Đường đến người dùng

| Kênh | Nguồn tệp | Cập nhật |
|---|---|---|
| `npx skills add` | nhánh mặc định | `npx skills update` |
| Plugin Claude Code và Codex | kho mã đóng vai trò marketplace | khi plugin có phiên bản mới |
| Sao chép thư mục | commit bất kỳ | sao chép lại |
| GitHub Action | một tag như `@v0.8.0`, hoặc `@main` | đổi tag |
| Đoạn dán sẵn | `adapters/` | dán lại |

Dự án không chạy máy chủ nào, nên không có gì phải giữ cho hoạt động liên tục. Trang gallery của benchmark là một trang tĩnh trên GitHub Pages.

### 7.2 Theo dõi và bảo trì

- **Tín hiệu:** CI trên `main`, lượt build Next.js hằng tuần, issue và pull request. Không có telemetry, nên dự án không biết có bao nhiêu người dùng skill và họ gặp gì mà không báo.
- **Phản hồi của người dùng:** có biểu mẫu cho lỗi, báo nhầm, đề xuất quy tắc và tương thích công cụ. Báo nhầm của audit hoặc scan được tính là lỗi phần mềm.
- **Đóng góp từ bên ngoài:** [CONTRIBUTING.md](../CONTRIBUTING.md) nói mỗi loại thay đổi cần những gì. Mọi dòng thay đổi đều được đọc trước khi mã của nó được chạy.
- **Khôi phục:** bản merge nào làm hỏng `main` thì bị revert. Người dùng Action đã ghim tag không bị ảnh hưởng.

## 8. Rủi ro và giới hạn đã biết

| Rủi ro hoặc giới hạn | Hệ quả | Đang làm gì |
|---|---|---|
| Mô hình tự tốt lên khi không có skill | khoảng cách giữa hai bên thu hẹp. Trong lần so sánh ngày 27 tháng 12, các trang không có skill tốt hơn hẳn những lần trước | đo lại với mô hình mới và dồn sức vào chỗ chúng vẫn thiếu |
| Skill không biết nghiệp vụ của người dùng | thiếu những quy tắc không ai nêu | `DESIGN.md` có chỗ để ghi, và câu trả lời nêu các giả định |
| Agent có thể không nạp skill hoặc bỏ qua reference | quy tắc không được áp dụng | quy tắc chính nằm trong `SKILL.md`; gọi tên skill trong prompt là cách chắc chắn |
| Scan không theo dõi được giá trị qua nhiều tệp | bỏ sót một số lỗi | audit trên trình duyệt xem kết quả cuối |
| Chưa đo với Cursor và Copilot | không rõ kết quả ở đó | có issue mở xin báo cáo |
| Chỉ có một người bảo trì | trả lời chậm, phụ thuộc một người | tài liệu, test và những thay đổi nhỏ dễ duyệt |

## 9. Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| Agent Skill | thư mục có tệp `SKILL.md` mà coding agent nạp khi công việc khớp phần mô tả |
| Reference | tệp của skill về một chủ đề, chỉ đọc khi cần |
| Công thức (recipe) | các phần của một loại trang, theo thứ tự |
| Dấu hiệu rập khuôn (tell) | chi tiết cho thấy màn hình được sinh từ khuôn mẫu, và thường gây bất tiện cho người dùng |
| Audit | phép đo một trang trong trình duyệt thật |
| Scan | việc tìm lỗi trong tệp nguồn |
| Fixture | trang nhỏ tự khai báo nó vi phạm những quy tắc nào |
| Chấm mù | người chấm không biết trang được làm thế nào |
| Bản yêu cầu (brief) | yêu cầu cho một màn hình kèm danh sách nghiệm thu |
