# Component libraries: Ant Design, MUI, Element Plus, Vuetify and Angular Material

Read this when the screens are built with Ant Design (antd 6), MUI (Material UI 9 with MUI X Data Grid 9), Vue 3 with Element Plus 2, Vuetify 4 or Angular Material 22. It names the props that carry the rules of `tables.md`, `filters-search.md`, `forms.md` and `feedback-states.md`. Values go through the shared formatter in `data-formatting.md`. List state lives in the URL as described in `filters-search.md`. The React examples reuse `useOrderFilters` from `react-shadcn.md`. Props checked in 2026-12 against antd 6.7, @mui/material 9.6, @mui/x-data-grid 9.19, element-plus 2.14, vuetify 4.4.2 and @angular/material 22.3.3.

## Contents
- [What to keep and what to set](#what-to-keep-and-what-to-set)
- [Ant Design](#ant-design)
- [MUI](#mui)
- [Vue with Element Plus](#vue-with-element-plus)
- [Vuetify](#vuetify)
- [Angular Material](#angular-material)
- [Checklist](#checklist)

## What to keep and what to set

- Keep the library's components, its icon package and the project's theme. The icons come from `@ant-design/icons` (`PlusOutlined`, `DeleteOutlined`…), `@mui/icons-material` (`Add`, `Delete`…) `@element-plus/icons-vue` (`Plus`, `Delete`…) or, in Angular Material, `<mat-icon>` with the project's icon font or registered SVGs (`add`, `delete`…; it sets `aria-hidden="true"` itself); which controls carry one and the icon for each action are in `icons.md`. Ant icons render `role="img"` with an English `aria-label`, so an Ant icon beside text gets `aria-hidden`. The library's empty picture gives way to one 40px icon: Ant `Empty` through `image`, Element Plus `el-empty` through the `#image` slot. A list stays the library's table, not a hand-built `<table>`. A change of look (colour, radius, shadow, font) is made once in the theme (`ConfigProvider theme`, `createTheme`, Element Plus SCSS variables, Vuetify `createVuetify` theme/defaults), never on one screen with `style`, `sx` or `!important`.
- The layout, state and saving rules apply in full, through props: range, total and page size on the pager, right-aligned numbers, 40px rows, labels above fields, a confirmation that names the record, and empty, loading and error states inside the table.
- The library's theme defaults stay (SKILL.md Scope and precedence). When you create the theme of a new app, use the values under Theme in each section; map an existing theme with `tokens.md` (Mapping to existing design systems).
- These defaults break a layout or behaviour rule. Override them with a prop on every screen, or once in the theme's default props:

| Default | Rule | Set |
|---|---|---|
| Ant `Table` `size="large"`: 55px rows | Rows 32–48px, 40px by default | `size="small"`: 39px |
| MUI `Table`: 53px rows; Data Grid: 52px | The same | `<Table size="small">`: 33px; Data Grid `rowHeight={40} columnHeaderHeight={40}` |
| Vuetify `v-data-table-server` at default density: 52px rows | The same | `density="compact"` (36px) or `density="comfortable"` (44px) |
| Angular Material 3 `mat-table` at default density: 52px rows | The same | `mat.table-overrides((row-item-container-height: 40px))` in the shared table theme |
| Page sizes 10 · 20 · 50 · 100 (Ant), 10 · 25 · 50 · 100 (MUI), 10 to 100 (Element Plus); Data Grid opens at 100 rows | DESIGN.md Shared patterns (25 · 50 · 100) | `pageSizeOptions`, `rowsPerPageOptions`, `page-sizes`, and the size from the URL |
| Ant `Pagination` shows no range or total; Element Plus shows "Total 128" only | "1–25 of 128" | `showTotal`; Element Plus `layout` with `slot` |
| Vuetify `v-data-table-server` defaults `items-per-page-options` to 10 · 25 · 50 · 100 · All (`-1`) | DESIGN.md page sizes (25 · 50 · 100); no "All" on server-paged lists | `:items-per-page-options="[25, 50, 100]"` and page and size from the URL |
| Angular Material paginator defaults to a 50-row page and a single size option | Page sizes 25 · 50 · 100 with range and total | `[pageSizeOptions]="[25, 50, 100]"`, `MatPaginatorIntl`, and page and size from the URL |
| Labels beside fields: Ant `Form` (`horizontal`), Element Plus `el-form` (`right`) | Labels above fields | `layout="vertical"`; `label-position="top"` |
| MUI `TextField` puts the label inside the outline | Labels above fields | `FormLabel` above `OutlinedInput` in new forms; an app whose forms already use `TextField` keeps one style |
| Vuetify `v-text-field` puts the label inside the field | Labels above fields | Use a `<label :for="id">` above `v-text-field` in new forms; an existing app using floating labels keeps one style |
| Angular Material `mat-label` floats inside the form field | Labels above fields | Use an external `<label for="…">` in new forms. Keep the floating label where it is the established style |
| Confirm dialogs focus OK (Ant, Element Plus) | Focus never starts on the destructive button | Ant `focusable: { autoFocusButton: 'cancel' }`; Element Plus `autofocus: false` |

- The audit flags two theme defaults. Name them in the reply and change them only in the theme, once:
  - White text on the default primary: Ant `#1677ff` gives 4.1:1 and Element Plus `#409eff` 2.8:1, under the 4.5:1 that 14px button text needs (audit `text-contrast`); MUI `#1976d2` passes at 4.6:1. Offer `#1d4ed8` (6.7:1) unless DESIGN.md or the user names a brand colour.
  - MUI buttons are ALL CAPS (`typography.button.textTransform: 'uppercase'`; audit `uppercase-text`). A new theme sets `'none'`; an existing app keeps it until the user agrees.

## Ant Design

### Table, pagination and states
- `rowKey="id"`, so selection follows the record, not the row index. `size="small"` for 39px rows.
- Number columns: `align: 'right'` (header and cells) and `className: 'tabular-nums'` (Tailwind's class, or a CSS rule with `font-variant-numeric: tabular-nums`).
- `pagination`: `current`, `pageSize` and `total` come from the URL and the server; `showSizeChanger: true` (without it Ant shows the select only above 50 records, `totalBoundaryShowSizeChanger`), `pageSizeOptions: [25, 50, 100]` and `showTotal: (total, [from, to]) => …`. One `onChange(page, pageSize)` handles both; a size change returns to page 1. The pager then reads "1–25 of 128 … 25 / page", which the audit's `pagination` rule accepts.
- States: Ant shows `locale.emptyText` under the header whenever `dataSource` is empty. Pass `[]` while the first page loads or failed, and let `emptyText` show the skeleton, the error with Retry, no results or first use. `loading` is for a refetch with rows on screen: Ant keeps them under its mask.
- Selection: `rowSelection.selectedRowKeys` is controlled, and `getCheckboxProps: (o) => ({ 'aria-label': … })` names each row checkbox (Ant names the header one "Select all"). The bulk bar, "Select all N matching" and the reset rule are those of `tables.md`: a page, size, sort, filter or search change clears the selection.

```tsx
import { useEffect, useState, type Key } from 'react'
import { DeleteOutlined, EllipsisOutlined, FileSearchOutlined, ShoppingCartOutlined } from '@ant-design/icons'
import { Alert, App, Button, Dropdown, Empty, Skeleton, Table, type TableProps } from 'antd'
import { formatAmount, formatNumber } from '@/lib/format'
import { useOrderFilters } from './order-params' // react-shadcn.md
type Order = { id: string; number: string; customer: string; total: number }
type Props = { rows?: Order[]; total: number; pending: boolean; failed: boolean; refetching: boolean; locale: string
  refetch: () => void; onCreate: () => void; deleteOrder: (o: Order) => Promise<void> }
export function OrdersTable({ rows, total, pending, failed, refetching, locale, refetch, onCreate, deleteOrder }: Props) {
  const { params, filtered, setPage, setSize, clearAll } = useOrderFilters(), { modal, message } = App.useApp()
  const [selected, setSelected] = useState<Key[]>([]), fmt = (n: number) => formatNumber(n, locale)
  useEffect(() => setSelected([]), [JSON.stringify(params)]) // page, size, sort, filter or search changed
  const confirmDelete = (o: Order) => {
    const impact = 'Its invoice and shipment are deleted too. This cannot be undone.'
    const dialog = modal.confirm({ title: `Delete order ${o.number}?`, content: impact, okText: 'Delete order', cancelText: 'Keep order',
      okButtonProps: { danger: true }, focusable: { autoFocusButton: 'cancel' },
      onOk: () => deleteOrder(o).then(() => { message.success(`Order ${o.number} deleted`) }, (err) => {
        dialog.update({ content: <>{impact}<Alert type="error" title={`Couldn't delete order ${o.number}. Try again.`} /></> })
        throw err }) }) // a rejected promise keeps the dialog open
  }
  const columns: TableProps<Order>['columns'] = [
    { title: 'Order no.', dataIndex: 'number', render: (v: string, o) => <a href={`/orders/${o.id}`}>{v}</a> },
    { title: 'Customer', dataIndex: 'customer' },
    { title: 'Total (VND)', dataIndex: 'total', align: 'right', className: 'tabular-nums', render: (v: number) => formatAmount(v, 'VND', locale) },
    { title: 'Actions', key: 'actions', align: 'right',
      render: (_, o) => <Dropdown trigger={['click']} menu={{ items: [{ key: 'delete', danger: true, icon: <DeleteOutlined aria-hidden />, label: 'Delete', onClick: () => confirmDelete(o) }] }}>
        <Button size="small" type="text" icon={<EllipsisOutlined aria-hidden />} aria-label={`Actions for order ${o.number}`} title={`Actions for order ${o.number}`} /></Dropdown> },
  ]
  const emptyText = pending ? <Skeleton active title={false} paragraph={{ rows: 6 }} />
    : failed ? <Alert type="error" showIcon title="Couldn't load orders. Check your connection and try again." action={<Button size="small" onClick={refetch}>Retry</Button>} />
    : filtered ? <Empty image={<FileSearchOutlined aria-hidden style={{ fontSize: 40 }} />} styles={{ image: { height: 40 } }} description="No orders match these filters"><Button onClick={clearAll}>Clear filters</Button></Empty>
    : <Empty image={<ShoppingCartOutlined aria-hidden style={{ fontSize: 40 }} />} styles={{ image: { height: 40 } }} description="No orders yet. Orders from every channel appear here."><Button type="primary" onClick={onCreate}>Create order</Button></Empty>
  return (<Table<Order> rowKey="id" size="small" columns={columns} dataSource={pending ? [] : rows ?? []} loading={refetching} locale={{ emptyText }}
    rowSelection={{ selectedRowKeys: selected, onChange: setSelected, getCheckboxProps: (o) => ({ 'aria-label': `Select order ${o.number}` }) }}
    pagination={total > 0 && { current: params.page, pageSize: params.size, total, showSizeChanger: true, pageSizeOptions: [25, 50, 100],
      showTotal: (t, [from, to]) => `${fmt(from)}–${fmt(to)} of ${fmt(t)}`,
      onChange: (page, size) => (size !== params.size ? setSize(size) : setPage(page)) }} />)
}
```

### Forms and confirmations
- `<Form layout="vertical" validateTrigger="onBlur" scrollToFirstError={{ focus: true }}>`: labels above, each field checked when it loses focus, and on submit the first invalid field scrolls into view and takes focus (`focus` needs antd 5.24+). `requiredMark` (on by default) puts `*` on required fields.
- Server errors: `form.setFields([{ name: 'email', errors: ['This email is already used'] }])`, then `form.scrollToField('email', { focus: true })` for the first one. Keep the values; never call `resetFields()` after a failure. Three or more errors show `ErrorSummary` (`forms.md`), built from `onFinishFailed`'s `errorFields`.
- Save is `<Button type="primary" htmlType="submit" loading={saving}>`; `loading` disables it and shows its spinner. "Unsaved changes" comes from `form.isFieldsTouched()` or `onValuesChange`, with the leave guard of `forms.md`.
- Confirm through `App.useApp().modal.confirm`, as above: the static `Modal.confirm` does not read the `ConfigProvider` theme or locale. When `onOk` returns a promise, OK shows a spinner and the dialog closes only when it resolves.
- `message.success` names the record ("Order DH-1043 deleted"). A bulk run with failures gets the persistent banner of `bulk-import-export.md` instead.

### Theme
For a new app, set the theme once, around the app:

```tsx
import type { ReactNode } from 'react'
import { App, ConfigProvider } from 'antd'
import viVN from 'antd/locale/vi_VN'
import dayjs from 'dayjs'
import 'dayjs/locale/vi'
dayjs.locale('vi') // month and day names in DatePicker
const theme = { token: { colorPrimary: '#1d4ed8', borderRadius: 4, fontSize: 14, controlHeight: 32 } } // colorPrimary: DESIGN.md's accent
export const Providers = ({ children }: { children: ReactNode }) => (
  <ConfigProvider locale={viVN} theme={theme}><App>{children}</App></ConfigProvider>)
```

- `fontSize` 14 and `controlHeight` 32 are Ant's defaults already; `borderRadius` 4 sets controls (Foundations).
- Cards keep `variant="outlined"`, the default: a border and no shadow. `hoverable` adds a shadow, so leave it off.
- Status tags map the five tones of `permissions-audit.md` to `Tag color`: neutral `default`, info `processing`, success `success`, warning `warning`, danger `error`. Map each entity status once, in DESIGN.md.

## MUI

### Data Grid or Table
- Use the Data Grid (MUI X) for lists with server paging, sorting and selection, and `Table` with `TablePagination` for short related lists and line items.
- Data Grid paging: `paginationMode`, `sortingMode` and `filterMode` set to `"server"`, with `rowCount`. `paginationModel` is zero-based (`page - 1`); `pageSizeOptions={[25, 50, 100]}`.
- Columns with `type: 'number'` align right, header included; add `cellClassName: 'tabular-nums'`. Format in `valueFormatter: (value) => …`, the signature since v7.
- States: `loading` shows a skeleton when there are no rows and a progress bar over the old rows during a refetch (`slotProps.loadingOverlay` changes either). With server filtering an empty result is `noRowsOverlay`, not `noResultsOverlay`; give it first use, no results and the error with Retry through `slotProps`.
- Selection: `checkboxSelection` with `checkboxSelectionVisibleOnly`, so the header checkbox selects this page and the bulk bar offers "Select all N matching" (`tables.md`); without it the header checkbox selects every row. `rowSelectionModel` is `{ type: 'include', ids: new Set() }`, cleared on any page, size, sort, filter or search change. `disableRowSelectionOnClick` keeps a row click for opening the record.
- The footer is `TablePagination`: "Rows per page:" and "1–25 of 128". `createTheme(…, gridViVN, viVN)` translates it, except the grid's range text: Vietnamese has none built in, so pass `localeText={{ paginationDisplayedRows: ({ from, to, count }) => … }}` ("1–25 trên 128").
- `Table`: `<Table size="small" aria-label="Orders">`, `align="right"` on the numeric `TableCell`s of header and body, and `TablePagination` with `component="div"`, `count`, `page` (zero-based), `rowsPerPage`, `rowsPerPageOptions={[25, 50, 100]}`, `onPageChange` and `onRowsPerPageChange`.

```tsx
import { useEffect, useState, type ComponentType } from 'react'
import { Alert, Button, Stack, Typography, type SvgIconProps } from '@mui/material'
import SearchOff from '@mui/icons-material/SearchOff'
import ShoppingCart from '@mui/icons-material/ShoppingCart'
import { DataGrid, type GridColDef, type GridRowSelectionModel } from '@mui/x-data-grid'
import { formatAmount } from '@/lib/format'
import { useOrderFilters } from './order-params' // react-shadcn.md
type Action = { label: string; onClick: () => void }
type Icon = ComponentType<SvgIconProps>
declare module '@mui/x-data-grid' { interface NoRowsOverlayPropsOverrides { message: string; action: Action; icon?: Icon } }
type Order = { id: string; number: string; customer: string; total: number }
const none = (): GridRowSelectionModel => ({ type: 'include', ids: new Set() })
function StateOverlay({ message, action, icon: Icon }: { message: string; action: Action; icon?: Icon }) {
  const button = <Button variant="outlined" size="small" onClick={action.onClick}>{action.label}</Button>
  return (<Stack alignItems="center" justifyContent="center" spacing={1.5} sx={{ height: '100%', px: 2 }}>
    {Icon ? <><Icon aria-hidden sx={{ fontSize: 40, color: 'text.disabled' }} /><Typography variant="body2">{message}</Typography>{button}</>
      : <Alert severity="error" action={button}>{message}</Alert>}</Stack>) // an error keeps the danger tone (icons.md)
}
type Props = { rows?: Order[]; total: number; pending: boolean; failed: boolean; refetching: boolean; locale: string; refetch: () => void; onCreate: () => void }
export function OrdersGrid({ rows, total, pending, failed, refetching, locale, refetch, onCreate }: Props) {
  const { params, filtered, setPage, setSize, clearAll } = useOrderFilters(), [selection, setSelection] = useState(none)
  useEffect(() => setSelection(none()), [JSON.stringify(params)]) // page, size, sort, filter or search changed
  const columns: GridColDef<Order>[] = [
    { field: 'number', headerName: 'Order no.', width: 140 },
    { field: 'customer', headerName: 'Customer', flex: 1 },
    { field: 'total', headerName: 'Total (VND)', type: 'number', width: 160, cellClassName: 'tabular-nums', valueFormatter: (v: number) => formatAmount(v, 'VND', locale) },
  ]
  const overlay = failed ? { message: "Couldn't load orders. Check your connection and try again.", action: { label: 'Retry', onClick: refetch } }
    : filtered ? { message: 'No orders match these filters', action: { label: 'Clear filters', onClick: clearAll }, icon: SearchOff }
    : { message: 'No orders yet. Orders from every channel appear here.', action: { label: 'Create order', onClick: onCreate }, icon: ShoppingCart }
  return (<DataGrid aria-label="Orders" rows={rows ?? []} columns={columns} rowCount={total} loading={pending || refetching}
    paginationMode="server" sortingMode="server" filterMode="server" pageSizeOptions={[25, 50, 100]}
    paginationModel={{ page: params.page - 1, pageSize: params.size }}
    onPaginationModelChange={(m) => (m.pageSize !== params.size ? setSize(m.pageSize) : setPage(m.page + 1))}
    checkboxSelection checkboxSelectionVisibleOnly disableRowSelectionOnClick rowSelectionModel={selection} onRowSelectionModelChange={setSelection}
    rowHeight={40} columnHeaderHeight={40} slots={{ noRowsOverlay: StateOverlay }} slotProps={{ noRowsOverlay: overlay }} />)
}
```

### Forms and confirmations
- Labels above fields: `FormControl` around `FormLabel htmlFor`, `OutlinedInput size="small"` and `FormHelperText`. `required` and `error` on the `FormControl` add the `*`, the colours and `aria-invalid`.
- With react-hook-form, take `ref` out of `field` and pass it as `inputRef`, so `setFocus` and focus on the first error reach the `<input>`, not the outline.
- Save is `<Button type="submit" variant="contained" loading={isSubmitting}>`.
- Confirmation: `Dialog` with `role="alertdialog"`, `aria-labelledby` and `aria-describedby`. Cancel comes first with `autoFocus`, and the destructive `Button color="error"` last with a verb + object label. The dialog stays open with `loading` on that button while the request runs, and shows a failure inside it.

```tsx
import { useState } from 'react'
import { Controller, type Control } from 'react-hook-form'
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControl, FormHelperText, FormLabel, OutlinedInput } from '@mui/material'
export const EmailField = ({ control }: { control: Control<{ email: string }> }) => (
  <Controller name="email" control={control} render={({ field: { ref, ...field }, fieldState }) => (
    <FormControl required error={!!fieldState.error} fullWidth sx={{ maxWidth: 480 }}>
      <FormLabel htmlFor="email">Billing email</FormLabel>
      <OutlinedInput id="email" type="email" size="small" inputRef={ref} {...field} aria-describedby="email-help" />
      <FormHelperText id="email-help">{fieldState.error?.message ?? 'Invoices are sent to this address'}</FormHelperText>
    </FormControl>)} />)
type Props = { open: boolean; role: string; users: number; onClose: () => void; onDelete: () => Promise<void> }
export function DeleteRoleDialog({ open, role, users, onClose, onDelete }: Props) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const confirm = async () => { setBusy(true); setError('')
    try { await onDelete(); onClose() } catch { setError(`Couldn't delete role ${role}. Try again.`) } finally { setBusy(false) } }
  return (<Dialog open={open} onClose={busy ? undefined : onClose} role="alertdialog" aria-labelledby="delete-title" aria-describedby="delete-impact">
    <DialogTitle id="delete-title">Delete role {role}?</DialogTitle>
    <DialogContent><DialogContentText id="delete-impact">{users} users will lose these permissions.</DialogContentText>
      <DialogContentText role="alert" color="error">{error}</DialogContentText></DialogContent>
    <DialogActions><Button autoFocus disabled={busy} onClick={onClose}>Keep role</Button>
      <Button variant="contained" color="error" loading={busy} onClick={confirm}>Delete role</Button></DialogActions>
  </Dialog>)
}
```

### Theme
For a new app:

```tsx
import { createTheme } from '@mui/material/styles'
import { viVN } from '@mui/material/locale'
import { viVN as gridViVN } from '@mui/x-data-grid/locales'
export const theme = createTheme({
  palette: { primary: { main: '#1d4ed8' } }, // DESIGN.md's accent
  shape: { borderRadius: 4 },
  typography: { fontSize: 14, body1: { fontSize: '0.875rem' }, button: { textTransform: 'none' } },
  components: {
    MuiCard: { defaultProps: { variant: 'outlined' } }, // a border, no shadow
    MuiButton: { defaultProps: { disableElevation: true, size: 'small' } },
    MuiOutlinedInput: { defaultProps: { size: 'small' } },
  },
}, gridViVN, viVN)
```

- `body1` defaults to 16px; 14px matches the body size in Foundations. Menus, popovers and dialogs keep their elevation, which is where shadows belong.

## Vue with Element Plus

Element Plus is the example here: a Vue 3 kit made for desktop admin screens, with a table, pager, form and a Vietnamese locale built in. PrimeVue applies the same rules through its own props; Vuetify has its own section below. Ant Design Vue follows the Ant Design section, but its props match antd 4 and 5, so check each one in its docs (`autoFocusButton`, not `focusable.autoFocusButton`; Alert `message`, not `title`).

- `el-table`: `row-key="id"`, and `align="right"` with `class-name="tabular-nums"` on number columns (the header follows `align`). The default size gives 40px rows. The `#empty` slot shows under the header whenever `data` is empty: use it for the skeleton, the error with Retry, no results and first use. `v-loading` dims the rows during a refetch; import `vLoading` when you register components one by one.
- `el-pagination`: `layout="slot, ->, sizes, prev, pager, next"` with the range in the default slot, `:page-sizes="[25, 50, 100]"`, and one `@change(currentPage, pageSize)` handler (2.4.4+). Its Next button is named "Go to next page" ("Đến trang sau" in `vi`) and the size select reads "25/page".
- Chips are `el-button`s named "Remove filter …": the close button of `el-tag closable` is only named "Close". Row checkboxes are named "Select this row" and the header one "Select all rows".
- Confirm with `ElMessageBox.confirm(message, title, { confirmButtonText: 'Delete order', cancelButtonText: 'Keep order', confirmButtonType: 'danger', autofocus: false, beforeClose })`. Element Plus can autofocus only the confirm button, so turn it off: focus starts on the box, and Enter does nothing until a button has focus. `beforeClose(action, instance, done)` keeps the box open while the request runs (`instance.confirmButtonLoading = true`).
- Forms: `<el-form label-position="top" :rules="rules" scroll-to-error>`, with `trigger: 'blur'` in each rule. Locale: `<el-config-provider :locale="vi">` with `import vi from 'element-plus/es/locale/lang/vi'`.
- Theme for a new app: the SCSS `$colors` map (`'primary': ('base': …)`) sets the accent and derives its light shades. `--el-border-radius-base` (4px) and `--el-font-size-base` (14px) already match Foundations.

