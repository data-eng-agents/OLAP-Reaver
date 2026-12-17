<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue'
import {
  Server,
  Plus,
  Copy,
  Check,
  Trash2,
  Play,
  Download,
  AlertTriangle,
  ShieldCheck,
  Loader2,
  RotateCcw,
  Search,
  X,
  Wand2,
  Database,
  XCircle,
} from '@lucide/vue'
import Button from '@/components/ui/button.vue'
import Input from '@/components/ui/input.vue'
import Label from '@/components/ui/label.vue'
import { invoke, isTauriRuntime } from '@/lib/tauri'
import { emitWorkspaceEvent } from '@/lib/events'
import { useToast } from '@/composables/useToast'
import { buildOdcDocument } from '@/lib/pivotMatrix'
import { parseXmlRows } from '@/lib/xmla/tabular-endpoint'
import {
  MAX_XMLA_ENDPOINT_PROFILES,
  defaultXmlaEndpointProfile,
  defaultXmlaEndpointsState,
  deleteXmlaEndpointProfile,
  duplicateXmlaEndpointProfile,
  formatConnectionStringsForProfile,
  loadXmlaEndpointsState,
  parseXmlaConnectionString,
  saveXmlaEndpointsState,
  setActiveXmlaEndpoint,
  upsertXmlaEndpointProfile,
  type XmlaEndpointProfile,
  type XmlaEndpointsRegistryState,
} from '@/lib/xmla/endpointManager'

const props = defineProps<{
  activeCubeSample?: { cube: string; measure: string; dimLevel: string } | null
}>()

const emit = defineEmits<{
  'endpoint-updated': [payload: { serverUrl: string; catalog: string }]
}>()

const toast = useToast()
const registry = ref<XmlaEndpointsRegistryState>(loadXmlaEndpointsState())
const searchQuery = ref('')
const importInput = ref('')
const importNotice = ref<{ stripped: string[]; warnings: string[] } | null>(null)
const importError = ref<string | null>(null)

const selectedProfile = computed<XmlaEndpointProfile>(() => {
  return (
    registry.value.profiles.find((p) => p.id === registry.value.activeId) ??
    registry.value.profiles[0] ??
    defaultXmlaEndpointProfile()
  )
})

const draft = reactive<XmlaEndpointProfile>({ ...selectedProfile.value })

function syncDraftFromSelected() {
  const cur = selectedProfile.value
  draft.id = cur.id
  draft.name = cur.name
  draft.serverUrl = cur.serverUrl
  draft.catalog = cur.catalog
  draft.cube = cur.cube
  draft.preset = cur.preset
  draft.compatibilityLevel = cur.compatibilityLevel
  draft.effectiveUserName = cur.effectiveUserName
  draft.applicationName = cur.applicationName
  draft.notes = cur.notes
  draft.lastLatencyMs = cur.lastLatencyMs ?? null
  draft.lastProbedAt = cur.lastProbedAt ?? null
  draft.lastProbeOk = cur.lastProbeOk ?? null
}

const filteredProfiles = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return registry.value.profiles
  return registry.value.profiles.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.serverUrl.toLowerCase().includes(q) ||
      p.catalog.toLowerCase().includes(q),
  )
})

const formattedStrings = computed(() => formatConnectionStringsForProfile(draft))

const isLocalhostTarget = computed(() => {
  try {
    const h = new URL(draft.serverUrl).hostname.toLowerCase()
    return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]'
  } catch {
    return false
  }
})

