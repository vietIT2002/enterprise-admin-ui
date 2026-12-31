# Vue with Element Plus

The props for Vue 3 with Element Plus 2. What to keep, which defaults to change and the checklist are in `component-libraries.md`: read both.

Element Plus is the example here: a Vue 3 kit made for desktop admin screens, with a table, pager, form and a Vietnamese locale built in. PrimeVue applies the same rules through its own props; Vuetify has its own file, `vuetify.md`. Ant Design Vue follows `ant-design.md`, but its props match antd 4 and 5, so check each one in its docs (`autoFocusButton`, not `focusable.autoFocusButton`; Alert `message`, not `title`).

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
