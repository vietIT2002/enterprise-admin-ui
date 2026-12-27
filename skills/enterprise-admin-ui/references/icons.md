# Icons

Read this when a screen has buttons, menus, navigation or empty and error states, which is nearly every screen. It says which icon set to use, which controls carry an icon, which icon each action uses, and how icons are sized, coloured and named.

## Contents
- [Find the project's icon set](#find-the-projects-icon-set)
- [Which controls carry an icon](#which-controls-carry-an-icon)
- [Action and icon map](#action-and-icon-map)
- [Size, colour and placement](#size-colour-and-placement)
- [Icons in empty, error and not-found states](#icons-in-empty-error-and-not-found-states)
- [Icon fonts](#icon-fonts)
- [A single HTML file](#a-single-html-file)
- [What not to do](#what-not-to-do)

## Find the project's icon set

Before adding an icon, find the set the project already uses and keep using it.

| Look for (in `package.json` or the code) | Set |
|---|---|
| `lucide-react`, `lucide-vue-next`, `lucide` | lucide |
| `@ant-design/icons` | Ant Design icons |
| `@mui/icons-material` | Material icons for MUI |
| `@element-plus/icons-vue` | Element Plus icons |
| `@heroicons/react`, `@tabler/icons-react`, `@phosphor-icons/react`, `react-icons`, `@iconify/react` | that package |
| `@fortawesome/…`, classes `fa-solid`, `fa-regular`, `fas fa-` | Font Awesome |
| `material-symbols`, `material-icons`, classes `material-symbols-outlined`, `material-icons` | Material Symbols or Material Icons |
| classes `bi bi-` | Bootstrap Icons |
| classes `ti ti-` | Tabler Icons (webfont) |
| `<use href="#…">`, an `icons.svg` or `sprite.svg` | an SVG sprite |

- One search finds most of them: `rg -n "lucide|@ant-design/icons|@mui/icons-material|@element-plus/icons-vue|@heroicons|@tabler/icons|react-icons|@phosphor-icons|@iconify|@fortawesome|fa-(solid|regular)|material-(symbols|icons)|bi bi-|ti ti-|<use href=\"#" src package.json`.
- Open two or three existing screens and note how an icon is written (a component, `<i class>`, a ligature, `<use>`), its size, and which buttons carry one.
- A task that creates or owns DESIGN.md records the set, how it is written and the button convention in its Icons section. A task on one screen reads DESIGN.md and puts what it found in the reply.
- Never add a second set next to the project's, even for one missing icon: use the nearest icon in the set.
- A project with no set: React with shadcn uses lucide-react (shadcn already depends on it); another component library uses its own icon package; a single HTML file uses an inline sprite ([A single HTML file](#a-single-html-file)). Never a CDN icon font.

## Which controls carry an icon

Which convention applies:
1. **DESIGN.md's Icons section** wins when it records one.
2. **A task on one or a few screens** follows how the app's other screens use icons on buttons, both ways: a text-only app stays text only, and an app that puts icons on Save and Cancel keeps them. The reply names where the app differs from the default below and offers to apply the default across the app. The icon in empty and not-found states follows the other screens too.
3. **A whole-app task** (applying this skill to the app, a redesign, a new look) applies the default below to every screen. It keeps the icons the project already puts on form and dialog buttons, which are a house style rather than a tell, and removes only what [What not to do](#what-not-to-do) lists. The set stays the project's.

The default:

| Control | Carries |
|---|---|
| Page-header actions (Create, Import, Export, Print); toolbar and filter-bar actions (Filters, Columns, Refresh); bulk-bar buttons | icon + label |
| Every item of a row menu or an overflow menu | icon + label |
| Form Save, Cancel and Submit; the sticky save bar; dialog and confirmation buttons; wizard Back and Next; link-style buttons ("Clear all", "Select all 128 matching"); tabs | text only |
| Compact repeated controls: the row's More actions, Close (dialog, drawer, banner, toast), pagination Previous and Next, sidebar collapse, remove a chip or a line, Copy, top-bar notifications and help | icon only, named |

- Every icon-only control has an `aria-label` that names the action and the object ("Actions for order SO-1043", "Remove filter Status: Pending") and the same text in the native `title`. Its target is at least 24×24px (`accessibility.md`).
- **Visible row actions** (`tables.md` Row actions): at most two icon-only buttons per row, and only for icons everyone reads the same way: Edit (pencil), View (eye), Download. Any other action is a short text button ("Approve"). Delete always stays in the More actions menu.

```
Orders                       [file-down Export] [printer Print] [plus Create order]
[search Search orders…]   Status ▾   Customer ▾   [funnel Filters]
SO-1043  Minh Phát  …                                   [pencil] [ellipsis]
                                   menu: eye Open · copy-plus Duplicate · ── · trash Delete
Form footer:                                                     [Cancel] [Save]
```

## Action and icon map

The same action always uses the same icon, and two actions never share one. DESIGN.md's map comes first; this is the default.
- **lucide** names are those of lucide 1.91 (`lucide-static`); lucide-react writes them in PascalCase (`file-down` → `FileDown`). lucide renames icons now and then, so an older install exports other names: before 1.68 the error icon is `circle-alert` (`CircleAlert`), and older versions call Help, Not found and Filter `circle-help`, `file-question` and `filter`. Import the name the installed lucide-react exports (search its `.d.ts`). The code in these references uses names that exist from lucide 0.400 to 1.91 (`CircleAlert`, `Ellipsis`, `LoaderCircle`).
- **MUI** names are the default style; a project on another style adds its suffix (`Outlined`, `Rounded`). **Font Awesome** names are the 6 and 7 class names, used with `fa-solid`. **Material Symbols** names are the ligatures.
- **Older icon fonts.** Font Awesome 5 (`fas fa-…`) names some icons differently: `fa-times` (Close), `fa-search` (Search, No results), `fa-ellipsis-h` (More actions), `fa-cog` (Settings), `fa-redo-alt` (Refresh), `fa-external-link-alt` (External link), `fa-archive` (Archive), `fa-exclamation-circle` (Error), `fa-question-circle` (Help), `fa-check-circle` (Success), and it has no Not found icon (`fa-file-circle-question` came in 6.1). Material Icons, the older `material-icons` font, has no `file_export` or `unknown_document`: use `file_download` for Export and `find_in_page` for Not found. Check every name against the version the project loads: a missing Font Awesome name draws nothing, and a missing ligature shows as a word.
- **—** means the set has no distinct icon: choose one that no other action uses and record it in DESIGN.md.

| Action | lucide | Ant Design | MUI | Element Plus | Font Awesome | Material Symbols |
|---|---|---|---|---|---|---|
| Create | `plus` | `PlusOutlined` | `Add` | `Plus` | `fa-plus` | `add` |
| Edit | `pencil` | `EditOutlined` | `Edit` | `Edit` | `fa-pen` | `edit` |
| View | `eye` | `EyeOutlined` | `Visibility` | `View` | `fa-eye` | `visibility` |
| Duplicate | `copy-plus` | — | `FileCopy` | `DocumentCopy` | `fa-clone` | `file_copy` |
| Delete | `trash` | `DeleteOutlined` | `Delete` | `Delete` | `fa-trash` | `delete` |
| Cancel a record | `ban` | `StopOutlined` | `Block` | `CircleClose` | `fa-ban` | `block` |
| Archive | `archive` | `InboxOutlined` | `Archive` | `Box` | `fa-box-archive` | `archive` |
| Export | `file-down` | `ExportOutlined` | `FileDownload` | — | `fa-file-export` | `file_export` |
| Import | `file-up` | `ImportOutlined` | `FileUpload` | — | `fa-file-import` | `upload_file` |
| Download | `download` | `DownloadOutlined` | `Download` | `Download` | `fa-download` | `download` |
| Upload | `upload` | `UploadOutlined` | `Upload` | `Upload` | `fa-upload` | `upload` |
| Print | `printer` | `PrinterOutlined` | `Print` | `Printer` | `fa-print` | `print` |
| Filter | `funnel` | `FilterOutlined` | `FilterList` | `Filter` | `fa-filter` | `filter_list` |
| Refresh | `refresh-cw` | `ReloadOutlined` | `Refresh` | `Refresh` | `fa-rotate-right` | `refresh` |
| Search | `search` | `SearchOutlined` | `Search` | `Search` | `fa-magnifying-glass` | `search` |
| More actions | `ellipsis` | `EllipsisOutlined` | `MoreHoriz` | `MoreFilled` | `fa-ellipsis` | `more_horiz` |
| Close | `x` | `CloseOutlined` | `Close` | `Close` | `fa-xmark` | `close` |
| Previous | `chevron-left` | `LeftOutlined` | `ChevronLeft` | `ArrowLeft` | `fa-chevron-left` | `chevron_left` |
| Next | `chevron-right` | `RightOutlined` | `ChevronRight` | `ArrowRight` | `fa-chevron-right` | `chevron_right` |
| Dropdown | `chevron-down` | `DownOutlined` | `ExpandMore` | `ArrowDown` | `fa-chevron-down` | `keyboard_arrow_down` |
| Copy | `copy` | `CopyOutlined` | `ContentCopy` | `CopyDocument` | `fa-copy` | `content_copy` |
| External link | `external-link` | `LinkOutlined` | `OpenInNew` | `TopRight` | `fa-arrow-up-right-from-square` | `open_in_new` |
| Calendar | `calendar` | `CalendarOutlined` | `CalendarToday` | `Calendar` | `fa-calendar` | `calendar_today` |
| Settings | `settings` | `SettingOutlined` | `Settings` | `Setting` | `fa-gear` | `settings` |
| Notifications | `bell` | `BellOutlined` | `Notifications` | `Bell` | `fa-bell` | `notifications` |
| Help | `circle-question-mark` | `QuestionCircleOutlined` | `Help` | `QuestionFilled` | `fa-circle-question` | `help` |
| Error | `circle-exclamation-point` | `ExclamationCircleOutlined` | `Error` | `Warning` | `fa-circle-exclamation` | `error` |
| No results | `search-x` | `FileSearchOutlined` | `SearchOff` | `Search` | `fa-magnifying-glass` | `search_off` |
| Not found | `file-question-mark` | `FileUnknownOutlined` | `FindInPage` | `DocumentRemove` | `fa-file-circle-question` | `unknown_document` |
| No permission | `lock` | `LockOutlined` | `Lock` | `Lock` | `fa-lock` | `lock` |
| Success | `circle-check` | `CheckCircleOutlined` | `CheckCircle` | `CircleCheck` | `fa-circle-check` | `check_circle` |

## Size, colour and placement

- **Size.** 16px beside text, in buttons, menu items, nav, inputs and badges (`size-4`). 20px only for top-bar icon buttons (`size-5`). 32–40px for a state illustration (`size-8` to `size-10`). An icon font is set to the same pixel sizes.
- **Style.** The set's default stroke (2px for lucide). One style per app: no mix of outlined and filled, or of two stroke widths.
- **Colour.** `currentColor`, so the icon follows its text. A destructive menu item colours its icon and text alike. A meaningful icon that stands alone meets 3:1 contrast; one beside its label is decorative.
- **Placement.** Before the label, with a 6–8px gap (`inline-flex items-center gap-1.5` or `gap-2`). A trailing icon is only for a dropdown chevron or an external-link mark. The search input has a leading search icon inside the field. A custom date picker has a trailing calendar; a native `<input type="date">` keeps the browser's own indicator.
- **Names.** An icon beside text is `aria-hidden="true"`. An icon-only button takes its name from `aria-label`, never from the icon. An icon is never the only signal of a meaning: status badges and banners keep their text.

## Icons in empty, error and not-found states

States with nothing else to show get one icon above the sentence:

| State | Icon |
|---|---|
| First use ("No orders yet") | the entity's icon, the one its nav item uses (`shopping-cart` for orders) |
| No results | `search-x` |
| Not found (a deleted record, a wrong link) | `file-question-mark` |
| No permission | `lock` |
| A dashboard widget's positive empty state ("No late shipments in the last 7 days") | `circle-check`, in the success tone |

- The illustration is 32–40px, in one muted colour (`text-muted-foreground`; `text-slate-400` is fine because it carries no meaning), with the set's default stroke, `aria-hidden="true"`, centred above the title. Never a tinted square behind it, a gradient, a multicolour picture or an emoji.
- **Errors keep the danger tone.** A region that failed to load shows a tinted `role="alert"` message with a 16–20px error icon leading the sentence, coloured by `currentColor`, and Retry (`feedback-states.md`). An error over data that is still valid stays an inline banner above the dimmed data. Neither gets a large grey illustration.
- **Library empty components.** Ant `Empty` takes the icon as `image`, in place of its default picture. Element Plus `el-empty` takes it in the `#image` slot. MUI has no empty component: use the `EmptyState` pattern in `feedback-states.md`.

## Icon fonts

```html
<!-- Font Awesome -->
<button type="button" class="btn"><i class="fa-solid fa-plus" aria-hidden="true"></i> Create order</button>
<!-- Material Symbols: without aria-hidden the ligature "add" is read aloud and copied -->
<button type="button" class="btn"><span class="material-symbols-outlined" aria-hidden="true">add</span> Create order</button>
<!-- Icon only: the name is on the button -->
<button type="button" aria-label="Actions for order SO-1043" title="Actions for order SO-1043"><i class="fa-solid fa-ellipsis" aria-hidden="true"></i></button>
```

- Size the glyph with `font-size: 16px` (20px in the top bar) and `line-height: 1`, inside a flex row with the label, so it sits on the text's centre line.
- Every glyph is `aria-hidden="true"`. A ligature without it is read aloud ("add Create order") and ends up in copied text.
- Load the font the way the project already does. Never add a CDN link for a new icon font.

## A single HTML file

A standalone page with no icon package uses an inline sprite of lucide paths, so it works offline:

```html
<!-- Icons: Lucide (https://lucide.dev), ISC License -->
<svg style="display: none">
  <symbol id="i-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></symbol>
</svg>
<button type="button" class="inline-flex items-center gap-1.5 …"><svg class="size-4 shrink-0" aria-hidden="true"><use href="#i-plus"/></svg>Create order</button>
```

- Copy each path from lucide (`icons/<name>.svg` in the `lucide-static` package, or lucide.dev). Put only the icons the page uses in the sprite, with ids `i-<lucide name>`.
- Keep `fill`, `stroke` and the other line attributes on every `<symbol>`, as above, or write them once in CSS for the icons themselves: `svg:has(> use) { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }`. On the outer `<svg>` they do not reach the icons, and each one turns into a black shape.
- Hide the sprite with `display: none`. Browsers apply `hidden` to HTML elements only: without Tailwind's reset, `<svg hidden>` leaves a gap of 300 × 150px at the top of the page.
- Keep the attribution comment: lucide is ISC licensed.

## What not to do

- Coloured icon tiles on KPI cards: [kpi-icon-tiles](anti-patterns.md#kpi-icon-tiles).
- Emoji as icons: [emoji-icon](anti-patterns.md#emoji-icon).
- Icons on every link, table cell or column header, on the form and dialog buttons of an app that has none, or on a coloured square: [icon-soup](anti-patterns.md#icon-soup).
- A row of identical-looking icon buttons (`tables.md` Row actions).
- A second icon set next to the project's, or lucide added to a project on Font Awesome or `@ant-design/icons`.
- An icon-only button without a name, or an icon as the only signal of a meaning.
- One icon for two actions (a pencil for Edit and for Rename), or two icons for one action on different screens.
