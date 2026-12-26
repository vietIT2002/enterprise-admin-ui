# enterprise-admin-ui

[English](README.md) · [Tiếng Việt](README.vi.md) · **简体中文**

**第一天就能用的管理后台界面。** enterprise-admin-ui 是一个 Agent Skill，适用于 Claude Code、Codex、Cursor 和 GitHub Copilot，让你的编程 Agent 了解成熟的商业软件是怎样运作的。可用于管理后台、后台工具、ERP、CRM，以及其他登录后才能使用的界面。

[![CI](https://github.com/vietIT2002/enterprise-admin-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/vietIT2002/enterprise-admin-ui/actions/workflows/ci.yml) ![许可证：MIT](https://img.shields.io/badge/license-MIT-blue) ![版本 0.8.0](https://img.shields.io/badge/version-0.8.0-blue)

[![同一提示词、同一数据生成的同一订单页。未使用本技能：表格上方的 KPI 卡片、全大写的列标题。使用本技能：带数量的状态标签页、带合计金额的结果数、首字母大写的列标题、行选择和导出按钮](docs/img/same-data-orders-1-first-screen.png)](https://vietit2002.github.io/enterprise-admin-ui-benchmark/?suite=v070)

在项目目录中安装：

```bash
npx skills add vietIT2002/enterprise-admin-ui
```

Windows PowerShell 中运行 `npx.cmd skills add vietIT2002/enterprise-admin-ui --copy`。[其他安装方式](#安装)

然后试一个提示词：

```text
/enterprise-admin-ui 为 ERP 做订单列表页：筛选、批量操作、分页
/enterprise-admin-ui Review app/orders/page.tsx
/enterprise-admin-ui 把这个技能应用到整个应用，保留我们的品牌色
```

[查看每个界面未使用与使用本技能的对比](https://vietit2002.github.io/enterprise-admin-ui-benchmark/?suite=v070)。上面这个订单页的更多时刻：[没有结果的搜索](docs/img/same-data-orders-2-no-results.png)和[删除订单](docs/img/same-data-orders-3-delete.png)。

## 实际效果

请求只有一句话：*Build the orders list page for our ERP: filters, bulk actions, pagination.*（为我们的 ERP 构建订单列表页：筛选、批量操作、分页。）Claude Sonnet 5.6 使用本技能和一个包含 128 个虚构订单的文件构建了这个页面。录屏展示的就是这个页面本身：

[![正在使用的订单页。搜索没有结果时提供“Clear filters”。选中当前页后可选择全部 128 个订单。取消订单前会先询问，并说明有多少订单会改变。筛选条件保存在地址中](docs/img/orders-demo.gif)](https://vietit2002.github.io/enterprise-admin-ui-benchmark/video/)

**[观看视频](https://vietit2002.github.io/enterprise-admin-ui-benchmark/video/)**（5 分钟，英文旁白和字幕）：技能里有什么、如何安装、检查能发现什么，以及它在哪些地方帮不上忙。

## 先在你现有的界面上试一试

技能自带的源码扫描无需安装即可运行。把它指向存放界面的文件夹（HTML、JSX、TSX、Vue、Svelte、Angular 或服务端模板）：

```bash
npx -y github:vietIT2002/enterprise-admin-ui scan src
```

它会指出具体的行和修复方法。下面是它对[一份 36 行的订单页初稿](tests/fixtures/scan/OrdersPage.tsx)给出的部分结果：

```text
data
  ! OrdersPage.tsx:26 — delete-without-confirm — Open a dialog that names the record and the consequence, with focus on Cancel, or delete at once and offer Undo
states
  ! OrdersPage.tsx:8 — missing-state — Add the missing states: error (what failed, with Retry); loading (skeleton rows); empty (what belongs here, with its next action)
a11y
  ✗ OrdersPage.tsx:26 — icon-button-name — Name it after its object: aria-label="Edit order DH-1043"
```

它只读取你的文件，不向任何地方发送数据。Windows PowerShell 中请使用 `npx.cmd`。[全部规则和选项](docs/scan.md)

## 实测，而非自称

- **盲评结果：** 在 12 个从未针对其调优的界面上（Claude Sonnet 5.5，技能 v0.7.0，每个界面 3 个页面；三组页面分别为 57%–63%），不使用本技能时，页面完成了每个界面所需内容的 27%；使用后为 60%。提升超过一倍，但一个界面所需内容仍有约 40% 缺失，因此它构建的内容需要你审查。验收清单为独立编写，页面经盲评。[测量方法](docs/results.md#two-kinds-of-numbers)
- **更新的模型：** Claude Sonnet 5.6 自己就能做对更多。在一次小规模盲评中，选取了三个从未用来改进本技能的界面：不使用本技能时，页面满足清单的 60%；使用后为 80%。每个界面只构建了一个页面，因此仅供参考。[详情](docs/results.md#a-small-check-on-a-newer-model)
- **一致性结果：** 在一个五页的测试应用中，技能 0.7.0 版本在 8/8 次运行中（其中 4 次在一个自带主题的变体上）让所有页面的分页和筛选栏保持一致，而技能的早期版本为 0/4 次。包括页面标题区在内的全部 6 种共享模式在 7/8 次运行中一致。测量于 2026-12-09，使用一个模型、一个测试应用及其变体，以及项目自己构建的评分器。[详情与局限](docs/results.md#consistency-across-pages)
- **局限：** 本技能不了解你的业务。在同样 12 个界面上，提示词没有说明的规则（例如工资单上的法定扣款）从 33% 提高到 46%。提示词写明的规则，技能会照此应用：两个界面上写明的 6 条规则，在 3/3 个页面上都得到体现。请把它们写进提示词，或写进 `DESIGN.md` 的 Business rules 部分。[它能帮上什么，帮不上什么](docs/results.md#where-it-helps-and-where-it-cannot)

**目录：** [界面的变化](#你的界面会有什么变化) · [安装](#安装) · [使用](#使用) · [工作原理](#工作原理) · [与同类技能对比](#与同类技能对比) · [常见问题](#常见问题) · [文档](#文档) · [参与贡献](#参与贡献)

## 你的界面会有什么变化

| 初稿中常见的做法 | 使用本技能后，你的用户得到 |
|---|---|
| 只有一个搜索框的表格 | 带可移除标签的筛选，以及随筛选变化的结果数（“共 48 个订单，显示 12 个”），让他们始终清楚自己在看什么 |
| 保存失败时丢掉已输入内容的表单 | 每个字段旁的错误提示，焦点移到第一个需要修改的字段，有三个或更多错误时在顶部显示错误摘要，输入的内容全部保留 |
| 点了就立刻删除的删除按钮 | 在丢失任何数据之前，先弹出写明记录名称和后果的确认对话框 |
| 加载时一片空白，请求失败时毫无反应 | 加载时的骨架屏、带“重试”的错误提示，以及带下一步操作的空状态 |
| 每页都有灰色小号全大写标签和 KPI 卡片 | 易读的 14px 常规大小写文字，表格位于首屏，工作从这里开始 |

按主题，使用 v0.5.8 在 12 个经盲评的界面上测得：空状态、加载状态和错误状态 12% → 59%；搜索、筛选和计数 16% → 54%；删除前确认 25% → 63%。[来源](docs/results.md#where-it-helps-and-where-it-cannot)

## 安装

在项目目录中打开终端，运行与你的系统对应的命令。`skills` CLI 需要 Node.js 22.20 或更高版本。它会询问要为哪些 Agent 安装，并把技能放进各个 Agent 的目录。

**macOS / Linux**（终端）：

```bash
npx skills add vietIT2002/enterprise-admin-ui
```

**Windows**（PowerShell）：

```powershell
npx.cmd skills add vietIT2002/enterprise-admin-ui --copy
```

- 请用 `npx.cmd`，不要用 `npx`。PowerShell 的默认执行策略会阻止 `npx.ps1`，报错 "running scripts is disabled on this system"。在命令提示符（cmd）中可以直接用 `npx`。
- `--copy` 会写入真实文件。不加它时，如果为多个 Agent 安装，CLI 会用指向绝对路径的 junction 链接它们，项目移动或被克隆后链接就会失效。

<details>
<summary><b>参数、所有项目、更新、卸载</b></summary>

常用参数，各系统相同：
- `-a claude-code` 直接指定 Agent，不再询问（还有 `codex`、`cursor`、`github-copilot`、`antigravity` 等）；`-y` 跳过所有确认。
- `-g` 安装到用户目录，供所有项目使用，而不只是当前项目。

例如，为 Claude Code 安装到所有项目：

```bash
# macOS / Linux
npx skills add vietIT2002/enterprise-admin-ui -g -a claude-code -y
```

```powershell
# Windows
npx.cmd skills add vietIT2002/enterprise-admin-ui -g -a claude-code -y --copy
```

以后更新时，运行 `npx skills update`（Windows 上为 `npx.cmd skills update`）。要卸载技能，运行 `npx skills remove enterprise-admin-ui`；如果当初是为所有项目安装的，请加上 `-g`。

</details>

<details>
<summary><b>手动安装（适用于任何 Agent）</b></summary>

把 `skills/enterprise-admin-ui` 文件夹复制到 Agent 的技能目录（见下表）。下面的命令为当前项目的 Claude Code 安装；如果是其他 Agent，请把 `.claude/skills` 换成对应的目录。

macOS / Linux：

```bash
T=$(mktemp -d)
git clone --depth 1 https://github.com/vietIT2002/enterprise-admin-ui.git "$T"
mkdir -p .claude/skills && cp -R "$T/skills/enterprise-admin-ui" .claude/skills/
```

Windows（PowerShell）：

```powershell
$t = Join-Path $env:TEMP ([guid]::NewGuid())
git clone --depth 1 https://github.com/vietIT2002/enterprise-admin-ui.git $t
New-Item -ItemType Directory -Force .claude\skills | Out-Null
Copy-Item -Recurse -Force "$t\skills\enterprise-admin-ui" .claude\skills\
```

请直接复制，不要使用符号链接，因为符号链接在 Windows 上不可靠。

| Agent | 项目目录 | 用户目录 |
|---|---|---|
| Claude Code | `.claude/skills/` | `~/.claude/skills/` |
| Codex | `.agents/skills/` | `~/.agents/skills/` |
| Cursor | `.agents/skills/` 或 `.cursor/skills/` | `~/.agents/skills/` 或 `~/.cursor/skills/` |
| GitHub Copilot | `.github/skills/` 或 `.agents/skills/` | `~/.copilot/skills/` |
| Antigravity | `.agents/skills/` | `~/.gemini/config/skills/` |
| Kiro | `.kiro/skills/` | `~/.kiro/skills/` |

</details>

<details>
<summary><b>插件及其他安装方式</b></summary>

Claude Code 插件市场：

```text
/plugin marketplace add vietIT2002/enterprise-admin-ui
/plugin install enterprise-admin-ui@enterprise-admin-ui
```

GitHub CLI 2.90 及以上（`gh skill` 目前为公开预览版）。默认安装给 GitHub Copilot；如需安装给其他 Agent，可加上 `--agent claude-code`、`--agent cursor` 等参数：

```bash
gh skill install vietIT2002/enterprise-admin-ui enterprise-admin-ui
```

Kiro：从 GitHub 导入，填写技能文件夹的 URL `https://github.com/vietIT2002/enterprise-admin-ui/tree/main/skills/enterprise-admin-ui`。

Codex 插件市场（已用 Codex CLI 0.175 测试）：

```bash
codex plugin marketplace add vietIT2002/enterprise-admin-ui
codex plugin add enterprise-admin-ui@enterprise-admin-ui
```

以下方式尚未做过端到端测试（manifest 文件遵循已公布的格式）：

```bash
agy plugin install https://github.com/vietIT2002/enterprise-admin-ui
```

</details>

<details>
<summary><b>常驻规则（AGENTS.md、Cursor、Copilot）</b></summary>

技能只会在 Agent 判断适用时才加载。如果希望每个会话都带上核心规则，可以把已生成的片段粘贴到项目中：

| 文件 | 粘贴到 |
|---|---|
| [`adapters/AGENTS.snippet.md`](adapters/AGENTS.snippet.md) | `AGENTS.md` 或 `CLAUDE.md` |
| [`adapters/cursor/enterprise-admin-ui.mdc`](adapters/cursor/enterprise-admin-ui.mdc) | `.cursor/rules/`（该文件使用 `alwaysApply: true`） |
| [`adapters/copilot-instructions.snippet.md`](adapters/copilot-instructions.snippet.md) | `.github/copilot-instructions.md` |

</details>

## 使用

安装后，用 Agent 打开项目并开启一个新会话，让 Agent 识别到技能。然后输入：

| Agent | 在对话框中输入 |
|---|---|
| Claude Code | `/enterprise-admin-ui` 加上你的需求（以插件方式安装时：`/enterprise-admin-ui:enterprise-admin-ui`） |
| Codex | `$enterprise-admin-ui` 加上你的需求，或在 `/skills` 中选择 |
| Cursor | 在 Agent 对话中输入 `/enterprise-admin-ui` |
| VS Code 中的 GitHub Copilot | 在对话中输入 `/enterprise-admin-ui` |
| Antigravity、Kiro 等 | 你的需求，再加一句“使用 enterprise-admin-ui 技能” |

示例：

```text
/enterprise-admin-ui 为 ERP 做订单列表页：筛选、批量操作、分页
/enterprise-admin-ui 做客户新建/编辑表单，带校验和“保存草稿”
/enterprise-admin-ui Review app/orders/page.tsx
/enterprise-admin-ui 把这个技能应用到整个应用，保留我们的品牌色
```

- **构建界面：** 说明界面名称和它的数据。在有多个界面的项目中，技能会先根据你的回答或代码创建 `DESIGN.md`，之后的界面都遵循它。
- **整个应用：** 让它把技能应用到整个应用，或重新设计整个应用。它把决策记录在 `DESIGN.md` 中，让每个界面改用同一个分页器、筛选栏和页头，并替换项目自身主题中的模板痕迹取值（深色侧边栏、渐变、卡片阴影），同时保留你的品牌色。回复会列出替换了哪些内容。
- **审查：** 让它“review”或“audit”。它以 `path:line — rule — fix` 的形式列出问题并按级别分组（`data`、`states`、`a11y`、`layout`、`tells`），只有在你要求修复时才改代码。
- **不必输入命令：** 在 Claude Code 和 Codex 中，技能在 20/20 个管理类界面提示词中自动加载；对全部 10 个落地页提示词，它都按预期没有加载（[测试方式](docs/results.md#triggering-on-its-own)）。Cursor 和 Copilot 尚未测量。要确保加载，请写明技能名。

| Agent | 安装方式 | 自动加载 | 运行审计 | 测试日期 |
|---|---|---|---|---|
| Claude Code (Sonnet 5.5) | `npx skills add`、插件 | 管理类 20/20，落地页 0/10 | 是 | 2026-11-05、2026-12-10 |
| Codex CLI 0.175 (gpt-6.1-sol) | `npx skills add`、插件 | 管理类 20/20，落地页 0/10 | 是。在 Codex 的 Windows 沙箱中，两次审查的首次运行浏览器都退出了；其中一次再运行成功 | 2026-12-10 |
| Cursor | 未测试 | 未测量 | 未测试 | |
| GitHub Copilot | 未测试 | 未测量 | 未测试 | |

## 工作原理

**整个应用共用一套决策。** 在有多个界面的项目中，技能从 `DESIGN.md` 开始：产品、角色、locale、状态名称、强调色，以及界面必须遵守的业务规则。当任务涉及两个或更多界面时，它会选定唯一的分页器、筛选栏、页头、状态徽标、日期格式和表格行，各构建一次，再让每个界面都改用它们。需要不同模式的界面，会在 `DESIGN.md` 中写明理由。

**每种页面类型都有一套规范做法。** 列表、记录详情、新建/编辑表单、仪表盘、设置、向导和 CSV 导入、报表和可打印单据、日历、看板和树，以及角色、权限和审批。每套做法都说明页面包含哪些内容、按什么顺序排列。

**状态与保存。** 每个显示数据的列表和区块，都有带下一步操作的空状态、加载时的骨架屏，以及带“重试”的错误提示。表单在用户离开字段时逐项校验，保存失败时保留输入内容，并在未保存的更改即将丢失前给出提醒。

**扫描源码，指出具体的行。** `scan.mjs` 读取 HTML、JSX、TSX、Vue、Svelte、Angular 模板和 CSS，以 `路径:行号 — 规则 — 修复方法` 的形式报告问题：没有确认的删除、缺少错误状态的表格、没有名称的图标按钮。它不需要浏览器，也不需要安装，并可为 CI 输出 SARIF 和 GitHub 注释。详见[源码扫描](docs/scan.md)。

**用审计检查结果。** 本技能附带一个无依赖的浏览器审计。`audit.js` 有 [27 条规则](docs/audit.md#rules)，测量浏览器能检查的内容，例如字号、对比度、对齐、行高和模板痕迹，并为每个页面打 0 到 100 分。技能会让 Agent 在交还页面之前运行它，在 CI 中可以用 GitHub Action 运行。详见[审计](docs/audit.md)，其中也说明了它在你的机器上运行什么。

<details>
<summary><b>包含内容</b></summary>

```
skills/enterprise-admin-ui/
├─ SKILL.md            270 行：工作流程、页面规范做法、状态、保存、表格、基础规范、审查模式
├─ references/         19 个文件，仅在任务需要时加载
├─ scripts/scan.mjs    源码扫描：按文件和行号指出问题，无需浏览器和依赖，34 条规则
├─ scripts/audit.js    无依赖的浏览器审计脚本，27 条规则，评分 0–100
├─ scripts/audit-cli.mjs  在终端中用无头 Chrome 或 Edge 运行审计，无需依赖；--states 和 --checks 检查状态与行为，--consistency 比较多个页面
└─ assets/
   ├─ templates/           可选：列表、详情和表单页面；templates.css 让它们离线也有样式
   ├─ tokens.css           兼容 shadcn 的 token，含亮色和暗色，Tailwind v4 @theme
   └─ DESIGN.template.md   项目级决策文件（Google design.md 格式）
```

| 文件 | 内容 |
|---|---|
| `tables.md` | 密度、对齐、排序、选择、分页、行内编辑 |
| `filters-search.md` | 筛选栏、筛选标签、已保存的视图、搜索、URL 状态 |
| `forms.md` | 布局、校验、保存方式、明细行、未保存的更改 |
| `feedback-states.md` | 空状态、加载状态和错误状态，toast 与横幅提示的取舍，二次确认，耗时任务 |
| `permissions-audit.md` | 角色、审批、审计记录、状态用语 |
| `navigation-layout.md` | 应用外壳、侧边栏、页头、面包屑、设置页导航 |
| `icons.md` | 项目图标集、哪些控件带图标、操作与图标对照表、图标字体 |
| `dashboards-charts.md` | 运营仪表盘、KPI 卡片、图表选型 |
| `tokens.md` | 在 shadcn、Tailwind v3/v4 或纯 CSS 中应用 token |
| `data-formatting.md` | 数字、金额、日期、时区、空值，以及九个 locale 的配置 |
| `bulk-import-export.md` | 全选所有匹配项、部分失败、CSV 导入、导出 |
| `accessibility.md` | 面向管理后台界面的 WCAG 2.2 AA 检查清单 |
| `anti-patterns.md` | 24 个“AI 模板”痕迹，每个都附带修复方法和检测方式 |
| `react-shadcn.md` | TanStack Table、react-hook-form + zod、URL 状态、shadcn Sidebar |
| `component-libraries.md` | Ant Design、MUI Data Grid、使用 Element Plus 的 Vue 以及 Angular Material：表格、分页、表单、状态和确认对话框对应的属性 |
| `reports-print.md` | 报表（期间、对比、合计、导出）与可打印单据（发票、工资单） |
| `calendars.md` | 请假、排班与预约日历：周起始日、跨天条、在岗人数、键盘网格 |
| `boards.md` | 看板：列与上限、无需拖拽即可移动卡片、侧边详情面板 |
| `trees.md` | 树与分栏视图：会计科目表、组织架构、分类 |

</details>

## 适用范围与你的设计系统

本技能覆盖登录后的各类界面：管理后台和后台工具；ERP、CRM、HRM、财务、库存和 POS 后台；内部工具和 B2B SaaS 应用界面。它不适用于落地页或营销网站。这类页面请使用 `frontend-design` 等侧重视觉美感的技能。

如果项目已有设计系统，本技能会保留你的组件和设计 token，并应用布局、状态和交互行为方面的规则。当你把它用于整个应用或要求重新设计整个应用时，它会替换项目自行定义的主题中的模板痕迹取值（深色侧边栏、渐变、卡片阴影、过大的圆角），保留你的强调色和品牌色，并列出替换了哪些内容。

## 与同类技能对比

以下对比基于各技能截至 2026-12-27 的代码仓库。

| 技能 | 侧重点 | 管理类界面工作流 |
|---|---|---|
| `anthropics/skills` · `frontend-design` | 独特而有意图的视觉设计 | 不是它的目标 |
| `nextlevelbuilder/ui-ux-pro-max-skill` | 可检索的 UI/UX 设计数据，覆盖 23 种技术栈 | 较少（表单与状态规则，一行提到批量操作，部分技术栈有分页和权限提示；没有审批和变更历史） |
| `Leonxlnx/taste-skill` | 网站，另有一种用于 Web 仪表盘的风格 | 较少（一段关于仪表盘的说明） |
| `vercel-labs/web-interface-guidelines` | 用于审查界面代码的规则 | 部分覆盖（标签、焦点、未保存的更改、确认、URL 状态、`Intl` 格式化；没有批量操作、角色、审批、导入和打印） |
| `pbakaus/impeccable` | 设计命令，以及针对源码和页面的检测器（63 条规则），面向应用界面的“Operate”模式 | 部分覆盖（状态、分页、按 locale 格式化；没有批量操作、审计日志和审批） |
| `thienanblog/awesome-ai-agent-skills` · `office-web-ui-system` | 仪表盘、管理后台、CRM/ERP 和 CRUD 界面 | 部分覆盖（页面类型、筛选栏、表格、状态；没有角色、审计日志、审批和按 locale 格式化） |
| **enterprise-admin-ui** | 刻意朴素的业务界面 | 列表、筛选、批量操作、带明细行的表单、权限、审计记录、审批、导入、按 locale 格式化、所有状态 |

**在管理类界面上**（盲评，同样 12 个独立编写的需求，每个需求 1 个页面，Claude Sonnet 5.5），enterprise-admin-ui v0.5.8 通过了 44% 的验收清单项，ui-ux-pro-max 30%，impeccable 19%，frontend-design 18%，不使用技能 19%。这是本技能擅长的领域，且其他技能运行时没有使用它们的脚本。office-web-ui-system 未参加那次测量。[方法与数据](docs/results.md#how-it-compares)

这些技能可以配合使用：营销网站用侧重美感的技能，登录后的应用用本技能。

## 常见问题

**它会和我的设计系统冲突吗？** 不会。来自组件库或内部套件的设计系统始终优先。项目自行定义的主题同样会保留，只有其中的模板痕迹取值例外，详见[适用范围](#适用范围与你的设计系统)。项目中的 `DESIGN.md` 记录了你的强调色、密度和状态用语，技能会首先读取它。

**会消耗多少 token？** `SKILL.md` 共 270 行（约 28 KB，大约 7k token）。参考文档只在任务需要时加载，例如做表格时才加载 `tables.md`。

**它会在我的机器上运行什么？数据会离开我的机器吗？** 技能本身是供 Agent 阅读的 Markdown。它让 Agent 运行的审计会以无头模式启动你已安装的 Chrome 或 Edge，使用一次性的临时配置文件，自身不向任何地址发送数据，并把报告打印在终端里。只有加上 `--disposable`（用于模拟数据）时，它才会点击“删除”。页面模板在联网时从 CDN 加载 Tailwind；旁边的 `templates.css` 让它们离线也有样式。[它在你的机器上运行什么](docs/audit.md#what-runs-on-your-machine)

**支持中文和其他语言与地区吗？** 支持。格式化统一通过 `Intl` 并使用项目的 locale。`data-formatting.md` 中有 zh-CN、vi-VN、en-GB、de-DE、fr-FR、tr-TR、pt-BR、ja-JP 和 ko-KR 的配置，涵盖金额、日期、税号、排序和搜索。以 zh-CN 为例：图表坐标轴使用万和亿，搜索支持拼音。没有你需要的 locale？[添加一套配置](CONTRIBUTING.md#good-first-contributions)是很好的首次贡献。

**安装程序显示 “Medium” 风险，为什么？** `npx skills add` 会显示三个扫描工具的评估。对 0.8.0 版本，其中两个认为安全。Snyk 提醒：审计会打开你指定的页面，并且可以在模拟数据上点击“删除”。[各扫描工具的结论，以及这两点受到的限制](docs/troubleshooting.md#the-installer-shows-a-medium-risk)

**如何更新？** 取决于你的安装方式：
- `npx skills add`：运行 `npx skills update`（Windows 上为 `npx.cmd skills update`）。
- `gh skill`：运行 `gh skill update`。
- 插件：插件版本更新时随之更新。
- 手动复制：重新复制一次文件夹。

每个版本的变化详见 [CHANGELOG.md](CHANGELOG.md)。

**不用 React 也能用吗？** 可以。规则本身与技术栈无关，示例使用的是 React、Tailwind 和 shadcn/ui。`component-libraries.md` 介绍了 Ant Design、MUI、使用 Element Plus 的 Vue 以及 Angular Material，使用 Tailwind CDN 的单文件 HTML 同样适用。

## 文档

| 页面 | 回答什么问题 |
|---|---|
| [源码扫描](docs/scan.md) | 每条规则查找什么，如何在终端和 CI 中运行 |
| [审计](docs/audit.md) | 如何运行、需要登录的页面、GitHub Action，以及它在你的机器上做什么 |
| [故障排查](docs/troubleshooting.md) | 安装、加载、扫描和审计中的问题 |
| [测量结果](docs/results.md) | 每一次测量，及其方法和局限 |
| [技术设计](docs/technical-design.en.md) | 需求、架构、测试、发布和运维 |
| [更新日志](CHANGELOG.md) | 每个版本的变化 |

这些页面为英文。问题和想法欢迎发到 [discussions](https://github.com/vietIT2002/enterprise-admin-ui/discussions)。[获取帮助](SUPPORT.md)说明了什么问题该去哪里问。

## 参与贡献

欢迎提交缺陷报告、误报、规则建议和工具兼容性报告：[提交 issue](https://github.com/vietIT2002/enterprise-admin-ui/issues/new/choose)。想从小处开始，可以挑一个 [good first issue](https://github.com/vietIT2002/enterprise-admin-ui/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22%20no%3Aassignee)。

如需修改技能、审计或文档，请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，其中介绍了环境搭建、测试，以及各类改动需要做什么。

## 许可证

[MIT](LICENSE)
