# MUI

The props for MUI (Material UI 9 with MUI X Data Grid 9). What to keep, which defaults to change and the checklist are in `component-libraries.md`: read both.

## Data Grid or Table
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
import { useOrderFilters } from './order-params' // react-shadcn-list.md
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

## Forms and confirmations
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

## Theme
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
