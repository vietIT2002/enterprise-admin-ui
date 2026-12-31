# Vuetify

The props for Vuetify 4. What to keep, which defaults to change and the checklist are in `component-libraries.md`: read both.

## Table, pagination and states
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
const sizes = [25, 50, 100], size = computed(() => sizes.find((s) => String(s) === q('size')) ?? 25)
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
    :items-per-page-options="sizes"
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

## Forms and confirmations
- `v-text-field` puts its label inside the field as a floating label. In a new form, place a visible `<label :for="id">` above `<v-text-field :id="id" variant="outlined" density="compact" />` (omitting the floating `label` prop) and validate on blur (`<v-form validate-on="blur">`), keeping the user's input intact if saving fails. Where an existing app already uses Vuetify's floating labels across its forms, keep that single style rather than mixing two label patterns.
- For destructive confirmations in `v-dialog`, name the record and state the impact, and start focus on the safe action (put `autofocus` on the Cancel / Keep button, never on the destructive button). Keep the dialog open while the request runs (`:persistent="submitting"`, `:loading="submitting"` and `:disabled="submitting"` on the confirm button), close only when the request succeeds, and display any failure inline so the user can retry or cancel.

## Theme
- Configure colours and component defaults once in `createVuetify({ theme: …, defaults: … })` rather than overriding per screen. Check white text on the theme's `primary` colour at 4.5:1 for normal-size button text (Vuetify's default light primary `#1867C0` passes at ~5.7:1, but lighter brand colours can fall under 4.5:1—offer `#1d4ed8` when a primary fails).