```vue
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Close, Search, ShoppingCart } from '@element-plus/icons-vue'
import { formatAmount, formatNumber } from '@/lib/format' // data-formatting.md
import { fetchOrders, type Order } from './api' // resolves { rows, total }
const props = defineProps<{ locale: string }>(), emit = defineEmits<{ create: [] }>()
const route = useRoute(), router = useRouter(), q = (key: string) => route.query[key]
const sizes = [25, 50, 100], size = computed(() => sizes.find((s) => String(s) === q('size')) ?? 25)
const page = computed(() => (/^[1-9]\d*$/.test(String(q('page'))) ? Number(q('page')) : 1)) // 0, -3, 2.5 and abc are page 1
const status = computed(() => ([] as unknown[]).concat(q('status') ?? []).map(String)), filtered = computed(() => !!q('q') || status.value.length > 0)
const go = (patch: Record<string, unknown>, push = false) => router[push ? 'push' : 'replace']({ query: { ...route.query, ...patch } }) // undefined drops a key
const rows = ref<Order[]>([]), from = ref(0), total = ref(0), loading = ref(true), failed = ref(false), refetching = ref(false), search = ref(String(q('q') ?? ''))
let current: AbortController | undefined
async function load() {
  current?.abort() // a new request cancels the last one, so a late answer never replaces newer rows
  const { signal } = (current = new AbortController())
  const forced = q('state') // mock data only: ?state=loading | error | empty (SKILL.md States)
  if (forced === 'loading') return // hold the skeleton
  refetching.value = !loading.value; failed.value = false
  try {
    if (forced === 'error') throw new Error('forced error state')
    const res = forced === 'empty' ? { rows: [], total: 0 } : await fetchOrders({ page: page.value, size: size.value, q: q('q'), status: status.value }, signal)
    if (signal.aborted) return
    const last = Math.max(1, Math.ceil(res.total / size.value))
    if (page.value > last) return await go({ page: last }) // an old link, or the last row of the last page was deleted
    rows.value = res.rows; total.value = res.total; from.value = (page.value - 1) * size.value
  } catch { if (!signal.aborted) failed.value = true } finally { if (!signal.aborted) loading.value = refetching.value = false }
}
watch(() => route.query, load, { immediate: true })
let timer: ReturnType<typeof setTimeout> | undefined
const onSearch = () => { clearTimeout(timer); timer = setTimeout(() => go({ q: search.value || undefined, page: undefined }), 300) }
const clearAll = () => { search.value = ''; go({ q: undefined, status: undefined, page: undefined }) }
const chips = computed(() => [
  ...(q('q') ? [{ key: 'q', label: `Search: ${q('q')}`, remove: () => { search.value = ''; go({ q: undefined, page: undefined }) } }] : []),
  ...status.value.map((s) => ({ key: `status-${s}`, label: `Status: ${s}`, remove: () => go({ status: status.value.filter((x) => x !== s), page: undefined }) })),
])
const fmt = (n: number) => formatNumber(n, props.locale)
const range = computed(() => `${fmt(from.value + 1)}–${fmt(from.value + rows.value.length)} of ${fmt(total.value)}`)
</script>

<template>
  <el-input v-model="search" :prefix-icon="Search" clearable aria-label="Search orders" placeholder="Search orders" style="width: 300px" @input="onSearch" @clear="onSearch" />
  <div v-if="chips.length" class="chips">
    <el-button v-for="c in chips" :key="c.key" size="small" round :aria-label="`Remove filter ${c.label}`" @click="c.remove">
      {{ c.label }}<el-icon class="el-icon--right"><Close /></el-icon></el-button>
    <el-button link type="primary" @click="clearAll">Clear all</el-button>
  </div>
  <p role="status">{{ failed && rows.length ? "Couldn't refresh orders. The rows below may be out of date." : total ? `${fmt(total)} orders` : '' }}</p>
  <el-table v-loading="refetching" :data="rows" row-key="id">
    <el-table-column type="selection" width="44" />
    <el-table-column prop="number" label="Order no." min-width="140" />
    <el-table-column prop="customer" label="Customer" min-width="200" />
    <el-table-column prop="total" label="Total (VND)" align="right" class-name="tabular-nums" min-width="140">
      <template #default="{ row }">{{ formatAmount(row.total, 'VND', locale) }}</template>
    </el-table-column>
    <template #empty>
      <el-skeleton v-if="loading" :rows="5" animated />
      <el-alert v-else-if="failed" type="error" show-icon :closable="false" title="Couldn't load orders. Check your connection and try again."><el-button size="small" @click="load">Retry</el-button></el-alert>
      <el-empty v-else-if="filtered" :image-size="40" description="No orders match these filters">
        <template #image><el-icon :size="40" aria-hidden="true"><Search /></el-icon></template><el-button @click="clearAll">Clear filters</el-button></el-empty>
      <el-empty v-else :image-size="40" description="No orders yet. Orders from every channel appear here.">
        <template #image><el-icon :size="40" aria-hidden="true"><ShoppingCart /></el-icon></template><el-button type="primary" @click="emit('create')">Create order</el-button></el-empty>
    </template>
  </el-table>
  <el-pagination v-if="total > 0" :current-page="page" :page-size="size" :page-sizes="sizes" :total="total" layout="slot, ->, sizes, prev, pager, next"
    @change="(p: number, s: number) => (s !== size ? go({ size: s, page: undefined }) : go({ page: p }, true))">
    <span class="tabular-nums">{{ range }}</span>
  </el-pagination>
</template>
```

