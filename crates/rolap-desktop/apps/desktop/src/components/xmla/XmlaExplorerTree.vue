<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  AlertCircle,
  Box,
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleDot,
  Copy,
  Database,
  Folder,
  FolderTree,
  GitBranch,
  Hash,
  Layers,
  Play,
  RefreshCw,
  Search,
  Sigma,
  X,
} from '@lucide/vue'
import Button from '@/components/ui/button.vue'
import {
  buildXmlaTreeNodes,
  collectExpandableXmlaIds,
  defaultExpandedXmlaIds,
  filterXmlaTreeNodes,
  findXmlaNodeById,
  findXmlaNodePath,
  flattenXmlaVisibleRows,
  getNextXmlaTreeKeyAction,
  type XmlaCatalogMetadata,
  type XmlaTreeFilterKind,
  type XmlaTreeNode,
  type XmlaVisibleTreeRow,
} from '@/lib/xmlaExplorer'

const props = withDefaults(
  defineProps<{
    catalogs: XmlaCatalogMetadata[]
    selectedId?: string | null
    includeHidden?: boolean
    loading?: boolean
    errorMsg?: string | null
    emptyMessage?: string
    showFilterTabs?: boolean
    showExpandAll?: boolean
    compact?: boolean
  }>(),
  {
    selectedId: null,
    includeHidden: false,
    loading: false,
    errorMsg: null,
    emptyMessage:
      'Start rolap-server or open a semantic schema YAML file in Schema Studio to inspect cubes, dimensions, and measures.',
    showFilterTabs: true,
    showExpandAll: true,
    compact: false,
  },
)

const emit = defineEmits<{
  'update:selectedId': [id: string | null]
  select: [node: XmlaTreeNode]
  activate: [node: XmlaTreeNode]
  'copy-ref': [node: XmlaTreeNode]
  refresh: []
}>()

const searchQuery = ref('')
const kindFilter = ref<XmlaTreeFilterKind>('all')
const expandedIds = ref<Set<string>>(new Set())
const localSelectedId = ref<string | null>(props.selectedId ?? null)
const focusedRowId = ref<string | null>(null)
const rowEls = new Map<string, HTMLElement>()

const effectiveSelectedId = computed(() =>
  props.selectedId !== undefined ? props.selectedId : localSelectedId.value,
)

const treeNodes = computed(() =>
  buildXmlaTreeNodes(props.catalogs, { includeHidden: props.includeHidden }),
)

const isSearching = computed(
  () => searchQuery.value.trim().length > 0 || kindFilter.value !== 'all',
)

const filteredTree = computed(() =>
  filterXmlaTreeNodes(treeNodes.value, searchQuery.value, kindFilter.value),
)

const visibleRows = computed<XmlaVisibleTreeRow[]>(() =>
  flattenXmlaVisibleRows(filteredTree.value, expandedIds.value, isSearching.value),
)

const allExpanded = computed(() => {
  const expandable = collectExpandableXmlaIds(treeNodes.value)
  if (expandable.size === 0) return false
  for (const id of expandable) {
    if (!expandedIds.value.has(id)) return false
  }
  return true
})

const setRowEl = (id: string, el: unknown) => {
  if (el instanceof HTMLElement) {
    rowEls.set(id, el)
  } else {
    rowEls.delete(id)
  }
}

const isQueryableKind = (node: XmlaTreeNode): boolean =>
  Boolean(node.cube) &&
  (node.kind === 'cube' ||
    node.kind === 'measure' ||
    node.kind === 'dimension' ||
    node.kind === 'hierarchy' ||
    node.kind === 'level')

const isContainerKind = (node: XmlaTreeNode): boolean =>
  node.kind === 'catalog' ||
  node.kind === 'section' ||
  node.kind === 'folder' ||
  node.kind === 'cube' ||
  node.kind === 'dimension' ||
  node.kind === 'hierarchy'

const selectNode = (node: XmlaTreeNode) => {
  localSelectedId.value = node.id
  focusedRowId.value = node.id
  emit('update:selectedId', node.id)
  emit('select', node)
}

