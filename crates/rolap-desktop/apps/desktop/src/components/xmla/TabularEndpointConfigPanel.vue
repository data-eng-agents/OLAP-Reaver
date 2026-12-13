<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import {
  Server,
  ShieldCheck,
  Copy,
  Check,
  Play,
  RotateCcw,
  Loader2,
  AlertTriangle,
  XCircle,
  FolderTree,
  Code2,
  ExternalLink,
  X,
} from '@lucide/vue'
import Button from '@/components/ui/button.vue'
import Input from '@/components/ui/input.vue'
import Label from '@/components/ui/label.vue'
import { invoke, isTauriRuntime } from '@/lib/tauri'
import { emitWorkspaceEvent } from '@/lib/events'
import { useToast } from '@/composables/useToast'
import {
  buildTabularConnectionString,
  defaultTabularEndpointConfig,
  loadTabularEndpointConfig,
  normalizeXmlaServerUrl,
  parseTabularDiscoveryXml,
  resolveXmlaEndpointUrl,
  saveTabularEndpointConfig,
  type DiscoveredTabularModel,
  type TabularEndpointConfig,
} from '@/lib/xmla/tabular-endpoint'

const props = defineProps<{
  activeCubeSample?: { cube: string; measure: string; dimLevel: string } | null
}>()

const emit = defineEmits<{
  'open-explorer': []
  'endpoint-updated': [payload: { serverUrl: string; catalog: string }]
}>()

const router = useRouter()
const toast = useToast()

const form = reactive<TabularEndpointConfig>(loadTabularEndpointConfig())
// Write-only in memory; never written to localStorage, copied strings, or events.
const password = ref('')
const availableProfiles = ref<string[]>(['default'])
const hasSavedCredentials = ref(false)
const discoveredCatalogs = ref<string[]>([])
const discoveredModels = ref<DiscoveredTabularModel[]>([])
const csdlEntityNames = ref<string[]>([])

const probing = ref(false)
const probeLatencyMs = ref<number | null>(null)
const serverReachable = ref<boolean | null>(null)
const tabularCapability = ref<boolean | null>(null)
const serverMeta = ref<{ version?: string; backend?: string } | null>(null)
const faultError = ref<{ message: string; remediation: string } | null>(null)
const browserPreviewMode = ref(false)
const copiedKey = ref<string | null>(null)
let probeSeq = 0

const normalizedEndpoint = computed<string | null>(() => {
  try {
    return resolveXmlaEndpointUrl(form.serverUrl)
  } catch {
    return null
  }
})

const tabularConnectionString = computed<string>(() => {
  if (!normalizedEndpoint.value) return ''
  try {
    return buildTabularConnectionString({
      endpoint: normalizedEndpoint.value,
      catalog: form.catalog,
      compatibilityMode: form.compatibilityMode,
      effectiveUserName: form.effectiveUserName,
    })
  } catch {
    return ''
  }
})

const catalogOptions = computed<string[]>(() => {
  const set = new Set<string>()
  if (form.catalog.trim()) set.add(form.catalog.trim())
  for (const c of discoveredCatalogs.value) {
    if (c.trim()) set.add(c.trim())
  }
  if (set.size === 0) set.add('FoodMart')
  return Array.from(set)
})

const sampleDaxStatement = computed(() => {
  const cube = props.activeCubeSample?.cube || 'Sales'
  const measure = props.activeCubeSample?.measure || 'Unit Sales'
  return `EVALUATE\nTOPN(\n  25,\n  SUMMARIZECOLUMNS(\n    "Cube", "${cube}",\n    "${measure}", [${measure}]\n  )\n)`
})

function cancelProbe() {
  if (!probing.value) return
  probeSeq += 1
  probing.value = false
  emitWorkspaceEvent(
    'workspace:state-changed',
    {
      scope: 'xmla-tabular-endpoint',
      key: 'probe-cancelled',
      detail: 'User cancelled tabular endpoint probe',
    },
    { source: 'xmla-tabular-config' },
  )
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && probing.value) {
    e.preventDefault()
    cancelProbe()
  }
}