const urlValidationError = computed<string | null>(() => {
  const raw = draft.serverUrl.trim()
  if (!raw) return 'Enter a server URL (e.g. http://127.0.0.1:8081)'
  if (!/^https?:\/\//i.test(raw)) return 'URL must begin with http:// or https://'
  try {
    const u = new URL(raw)
    if (u.username || u.password) return 'Do not embed credentials in the URL'
    if (!u.host) return 'Enter a valid host and port'
    return null
  } catch {
    return 'Enter a valid HTTP or HTTPS server URL'
  }
})

const probing = ref(false)
const applying = ref(false)
const browserPreviewMode = ref(false)
const discoveredCatalogs = ref<string[]>([])
const faultError = ref<{ message: string; remediation: string } | null>(null)
const copiedKey = ref<string | null>(null)
let probeSeq = 0

function selectProfile(id: string) {
  registry.value = setActiveXmlaEndpoint(registry.value, id)
  syncDraftFromSelected()
  faultError.value = null
  emitWorkspaceEvent(
    'workspace:state-changed',
    {
      scope: 'xmla-endpoints',
      key: 'active-profile',
      next: id,
    },
    { source: 'xmla-endpoints-manager' },
  )
}

function addNewProfile() {
  if (registry.value.profiles.length >= MAX_XMLA_ENDPOINT_PROFILES) {
    toast.error(`Maximum of ${MAX_XMLA_ENDPOINT_PROFILES} saved XMLA endpoints reached`)
    return
  }
  const index = registry.value.profiles.length + 1
  const created = defaultXmlaEndpointProfile({
    id: `endpoint-${Date.now()}`,
    name: `XMLA Endpoint ${index}`,
    serverUrl: draft.serverUrl || 'http://127.0.0.1:8081',
    catalog: draft.catalog || 'FoodMart',
    cube: props.activeCubeSample?.cube || draft.cube || 'Sales',
  })
  registry.value = upsertXmlaEndpointProfile(registry.value, created)
  registry.value = setActiveXmlaEndpoint(registry.value, created.id)
  syncDraftFromSelected()
  emitWorkspaceEvent(
    'connection:saved',
    { name: created.name, created: true, type: 'xmla-endpoint' },
    { source: 'xmla-endpoints-manager' },
  )
  toast.success(`Added endpoint "${created.name}"`)
}

function duplicateSelected() {
  try {
    const res = duplicateXmlaEndpointProfile(registry.value, selectedProfile.value.id)
    registry.value = res.state
    if (res.created) {
      registry.value = setActiveXmlaEndpoint(registry.value, res.created.id)
      syncDraftFromSelected()
      emitWorkspaceEvent(
        'connection:saved',
        { name: res.created.name, created: true, type: 'xmla-endpoint' },
        { source: 'xmla-endpoints-manager' },
      )
      toast.success(`Duplicated "${res.created.name}"`)
    }
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err))
  }
}

function removeSelected() {
  const victim = selectedProfile.value
  registry.value = deleteXmlaEndpointProfile(registry.value, victim.id)
  syncDraftFromSelected()
  emitWorkspaceEvent(
    'connection:removed',
    { name: victim.name },
    { source: 'xmla-endpoints-manager' },
  )
  toast.info(`Removed "${victim.name}"`)
}

function resetRegistry() {
  registry.value = saveXmlaEndpointsState(defaultXmlaEndpointsState())
  syncDraftFromSelected()
  discoveredCatalogs.value = []
  faultError.value = null
  importNotice.value = null
  importError.value = null
  toast.info('Reset XMLA endpoint profiles to defaults')
}

function saveCurrentDraft() {
  if (urlValidationError.value) {
    faultError.value = {
      message: urlValidationError.value,
      remediation: 'Provide an HTTP/HTTPS URL such as http://127.0.0.1:8081 without embedded passwords.',
    }
    return
  }
  registry.value = upsertXmlaEndpointProfile(registry.value, { ...draft })
  syncDraftFromSelected()
  faultError.value = null
  emitWorkspaceEvent(
    'connection:saved',
    { name: draft.name, created: false, type: 'xmla-endpoint' },
    { source: 'xmla-endpoints-manager' },
  )
  toast.success(`Saved "${draft.name}"`)
}

