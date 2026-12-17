<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import {
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FolderTree,
  Play,
  RefreshCw,
  Table2,
} from '@lucide/vue'
import Button from '@/components/ui/button.vue'
import XmlaExplorerTree from '@/components/xmla/XmlaExplorerTree.vue'
import type { CubeMeta } from '@/lib/mdxLanguage'
import { emitWorkspaceEvent } from '@/lib/events'
import {
  buildXmlaCatalogsFromCubes,
  buildXmlaCatalogsFromRowsets,
  buildXmlaNodeMdxPreview,
  buildXmlaTreeNodes,
  countXmlaCatalogStats,
  findXmlaNodeById,
  findXmlaNodePath,
  type XmlaCatalogMetadata,
  type XmlaTreeNode,
} from '@/lib/xmlaExplorer'
import { invoke, isTauriRuntime } from '@/lib/tauri'
import { useSchemaStore } from '@/stores/schema'
import { useQueryTabsStore } from '@/stores/queryTabs'
import { useToast } from '@/composables/useToast'

type SourceMode = 'auto' | 'live' | 'schema'

const props = defineProps<{
  activeSchemaPath?: string | null
  initialCatalogs?: XmlaCatalogMetadata[]
}>()

const router = useRouter()
const schemaStore = useSchemaStore()
const queryTabs = useQueryTabsStore()
const toast = useToast()

const treeRef = ref<InstanceType<typeof XmlaExplorerTree> | null>(null)
const sourceMode = ref<SourceMode>('auto')
const resolvedSource = ref<'live' | 'schema' | null>(null)
const catalogs = ref<XmlaCatalogMetadata[]>(props.initialCatalogs ?? [])
const loading = ref(false)
const errorMsg = ref<string | null>(null)
const fallbackNotice = ref<string | null>(null)

const showHidden = ref(false)
const selectedNodeId = ref<string | null>(null)
const copiedKey = ref<string | null>(null)

const treeNodes = computed(() =>
  buildXmlaTreeNodes(catalogs.value, { includeHidden: showHidden.value }),
)

const selectedNode = computed<XmlaTreeNode | null>(() =>
  findXmlaNodeById(treeNodes.value, selectedNodeId.value),
)

const breadcrumbPath = computed<XmlaTreeNode[]>(() =>
  findXmlaNodePath(treeNodes.value, selectedNodeId.value),
)

const selectedMdxPreview = computed(() =>
  selectedNode.value ? buildXmlaNodeMdxPreview(selectedNode.value) : null,
)

const totalStats = computed(() => countXmlaCatalogStats(catalogs.value))

const selectNodeById = (id: string) => {
  selectedNodeId.value = id
  treeRef.value?.revealNode(id)
}

async function fetchLiveXmlaCatalogs(): Promise<XmlaCatalogMetadata[]> {
  const [catalogsXml, cubesXml, measuresXml, dimensionsXml, hierarchiesXml, levelsXml] =
    await Promise.all([
      invoke<string>('xmla_discover', {
        requestType: 'DBSCHEMA_CATALOGS',
        restrictions: [],
        properties: [],
      }).catch(() => ''),
      invoke<string>('xmla_discover', { requestType: 'MDSCHEMA_CUBES', restrictions: [], properties: [] }),
      invoke<string>('xmla_discover', { requestType: 'MDSCHEMA_MEASURES', restrictions: [], properties: [] }),
      invoke<string>('xmla_discover', { requestType: 'MDSCHEMA_DIMENSIONS', restrictions: [], properties: [] }),
      invoke<string>('xmla_discover', { requestType: 'MDSCHEMA_HIERARCHIES', restrictions: [], properties: [] }),
      invoke<string>('xmla_discover', { requestType: 'MDSCHEMA_LEVELS', restrictions: [], properties: [] }),
    ])
  let resolvedCatalogsXml = catalogsXml
  if (!resolvedCatalogsXml.trim()) {
    resolvedCatalogsXml = await invoke<string>('xmla_discover', {
      requestType: 'MDSCHEMA_CATALOGS',
      restrictions: [],
      properties: [],
    }).catch(() => '')
  }
  return buildXmlaCatalogsFromRowsets({
    catalogsXml: resolvedCatalogsXml,
    cubesXml,
    measuresXml,
    dimensionsXml,
    hierarchiesXml,
    levelsXml,
  })
}