## Vuetify

### Table, pagination and states
- Use `v-data-table-server` with `item-value="id"` so selection follows the record ID, not the row index. Pass `:items-length="total"`, `:page="page"`, `:items-per-page="size"`, and `:items-per-page-options="[25, 50, 100]"` (matching `DESIGN.md`), and sync `page` and `size` with the URL in `@update:options`. Reset to page 1 when `size`, sort, filters or search change, and clear row selection on the same transitions.
- Never keep Vuetify's default `items-per-page-options` (`10, 25, 50, 100` and `-1` / "All") on a server-paged list: `-1` asks the API for every matching row at once, defeating server pagination, stalling the backend and browser on large datasets, and breaking the bounded page sizes in `DESIGN.md`.
- The built-in footer already displays the range and total (`{0}-{1} of {2}` via `$vuetify.dataFooter.pageText`) and an `items-per-page-text` label ("Items per page:"). Keep both visible when `total > 0` (hide the footer with `:hide-default-footer="total === 0"` when empty). Translate those strings through Vuetify's locale (`createVuetify({ locale: { locale: 'vi', messages: { vi } } })`) or explicit `items-per-page-text` / `page-text` props so non-English screens do not leak English footer labels.
- Row height: `density="default"` renders 52px rows, above the skill's 32–48px range. Use `density="compact"` (36px rows) or `density="comfortable"` (44px rows)—set it once in `createVuetify({ defaults: { VDataTableServer: { density: 'compact' } } })` so every admin table matches. Right-align numeric and monetary columns with `align: 'end'` in the header definition (aligning header and cells together) and `cellProps: { class: 'tabular-nums' }` (CSS `font-variant-numeric: tabular-nums`).
- States inside the table under its header: use `#loading` with `<v-skeleton-loader type="table-row@5" />` on first load, and `#no-data` for first use, no results (with Clear filters) or an error alert with Retry. During a refetch, keep the existing `items` array on screen while `:loading="refetching"` shows the top progress bar. Vuetify replaces the rows whenever `#loading` is provided and `loading` is true, so provide that slot only on first load with `<template v-if="loading" #loading>`.