const toggleExpand = (id: string) => {
  const next = new Set(expandedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedIds.value = next
}

const expandAncestors = (id: string) => {
  const path = findXmlaNodePath(treeNodes.value, id)
  if (path.length === 0) return
  const next = new Set(expandedIds.value)
  for (let i = 0; i < path.length - 1; i += 1) {
    if (path[i].children.length > 0) next.add(path[i].id)
  }
  const target = path[path.length - 1]
  if (target.children.length > 0) next.add(target.id)
  expandedIds.value = next
}

const expandAll = () => {
  expandedIds.value = collectExpandableXmlaIds(treeNodes.value)
}

const collapseAll = () => {
  expandedIds.value = new Set()
}

const expandDefault = () => {
  expandedIds.value = defaultExpandedXmlaIds(treeNodes.value)
}

const toggleExpandAll = () => {
  if (allExpanded.value) collapseAll()
  else expandAll()
}

const revealNode = (id: string) => {
  expandAncestors(id)
  const node = findXmlaNodeById(treeNodes.value, id)
  if (node) {
    selectNode(node)
  } else {
    focusedRowId.value = id
  }
  void nextTick(() => {
    const el = rowEls.get(id)
    el?.scrollIntoView({ block: 'nearest' })
  })
}

const focusNode = (id: string) => {
  revealNode(id)
  void nextTick(() => {
    const el = rowEls.get(id)
    el?.focus()
  })
}

const onRowClick = (row: XmlaVisibleTreeRow) => {
  selectNode(row.node)
  if (
    !isSearching.value &&
    row.hasChildren &&
    (row.node.kind === 'catalog' || row.node.kind === 'section' || row.node.kind === 'folder')
  ) {
    toggleExpand(row.node.id)
  }
}

const onRowDblClick = (row: XmlaVisibleTreeRow) => {
  if (!isSearching.value && row.hasChildren && isContainerKind(row.node)) {
    toggleExpand(row.node.id)
  }
  if (isQueryableKind(row.node)) {
    emit('activate', row.node)
  }
}

const onTreeKeydown = (e: KeyboardEvent) => {
  const action = getNextXmlaTreeKeyAction(
    visibleRows.value,
    expandedIds.value,
    focusedRowId.value ?? effectiveSelectedId.value,
    e.key,
    isSearching.value,
  )
  if (!action) return
  e.preventDefault()

  if (action.type === 'select') {
    const targetNode = findXmlaNodeById(filteredTree.value, action.targetId)
    if (targetNode) selectNode(targetNode)
    void nextTick(() => {
      const el = rowEls.get(action.targetId)
      el?.focus()
      el?.scrollIntoView({ block: 'nearest' })
    })
    return
  }

  if (action.type === 'expand' || action.type === 'collapse') {
    toggleExpand(action.targetId)
    focusedRowId.value = action.targetId
    return
  }

  if (action.type === 'activate') {
    const targetNode = findXmlaNodeById(filteredTree.value, action.targetId)
    if (!targetNode) return
    selectNode(targetNode)
    if (targetNode.children.length > 0 && !isSearching.value) {
      toggleExpand(targetNode.id)
    }
    if (isQueryableKind(targetNode)) {
      emit('activate', targetNode)
    }
  }
}

const clearFilters = () => {
  searchQuery.value = ''
  kindFilter.value = 'all'
}

const iconForNode = (node: XmlaTreeNode) => {
  switch (node.kind) {
    case 'catalog':
      return Database
    case 'cube':
      return Box
    case 'section':
      return FolderTree
    case 'folder':
      return Folder
    case 'measure':
      return node.measure?.aggregator === 'calculated' ? Sigma : Hash
    case 'dimension':
      return node.dimension?.dimensionType === 'time' || node.dimension?.isCalendar
        ? Calendar
        : Layers
    case 'hierarchy':
      return GitBranch
    case 'level':
      return CircleDot
  }
}

watch(
  treeNodes,
  (nodes) => {
    if (nodes.length === 0) {
      expandedIds.value = new Set()
      focusedRowId.value = null
      return
    }
    // Preserve valid expanded ids, or hydrate default expansion on initial load
    const expandable = collectExpandableXmlaIds(nodes)
    const retained = new Set<string>()
    for (const id of expandedIds.value) {
      if (expandable.has(id)) retained.add(id)
    }
    expandedIds.value = retained.size > 0 ? retained : defaultExpandedXmlaIds(nodes)
  },
  { immediate: true },
)

watch(
  () => props.selectedId,
  (next) => {
    localSelectedId.value = next ?? null
    if (next) {
      focusedRowId.value = next
      expandAncestors(next)
    }
  },
  { immediate: true },
)

watch(
  visibleRows,
  (rows) => {
    if (rows.length === 0) {
      focusedRowId.value = null
      return
    }
    if (focusedRowId.value && rows.some((r) => r.node.id === focusedRowId.value)) {
      return
    }
    if (effectiveSelectedId.value && rows.some((r) => r.node.id === effectiveSelectedId.value)) {
      focusedRowId.value = effectiveSelectedId.value
      return
    }
    focusedRowId.value = rows[0].node.id
  },
  { immediate: true },
)

defineExpose({
  revealNode,
  focusNode,
  expandAll,
  collapseAll,
  expandDefault,
})
</script>

<template>
  <div class="flex h-full min-h-0 flex-col overflow-hidden bg-surface" data-testid="xmla-explorer-tree">
    <!-- Sticky Search + Filter Header -->
    <div
      class="space-y-2 border-b border-border bg-surface-2/40"
      :class="compact ? 'p-2' : 'p-2.5'"
    >
      <div class="flex items-center gap-1.5">
        <div class="relative flex-1">
          <Search
            class="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search cubes, measures, dims, levels..."
            aria-label="Search XMLA catalog"
            data-testid="xmla-explorer-search"
            class="h-7 w-full rounded-md border border-input bg-background pl-7 pr-7 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:ring-1 focus:ring-ring"
          />
          <button
            v-if="searchQuery"
            type="button"
            @click="searchQuery = ''"
            class="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
            aria-label="Clear XMLA search"
          >
            <X class="h-3 w-3" />
          </button>
        </div>

        <button
          v-if="showExpandAll && treeNodes.length > 0"
          type="button"
          @click="toggleExpandAll"
          class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-input bg-background text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          :title="allExpanded ? 'Collapse all nodes' : 'Expand all nodes'"
          :aria-label="allExpanded ? 'Collapse all nodes' : 'Expand all nodes'"
          data-testid="xmla-tree-toggle-expand"
        >
          <ChevronsDownUp v-if="allExpanded" class="h-3.5 w-3.5" />
          <ChevronsUpDown v-else class="h-3.5 w-3.5" />
        </button>
      </div>

      <div
        v-if="showFilterTabs"
        class="grid grid-cols-3 rounded-md border border-border bg-muted p-0.5 text-[11px]"
      >
        <button
          v-for="tabOpt in ([['all', 'All'], ['measures', 'Measures'], ['dimensions', 'Dimensions']] as const)"
          :key="tabOpt[0]"
          type="button"
          @click="kindFilter = tabOpt[0]"
          class="rounded py-0.5 font-medium transition-colors"
          :class="
            kindFilter === tabOpt[0]
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          "
          :data-testid="`xmla-tree-filter-${tabOpt[0]}`"
        >
          {{ tabOpt[1] }}
        </button>
      </div>
    </div>

    <!-- Tree Body -->
    <div class="min-h-0 flex-1 overflow-y-auto p-1.5">
      <div v-if="loading && catalogs.length === 0" class="space-y-1.5 p-2">
        <div class="h-5 w-3/4 animate-pulse rounded bg-muted" />
        <div class="ml-4 h-4 w-2/3 animate-pulse rounded bg-muted" />
        <div class="ml-8 h-4 w-1/2 animate-pulse rounded bg-muted" />
        <div class="ml-8 h-4 w-3/5 animate-pulse rounded bg-muted" />
      </div>

      <div
        v-else-if="errorMsg"
        class="m-2 space-y-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs"
      >
        <div class="flex items-start gap-2 text-destructive">
          <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
          <span class="break-words leading-relaxed">{{ errorMsg }}</span>
        </div>
        <Button variant="outline" size="sm" class="h-7 gap-1 px-2 text-xs" @click="emit('refresh')">
          <RefreshCw class="h-3 w-3" /> Retry
        </Button>
      </div>

      <div
        v-else-if="catalogs.length === 0"
        class="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center text-xs text-muted-foreground"
      >
        <Database class="h-7 w-7 text-fg-disabled" />
        <p class="font-medium text-foreground">No XMLA cubes discovered yet</p>
        <p class="max-w-xs leading-relaxed">{{ emptyMessage }}</p>
      </div>

      <div
        v-else-if="visibleRows.length === 0"
        class="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-xs text-muted-foreground"
      >
        <p>
          No matching cubes, dimensions, or measures<span v-if="searchQuery"> for "{{ searchQuery }}"</span>
        </p>
        <Button variant="outline" size="sm" class="h-7 px-2.5 text-xs" @click="clearFilters">
          Clear filters
        </Button>
      </div>

      <div
        v-else
        role="tree"
        aria-label="XMLA Explorer Tree"
        class="space-y-0.5 outline-none"
        @keydown="onTreeKeydown"
      >
        <div
          v-for="row in visibleRows"
          :key="row.node.id"
          :ref="(el) => setRowEl(row.node.id, el)"
          role="treeitem"
          :tabindex="focusedRowId === row.node.id ? 0 : -1"
          :aria-level="row.depth + 1"
          :aria-setsize="row.setSize"
          :aria-posinset="row.posInSet"
          :aria-expanded="row.hasChildren ? row.expanded : undefined"
          :aria-selected="effectiveSelectedId === row.node.id"
          :data-testid="`xmla-tree-node-${row.node.kind}`"
          :data-node-id="row.node.id"
          @click="onRowClick(row)"
          @dblclick="onRowDblClick(row)"
          @focus="focusedRowId = row.node.id"
          class="group flex cursor-pointer items-center gap-1.5 rounded-md pr-2 text-xs outline-none transition-colors hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring"
          :class="[
            compact ? 'py-0.5' : 'py-1',
            effectiveSelectedId === row.node.id
              ? 'bg-selection font-medium text-foreground ring-1 ring-inset ring-border'
              : '',
            row.node.kind === 'catalog' || row.node.kind === 'cube'
              ? 'font-medium text-foreground'
              : row.node.kind === 'section' || row.node.kind === 'folder'
                ? 'font-medium text-muted-foreground'
                : 'text-fg-secondary',
          ]"
          :style="{ paddingLeft: `${row.depth * 14 + 6}px` }"
        >
          <button
            v-if="row.hasChildren"
            type="button"
            tabindex="-1"
            @click.stop="toggleExpand(row.node.id)"
            class="flex h-4 w-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            :aria-label="`${row.expanded ? 'Collapse' : 'Expand'} ${row.node.label}`"
          >
            <ChevronDown v-if="row.expanded" class="h-3 w-3" />
            <ChevronRight v-else class="h-3 w-3" />
          </button>
          <span v-else class="w-4 shrink-0" />

          <component
            :is="iconForNode(row.node)"
            class="h-3.5 w-3.5 shrink-0"
            :class="
              row.node.kind === 'cube' || row.node.kind === 'measure'
                ? 'text-primary'
                : row.node.kind === 'level'
                  ? 'h-3 w-3 text-fg-tertiary'
                  : 'text-fg-tertiary'
            "
          />

          <span class="min-w-0 flex-1 truncate" :class="row.node.hidden ? 'opacity-65' : ''">
            {{ row.node.label }}
          </span>

          <!-- Compact hover/focus actions -->
          <div class="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
            <button
              v-if="row.node.mdxRef"
              type="button"
              tabindex="-1"
              @click.stop="emit('copy-ref', row.node)"
              class="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
              :title="`Copy ${row.node.mdxRef}`"
              :aria-label="`Copy MDX reference for ${row.node.label}`"
            >
              <Copy class="h-3 w-3" />
            </button>
            <button
              v-if="isQueryableKind(row.node)"
              type="button"
              tabindex="-1"
              @click.stop="emit('activate', row.node)"
              class="flex h-5 w-5 items-center justify-center rounded text-primary hover:bg-background"
              :title="`Query ${row.node.label} in MDX Console`"
              :aria-label="`Query ${row.node.label} in MDX Console`"
            >
              <Play class="h-3 w-3" />
            </button>
          </div>

          <span
            v-if="row.node.subtitle"
            class="shrink-0 font-mono text-[11px] tabular-nums text-fg-tertiary"
          >
            {{ row.node.subtitle }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