async function fetchWorkspaceSchemaCatalogs(): Promise<XmlaCatalogMetadata[]> {
  const listed = await invoke<{ files: Array<{ path: string; name: string; kind: string }> }>(
    'list_schema_files',
  )
  const yamlPaths = (listed.files ?? [])
    .filter((f) => f.kind === 'yaml' || f.path.endsWith('.yaml') || f.path.endsWith('.yml'))
    .map((f) => f.path)

  const preferred = props.activeSchemaPath ?? schemaStore.activePath
  const orderedPaths = preferred
    ? [preferred, ...yamlPaths.filter((p) => p !== preferred)]
    : yamlPaths

  if (orderedPaths.length === 0) return []

  const settled = await Promise.allSettled(
    orderedPaths.map((path) => invoke<{ cubes: CubeMeta[] }>('get_cube_graph', { path })),
  )

  const collected: CubeMeta[] = []
  const seen = new Set<string>()
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue
    for (const cube of res.value.cubes ?? []) {
      const dedupeKey = `${cube.name}::${cube.source_file ?? ''}`
      if (seen.has(dedupeKey)) continue
      seen.add(dedupeKey)
      collected.push(cube)
    }
  }

  return buildXmlaCatalogsFromCubes(collected, 'Workspace')
}

function hydrateSelection(nextCatalogs: XmlaCatalogMetadata[]) {
  const nodes = buildXmlaTreeNodes(nextCatalogs, { includeHidden: showHidden.value })
  const firstCubeNode = nodes[0]?.children[0] ?? nodes[0] ?? null
  if (firstCubeNode && (!selectedNodeId.value || !findXmlaNodeById(nodes, selectedNodeId.value))) {
    selectedNodeId.value = firstCubeNode.id
  }
}

async function loadExplorer() {
  errorMsg.value = null
  fallbackNotice.value = null

  if (props.initialCatalogs && props.initialCatalogs.length > 0 && sourceMode.value === 'auto') {
    catalogs.value = props.initialCatalogs
    resolvedSource.value = 'schema'
    hydrateSelection(props.initialCatalogs)
    return
  }

  if (!isTauriRuntime()) {
    catalogs.value = []
    resolvedSource.value = null
    errorMsg.value =
      'Connect to the desktop runtime to inspect live XMLA endpoints or workspace schemas.'
    return
  }

  loading.value = true
  const startedAt = performance.now()
  try {
    if (sourceMode.value === 'live') {
      const live = await fetchLiveXmlaCatalogs()
      catalogs.value = live
      resolvedSource.value = 'live'
      hydrateSelection(live)
      emitWorkspaceEvent(
        'xmla:discovered',
        {
          requestType: 'MDSCHEMA_CUBES',
          rowCount: countXmlaCatalogStats(live).cubes,
          elapsedMs: Math.round(performance.now() - startedAt),
        },
        { source: 'xmla-explorer' },
      )
      return
    }

    if (sourceMode.value === 'schema') {
      const local = await fetchWorkspaceSchemaCatalogs()
      catalogs.value = local
      resolvedSource.value = 'schema'
      hydrateSelection(local)
      emitWorkspaceEvent(
        'xmla:discovered',
        {
          requestType: 'WORKSPACE_SCHEMA',
          rowCount: countXmlaCatalogStats(local).cubes,
          elapsedMs: Math.round(performance.now() - startedAt),
        },
        { source: 'xmla-explorer' },
      )
      return
    }

    // Auto mode: attempt live XMLA Discover first; fall back smoothly to workspace schemas
    try {
      const live = await fetchLiveXmlaCatalogs()
      if (live.some((cat) => cat.cubes.length > 0)) {
        catalogs.value = live
        resolvedSource.value = 'live'
        hydrateSelection(live)
        emitWorkspaceEvent(
          'xmla:discovered',
          {
            requestType: 'MDSCHEMA_CUBES',
            rowCount: countXmlaCatalogStats(live).cubes,
            elapsedMs: Math.round(performance.now() - startedAt),
          },
          { source: 'xmla-explorer' },
        )
        return
      }
    } catch {
      fallbackNotice.value =
        'Live XMLA endpoint unreachable — showing workspace semantic schemas.'
    }

    const local = await fetchWorkspaceSchemaCatalogs()
    catalogs.value = local
    resolvedSource.value = 'schema'
    hydrateSelection(local)
    emitWorkspaceEvent(
      'xmla:discovered',
      {
        requestType: 'WORKSPACE_SCHEMA',
        rowCount: countXmlaCatalogStats(local).cubes,
        elapsedMs: Math.round(performance.now() - startedAt),
      },
      { source: 'xmla-explorer' },
    )
  } catch (e: unknown) {
    const err = e as { message?: string }
    errorMsg.value =
      typeof e === 'string' && e ? e : err?.message || 'Failed to inspect XMLA catalog'
    catalogs.value = []
    resolvedSource.value = null
  } finally {
    loading.value = false
  }
}