```vue
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { formatAmount, formatNumber } from '@/lib/format' // data-formatting.md
import { fetchOrders, type Order } from './api' // resolves { rows, total }; forwards the signal to fetch

const props = defineProps<{ locale: string }>()
const emit = defineEmits<{ create: [] }>()
const route = useRoute(), router = useRouter(), q = (k: string) => route.query[k]
const page = computed(() => (/^[1-9]\d*$/.test(String(q('page'))) ? Number(q('page')) : 1)) // 0, -3, 2.5 and abc are page 1
const size = computed(() => Number(q('size') ?? 25))
const filtered = computed(() => !!q('q') || !!q('status'))
const go = (patch: Record<string, unknown>, push = false) =>
  router[push ? 'push' : 'replace']({ query: { ...route.query, ...patch } })

const headers = [
  { title: 'Order no.', key: 'number', minWidth: '140px' },
  { title: 'Customer', key: 'customer', minWidth: '200px' },
  { title: 'Total (VND)', key: 'total', align: 'end' as const, cellProps: { class: 'tabular-nums' }, minWidth: '140px' },
]
type SortItem = { key: string; order?: 'asc' | 'desc' }
const sortBy = computed<SortItem[]>(() => {
  const key = q('sort')
  return typeof key === 'string' && headers.some((h) => h.key === key) ? [{ key, order: q('order') === 'desc' ? 'desc' : 'asc' }] : []
})

const rows = ref<Order[]>([]), total = ref(0), loading = ref(true), refetching = ref(false), failed = ref(false)
const selected = ref<string[]>([])

let current: AbortController | undefined
async function load() {
  current?.abort() // a new request cancels the last one, so a late answer never replaces newer rows
  const { signal } = (current = new AbortController())
  refetching.value = !loading.value; failed.value = false
  try {
    const res = await fetchOrders({ page: page.value, size: size.value, q: q('q'), status: q('status'), sortBy: sortBy.value }, signal)
    if (signal.aborted) return
    rows.value = res.rows; total.value = res.total
  } catch { if (!signal.aborted) failed.value = true } finally { if (!signal.aborted) loading.value = refetching.value = false }
}
watch(() => route.query, () => { selected.value = []; load() }, { immediate: true })
onBeforeUnmount(() => current?.abort())

function onOptions(opts: { page: number; itemsPerPage: number; sortBy: SortItem[] }) {
  const next = opts.sortBy[0], previous = sortBy.value[0]
  if (next?.key !== previous?.key || (next && next.order !== previous?.order)) {
    go({ sort: next?.key, order: next ? (next.order ?? 'asc') : undefined, page: undefined })
  } else if (opts.itemsPerPage !== size.value) go({ size: opts.itemsPerPage, page: undefined })
  else if (opts.page !== page.value) go({ page: opts.page }, true)
}
</script>

<template>
  <p role="status">{{ failed && rows.length ? "Couldn't refresh orders. The rows below may be out of date." : total ? `${formatNumber(total, props.locale)} orders` : '' }}</p>
  <v-data-table-server
    v-model="selected"
    item-value="id"
    show-select
    density="compact"
    :headers="headers"
    :items="rows"
    :items-length="total"
    :page="page"
    :items-per-page="size"
    :items-per-page-options="[25, 50, 100]"
    :sort-by="sortBy"
    :loading="loading || refetching"
    :hide-default-footer="total === 0"
    @update:options="onOptions"
  >
    <template #item.total="{ item }">{{ formatAmount(item.total, 'VND', props.locale) }}</template>
    <template v-if="loading" #loading><v-skeleton-loader type="table-row@5" /></template>
    <template #no-data>
      <v-alert v-if="failed" type="error" variant="tonal" class="my-4 text-start">
        Couldn't load orders. Check your connection and try again.
        <template #append><v-btn size="small" variant="outlined" @click="load">Retry</v-btn></template>
      </v-alert>
      <div v-else-if="filtered" class="py-6">
        <p class="mb-2">No orders match these filters</p>
        <v-btn variant="outlined" @click="go({ q: undefined, status: undefined, page: undefined })">Clear filters</v-btn>
      </div>
      <div v-else class="py-6">
        <p class="mb-2">No orders yet. Orders from every channel appear here.</p>
        <v-btn color="primary" @click="emit('create')">Create order</v-btn>
      </div>
    </template>
  </v-data-table-server>
</template>
```

