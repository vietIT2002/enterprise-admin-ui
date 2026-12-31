# Ant Design

The props for Ant Design (antd 6). What to keep, which defaults to change and the checklist are in `component-libraries.md`: read both.

## Table, pagination and states
- `rowKey="id"`, so selection follows the record, not the row index. `size="small"` for 39px rows.
- Rows that hold 32px inputs, such as invoice lines: wrap that table in `<ConfigProvider theme={{ components: { Table: { cellPaddingBlockSM: 4 }, Form: { itemMarginBottom: 0 } } }}>`. Its rows are then 41px; the defaults give 73px. Keep this out of the app's theme, where rows of plain text would shrink to 31px.
- Number columns: `align: 'right'` (header and cells) and `className: 'tabular-nums'` (Tailwind's class, or a CSS rule with `font-variant-numeric: tabular-nums`).
- `pagination`: `current`, `pageSize` and `total` come from the URL and the server; `showSizeChanger: true` (without it Ant shows the select only above 50 records, `totalBoundaryShowSizeChanger`), `pageSizeOptions: [25, 50, 100]` and `showTotal: (total, [from, to]) => …`. One `onChange(page, pageSize)` handles both; a size change returns to page 1. The pager then reads "1–25 of 128 … 25 / page", which the audit's `pagination` rule accepts.
- States: Ant shows `locale.emptyText` under the header whenever `dataSource` is empty. Pass `[]` while the first page loads or failed, and let `emptyText` show the skeleton, the error with Retry, no results or first use. `loading` is for a refetch with rows on screen: Ant keeps them under its mask.
- Selection: `rowSelection.selectedRowKeys` is controlled, and `getCheckboxProps: (o) => ({ 'aria-label': … })` names each row checkbox (Ant names the header one "Select all"). The bulk bar, "Select all N matching" and the reset rule are those of `tables.md`: a page, size, sort, filter or search change clears the selection.

```tsx
import { useEffect, useState, type Key } from 'react'
import { DeleteOutlined, EllipsisOutlined, FileSearchOutlined, ShoppingCartOutlined } from '@ant-design/icons'
import { Alert, App, Button, Dropdown, Empty, Skeleton, Table, type TableProps } from 'antd'
import { formatAmount, formatNumber } from '@/lib/format'
import { useOrderFilters } from './order-params' // react-shadcn-list.md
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

## Forms and confirmations
- `<Form layout="vertical" validateTrigger="onBlur" scrollToFirstError={{ focus: true }}>`: labels above, each field checked when it loses focus, and on submit the first invalid field scrolls into view and takes focus (`focus` needs antd 5.24+). `requiredMark` (on by default) puts `*` on required fields.
- Server errors: `form.setFields([{ name: 'email', errors: ['This email is already used'] }])`, then `form.scrollToField('email', { focus: true })` for the first one. Keep the values; never call `resetFields()` after a failure. Three or more errors show `ErrorSummary` (`forms.md`), built from `onFinishFailed`'s `errorFields`.
- Save is `<Button type="primary" htmlType="submit" loading={saving}>`; `loading` disables it and shows its spinner. "Unsaved changes" comes from `form.isFieldsTouched()` or `onValuesChange`, with the leave guard of `forms.md`.
- Confirm through `App.useApp().modal.confirm`, as above: the static `Modal.confirm` does not read the `ConfigProvider` theme or locale. When `onOk` returns a promise, OK shows a spinner and the dialog closes only when it resolves.
- `message.success` names the record ("Order DH-1043 deleted"). A bulk run with failures gets the persistent banner of `bulk-import-export.md` instead.

## Theme
For a new app, set the theme once, around the app:

```tsx
import type { ReactNode } from 'react'
import { App, ConfigProvider } from 'antd'
import viVN from 'antd/locale/vi_VN'
import dayjs from 'dayjs'
import 'dayjs/locale/vi'
dayjs.locale('vi') // month and day names in DatePicker
const muted = 'var(--ant-color-text-secondary)' // 7:1 on white, and it follows darkAlgorithm
const theme = { token: { colorPrimary: '#1d4ed8', borderRadius: 4, fontSize: 14, controlHeight: 32, // colorPrimary: DESIGN.md's accent
  colorTextTertiary: muted, colorTextPlaceholder: muted } }
export const Providers = ({ children }: { children: ReactNode }) => (
  <ConfigProvider locale={viVN} theme={theme}><App>{children}</App></ConfigProvider>)
```

- `fontSize` 14 and `controlHeight` 32 are Ant's defaults already; `borderRadius` 4 sets controls (Foundations).
- Ant's own muted text is too pale to read: 45% black (3.3:1) for breadcrumb links, `Typography type="secondary"`, `Descriptions` labels and help text, 25% (1.8:1) for placeholders. `colorTextTertiary` and `colorTextPlaceholder` point both at Ant's next darker grey. Keep the CSS variable: a fixed black would vanish under `darkAlgorithm`. An app that already has a theme keeps it: tell the user about the pale text and offer these two lines.
- Cards keep `variant="outlined"`, the default: a border and no shadow. `hoverable` adds a shadow, so leave it off.
- Status tags map the five tones of `permissions-audit.md` to `Tag color`: neutral `default`, info `processing`, success `success`, warning `warning`, danger `error`. Map each entity status once, in DESIGN.md.