async function copyText(key: string, value: string, label: string) {
  if (!value) {
    toast.error(`${label} is unavailable — enter a valid server URL first`)
    return
  }
  try {
    await navigator.clipboard.writeText(value)
    copiedKey.value = key
    emitWorkspaceEvent(
      'connection:snippet-copied',
      { kind: 'xmla', target: normalizedEndpoint.value || form.serverUrl },
      { source: 'xmla-tabular-config' },
    )
    toast.success(`${label} copied`)
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = null
    }, 1800)
  } catch (err) {
    toast.error(`Could not copy ${label.toLowerCase()}`)
    emitWorkspaceEvent(
      'app:error',
      {
        context: `xmla-tabular:copy:${key}`,
        message: err instanceof Error ? err.message : String(err),
      },
      { source: 'xmla-tabular-config' },
    )
  }
}

function resetConfig() {
  const defaults = defaultTabularEndpointConfig()
  Object.assign(form, defaults)
  password.value = ''
  faultError.value = null
  saveTabularEndpointConfig(form)
  emit('endpoint-updated', { serverUrl: form.serverUrl, catalog: form.catalog })
  toast.success('Tabular endpoint settings reset to defaults')
}

async function hydrateFromServer() {
  browserPreviewMode.value = !isTauriRuntime()
  if (!isTauriRuntime()) return

  try {
    const settings = await invoke<{
      url?: string
      active_db?: string
      has_credentials?: boolean
      profiles?: string[]
      active_profile?: string
    }>('get_server_settings')

    if (settings?.url?.trim()) {
      try {
        form.serverUrl = normalizeXmlaServerUrl(settings.url)
      } catch {
        // Keep sanitized local fallback if server URL is unset.
      }
    }
    if (Array.isArray(settings?.profiles) && settings.profiles.length > 0) {
      availableProfiles.value = settings.profiles
    }
    if (settings?.active_profile?.trim()) {
      form.profile = settings.active_profile.trim()
    }
    if (typeof settings?.has_credentials === 'boolean') {
      hasSavedCredentials.value = settings.has_credentials
    }

    const info = await invoke<{
      version?: string
      backend?: string
      capabilities?: string[]
      catalogs?: string[]
    }>('get_server_info').catch(() => null)

    if (info) {
      serverReachable.value = true
      serverMeta.value = { version: info.version, backend: info.backend }
      tabularCapability.value = Array.isArray(info.capabilities)
        ? info.capabilities.includes('xmla.tabular')
        : null
      if (Array.isArray(info.catalogs) && info.catalogs.length > 0) {
        discoveredCatalogs.value = info.catalogs
        if (!form.catalog.trim() && info.catalogs[0]?.trim()) {
          form.catalog = info.catalogs[0].trim()
        }
      }
    }
  } catch {
    // Non-blocking hydration: user can edit and run Save & Test directly.
  }
}