### Forms and confirmations
- `v-text-field` puts its label inside the field as a floating label. In a new form, place a visible `<label :for="id">` above `<v-text-field :id="id" variant="outlined" density="compact" />` (omitting the floating `label` prop) and validate on blur (`<v-form validate-on="blur">`), keeping the user's input intact if saving fails. Where an existing app already uses Vuetify's floating labels across its forms, keep that single style rather than mixing two label patterns.
- For destructive confirmations in `v-dialog`, name the record and state the impact, and start focus on the safe action (put `autofocus` on the Cancel / Keep button, never on the destructive button). Keep the dialog open while the request runs (`:persistent="submitting"`, `:loading="submitting"` and `:disabled="submitting"` on the confirm button), close only when the request succeeds, and display any failure inline so the user can retry or cancel.

### Theme
- Configure colours and component defaults once in `createVuetify({ theme: …, defaults: … })` rather than overriding per screen. Check white text on the theme's `primary` colour at 4.5:1 for normal-size button text (Vuetify's default light primary `#1867C0` passes at ~5.7:1, but lighter brand colours can fall under 4.5:1—offer `#1d4ed8` when a primary fails).

## Angular Material

### Table, pagination and states
- Keep `<table mat-table>` and pass stable record IDs through `trackBy`. Give monetary and numeric headers and cells the same right alignment and use `font-variant-numeric: tabular-nums`. Format the value using the shared number or amount formatter.
- For server paging, bind the server’s current page directly to `[dataSource]`. The paginator uses a zero-based `pageIndex`. Read the one-based page number and size from the URL, pass `[pageIndex]="page - 1"`, and update both through `(page)`. Reset to page 1 when the size changes or the filters change.
- Supply `MatPaginatorIntl` with the page-size label and `getRangeLabel(pageIndex, pageSize, total)`. Localize the numbers and use `Math.min((pageIndex + 1) * pageSize, total)` for the last item. Use a separate empty-range label when the total is zero.