async function copyText(
  key: string,
  value: string,
  label = 'Copied',
  snippetMeta?: { cube?: string; kind?: string },
) {
  try {
    await navigator.clipboard.writeText(value)
    copiedKey.value = key
    toast.success(label)
    if (snippetMeta) {
      emitWorkspaceEvent(
        'explorer:insert-snippet',
        {
          snippet: value,
          cube: snippetMeta.cube,
          kind: snippetMeta.kind,
        },
        { source: 'xmla-explorer' },
      )
    }
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = null
    }, 1500)
  } catch {
    toast.error('Clipboard unavailable')
  }
}

function onTreeCopyRef(node: XmlaTreeNode) {
  if (!node.mdxRef) return
  void copyText(`node:${node.id}`, node.mdxRef, 'MDX reference copied', {
    cube: node.cubeName,
    kind: node.kind,
  })
}

function openNodeInQueryConsole(node: XmlaTreeNode, mdx: string) {
  const tabTitle = node.cubeName ? `${node.cubeName} · ${node.label}` : node.label
  queryTabs.createTab(mdx, tabTitle)
  emitWorkspaceEvent(
    'explorer:insert-snippet',
    {
      snippet: mdx,
      cube: node.cubeName,
      kind: node.kind,
    },
    { source: 'xmla-explorer' },
  )
  toast.success(`Opened "${tabTitle}" in MDX Query Console`)
  void router.push('/query')
}

function onNodeActivate(node: XmlaTreeNode) {
  selectedNodeId.value = node.id
  const mdx = buildXmlaNodeMdxPreview(node)
  if (!mdx) return
  openNodeInQueryConsole(node, mdx)
}

function openInQueryConsole() {
  const mdx = selectedMdxPreview.value
  const node = selectedNode.value
  if (!mdx || !node) return
  openNodeInQueryConsole(node, mdx)
}

function openCubeInPivot(cubeName: string) {
  void router.push({
    path: '/query',
    query: { mode: 'pivot', cube: cubeName },
  })
}

watch(
  () => props.initialCatalogs,
  (next) => {
    if (next && next.length > 0) {
      catalogs.value = next
      resolvedSource.value = 'schema'
      hydrateSelection(next)
    }
  },
)

watch(
  () => [props.activeSchemaPath ?? schemaStore.activePath, sourceMode.value],
  () => {
    void loadExplorer()
  },
)

onMounted(() => {
  void loadExplorer()
})
</script>