function parsePastedConnectionString() {
  importError.value = null
  importNotice.value = null
  try {
    const parsed = parseXmlaConnectionString(importInput.value)
    if (parsed.profilePatch.serverUrl) draft.serverUrl = parsed.profilePatch.serverUrl
    if (parsed.profilePatch.catalog) draft.catalog = parsed.profilePatch.catalog
    if (parsed.profilePatch.cube) draft.cube = parsed.profilePatch.cube
    if (parsed.profilePatch.preset) draft.preset = parsed.profilePatch.preset
    if (parsed.profilePatch.compatibilityLevel) {
      draft.compatibilityLevel = parsed.profilePatch.compatibilityLevel
    }
    if (parsed.profilePatch.effectiveUserName !== undefined) {
      draft.effectiveUserName = parsed.profilePatch.effectiveUserName
    }
    if (parsed.profilePatch.applicationName !== undefined) {
      draft.applicationName = parsed.profilePatch.applicationName
    }
    registry.value = upsertXmlaEndpointProfile(registry.value, { ...draft })
    syncDraftFromSelected()
    importNotice.value = {
      stripped: parsed.strippedSecrets,
      warnings: parsed.warnings,
    }
    importInput.value = ''
    emitWorkspaceEvent(
      'connection:saved',
      { name: draft.name, created: false, type: 'xmla-import' },
      { source: 'xmla-endpoints-manager' },
    )
    toast.success('Connection string parsed into active endpoint profile')
  } catch (err) {
    importError.value = err instanceof Error ? err.message : String(err)
  }
}

function cancelProbe() {
  if (!probing.value) return
  probeSeq += 1
  probing.value = false
  emitWorkspaceEvent(
    'workspace:state-changed',
    { scope: 'xmla-endpoints', key: 'probe-cancelled', detail: 'User cancelled endpoint probe' },
    { source: 'xmla-endpoints-manager' },
  )
}

async function testEndpointProbe() {
  if (urlValidationError.value) {
    faultError.value = {
      message: urlValidationError.value,
      remediation: 'Enter a reachable http://127.0.0.1:8081 or https://<host>/xmla URL before probing.',
    }
    return
  }

  faultError.value = null
  const seq = ++probeSeq
  probing.value = true
  const t0 = performance.now()

  if (!isTauriRuntime()) {
    browserPreviewMode.value = true
    probing.value = false
    emitWorkspaceEvent(
      'connection:probed',
      { name: draft.name, ok: false, error: 'Browser preview requires Tauri runtime for XMLA probe' },
      { source: 'xmla-endpoints-manager' },
    )
    return
  }
  browserPreviewMode.value = false

  try {
    const [datasourcesXml, catalogsXml] = await Promise.all([
      invoke<string>('xmla_discover', {
        url: draft.serverUrl,
        requestType: 'DISCOVER_DATASOURCES',
        restrictions: {},
      }),
      invoke<string>('xmla_discover', {
        url: draft.serverUrl,
        requestType: 'MDSCHEMA_CATALOGS',
        restrictions: {},
      }).catch(() => ''),
    ])

    if (seq !== probeSeq) return

    const latencyMs = Math.max(1, Math.round(performance.now() - t0))
    const catalogs = parseXmlRows(catalogsXml)
      .map((r) => (r.CATALOG_NAME || r.CatalogName || '').trim())
      .filter(Boolean)
    const datasources = parseXmlRows(datasourcesXml)
    discoveredCatalogs.value = catalogs
    if (catalogs[0] && (!draft.catalog.trim() || draft.catalog === 'FoodMart')) {
      draft.catalog = catalogs[0]
    }
    draft.lastLatencyMs = latencyMs
    draft.lastProbeOk = true
    draft.lastProbedAt = new Date().toISOString()
    registry.value = upsertXmlaEndpointProfile(registry.value, { ...draft })
    syncDraftFromSelected()

    emitWorkspaceEvent(
      'connection:probed',
      { name: draft.name, ok: true, latencyMs },
      { source: 'xmla-endpoints-manager' },
    )
    toast.success(
      `XMLA reachable in ${latencyMs} ms (${datasources.length || 1} datasource, ${catalogs.length} catalog${catalogs.length === 1 ? '' : 's'})`,
    )
  } catch (err) {
    if (seq !== probeSeq) return
    const msg = err instanceof Error ? err.message : String(err)
    draft.lastProbeOk = false
    draft.lastProbedAt = new Date().toISOString()
    registry.value = upsertXmlaEndpointProfile(registry.value, { ...draft })
    faultError.value = {
      message: msg || 'XMLA endpoint unreachable',
      remediation: isLocalhostTarget.value
        ? 'Start `rolap-server` on loopback (127.0.0.1:8081) and re-run Test Endpoint.'
        : 'Confirm server TLS certificate, port, and firewall rules, then re-run Test Endpoint.',
    }
    emitWorkspaceEvent(
      'connection:probed',
      { name: draft.name, ok: false, error: msg },
      { source: 'xmla-endpoints-manager' },
    )
  } finally {
    if (seq === probeSeq) probing.value = false
  }
}