```html
<mat-paginator aria-label="Order pages" [length]="total" [pageIndex]="page - 1" [pageSize]="size"
  [pageSizeOptions]="[25, 50, 100]" (page)="updatePage($event)"></mat-paginator>
```

- Use `*matNoDataRow` under the header for first load, first use, no matches, or an error with Retry. During a refresh, keep the existing rows and indicate progress over the table. Hide the pager when there are no results.

### Forms and confirmations
- In a new form, put a visible `<label for="supplier-name">Supplier name</label>` above the field. Give the `matInput` the matching `id` inside `<mat-form-field appearance="outline">`. Use `mat-error` for validation and keep submitted values visible after a server error. An existing app with floating `mat-label` stays consistent with its other forms.
- Open `MatDialog` with `autoFocus: '#keep-order'` targeting the Cancel button or another safe action. Name the record and describe what changes if the user confirms.
- When the user confirms, show that the request is pending and disable repeat confirmation. Keep the dialog open while the request runs. Close it on success. If it fails, show the error in the dialog and let the user retry or cancel.

### Theme
- Use the shared Material theme for density and colour. At Material 3 density 0 the data row is 52px. Put the 40px row override in the shared admin-table theme so it applies to every list using that class.

```scss
@use '@angular/material' as mat;

.admin-table {
  @include mat.table-overrides((row-item-container-height: 40px));
}

.admin-table .mat-column-total {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
```