<template>
  <div class="space-y-3" data-testid="xmla-explorer">
    <!-- Top Control Strip -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2"
    >
      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex rounded-md border border-border bg-muted p-0.5 text-xs">
          <button
            v-for="modeOpt in ([['auto', 'Auto'], ['live', 'Live XMLA'], ['schema', 'Workspace Schema']] as const)"
            :key="modeOpt[0]"
            type="button"
            @click="sourceMode = modeOpt[0]"
            class="whitespace-nowrap rounded px-2.5 py-1 font-medium transition-colors"
            :class="
              sourceMode === modeOpt[0]
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            "
            :data-testid="`xmla-source-${modeOpt[0]}`"
          >
            {{ modeOpt[1] }}
          </button>
        </div>

        <span v-if="resolvedSource" class="text-xs tabular-nums text-fg-tertiary">
          {{ resolvedSource === 'live' ? 'Endpoint MDSCHEMA_*' : 'Local Schema YAML' }} ·
          {{ totalStats.catalogs }} cat{{ totalStats.catalogs === 1 ? '' : 's' }} ·
          {{ totalStats.cubes }} cube{{ totalStats.cubes === 1 ? '' : 's' }} ·
          {{ totalStats.measures }} measure{{ totalStats.measures === 1 ? '' : 's' }} ·
          {{ totalStats.dimensions }} dim{{ totalStats.dimensions === 1 ? '' : 's' }}
        </span>
      </div>

      <div class="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          class="h-7 gap-1 px-2 text-xs"
          @click="showHidden = !showHidden"
          :aria-pressed="showHidden"
          title="Toggle hidden helper measures"
        >
          <Eye v-if="showHidden" class="h-3.5 w-3.5" />
          <EyeOff v-else class="h-3.5 w-3.5" />
          {{ showHidden ? 'Showing Hidden' : 'Hidden Off' }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-7 gap-1 px-2.5 text-xs"
          :disabled="loading"
          data-testid="xmla-explorer-refresh"
          @click="loadExplorer"
        >
          <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
          Refresh
        </Button>
      </div>
    </div>

    <div
      v-if="fallbackNotice"
      class="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-2/60 px-3 py-1.5 text-xs text-fg-secondary"
    >
      <span>{{ fallbackNotice }}</span>
      <RouterLink
        to="/connections"
        class="whitespace-nowrap font-medium text-primary hover:underline"
      >
        Check Server →
      </RouterLink>
    </div>

    <!-- Split Master-Detail Workspace -->
    <div class="grid min-h-[540px] grid-cols-1 gap-4 lg:grid-cols-12">
      <!-- Left Master Catalog Tree -->
      <section
        class="flex min-h-[540px] flex-col overflow-hidden rounded-lg border border-border bg-surface lg:col-span-5"
        aria-label="XMLA Metadata Hierarchy"
      >
        <XmlaExplorerTree
          ref="treeRef"
          v-model:selected-id="selectedNodeId"
          :catalogs="catalogs"
          :include-hidden="showHidden"
          :loading="loading"
          :error-msg="errorMsg"
          @activate="onNodeActivate"
          @copy-ref="onTreeCopyRef"
          @refresh="loadExplorer"
        />
      </section>

      <!-- Right Detail Inspector -->
      <section
        class="flex flex-col overflow-hidden rounded-lg border border-border bg-surface lg:col-span-7"
        aria-label="XMLA Metadata Inspector"
        data-testid="xmla-inspector-panel"
      >
        <template v-if="selectedNode">
          <!-- Inspector Header + Clickable Breadcrumb -->
          <div class="space-y-2 border-b border-border bg-surface-2/40 px-4 py-3">
            <nav
              v-if="breadcrumbPath.length > 0"
              aria-label="XMLA Node Breadcrumb"
              class="flex flex-wrap items-center gap-1 text-[11px] text-fg-tertiary"
            >
              <template v-for="(crumb, idx) in breadcrumbPath" :key="crumb.id">
                <ChevronRight v-if="idx > 0" class="h-3 w-3 shrink-0 opacity-60" />
                <button
                  type="button"
                  @click="selectNodeById(crumb.id)"
                  class="max-w-[160px] truncate rounded px-1 py-0.5 transition-colors hover:bg-accent hover:text-foreground"
                  :class="
                    crumb.id === selectedNode.id
                      ? 'font-medium text-foreground'
                      : 'text-fg-tertiary'
                  "
                >
                  {{ crumb.label }}
                </button>
              </template>
            </nav>

            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0 space-y-0.5">
                <div class="flex items-center gap-2">
                  <span class="text-[10px] font-semibold uppercase tracking-wider text-fg-tertiary">
                    {{ selectedNode.kind }}
                  </span>
                  <span
                    v-if="selectedNode.hidden"
                    class="text-[10px] font-medium uppercase tracking-wider text-warning"
                  >
                    Hidden Helper
                  </span>
                </div>
                <h2 class="truncate text-sm font-semibold text-foreground">
                  {{ selectedNode.label }}
                </h2>
                <p
                  v-if="selectedNode.mdxRef"
                  class="select-all truncate font-mono text-xs text-fg-secondary"
                >
                  {{ selectedNode.mdxRef }}
                </p>
              </div>

              <div class="flex items-center gap-1.5">
                <Button
                  v-if="selectedNode.mdxRef"
                  variant="outline"
                  size="sm"
                  class="h-7 gap-1 px-2 text-xs"
                  @click="
                    copyText('unique-name', selectedNode.mdxRef, 'MDX reference copied', {
                      cube: selectedNode.cubeName,
                      kind: selectedNode.kind,
                    })
                  "
                >
                  <Check v-if="copiedKey === 'unique-name'" class="h-3 w-3 text-primary" />
                  <Copy v-else class="h-3 w-3" />
                  Copy Ref
                </Button>
                <Button
                  v-if="selectedNode.kind === 'cube' && selectedNode.cube"
                  variant="outline"
                  size="sm"
                  class="h-7 gap-1 px-2 text-xs"
                  @click="openCubeInPivot(selectedNode.cube.name)"
                >
                  <Table2 class="h-3 w-3" />
                  Pivot Builder
                </Button>
                <Button
                  v-if="selectedMdxPreview"
                  size="sm"
                  class="h-7 gap-1 px-2.5 text-xs"
                  data-testid="xmla-open-in-query"
                  @click="openInQueryConsole"
                >
                  <Play class="h-3 w-3" />
                  Query in MDX Console
                </Button>
              </div>
            </div>
          </div>

          <!-- Inspector Body -->
          <div class="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
            <!-- Catalog Inspector -->
            <template v-if="selectedNode.kind === 'catalog' && selectedNode.catalog">
              <div class="divide-y divide-border rounded-md border border-border">
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Catalog Name</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.catalog.name
                  }}</span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Cubes</span>
                  <span class="col-span-2 font-mono tabular-nums text-foreground">{{
                    selectedNode.catalog.cubes.length
                  }}</span>
                </div>
                <div
                  v-if="selectedNode.catalog.modifiedDate"
                  class="grid grid-cols-3 gap-2 px-3 py-1.5"
                >
                  <span class="text-fg-tertiary">Last Modified</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.catalog.modifiedDate
                  }}</span>
                </div>
                <div
                  v-if="selectedNode.catalog.description"
                  class="grid grid-cols-3 gap-2 px-3 py-1.5"
                >
                  <span class="text-fg-tertiary">Description</span>
                  <span class="col-span-2 text-foreground">{{
                    selectedNode.catalog.description
                  }}</span>
                </div>
              </div>

              <div class="space-y-1.5">
                <h3 class="text-[11px] font-semibold uppercase tracking-wider text-fg-tertiary">
                  Cubes in Catalog ({{ selectedNode.catalog.cubes.length }})
                </h3>
                <div class="overflow-hidden rounded-md border border-border">
                  <table class="w-full text-left text-xs">
                    <thead class="border-b border-border bg-surface-2/60 text-[11px] text-fg-tertiary">
                      <tr>
                        <th class="px-3 py-1.5 font-medium">Cube</th>
                        <th class="px-3 py-1.5 text-right font-medium">Measures</th>
                        <th class="px-3 py-1.5 text-right font-medium">Dimensions</th>
                        <th class="px-3 py-1.5 font-medium">Drillthrough</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-border/60">
                      <tr
                        v-for="c in selectedNode.catalog.cubes"
                        :key="c.name"
                        @click="selectNodeById(`xmla:${selectedNode.catalog.name}:cube:${c.name}`)"
                        class="cursor-pointer transition-colors hover:bg-accent/60"
                      >
                        <td class="px-3 py-1.5 font-medium text-foreground">{{ c.name }}</td>
                        <td class="px-3 py-1.5 text-right font-mono tabular-nums text-fg-secondary">
                          {{ c.measures.length }}
                        </td>
                        <td class="px-3 py-1.5 text-right font-mono tabular-nums text-fg-secondary">
                          {{ c.dimensions.length }}
                        </td>
                        <td class="px-3 py-1.5 font-mono text-fg-tertiary">
                          {{ c.drillthroughEnabled ? 'Enabled' : 'Disabled' }}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </template>

            <!-- Cube Inspector -->
            <template v-else-if="selectedNode.kind === 'cube' && selectedNode.cube">
              <div class="divide-y divide-border rounded-md border border-border">
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Catalog / Schema</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.cube.catalog
                  }}</span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Cube Type</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.cube.cubeType
                  }}</span>
                </div>
                <div v-if="selectedNode.cube.factTable" class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Physical Fact Table</span>
                  <span class="col-span-2 break-all font-mono text-foreground">{{
                    selectedNode.cube.factTable
                  }}</span>
                </div>
                <div v-if="selectedNode.cube.datasource" class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Datasource</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.cube.datasource
                  }}</span>
                </div>
                <div v-if="selectedNode.cube.grain" class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Fact Grain</span>
                  <span class="col-span-2 text-foreground">{{ selectedNode.cube.grain }}</span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Drillthrough</span>
                  <span class="col-span-2 font-mono text-foreground">
                    {{ selectedNode.cube.drillthroughEnabled ? 'Enabled' : 'Disabled' }}
                  </span>
                </div>
                <div
                  v-if="selectedNode.cube.description"
                  class="grid grid-cols-3 gap-2 px-3 py-1.5"
                >
                  <span class="text-fg-tertiary">Description</span>
                  <span class="col-span-2 text-foreground">{{ selectedNode.cube.description }}</span>
                </div>
              </div>

              <!-- Quick Measures Summary Grid -->
              <div class="space-y-1.5">
                <h3 class="text-[11px] font-semibold uppercase tracking-wider text-fg-tertiary">
                  Measures ({{ selectedNode.cube.measures.length }})
                </h3>
                <div class="overflow-hidden rounded-md border border-border">
                  <table class="w-full text-left text-xs">
                    <thead class="border-b border-border bg-surface-2/60 text-[11px] text-fg-tertiary">
                      <tr>
                        <th class="px-3 py-1.5 font-medium">Measure</th>
                        <th class="px-3 py-1.5 font-medium">Aggregator</th>
                        <th class="px-3 py-1.5 font-medium">Folder / Format</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-border/60">
                      <tr
                        v-for="m in selectedNode.cube.measures"
                        :key="m.uniqueName"
                        @click="
                          selectNodeById(
                            `xmla:${selectedNode.catalogName}:${selectedNode.cube.name}:m:${m.name}`,
                          )
                        "
                        class="cursor-pointer transition-colors hover:bg-accent/60"
                      >
                        <td class="px-3 py-1.5 font-medium text-foreground">{{ m.name }}</td>
                        <td class="px-3 py-1.5 font-mono text-fg-secondary">{{ m.aggregator }}</td>
                        <td class="px-3 py-1.5 font-mono text-fg-tertiary">
                          {{ m.displayFolder || m.formatString || '—' }}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <!-- Quick Dimensions Summary Grid -->
              <div class="space-y-1.5">
                <h3 class="text-[11px] font-semibold uppercase tracking-wider text-fg-tertiary">
                  Dimensions ({{ selectedNode.cube.dimensions.length }})
                </h3>
                <div class="overflow-hidden rounded-md border border-border">
                  <table class="w-full text-left text-xs">
                    <thead class="border-b border-border bg-surface-2/60 text-[11px] text-fg-tertiary">
                      <tr>
                        <th class="px-3 py-1.5 font-medium">Dimension</th>
                        <th class="px-3 py-1.5 font-medium">Hierarchies</th>
                        <th class="px-3 py-1.5 text-right font-medium">Cardinality</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-border/60">
                      <tr
                        v-for="d in selectedNode.cube.dimensions"
                        :key="d.uniqueName"
                        @click="
                          selectNodeById(
                            `xmla:${selectedNode.catalogName}:${selectedNode.cube.name}:d:${d.name}`,
                          )
                        "
                        class="cursor-pointer transition-colors hover:bg-accent/60"
                      >
                        <td class="px-3 py-1.5 font-medium text-foreground">{{ d.name }}</td>
                        <td class="px-3 py-1.5 font-mono text-fg-secondary">
                          {{ d.hierarchies.map((h) => h.name).join(', ') || 'Default' }}
                        </td>
                        <td class="px-3 py-1.5 text-right font-mono tabular-nums text-fg-tertiary">
                          {{ d.cardinality }}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </template>

            <!-- Measure Inspector -->
            <template v-else-if="selectedNode.kind === 'measure' && selectedNode.measure">
              <div class="divide-y divide-border rounded-md border border-border">
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Unique Name</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.measure.uniqueName
                  }}</span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Measure Group</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.measure.measureGroup
                  }}</span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Aggregator</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.measure.aggregator
                  }}</span>
                </div>
                <div v-if="selectedNode.measure.column" class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Fact Column</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.measure.column
                  }}</span>
                </div>
                <div
                  v-if="selectedNode.measure.expression"
                  class="grid grid-cols-3 gap-2 px-3 py-1.5"
                >
                  <span class="text-fg-tertiary">MDX Expression</span>
                  <pre class="col-span-2 whitespace-pre-wrap font-mono text-foreground">{{
                    selectedNode.measure.expression
                  }}</pre>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Display Folder</span>
                  <span class="col-span-2 text-foreground">{{
                    selectedNode.measure.displayFolder || '—'
                  }}</span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Format String</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.measure.formatString || '—'
                  }}</span>
                </div>
                <div v-if="selectedNode.measure.offset" class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Time Offset</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.measure.offset
                  }}</span>
                </div>
                <div
                  v-if="selectedNode.measure.semiAdditive"
                  class="grid grid-cols-3 gap-2 px-3 py-1.5"
                >
                  <span class="text-fg-tertiary">Semi-Additive</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.measure.semiAdditive
                  }}</span>
                </div>
                <div
                  v-if="selectedNode.measure.description"
                  class="grid grid-cols-3 gap-2 px-3 py-1.5"
                >
                  <span class="text-fg-tertiary">Description</span>
                  <span class="col-span-2 text-foreground">{{
                    selectedNode.measure.description
                  }}</span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Visibility</span>
                  <span class="col-span-2 text-foreground">{{
                    selectedNode.measure.visible ? 'Visible' : 'Hidden helper'
                  }}</span>
                </div>
              </div>
            </template>

            <!-- Dimension Inspector -->
            <template v-else-if="selectedNode.kind === 'dimension' && selectedNode.dimension">
              <div class="divide-y divide-border rounded-md border border-border">
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Unique Name</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.dimension.uniqueName
                  }}</span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Type / Ordinal</span>
                  <span class="col-span-2 font-mono tabular-nums text-foreground">
                    {{ selectedNode.dimension.dimensionType }} · #{{
                      selectedNode.dimension.ordinal
                    }}
                  </span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Physical Table</span>
                  <span class="col-span-2 font-mono text-foreground">
                    {{ selectedNode.dimension.table || 'Degenerate (on fact table)' }}
                  </span>
                </div>
                <div
                  v-if="selectedNode.dimension.join?.fact_column"
                  class="grid grid-cols-3 gap-2 px-3 py-1.5"
                >
                  <span class="text-fg-tertiary">Join Contract</span>
                  <span class="col-span-2 font-mono text-foreground">
                    {{ selectedNode.dimension.join.fact_column }} =
                    {{ selectedNode.dimension.join.dim_column }} ({{
                      selectedNode.dimension.join.relationship || 'many_to_one'
                    }})
                  </span>
                </div>
                <div
                  v-if="selectedNode.dimension.bridge"
                  class="grid grid-cols-3 gap-2 px-3 py-1.5"
                >
                  <span class="text-fg-tertiary">Many-to-Many Bridge</span>
                  <span class="col-span-2 font-mono text-foreground">
                    {{ selectedNode.dimension.bridge.bridge_table }}
                  </span>
                </div>
                <div
                  v-if="selectedNode.dimension.description"
                  class="grid grid-cols-3 gap-2 px-3 py-1.5"
                >
                  <span class="text-fg-tertiary">Description</span>
                  <span class="col-span-2 text-foreground">{{
                    selectedNode.dimension.description
                  }}</span>
                </div>
              </div>

              <div
                v-for="hier in selectedNode.dimension.hierarchies"
                :key="hier.uniqueName"
                class="space-y-1.5"
              >
                <div class="flex items-center justify-between text-[11px]">
                  <span class="font-semibold uppercase tracking-wider text-fg-tertiary">
                    Hierarchy: {{ hier.name }}
                  </span>
                  <span class="font-mono text-fg-tertiary">{{ hier.uniqueName }}</span>
                </div>
                <div class="overflow-hidden rounded-md border border-border">
                  <table class="w-full text-left text-xs">
                    <thead class="border-b border-border bg-surface-2/60 text-[11px] text-fg-tertiary">
                      <tr>
                        <th class="px-3 py-1.5 font-medium">#</th>
                        <th class="px-3 py-1.5 font-medium">Level</th>
                        <th class="px-3 py-1.5 font-medium">MDX Reference</th>
                        <th class="px-3 py-1.5 font-medium">Column / Time</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-border/60">
                      <tr
                        v-for="lvl in hier.levels"
                        :key="lvl.uniqueName"
                        @click="
                          selectNodeById(
                            `xmla:${selectedNode.catalogName}:${selectedNode.cubeName}:l:${selectedNode.dimension.name}:${hier.name}:${lvl.name}`,
                          )
                        "
                        class="cursor-pointer transition-colors hover:bg-accent/40"
                      >
                        <td class="px-3 py-1.5 font-mono tabular-nums text-fg-tertiary">
                          {{ lvl.levelNumber }}
                        </td>
                        <td class="px-3 py-1.5 font-medium text-foreground">{{ lvl.name }}</td>
                        <td class="px-3 py-1.5 font-mono text-fg-secondary">
                          {{ lvl.mdxMembersRef }}
                        </td>
                        <td class="px-3 py-1.5 font-mono text-fg-tertiary">
                          {{ lvl.column || '—'
                          }}<span v-if="lvl.timePart"> ({{ lvl.timePart }})</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </template>

            <!-- Hierarchy Inspector -->
            <template v-else-if="selectedNode.kind === 'hierarchy' && selectedNode.hierarchy">
              <div class="divide-y divide-border rounded-md border border-border">
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Unique Name</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.hierarchy.uniqueName
                  }}</span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">All / Default Member</span>
                  <span class="col-span-2 font-mono text-foreground">
                    {{
                      selectedNode.hierarchy.allMember ||
                      selectedNode.hierarchy.defaultMember ||
                      '—'
                    }}
                  </span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Cardinality</span>
                  <span class="col-span-2 font-mono tabular-nums text-foreground">{{
                    selectedNode.hierarchy.cardinality
                  }}</span>
                </div>
              </div>
            </template>

            <!-- Level Inspector -->
            <template v-else-if="selectedNode.kind === 'level' && selectedNode.level">
              <div class="divide-y divide-border rounded-md border border-border">
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Level Unique Name</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.level.uniqueName
                  }}</span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">MDX Set Expression</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.level.mdxMembersRef
                  }}</span>
                </div>
                <div class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Depth (LEVEL_NUMBER)</span>
                  <span class="col-span-2 font-mono tabular-nums text-foreground">{{
                    selectedNode.level.levelNumber
                  }}</span>
                </div>
                <div v-if="selectedNode.level.column" class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Physical Column</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.level.column
                  }}</span>
                </div>
                <div v-if="selectedNode.level.timePart" class="grid grid-cols-3 gap-2 px-3 py-1.5">
                  <span class="text-fg-tertiary">Calendar Time Part</span>
                  <span class="col-span-2 font-mono text-foreground">{{
                    selectedNode.level.timePart
                  }}</span>
                </div>
                <div
                  v-if="selectedNode.level.description"
                  class="grid grid-cols-3 gap-2 px-3 py-1.5"
                >
                  <span class="text-fg-tertiary">Description</span>
                  <span class="col-span-2 text-foreground">{{
                    selectedNode.level.description
                  }}</span>
                </div>
              </div>
            </template>

            <!-- Section / Folder generic summary -->
            <template v-else>
              <div class="rounded-md border border-border bg-surface-2/40 p-3 text-fg-secondary">
                <span class="font-medium text-foreground">{{ selectedNode.label }}</span>
                <span
                  v-if="selectedNode.children.length > 0"
                  class="ml-2 font-mono tabular-nums text-fg-tertiary"
                >
                  ({{ selectedNode.children.length }} item{{
                    selectedNode.children.length === 1 ? '' : 's'
                  }})
                </span>
              </div>
            </template>

            <!-- Runnable Starter MDX Preview -->
            <div v-if="selectedMdxPreview" class="space-y-1.5 pt-1">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-semibold uppercase tracking-wider text-fg-tertiary">
                  MDX Query Preview
                </span>
                <button
                  type="button"
                  @click="
                    copyText('mdx-preview', selectedMdxPreview, 'Starter MDX copied', {
                      cube: selectedNode.cubeName,
                      kind: 'mdx',
                    })
                  "
                  class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-fg-secondary hover:bg-accent hover:text-foreground"
                >
                  <Check v-if="copiedKey === 'mdx-preview'" class="h-3 w-3 text-primary" />
                  <Copy v-else class="h-3 w-3" />
                  Copy MDX
                </button>
              </div>
              <pre
                class="overflow-x-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed text-foreground"
              >{{ selectedMdxPreview }}</pre>
            </div>
          </div>
        </template>

        <div
          v-else
          class="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-xs text-muted-foreground"
        >
          <FolderTree class="h-8 w-8 text-fg-disabled" />
          <p class="font-medium text-foreground">Select a cube, measure, dimension, or level</p>
          <p class="max-w-xs leading-relaxed">
            Inspect XMLA unique identifiers, physical table mappings, aggregator rules, and launch
            starter MDX queries directly.
          </p>
        </div>
      </section>
    </div>
  </div>
</template>