async function saveAndTestTabular() {
  faultError.value = null

  let baseUrl: string
  try {
    baseUrl = normalizeXmlaServerUrl(form.serverUrl)
    form.serverUrl = baseUrl
  } catch (err) {
    faultError.value = {
      message: err instanceof Error ? err.message : 'Invalid server URL',
      remediation: 'Provide an http:// or https:// host URL such as http://127.0.0.1:8081 without embedded user:password@.',
    }
    return
  }

  const saved = saveTabularEndpointConfig({ ...form })
  Object.assign(form, saved)
  emit('endpoint-updated', { serverUrl: saved.serverUrl, catalog: saved.catalog })
  emitWorkspaceEvent(
    'workspace:state-changed',
    {
      scope: 'xmla-tabular-endpoint',
      key: 'saved',
      next: {
        serverUrl: saved.serverUrl,
        catalog: saved.catalog,
        compatibilityMode: saved.compatibilityMode,
        authMode: saved.authMode,
      },
    },
    { source: 'xmla-tabular-config' },
  )

  if (!isTauriRuntime()) {
    browserPreviewMode.value = true
    toast.success('Tabular endpoint configuration saved locally (browser preview)')
    return
  }

  const mySeq = ++probeSeq
  probing.value = true
  const startedAt = performance.now()

  try {
    const payload: Record<string, unknown> = {
      url: baseUrl,
      profile: form.profile || 'default',
    }
    if (form.username.trim()) payload.username = form.username.trim()
    if (password.value) payload.password = password.value

    await invoke('set_server_settings', payload)
    if (mySeq !== probeSeq) return

    if (password.value) {
      hasSavedCredentials.value = true
      password.value = ''
    }

    const info = await invoke<{
      version?: string
      backend?: string
      capabilities?: string[]
      catalogs?: string[]
    }>('get_server_info')
    if (mySeq !== probeSeq) return

    serverReachable.value = true
    serverMeta.value = { version: info?.version, backend: info?.backend }
    const supportsTabular = Array.isArray(info?.capabilities)
      ? info.capabilities.includes('xmla.tabular')
      : true
    tabularCapability.value = supportsTabular

    if (Array.isArray(info?.catalogs) && info.catalogs.length > 0) {
      discoveredCatalogs.value = info.catalogs
    }

    emitWorkspaceEvent(
      'server:state-changed',
      {
        connected: true,
        url: baseUrl,
        version: info?.version,
        backend: info?.backend,
        activeDb: form.catalog,
      },
      { source: 'xmla-tabular-config' },
    )

    const propsList = form.catalog.trim() ? [['Catalog', form.catalog.trim()]] : []
    const [tmsModelsXml, csdlXml, cubesXml, catalogsXml] = await Promise.all([
      invoke<string>('xmla_discover', {
        requestType: 'TMSCHEMA_MODELS',
        restrictions: [],
        properties: propsList,
      }).catch(() => ''),
      invoke<string>('xmla_discover', {
        requestType: 'DISCOVER_CSDL_METADATA',
        restrictions: [],
        properties: propsList,
      }).catch(() => ''),
      invoke<string>('xmla_discover', {
        requestType: 'MDSCHEMA_CUBES',
        restrictions: [],
        properties: propsList,
      }).catch(() => ''),
      invoke<string>('xmla_discover', {
        requestType: 'MDSCHEMA_CATALOGS',
        restrictions: [],
        properties: [],
      }).catch(() => ''),
    ])

    if (mySeq !== probeSeq) return

    const parsed = parseTabularDiscoveryXml({
      tmsModelsXml,
      csdlXml,
      cubesXml,
      catalogsXml,
    })

    discoveredModels.value = parsed.models
    csdlEntityNames.value = parsed.csdlEntityNames
    if (parsed.catalogs.length > 0) {
      discoveredCatalogs.value = Array.from(
        new Set([...discoveredCatalogs.value, ...parsed.catalogs]),
      )
    }

    const elapsedMs = Math.round(performance.now() - startedAt)
    probeLatencyMs.value = elapsedMs

    emitWorkspaceEvent(
      'xmla:discovered',
      {
        requestType: 'TMSCHEMA_MODELS',
        rowCount: parsed.models.length,
        elapsedMs,
      },
      { source: 'xmla-tabular-config' },
    )

    toast.success(
      `Tabular endpoint ready (${parsed.models.length} model${parsed.models.length === 1 ? '' : 's'} discovered in ${elapsedMs}ms)`,
    )
  } catch (err) {
    if (mySeq !== probeSeq) return
    serverReachable.value = false
    const msg = err instanceof Error ? err.message : String(err)
    const lower = msg.toLowerCase()
    const remediation = lower.includes('401') || lower.includes('credential')
      ? 'Verify username/password or OIDC issuer credentials, then retry Save & Test Tabular.'
      : lower.includes('tls') || lower.includes('certificate')
        ? 'Inspect and pin the server certificate in Settings -> Security before retrying.'
        : 'Confirm rolap-server is running with XMLA tabular support enabled and reachable on the configured host/port.'

    faultError.value = { message: msg, remediation }
    emitWorkspaceEvent(
      'app:error',
      { context: 'xmla-tabular:save-and-test', message: msg },
      { source: 'xmla-tabular-config' },
    )
  } finally {
    if (mySeq === probeSeq) {
      probing.value = false
    }
  }
}

