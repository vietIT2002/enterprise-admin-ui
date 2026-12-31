# React and shadcn/ui: forms

Forms, the leave guard, confirmation dialogs and toasts with react-hook-form v7, zod and sonner. The setup, the app shell and the checklist are in `react-shadcn.md`: read both.

- `useForm({ resolver: zodResolver(schema), mode: 'onTouched' })` validates a field on blur, then on each keystroke until it is fixed; submit validates every field (`forms.md`). `FormControl` wires `id`, `aria-invalid` and `aria-describedby`. While `isSubmitting`, Save ignores presses but keeps focus (`aria-disabled`, not `disabled`). The line for a field's message is always there, so an error never moves the button under the pointer. "* Required" appears once, above the fields.
- Three or more errors show `ErrorSummary` (`forms.md`). Focus goes to the first invalid field, not to the summary [SKILL.md Saving]: `shouldFocusError` (on by default) does it for client errors, `setFocus` for server errors. Server errors map to fields with `setError(name, { type: 'server', message })`; an error with no field, or a request that fails outright, goes to `root.server` and one banner. The user's input stays.
- `isDirty` drives `beforeunload` (reload, tab close, typed URL), the router guard and "Unsaved changes"; `reset(values)` after a save clears it. React Router's `useBlocker(isDirty)` works only under a data router and sees only router navigation, so in-app links use its `Link`. Next.js App Router has no blocker: intercept your `Link` wrapper and `popstate` (`forms.md`) `[inferred]`. Cancel only navigates; a dirty form gets the dialog from the blocker. The footer is `sticky bottom-0 border-t bg-card`, no shadow, with "Unsaved changes" in an always-rendered `role="status"` beside Cancel then Save; `scroll-pb-20` on the scroll container keeps it off the focused field [WCAG 2.4.11].
- **Destructive confirmation**, the leave dialog included: `AlertDialogCancel` comes first and Radix focuses it on open, so Enter never deletes; `AlertDialogAction className={buttonVariants({ variant: 'destructive' })}` comes last with a verb + object label. Neither takes a `variant` prop. The title names the object and the impact ("Delete role Sales staff?" · "12 users will lose these permissions."), the buttons read `Keep role` and `Delete role` (`feedback-states.md`), and danger-zone actions also require typing the name. For a request, `onClick={(e) => { e.preventDefault(); void confirm() }}` keeps the dialog open with a spinner, closes it on success and shows a failure inside it in an always-rendered `role="alert"`.
- **Toasts** confirm full success and name the record: `toast.success('Invoice INV-1043 saved')`. A bulk run or job with failures gets the persistent banner instead (`bulk-import-export.md`). Reversible actions skip the dialog and offer Undo: `toast('Customer archived', { action: { label: 'Undo', onClick: undo }, duration: 10_000 })`. Errors stay inline.

```tsx
import { useEffect } from 'react'
import { useBlocker } from 'react-router' // throws outside a data router (createBrowserRouter)
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { LoaderCircle } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { ErrorSummary } from '@/components/error-summary' // forms.md
const schema = z.object({ customer: z.string().min(1, 'Enter the customer name'), email: z.string().email('Enter an email like name@company.com'),
  taxCode: z.string().regex(/^\d{10}(-\d{3})?$/, 'Enter 10 digits, or 13 for a branch') })
type Values = z.infer<typeof schema>
type SaveResult = { ok: boolean; fieldErrors?: Partial<Record<keyof Values, string>>; message?: string }
const fields = [['customer', 'Customer'], ['email', 'Billing email'], ['taxCode', 'Tax code']] as const
type Props = { invoice: string; defaults: Values; save: (v: Values) => Promise<SaveResult>; onCancel: () => void }
export function InvoiceForm({ invoice, defaults, save, onCancel }: Props) {
  const form = useForm<Values>({ resolver: zodResolver(schema), mode: 'onTouched', defaultValues: defaults })
  const { errors, isDirty, isSubmitting, submitCount } = form.formState, leaveDialog = useLeaveGuard(isDirty)
  const onSubmit = form.handleSubmit(async (values) => {
    const res = await save(values).catch((): SaveResult => ({ ok: false, message: "Couldn't save the invoice. Check your connection and try again." }))
    if (res.ok) { form.reset(values); toast.success(`Invoice ${invoice} saved`); return }
    const failed = fields.map(([name]) => name).filter((name) => res.fieldErrors?.[name])
    failed.forEach((name) => form.setError(name, { type: 'server', message: res.fieldErrors?.[name] }))
    if (failed[0]) form.setFocus(failed[0]) // the first invalid field, in form order
    if (res.message) form.setError('root.server', { message: res.message })
  })
  return (<Form {...form}><form onSubmit={(e) => { if (isSubmitting) e.preventDefault(); else void onSubmit(e) }} noValidate className="space-y-3">
    <div role="alert">{errors.root?.server && <p className="rounded-md bg-danger-subtle p-3 text-sm text-danger-subtle-foreground">{errors.root.server.message}</p>}</div>
    <div role="status"><ErrorSummary key={submitCount} errors={errors} fields={fields} onJump={form.setFocus} /></div>
    <p className="text-sm text-muted-foreground">* Required</p>
    {fields.map(([name, label]) => <FormField key={name} control={form.control} name={name} render={({ field }) => (
      <FormItem className="max-w-xl"><FormLabel>{label} <span aria-hidden="true">*</span></FormLabel>
        <FormControl><Input type={name === 'email' ? 'email' : 'text'} aria-required="true" {...field} /></FormControl><div className="min-h-5"><FormMessage /></div></FormItem>)} />)}
    <FormFooter isDirty={isDirty} isSubmitting={isSubmitting} onCancel={onCancel} />
  </form>{leaveDialog}</Form>)
}
export function useLeaveGuard(isDirty: boolean) { // shared by every form; give it its own file
  const blocker = useBlocker(isDirty)
  useEffect(() => { if (!isDirty) return
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', onUnload); return () => window.removeEventListener('beforeunload', onUnload) }, [isDirty])
  return (<AlertDialog open={blocker.state === 'blocked'} onOpenChange={(open) => { if (!open) blocker.reset?.() }}>
    <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>You have unsaved changes. Leave without saving?</AlertDialogTitle>
      <AlertDialogDescription>Your edits on this page will be lost.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Stay</AlertDialogCancel>
        <AlertDialogAction className={buttonVariants({ variant: 'destructive' })} onClick={() => blocker.proceed?.()}>Leave page</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>)
}
function FormFooter({ isDirty, isSubmitting, onCancel }: { isDirty: boolean; isSubmitting: boolean; onCancel: () => void }) {
  return (<div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-border bg-card px-6 py-3">
    <span role="status" className="text-sm text-muted-foreground">{isDirty && <><span aria-hidden="true" className="mr-1.5 inline-block size-1.5 rounded-full bg-warning" />Unsaved changes</>}</span>
    <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
    <Button type="submit" aria-disabled={isSubmitting} className="aria-disabled:opacity-70">{isSubmitting && <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}Save</Button></div>)
}
```
