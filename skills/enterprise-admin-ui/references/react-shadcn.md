# React and shadcn/ui

Read this when the project uses React with shadcn/ui. It holds the setup, the app shell and the checklist. Lists and tables are in `react-shadcn-list.md`, forms and confirmations in `react-shadcn-forms.md`. Together they wire shadcn Sidebar, TanStack Table v8, TanStack Query v5, nuqs, react-hook-form v7 with zod, and sonner to the skill's rules.

## Contents

- [Setup](#setup)
- [App shell with shadcn Sidebar](#app-shell-with-shadcn-sidebar)
- [Checklist](#checklist)

## Setup

```bash
npx shadcn@latest init
npx shadcn@latest add table button checkbox dropdown-menu dialog alert-dialog form input select badge sidebar skeleton sonner tooltip
npm i @tanstack/react-table @tanstack/react-query nuqs
```

- Lucide icons stay 16px (`size-4`) and sit inside `Button` before the label: `<Button><Plus aria-hidden="true" />Create order</Button>`. The installed `components/ui/button.tsx` sizes and spaces them (`[&_svg]:size-4` and a gap, or a `data-icon` attribute in newer versions): follow what it does. Which buttons carry an icon, and the icon for each action, are in `icons.md`. Import the names the installed lucide-react exports; the examples here use names that exist from lucide 0.400 to 1.91. `form` brings react-hook-form, @hookform/resolvers and zod; newer shadcn docs steer forms to `Field` with react-hook-form's `Controller`, and the `Form`/`FormField` approach of `react-shadcn-forms.md` remains one option. In `globals.css`, replace the `:root` and `.dark` colour blocks with those of `assets/tokens.css` and use its `@theme inline` block (`tokens.md`).
- Edit the generated components once: `button.tsx` and `input.tsx` change `h-9` to `h-8` (controls are 32px [SKILL.md Foundations]); every `components/ui` file changes `ring-ring/50` to `ring-ring` (50% falls to 2.36:1) and `outline-none` to `outline-hidden`, which keeps a transparent outline for forced colours (`accessibility.md`). Icon buttons use `size="icon-sm"`, selects `<SelectTrigger size="sm">`. `table.tsx` gives its `overflow-x-auto` container `tabIndex={0} role="region" aria-label={props['aria-label']}`, so keyboard users can scroll it [WCAG 2.1.1]; `form.tsx` puts `<CircleAlert className="size-4" aria-hidden="true" />` before the `FormMessage` text (`flex items-center gap-1`) [WCAG 1.4.1]; `sidebar.tsx` says "Toggle sidebar" in the `SidebarTrigger` text and the `SidebarRail` `aria-label` and `title`.
- Wrap the app in `QueryClientProvider` and `NuqsAdapter` (`nuqs/adapters/next/app` or `nuqs/adapters/react-router/v7`), and mount one `<Toaster position="top-right" duration={5000} visibleToasts={1} closeButton />` (`feedback-states.md`). With React Router, use a data router (`createBrowserRouter`), which `useBlocker` requires.
- **Next.js App Router.** Read the installed `next` version and `next.config.*` first. On Next 16, Cache Components is on only with `cacheComponents: true`, which `create-next-app` sets from 16.4; Next 17 plans to turn it on everywhere. With it on, `next build` fails when a page awaits `params`, `searchParams`, `cookies()` or `headers()` with no `<Suspense>` above it; with it off, the page becomes dynamic and builds. Valid fixes: a client component that reads `useSearchParams()` / `useParams()` (`?state=`, filters, the record id) under `<Suspense>`; an async child that awaits the props under `<Suspense>`; a `loading.tsx` in the segment; `generateStaticParams` for `params` (docs, not in the build check). For a new page, keep `page.tsx` synchronous with `<Suspense fallback={<PageSkeleton />}>` around the reader. A client component that calls `useSearchParams()` with no `<Suspense>` in a prerendered route fails `next build` in both modes (flag on: "outside of `<Suspense>`"; flag off: "should be wrapped in a suspense boundary"). Keep a server page that already builds, and do not rewrite it. `tsc` and `eslint` pass either way, so run `next build` before calling the page done. Checked 2026-11 against next 16.4.6 (this skill repo's `tests/next-build` fixture): https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents, https://nextjs.org/docs/messages/blocking-route, https://nextjs.org/blog/next-16-4 (the `create-next-app` and Next 17 claims).
- Format every value through `@/lib/format` (`data-formatting.md`). Components take required `locale` and `timeZone` props, and pages pass `LOCALE` and `TIME_ZONE` from `@/lib/locale`, copied from DESIGN.md `## Locale`; when the locale is per user, pages pass the user's setting instead.

## App shell with shadcn Sidebar

- `SidebarProvider` keeps the open state (a cookie; Ctrl/⌘+B toggles). Its `style` sets the 240px / 56px widths of `navigation-layout.md` (shadcn ships 16rem / 3rem). `<Sidebar collapsible="icon">` collapses to icons and becomes a sheet below 768px; `tooltip={label}` shows only while collapsed, and the label `<span>` stays the accessible name.
- Landmarks (`accessibility.md`): "Skip to main content" is the first focusable element, the groups sit in `<nav aria-label="Main">`, and `SidebarInset` (a `<main>`) gets `id="main" tabIndex={-1}`. One `SidebarGroup` per module; `SidebarGroupLabel` ships `text-sidebar-foreground/70`, so set `text-muted-foreground`. `isActive` only sets `data-active`, so put `aria-current="page"` on the router `Link` yourself. The 28px `SidebarTrigger` gets `className="size-8"`.

```tsx
import type { ComponentType, CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarInset, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarRail, SidebarTrigger } from '@/components/ui/sidebar'
export type NavGroup = { label: string; items: { label: string; href: string; icon: ComponentType }[] }
const widths = { '--sidebar-width': '15rem', '--sidebar-width-icon': '3.5rem' } as CSSProperties
const skip = 'sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm'
export function AppShell({ groups, pathname, children }: { groups: NavGroup[]; pathname: string; children: ReactNode }) {
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`)
  return (<SidebarProvider style={widths}><a href="#main" className={skip}>Skip to main content</a>
    <Sidebar collapsible="icon"><SidebarContent><nav aria-label="Main" className="flex flex-col gap-2">{groups.map((g) => (
      <SidebarGroup key={g.label}><SidebarGroupLabel className="text-muted-foreground">{g.label}</SidebarGroupLabel>
        <SidebarGroupContent><SidebarMenu>{g.items.map(({ label, href, icon: Icon }) => (
          <SidebarMenuItem key={href}><SidebarMenuButton asChild isActive={active(href)} tooltip={label}>
            <Link to={href} aria-current={active(href) ? 'page' : undefined}><Icon /><span>{label}</span></Link>
          </SidebarMenuButton></SidebarMenuItem>))}</SidebarMenu></SidebarGroupContent>
      </SidebarGroup>))}</nav></SidebarContent><SidebarRail /></Sidebar>
    <SidebarInset id="main" tabIndex={-1}><header className="flex h-12 items-center border-b border-border px-4"><SidebarTrigger className="size-8" /></header>
      <div className="min-w-0 flex-1 p-6">{children}</div></SidebarInset>
  </SidebarProvider>)
}
```

## Checklist

- [ ] `tokens.css` replaces the shadcn colour block, controls are 32px with a full-strength focus ring, and the shell has a skip link, `<nav aria-label="Main">` and `aria-current="page"` on the active link [SKILL.md Foundations]
- [ ] Number columns set `meta.align: 'right'` (`text-right tabular-nums` on header and cell); every value goes through `@/lib/format` with the `locale` prop [SKILL.md Tables]
- [ ] Sorting, paging and filtering are manual; page, size, sort, filters and search live in the URL, and changing any of them clears the selection; the bulk bar offers "Select all N matching" and its Cancel returns focus to the three-state header checkbox [SKILL.md List, Tables]
- [ ] Every data region has skeleton, first-use, no-results and error-with-Retry states; a refetch dims the rows [SKILL.md States]
- [ ] Forms use `mode: 'onTouched'`, map server errors with `setError`, show the summary at 3+ errors and keep Save enabled until submit; `isDirty` drives "Unsaved changes", `beforeunload` and the router guard [SKILL.md Saving]
- [ ] Destructive dialogs put Cancel first and the destructive action last, naming the object and impact; success toasts name the record; live regions (result count, selection count, unsaved changes, errors) are always rendered and only their text changes [SKILL.md Saving; feedback-states.md Accessibility]