function openModelInQueryConsole(modelName: string) {
  emitWorkspaceEvent(
    'workspace:state-changed',
    {
      scope: 'xmla-tabular-endpoint',
      key: 'open-query-console',
      next: modelName,
    },
    { source: 'xmla-tabular-config' },
  )
  void router.push('/query')
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  void hydrateFromServer()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="grid gap-4 lg:grid-cols-12" data-testid="xmla-tabular-endpoint-panel">
    <!-- Left column: Endpoint & Tabular Model Configuration -->
    <form
      class="lg:col-span-5 rounded-lg border border-border bg-card p-5 space-y-4"
      @submit.prevent="saveAndTestTabular"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <Server class="h-5 w-5 text-primary shrink-0" />
          <div>
            <h2 class="text-sm font-semibold text-foreground">Tabular XMLA Endpoint Configuration</h2>
            <p class="text-xs text-muted-foreground">
              Bind Power BI, Tabular Editor, SSMS, and DAX Studio to semantic models served on <code class="font-mono">/xmla</code>.
            </p>
          </div>
        </div>
      </div>

      <div
        v-if="browserPreviewMode"
        class="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-foreground"
        data-testid="tabular-degraded-preview"
      >
        <AlertTriangle class="h-4 w-4 shrink-0 text-warning mt-0.5" />
        <div class="space-y-0.5">
          <div class="font-medium">Browser preview mode (IPC offline)</div>
          <p class="text-muted-foreground">
            Changes persist locally and generate valid credential-free MSOLAP strings, while live server writes and <code class="font-mono">TMSCHEMA_*</code> probes require the desktop runtime.
          </p>
        </div>
      </div>

      <div
        v-else-if="serverReachable && tabularCapability === false"
        class="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-foreground"
        data-testid="tabular-capability-degraded"
      >
        <AlertTriangle class="h-4 w-4 shrink-0 text-warning mt-0.5" />
        <div class="space-y-0.5">
          <div class="font-medium">Server missing <code class="font-mono">xmla.tabular</code> capability</div>
          <p class="text-muted-foreground">
            Start <code class="font-mono">rolap-server</code> with Level 3 Tabular enabled (<code class="font-mono">ROLAP_XMLA_TABULAR=true</code>) for Power BI model discovery &amp; DAX.
          </p>
        </div>
      </div>

      <div class="grid gap-3 sm:grid-cols-2">
        <div class="space-y-1.5">
          <Label for="tabular-profile">Server Profile</Label>
          <select
            id="tabular-profile"
            v-model="form.profile"
            class="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
          >
            <option v-for="p in availableProfiles" :key="p" :value="p">{{ p }}</option>
          </select>
        </div>

        <div class="space-y-1.5">
          <Label for="tabular-compat">Compatibility Mode</Label>
          <select
            id="tabular-compat"
            v-model="form.compatibilityMode"
            data-testid="tabular-compat-select"
            class="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="tabular">Tabular Level 3 (TMSCHEMA + DAX)</option>
            <option value="multidimensional">Multidimensional (MDSCHEMA + MDX)</option>
          </select>
        </div>
      </div>

      <div class="space-y-1.5">
        <Label for="tabular-server-url">XMLA Server URL</Label>
        <Input
          id="tabular-server-url"
          v-model="form.serverUrl"
          placeholder="http://127.0.0.1:8081"
          data-testid="tabular-server-url-input"
          class="h-8 font-mono text-xs"
        />
        <p class="text-[11px] text-muted-foreground">
          Normalized endpoint: <code class="font-mono text-foreground">{{ normalizedEndpoint ?? 'invalid URL' }}</code>
        </p>
      </div>

      <div class="grid gap-3 sm:grid-cols-2">
        <div class="space-y-1.5">
          <Label for="tabular-catalog">Semantic Model / Catalog</Label>
          <Input
            id="tabular-catalog"
            v-model="form.catalog"
            list="tabular-catalog-options"
            placeholder="FoodMart"
            data-testid="tabular-catalog-input"
            class="h-8 text-xs"
          />
          <datalist id="tabular-catalog-options">
            <option v-for="c in catalogOptions" :key="c" :value="c" />
          </datalist>
        </div>

        <div class="space-y-1.5">
          <Label for="tabular-auth-mode">Authentication Mode</Label>
          <select
            id="tabular-auth-mode"
            v-model="form.authMode"
            class="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="basic">HTTP Basic Auth (OS Keychain)</option>
            <option value="oidc">OIDC / JWKS Bearer SSO</option>
          </select>
        </div>
      </div>

      <div v-if="form.authMode === 'basic'" class="grid gap-3 sm:grid-cols-2">
        <div class="space-y-1.5">
          <Label for="tabular-username">Server Username</Label>
          <Input
            id="tabular-username"
            v-model="form.username"
            placeholder="rolap"
            autocomplete="username"
            class="h-8 text-xs"
          />
        </div>
        <div class="space-y-1.5">
          <Label for="tabular-password">
            Server Password
            <span v-if="hasSavedCredentials" class="text-[10px] font-normal text-muted-foreground">(saved in keychain)</span>
          </Label>
          <Input
            id="tabular-password"
            v-model="password"
            type="password"
            placeholder="Leave blank to keep saved"
            autocomplete="current-password"
            class="h-8 text-xs"
          />
        </div>
      </div>

      <div v-else class="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
        OIDC bearer auth uses <code class="font-mono text-foreground">ROLAP_OIDC_ISSUER</code> / <code class="font-mono text-foreground">ROLAP_OIDC_JWKS_URL</code> on the server and maps token claims directly to <code class="font-mono text-foreground">$user.*</code> RLS predicates.
      </div>

      <div class="space-y-1.5">
        <Label for="tabular-effective-user">EffectiveUserName (Optional RLS Impersonation)</Label>
        <Input
          id="tabular-effective-user"
          v-model="form.effectiveUserName"
          placeholder="analyst@corp.local (requires trusted service principal)"
          data-testid="tabular-effective-user-input"
          class="h-8 text-xs"
        />
      </div>

      <div
        v-if="faultError"
        class="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs space-y-1"
        data-testid="tabular-endpoint-fault"
      >
        <div class="flex items-center gap-1.5 font-medium text-destructive">
          <XCircle class="h-3.5 w-3.5 shrink-0" />
          {{ faultError.message }}
        </div>
        <p class="text-muted-foreground">How to fix: {{ faultError.remediation }}</p>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div class="flex items-center gap-2">
          <Button
            type="submit"
            size="sm"
            class="h-8 gap-1.5 text-xs"
            :disabled="probing"
            data-testid="tabular-save-and-test"
          >
            <Loader2 v-if="probing" class="h-3.5 w-3.5 animate-spin" />
            <Play v-else class="h-3.5 w-3.5" />
            {{ probing ? 'Probing Tabular XMLA…' : 'Save & Test Tabular' }}
          </Button>
          <Button
            v-if="probing"
            type="button"
            variant="outline"
            size="sm"
            class="h-8 gap-1 text-xs"
            @click="cancelProbe"
          >
            <X class="h-3.5 w-3.5" />
            Cancel
          </Button>
        </div>

        <div class="flex items-center gap-2">
          <RouterLink
            to="/settings"
            class="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            TLS Pinning <ExternalLink class="h-3 w-3" />
          </RouterLink>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="h-8 gap-1 text-xs text-muted-foreground"
            @click="resetConfig"
          >
            <RotateCcw class="h-3.5 w-3.5" />
            Reset
          </Button>
        </div>
      </div>
    </form>

    <!-- Right column: Connection Artifacts & Discovered Semantic Models -->
    <div class="lg:col-span-7 space-y-4">
      <div class="rounded-lg border border-border bg-card p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <ShieldCheck class="h-4 w-4 text-primary" />
            <h3 class="text-sm font-semibold text-foreground">Tabular Connection Artifacts (Zero-Secret)</h3>
          </div>
          <div class="flex items-center gap-3 text-xs tabular-nums text-muted-foreground">
            <span v-if="serverMeta?.backend">Engine: <strong class="text-foreground">{{ serverMeta.backend }}</strong></span>
            <span v-if="probeLatencyMs !== null">Probe: <strong class="text-foreground">{{ probeLatencyMs }}ms</strong></span>
            <span
              :class="
                serverReachable === true
                  ? 'text-success font-medium'
                  : serverReachable === false
                    ? 'text-destructive font-medium'
                    : 'text-muted-foreground'
              "
            >
              {{
                serverReachable === true
                  ? tabularCapability === false
                    ? 'Connected (MDX only)'
                    : 'Tabular Ready'
                  : serverReachable === false
                    ? 'Unreachable'
                    : 'Not probed'
              }}
            </span>
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <Label class="text-xs">MSOLAP / ADOMD.NET Connection String</Label>
            <Button
              variant="outline"
              size="sm"
              class="h-7 px-2 text-xs"
              :disabled="!tabularConnectionString"
              data-testid="copy-tabular-conn-string"
              @click="copyText('conn-str', tabularConnectionString, 'Tabular connection string')"
            >
              <Check v-if="copiedKey === 'conn-str'" class="h-3.5 w-3.5 mr-1 text-success" />
              <Copy v-else class="h-3.5 w-3.5 mr-1" />
              {{ copiedKey === 'conn-str' ? 'Copied' : 'Copy Connection String' }}
            </Button>
          </div>
          <pre
            data-testid="tabular-conn-string-preview"
            class="rounded-md border border-border bg-muted/40 p-2.5 font-mono text-xs break-all whitespace-pre-wrap text-foreground"
          >{{ tabularConnectionString || 'Enter a valid http:// or https:// server URL to generate the connection string.' }}</pre>
        </div>

        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <Label class="text-xs">XMLA Service Endpoint</Label>
              <Button
                variant="outline"
                size="sm"
                class="h-6 px-2 text-[11px]"
                :disabled="!normalizedEndpoint"
                data-testid="copy-tabular-endpoint"
                @click="copyText('endpoint', normalizedEndpoint ?? '', 'XMLA endpoint URL')"
              >
                <Check v-if="copiedKey === 'endpoint'" class="h-3 w-3 mr-1 text-success" />
                <Copy v-else class="h-3 w-3 mr-1" />
                {{ copiedKey === 'endpoint' ? 'Copied' : 'Copy' }}
              </Button>
            </div>
            <code class="block rounded border border-border bg-muted/40 px-2.5 py-1.5 font-mono text-xs text-foreground truncate">
              {{ normalizedEndpoint ?? 'Invalid URL' }}
            </code>
          </div>

          <div class="flex items-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="h-8 gap-1.5 text-xs flex-1"
              @click="emit('open-explorer')"
            >
              <FolderTree class="h-3.5 w-3.5" />
              Inspect in XMLA Explorer
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="h-8 gap-1.5 text-xs flex-1"
              @click="copyText('dax', sampleDaxStatement, 'Tabular DAX starter')"
            >
              <Code2 class="h-3.5 w-3.5" />
              {{ copiedKey === 'dax' ? 'DAX Copied' : 'Copy Starter DAX' }}
            </Button>
          </div>
        </div>
      </div>

      <!-- Discovered Tabular Semantic Models -->
      <div class="rounded-lg border border-border bg-card p-5 space-y-3" data-testid="discovered-tabular-models">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-semibold text-foreground">Discovered Tabular Semantic Models</h3>
            <p class="text-xs text-muted-foreground">
              Live results from <code class="font-mono">TMSCHEMA_MODELS</code>, <code class="font-mono">DISCOVER_CSDL_METADATA</code>, and <code class="font-mono">MDSCHEMA_CUBES</code>.
            </p>
          </div>
          <span class="text-xs font-mono tabular-nums text-muted-foreground">
            {{ discoveredModels.length }} model{{ discoveredModels.length === 1 ? '' : 's' }} · {{ csdlEntityNames.length }} CSDL entities
          </span>
        </div>

        <div v-if="discoveredModels.length > 0" class="overflow-x-auto rounded-md border border-border">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th class="px-3 py-2 font-medium">Model / Catalog</th>
                <th class="px-3 py-2 font-medium">Compat Level</th>
                <th class="px-3 py-2 font-medium">Culture</th>
                <th class="px-3 py-2 font-medium text-right">Tables / Cubes</th>
                <th class="px-3 py-2 font-medium text-right">CSDL Entities</th>
                <th class="px-3 py-2 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              <tr v-for="m in discoveredModels" :key="m.name" class="hover:bg-accent/40">
                <td class="px-3 py-2 font-medium text-foreground">{{ m.name }}</td>
                <td class="px-3 py-2 font-mono tabular-nums text-muted-foreground">{{ m.compatibilityLevel }}</td>
                <td class="px-3 py-2 text-muted-foreground">{{ m.culture }}</td>
                <td class="px-3 py-2 font-mono tabular-nums text-right text-foreground">{{ m.cubeOrTableCount }}</td>
                <td class="px-3 py-2 font-mono tabular-nums text-right text-foreground">{{ m.csdlEntityCount }}</td>
                <td class="px-3 py-2 text-right">
                  <button
                    type="button"
                    class="text-xs font-medium text-primary hover:underline"
                    @click="openModelInQueryConsole(m.name)"
                  >
                    Query →
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div
          v-else
          class="rounded-md border border-dashed border-border bg-muted/20 p-6 text-center text-xs text-muted-foreground"
        >
          No tabular models probed yet. Click <strong class="text-foreground">Save &amp; Test Tabular</strong> to query
          <code class="font-mono">TMSCHEMA_MODELS</code> and <code class="font-mono">DISCOVER_CSDL_METADATA</code> from the configured server.
        </div>
      </div>
    </div>
  </div>
</template>