- Check the primary and on-primary colour pair at 4.5:1 for normal-size text. If the theme uses white text on the primary colour, check that exact pair in the rendered button. Apply any colour fix in the shared theme.

## Checklist

- [ ] The library's table, form and dialog components are kept; a change of look is made once in the theme, never per screen with `style`, `sx` or `!important` [SKILL.md Scope and precedence]
- [ ] Rows are 32–48px (Ant `size="small"`, MUI `size="small"` or `rowHeight={40}`); number columns align right with tabular figures, header included [SKILL.md Tables]
- [ ] The pager shows the range and total, Rows per page from DESIGN.md (25 · 50 · 100) and Previous / Next; page and size live in the URL, and a size change returns to page 1 [SKILL.md List]
- [ ] The header checkbox selects the page, the bulk bar offers "Select all N matching", and a page, size, sort, filter or search change clears the selection [tables.md]
- [ ] First-use, no-results, loading and error states render inside the table under its header; a refetch keeps the old rows on screen [SKILL.md States]
- [ ] Labels sit above fields; fields validate on blur; submit focuses the first invalid field; input is kept when saving fails [SKILL.md Saving]
- [ ] Destructive confirmations name the record and the impact, never start with focus on the destructive button, and stay open until the request settles [feedback-states.md]
- [ ] The reply names a default primary that fails 4.5:1 under white text and offers `#1d4ed8` [SKILL.md Foundations]