async function applyToActiveServer() {
  if (urlValidationError.value) {
    faultError.value = {
      message: urlValidationError.value,
      remediation: 'Fix the server URL before applying it as the active desktop target.',
    }
    return
  }
  applying.value = true
  faultError.value = null
  try {
    registry.value = upsertXmlaEndpointProfile(registry.value, { ...draft })
    syncDraftFromSelected()
    if (isTauriRuntime()) {
      await invoke('set_server_settings', {
        settings: { url: draft.serverUrl },
      })
    }
    emit('endpoint-updated', { serverUrl: draft.serverUrl, catalog: draft.catalog })
    emitWorkspaceEvent(
      'connection:saved',
      { name: draft.name, created: false, type: 'xmla-active-target' },
      { source: 'xmla-endpoints-manager' },
    )
    toast.success(`Active XMLA target updated to ${draft.serverUrl}`)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    faultError.value = {
      message: msg,
      remediation: 'Check server connectivity or Settings → Server Profile configuration.',
    }
  } finally {
    applying.value = false
  }
}

async function copyString(key: string, value: string) {
  try {
    await navigator.clipboard.writeText(value)
    copiedKey.value = key
    emitWorkspaceEvent(
      'connection:snippet-copied',
      { kind: 'xmla', target: `${key}:${draft.serverUrl}` },
      { source: 'xmla-endpoints-manager' },
    )
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = null
    }, 1800)
  } catch {
    toast.error('Clipboard permission unavailable in this browser context')
  }
}

function downloadOdc() {
  const catalog = draft.catalog.trim() || 'FoodMart'
  const cube = draft.cube.trim() || props.activeCubeSample?.cube || 'Sales'
  const xml = buildOdcDocument({
    serverUrl: draft.serverUrl,
    catalog,
    cube,
    title: `${draft.name} — ${cube}`,
  })
  const blob = new Blob([xml], { type: 'application/vnd.ms-office-connection+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${cube.toLowerCase()}-${draft.id}.odc`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  emitWorkspaceEvent(
    'pivot:exported',
    { cube, format: 'odc' },
    { source: 'xmla-endpoints-manager' },
  )
}

function onWindowKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (probing.value) {
      e.preventDefault()
      cancelProbe()
    } else if (importNotice.value || importError.value) {
      importNotice.value = null
      importError.value = null
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', onWindowKeydown)
  syncDraftFromSelected()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onWindowKeydown)
})
</script>

<template>
  <div class="grid gap-4 lg:grid-cols-[270px_minmax(0,1fr)]" data-testid="xmla-endpoints-manager">
    <!-- Left Sidebar: Named Endpoint Profiles -->
    <aside class="rounded-lg border border-border bg-card p-3 flex flex-col gap-3 min-h-[420px]">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5">
          <Server class="h-4 w-4 text-primary shrink-0" />
          <h2 class="text-sm font-semibold text-foreground">XMLA Endpoints</h2>
          <span class="text-[11px] font-mono tabular-nums text-muted-foreground">
            ({{ registry.profiles.length }}/{{ MAX_XMLA_ENDPOINT_PROFILES }})
          </span>
        </div>
        <Button
          size="sm"
          variant="outline"
          class="h-7 gap-1 px-2 text-xs"
          data-testid="xmla-endpoint-add"
          @click="addNewProfile"
        >
          <Plus class="h-3.5 w-3.5" />
          New
        </Button>
      </div>

      <div class="relative">
        <Search class="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2 pointer-events-none" />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Filter endpoints or catalogs..."
          aria-label="Filter XMLA endpoints"
          class="w-full h-7 rounded-md border border-input bg-background pl-8 pr-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
        />
      </div>

      <div v-if="filteredProfiles.length === 0" class="rounded-md border border-dashed border-border p-4 text-center space-y-2">
        <p class="text-xs text-muted-foreground">No endpoints match "{{ searchQuery }}".</p>
        <Button size="sm" variant="ghost" class="h-7 text-xs" @click="searchQuery = ''">
          Clear filter
        </Button>
      </div>

      <ul v-else class="flex-1 space-y-1 overflow-y-auto max-h-[380px] pr-0.5" role="listbox" aria-label="Saved XMLA endpoint profiles">
        <li v-for="p in filteredProfiles" :key="p.id">
          <button
            type="button"
            class="w-full text-left rounded-md border px-2.5 py-2 transition-colors space-y-0.5"
            :class="p.id === registry.activeId
              ? 'border-primary bg-primary/5 text-foreground'
              : 'border-transparent hover:bg-muted/60 text-fg-secondary'"
            @click="selectProfile(p.id)"
          >
            <div class="flex items-center justify-between gap-1.5">
              <span class="text-xs font-medium truncate">{{ p.name }}</span>
              <span
                v-if="p.lastLatencyMs != null"
                class="text-[10px] font-mono tabular-nums"
                :class="p.lastProbeOk ? 'text-success' : 'text-destructive'"
              >
                {{ p.lastLatencyMs }} ms
              </span>
            </div>
            <div class="text-[11px] font-mono text-muted-foreground truncate">
              {{ p.serverUrl }}
            </div>
            <div class="flex items-center justify-between text-[10px] text-muted-foreground">
              <span class="truncate">{{ p.catalog }} · {{ p.compatibilityLevel }}</span>
              <span v-if="p.id === registry.activeId" class="font-medium text-primary">Selected</span>
            </div>
          </button>
        </li>
      </ul>

      <div class="pt-2 border-t border-border flex items-center justify-between gap-1.5">
        <Button
          size="sm"
          variant="outline"
          class="h-7 gap-1 px-2 text-xs flex-1"
          data-testid="xmla-endpoint-dup"
          @click="duplicateSelected"
        >
          <Copy class="h-3 w-3" />
          Duplicate
        </Button>
        <Button
          size="sm"
          variant="outline"
          class="h-7 gap-1 px-2 text-xs text-destructive hover:text-destructive"
          data-testid="xmla-endpoint-delete"
          @click="removeSelected"
        >
          <Trash2 class="h-3 w-3" />
          Delete
        </Button>
        <Button
          size="sm"
          variant="ghost"
          class="h-7 px-2 text-xs"
          title="Reset endpoints to default"
          @click="resetRegistry"
        >
          <RotateCcw class="h-3.5 w-3.5" />
        </Button>
      </div>
    </aside>

    <!-- Right Workbench: Import Bar, Editor Form, Connection Strings -->
    <div class="space-y-4 min-w-0">
      <!-- Connection String Importer -->
      <section class="rounded-lg border border-border bg-card p-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Import &amp; Sanitize Existing Connection String
            </h3>
            <p class="text-xs text-muted-foreground mt-0.5">
              Paste an MSOLAP, ADOMD.NET, or HTTP(S) URL. Embedded passwords and tokens are automatically stripped.
            </p>
          </div>
          <Wand2 class="h-4 w-4 text-primary shrink-0" />
        </div>

        <div class="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <Input
            v-model="importInput"
            placeholder="Provider=MSOLAP;Data Source=https://olap.corp:8443/xmla;Initial Catalog=SalesDW;..."
            aria-label="Paste MSOLAP or XMLA connection string"
            class="h-8 text-xs font-mono flex-1"
            data-testid="xmla-import-input"
            @keydown.enter.prevent="parsePastedConnectionString"
          />
          <Button
            size="sm"
            variant="secondary"
            class="h-8 text-xs shrink-0"
            data-testid="xmla-import-btn"
            @click="parsePastedConnectionString"
          >
            Parse &amp; Apply
          </Button>
        </div>

        <div
          v-if="importError"
          class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive flex items-center justify-between gap-2"
        >
          <span>{{ importError }}</span>
          <button type="button" class="text-destructive hover:opacity-80" @click="importError = null">
            <X class="h-3.5 w-3.5" />
          </button>
        </div>

        <div
          v-if="importNotice"
          class="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground space-y-1"
          data-testid="xmla-import-notice"
        >
          <div class="flex items-center justify-between gap-2 font-medium">
            <span class="flex items-center gap-1.5">
              <ShieldCheck class="h-3.5 w-3.5 text-success" />
              Parsed connection string cleanly
            </span>
            <button type="button" class="text-muted-foreground hover:text-foreground" @click="importNotice = null">
              <X class="h-3.5 w-3.5" />
            </button>
          </div>
          <p v-for="w in importNotice.warnings" :key="w" class="text-[11px] text-muted-foreground">
            {{ w }}
          </p>
        </div>
      </section>

      <!-- Endpoint Configuration Form -->
      <section class="rounded-lg border border-border bg-card p-4 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-semibold text-foreground">{{ draft.name || 'Unnamed Endpoint' }}</h3>
            <p class="text-xs text-muted-foreground">
              Endpoint URL: <code class="font-mono text-foreground">{{ formattedStrings.xmlaUrl }}</code>
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Button
              v-if="probing"
              size="sm"
              variant="outline"
              class="h-7 gap-1 px-2.5 text-xs"
              data-testid="xmla-endpoint-cancel-probe"
              @click="cancelProbe"
            >
              <XCircle class="h-3.5 w-3.5" />
              Cancel (Esc)
            </Button>
            <Button
              size="sm"
              variant="outline"
              class="h-7 gap-1.5 px-2.5 text-xs"
              :disabled="probing || Boolean(urlValidationError)"
              data-testid="xmla-endpoint-test"
              @click="testEndpointProbe"
            >
              <Loader2 v-if="probing" class="h-3.5 w-3.5 animate-spin" />
              <Play v-else class="h-3.5 w-3.5" />
              Test Endpoint
            </Button>
            <Button
              size="sm"
              variant="outline"
              class="h-7 px-2.5 text-xs"
              data-testid="xmla-endpoint-save"
              @click="saveCurrentDraft"
            >
              Save Profile
            </Button>
            <Button
              size="sm"
              class="h-7 gap-1.5 px-2.5 text-xs"
              :disabled="applying || Boolean(urlValidationError)"
              data-testid="xmla-endpoint-apply"
              @click="applyToActiveServer"
            >
              <Loader2 v-if="applying" class="h-3.5 w-3.5 animate-spin" />
              <Database v-else class="h-3.5 w-3.5" />
              Apply Active
            </Button>
          </div>
        </div>

        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div class="space-y-1">
            <Label class="text-xs">Profile Name</Label>
            <Input v-model="draft.name" class="h-8 text-xs" placeholder="Production Tabular" />
          </div>

          <div class="space-y-1 sm:col-span-2">
            <Label class="text-xs">Server Base or /xmla URL</Label>
            <Input
              v-model="draft.serverUrl"
              class="h-8 text-xs font-mono"
              placeholder="http://127.0.0.1:8081"
              data-testid="xmla-endpoint-url-input"
            />
            <p v-if="urlValidationError" class="text-[11px] text-destructive">
              {{ urlValidationError }}
            </p>
          </div>

          <div class="space-y-1">
            <Label class="text-xs">Default Catalog</Label>
            <Input
              v-model="draft.catalog"
              list="xmla-endpoint-catalogs"
              class="h-8 text-xs font-mono"
              placeholder="FoodMart"
            />
            <datalist id="xmla-endpoint-catalogs">
              <option v-for="c in discoveredCatalogs" :key="c" :value="c" />
            </datalist>
          </div>

          <div class="space-y-1">
            <Label class="text-xs">Default Cube</Label>
            <Input v-model="draft.cube" class="h-8 text-xs font-mono" placeholder="Sales" />
          </div>

          <div class="space-y-1">
            <Label class="text-xs">Protocol Preset</Label>
            <select
              v-model="draft.preset"
              aria-label="Protocol preset"
              class="h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground"
            >
              <option value="xmla-tabular">Tabular XMLA / MSOLAP</option>
              <option value="xmla-multidimensional">Multidimensional MDX / Excel</option>
              <option value="adomd">ADOMD.NET Client</option>
            </select>
          </div>

          <div class="space-y-1">
            <Label class="text-xs">Compatibility Level</Label>
            <select
              v-model="draft.compatibilityLevel"
              aria-label="Compatibility level"
              class="h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground"
            >
              <option value="1103">1103 (Standard Tabular)</option>
              <option value="1600">1600 (Modern AAS / Power BI)</option>
              <option value="multidimensional">Multidimensional MD</option>
            </select>
          </div>

          <div class="space-y-1">
            <Label class="text-xs">EffectiveUserName (RLS Impersonation)</Label>
            <Input
              v-model="draft.effectiveUserName"
              class="h-8 text-xs font-mono"
              placeholder="optional: analyst@corp.local"
            />
          </div>

          <div class="space-y-1">
            <Label class="text-xs">Application Name</Label>
            <Input
              v-model="draft.applicationName"
              class="h-8 text-xs"
              placeholder="OLAP Reaver Desktop"
            />
          </div>
        </div>

        <div
          v-if="!isLocalhostTarget && draft.serverUrl.startsWith('http://')"
          class="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground flex items-start gap-2"
        >
          <AlertTriangle class="h-4 w-4 text-warning shrink-0 mt-0.5" />
          <span>
            Non-loopback XMLA targets require HTTPS (`ROLAP_TLS_CERT` + `ROLAP_TLS_KEY`) when exposed beyond `127.0.0.1` (ADR-0013).
          </span>
        </div>

        <div
          v-if="browserPreviewMode"
          class="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
        >
          Browser preview mode: live XMLA SOAP probing requires the Tauri desktop runtime. Endpoint profiles and client connection strings remain fully active.
        </div>

        <div
          v-if="faultError"
          class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs space-y-1"
          data-testid="xmla-endpoint-fault"
        >
          <div class="font-medium text-destructive">{{ faultError.message }}</div>
          <div class="text-muted-foreground">How to fix: {{ faultError.remediation }}</div>
        </div>
      </section>

      <!-- Multi-Format Connection Strings Output -->
      <section class="rounded-lg border border-border bg-card p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-semibold text-foreground">Generated Client Connection Strings</h3>
            <p class="text-xs text-muted-foreground">
              Credential-free strings (`Persist Security Info=False`). Clients prompt or use Keychain authentication on connect.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            class="h-7 gap-1.5 px-2.5 text-xs"
            data-testid="xmla-endpoint-download-odc"
            @click="downloadOdc"
          >
            <Download class="h-3.5 w-3.5" />
            Download .odc
          </Button>
        </div>

        <div class="grid gap-3 md:grid-cols-2">
          <div class="rounded-md border border-border bg-muted/30 p-3 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-medium text-foreground">MSOLAP Tabular (Power BI / DAX Studio)</span>
              <Button
                size="sm"
                variant="ghost"
                class="h-6 px-2 text-xs gap-1"
                data-testid="copy-msolap-tabular"
                @click="copyString('msolap-tabular', formattedStrings.msolapTabular)"
              >
                <Check v-if="copiedKey === 'msolap-tabular'" class="h-3 w-3 text-success" />
                <Copy v-else class="h-3 w-3" />
                {{ copiedKey === 'msolap-tabular' ? 'Copied' : 'Copy' }}
              </Button>
            </div>
            <pre class="text-[11px] font-mono text-fg-secondary whitespace-pre-wrap break-all select-all">{{ formattedStrings.msolapTabular }}</pre>
          </div>

          <div class="rounded-md border border-border bg-muted/30 p-3 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-medium text-foreground">Excel PivotTable (MSOLAP.8)</span>
              <Button
                size="sm"
                variant="ghost"
                class="h-6 px-2 text-xs gap-1"
                data-testid="copy-msolap-excel"
                @click="copyString('msolap-excel', formattedStrings.msolapExcel)"
              >
                <Check v-if="copiedKey === 'msolap-excel'" class="h-3 w-3 text-success" />
                <Copy v-else class="h-3 w-3" />
                {{ copiedKey === 'msolap-excel' ? 'Copied' : 'Copy' }}
              </Button>
            </div>
            <pre class="text-[11px] font-mono text-fg-secondary whitespace-pre-wrap break-all select-all">{{ formattedStrings.msolapExcel }}</pre>
          </div>

          <div class="rounded-md border border-border bg-muted/30 p-3 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-medium text-foreground">ADOMD.NET Connection String</span>
              <Button
                size="sm"
                variant="ghost"
                class="h-6 px-2 text-xs gap-1"
                data-testid="copy-adomd"
                @click="copyString('adomd', formattedStrings.adomdNet)"
              >
                <Check v-if="copiedKey === 'adomd'" class="h-3 w-3 text-success" />
                <Copy v-else class="h-3 w-3" />
                {{ copiedKey === 'adomd' ? 'Copied' : 'Copy' }}
              </Button>
            </div>
            <pre class="text-[11px] font-mono text-fg-secondary whitespace-pre-wrap break-all select-all">{{ formattedStrings.adomdNet }}</pre>
          </div>

          <div class="rounded-md border border-border bg-muted/30 p-3 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-medium text-foreground">XMLA SOAP Endpoint URL</span>
              <Button
                size="sm"
                variant="ghost"
                class="h-6 px-2 text-xs gap-1"
                data-testid="copy-xmla-url"
                @click="copyString('xmla-url', formattedStrings.xmlaUrl)"
              >
                <Check v-if="copiedKey === 'xmla-url'" class="h-3 w-3 text-success" />
                <Copy v-else class="h-3 w-3" />
                {{ copiedKey === 'xmla-url' ? 'Copied' : 'Copy' }}
              </Button>
            </div>
            <pre class="text-[11px] font-mono text-fg-secondary whitespace-pre-wrap break-all select-all">{{ formattedStrings.xmlaUrl }}</pre>
          </div>
        </div>

        <div class="rounded-md border border-border bg-muted/30 p-3 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-medium text-foreground">curl DISCOVER_DATASOURCES Smoke Probe</span>
            <Button
              size="sm"
              variant="ghost"
              class="h-6 px-2 text-xs gap-1"
              data-testid="copy-curl-probe"
              @click="copyString('curl-probe', formattedStrings.curlSoapProbe)"
            >
              <Check v-if="copiedKey === 'curl-probe'" class="h-3 w-3 text-success" />
              <Copy v-else class="h-3 w-3" />
              {{ copiedKey === 'curl-probe' ? 'Copied' : 'Copy' }}
            </Button>
          </div>
          <pre class="text-[11px] font-mono text-fg-secondary overflow-x-auto select-all">{{ formattedStrings.curlSoapProbe }}</pre>
        </div>
      </section>
    </div>
  </div>
</template>
