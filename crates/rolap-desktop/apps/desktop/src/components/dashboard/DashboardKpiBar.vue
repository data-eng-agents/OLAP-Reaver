<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
  XCircle,
} from '@lucide/vue'
import Button from '@/components/ui/button.vue'
import {
  DASHBOARD_KPI_CATALOG,
  moveKpiMetric,
  toggleKpiMetric,
  type DashboardKpiCard,
  type DashboardKpiId,
  type DashboardKpiPrefs,
  type KpiStatusTone,
} from '@/lib/dashboardKpis'
import type { ActiveQuery } from '@/lib/auditManager'

const props = defineProps<{
  cards: DashboardKpiCard[]
  prefs: DashboardKpiPrefs
  connected: boolean
  loading: boolean
  lastUpdatedAt: string | null
  activeQueries: ActiveQuery[]
  canManageQueries: boolean
}>()

const emit = defineEmits<{
  'update:prefs': [next: DashboardKpiPrefs]
  refresh: []
  navigate: [route: { path: string; query?: Record<string, string> }]
  'cancel-query': [requestId: string]
  reset: []
}>()

const customizeOpen = ref(false)
const customizeBtnRef = ref<HTMLButtonElement | null>(null)

const visibleSet = computed(() => new Set<DashboardKpiId>(props.prefs.visibleIds))

const orderedDefinitions = computed(() => {
  const byId = new Map(DASHBOARD_KPI_CATALOG.map((d) => [d.id, d]))
  return props.prefs.order
    .map((id) => byId.get(id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d))
})

const gridColsClass = computed(() => {
  const n = props.cards.length
  if (n === 1) return 'grid-cols-1'
  if (n === 2) return 'grid-cols-1 sm:grid-cols-2'
  if (n === 3) return 'grid-cols-1 sm:grid-cols-3'
  return 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
})

const formattedUpdatedTime = computed(() => {
  if (!props.lastUpdatedAt) return 'Not polled yet'
  return `Updated ${props.lastUpdatedAt}`
})

function statusTextClass(status: KpiStatusTone): string {
  switch (status) {
    case 'ok':
      return 'text-success'
    case 'warn':
      return 'text-warning'
    case 'error':
      return 'text-destructive'
    default:
      return 'text-fg-tertiary'
  }
}

function barFillClass(status: KpiStatusTone): string {
  switch (status) {
    case 'ok':
      return 'bg-success'
    case 'warn':
      return 'bg-warning'
    case 'error':
      return 'bg-destructive'
    default:
      return 'bg-fg-disabled'
  }
}

function toggleCustomize() {
  customizeOpen.value = !customizeOpen.value
}

function closeCustomize(restoreFocus = false) {
  customizeOpen.value = false
  if (restoreFocus) {
    void nextTick(() => customizeBtnRef.value?.focus())
  }
}

function handleToggleLive() {
  emit('update:prefs', {
    ...props.prefs,
    livePolling: !props.prefs.livePolling,
  })
}

function handleToggleMetric(id: DashboardKpiId) {
  emit('update:prefs', toggleKpiMetric(props.prefs, id))
}

function handleMoveMetric(id: DashboardKpiId, direction: 'left' | 'right') {
  emit('update:prefs', moveKpiMetric(props.prefs, id, direction))
}

function handleTargetChange(event: Event) {
  const raw = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(raw)) return
  const clamped = Math.min(100, Math.max(1, Math.round(raw)))
  emit('update:prefs', {
    ...props.prefs,
    cacheHitTargetPct: clamped,
  })
}

function handleWarnLimitChange(event: Event) {
  const raw = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(raw)) return
  const clamped = Math.min(500, Math.max(1, Math.round(raw)))
  emit('update:prefs', {
    ...props.prefs,
    activeQueryWarnThreshold: clamped,
  })
}

function handleDensityChange(density: 'compact' | 'standard') {
  emit('update:prefs', {
    ...props.prefs,
    density,
  })
}

function onWindowKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && customizeOpen.value) {
    event.stopPropagation()
    closeCustomize(true)
  }
}

onMounted(() => {
  window.addEventListener('keydown', onWindowKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onWindowKeydown)
})
</script>

<template>
  <section
    aria-label="OLAP real-time telemetry KPIs"
    data-testid="dashboard-kpi-bar"
    class="rounded-xl border border-border bg-surface shadow-panel"
  >
    <!-- Header Controls -->
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
      <div class="flex flex-wrap items-center gap-2.5">
        <div class="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Activity class="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span>OLAP Telemetry</span>
        </div>
        <span aria-hidden="true" class="text-fg-disabled">·</span>
        <span class="font-mono text-[11px] text-fg-tertiary tabular-nums">
          {{ formattedUpdatedTime }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid="kpi-live-toggle"
          :aria-pressed="prefs.livePolling"
          class="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2.5 text-[11px] font-medium transition-colors hover:bg-surface-2"
          :class="prefs.livePolling && connected ? 'text-foreground' : 'text-fg-tertiary'"
          :title="prefs.livePolling ? 'Pause 5s telemetry polling' : 'Resume 5s telemetry polling'"
          @click="handleToggleLive"
        >
          <Pause v-if="prefs.livePolling" class="h-3 w-3 text-primary" />
          <Play v-else class="h-3 w-3 text-fg-tertiary" />
          <span class="tabular-nums">{{ prefs.livePolling ? 'Live 5s' : 'Paused' }}</span>
        </button>

        <Button
          variant="outline"
          size="sm"
          class="h-7 gap-1.5 whitespace-nowrap px-2.5 text-[11px]"
          :disabled="loading"
          data-testid="kpi-refresh-btn"
          @click="emit('refresh')"
        >
          <RefreshCw class="h-3 w-3" :class="{ 'animate-spin': loading }" />
          <span>Refresh</span>
        </Button>

        <button
          ref="customizeBtnRef"
          type="button"
          data-testid="kpi-customize-toggle"
          :aria-expanded="customizeOpen"
          aria-controls="kpi-customize-drawer"
          class="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-[11px] font-medium transition-colors hover:bg-surface-2"
          :class="
            customizeOpen
              ? 'border-primary/60 bg-primary-soft text-primary'
              : 'border-border bg-surface text-fg-secondary hover:text-foreground'
          "
          @click="toggleCustomize"
        >
          <SlidersHorizontal class="h-3 w-3" />
          <span>Customize</span>
        </button>
      </div>
    </div>

    <!-- Inline Customization Drawer -->
    <div
      v-if="customizeOpen"
      id="kpi-customize-drawer"
      data-testid="kpi-customize-panel"
      class="border-b border-border bg-surface-2/60 px-4 py-3.5"
    >
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5">
        <div>
          <h2 class="text-xs font-semibold text-foreground">Customize telemetry KPI cards</h2>
          <p class="text-[11px] text-fg-tertiary">
            Toggle visible metrics, reorder left/right, and tune alert thresholds. Saved automatically.
          </p>
        </div>
        <div class="flex items-center gap-2">
          <button
            type="button"
            data-testid="kpi-reset-btn"
            class="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-border bg-surface px-2.5 text-[11px] font-medium text-fg-secondary transition-colors hover:bg-surface-3 hover:text-foreground"
            @click="emit('reset')"
          >
            <RotateCcw class="h-3 w-3" />
            <span>Reset defaults</span>
          </button>
          <button
            type="button"
            class="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-border bg-surface px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-surface-3"
            @click="closeCustomize(true)"
          >
            <X class="h-3 w-3" />
            <span>Done</span>
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
        <div
          v-for="(def, idx) in orderedDefinitions"
          :key="def.id"
          :data-testid="`kpi-config-item-${def.id}`"
          class="flex items-start justify-between gap-2 rounded-lg border border-border bg-surface p-2.5"
        >
          <label class="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
            <input
              type="checkbox"
              :checked="visibleSet.has(def.id)"
              :data-testid="`kpi-toggle-${def.id}`"
              class="mt-0.5 h-3.5 w-3.5 shrink-0 accent-primary"
              @change="handleToggleMetric(def.id)"
            />
            <span class="min-w-0">
              <span class="block text-xs font-medium text-foreground">{{ def.label }}</span>
              <span class="mt-0.5 block text-[11px] leading-snug text-fg-tertiary">{{ def.description }}</span>
            </span>
          </label>
          <div class="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              :disabled="idx === 0"
              :data-testid="`kpi-move-left-${def.id}`"
              class="inline-flex h-6 w-6 items-center justify-center rounded border border-border text-fg-secondary transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-35"
              title="Move earlier"
              aria-label="Move card earlier"
              @click="handleMoveMetric(def.id, 'left')"
            >
              <ChevronLeft class="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              :disabled="idx === orderedDefinitions.length - 1"
              :data-testid="`kpi-move-right-${def.id}`"
              class="inline-flex h-6 w-6 items-center justify-center rounded border border-border text-fg-secondary transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-35"
              title="Move later"
              aria-label="Move card later"
              @click="handleMoveMetric(def.id, 'right')"
            >
              <ChevronRight class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div class="mt-3 flex flex-wrap items-center gap-4 border-t border-border/70 pt-3 text-xs">
        <label class="flex items-center gap-2">
          <span class="text-[11px] font-medium text-fg-secondary">Cache hit target (%)</span>
          <input
            type="number"
            min="1"
            max="100"
            :value="prefs.cacheHitTargetPct"
            data-testid="kpi-target-input"
            class="h-7 w-16 rounded border border-input bg-surface px-2 text-right font-mono text-xs tabular-nums outline-none focus:ring-1 focus:ring-ring"
            @change="handleTargetChange"
          />
        </label>

        <label class="flex items-center gap-2">
          <span class="text-[11px] font-medium text-fg-secondary">Active query warn limit</span>
          <input
            type="number"
            min="1"
            max="500"
            :value="prefs.activeQueryWarnThreshold"
            data-testid="kpi-warn-limit-input"
            class="h-7 w-16 rounded border border-input bg-surface px-2 text-right font-mono text-xs tabular-nums outline-none focus:ring-1 focus:ring-ring"
            @change="handleWarnLimitChange"
          />
        </label>

        <div class="flex items-center gap-1.5">
          <span class="text-[11px] font-medium text-fg-secondary">Density</span>
          <div class="inline-flex rounded-md border border-border bg-surface p-0.5">
            <button
              type="button"
              class="rounded px-2 py-0.5 text-[11px] font-medium transition-colors"
              :class="prefs.density === 'compact' ? 'bg-surface-3 text-foreground' : 'text-fg-tertiary hover:text-foreground'"
              @click="handleDensityChange('compact')"
            >
              Compact
            </button>
            <button
              type="button"
              class="rounded px-2 py-0.5 text-[11px] font-medium transition-colors"
              :class="prefs.density === 'standard' ? 'bg-surface-3 text-foreground' : 'text-fg-tertiary hover:text-foreground'"
              @click="handleDensityChange('standard')"
            >
              Standard
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Empty KPI state when user hides every card -->
    <div
      v-if="cards.length === 0"
      data-testid="kpi-empty-state"
      class="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-fg-secondary"
    >
      <span>All telemetry KPI cards are hidden.</span>
      <Button variant="outline" size="sm" class="h-7 px-2.5 text-xs" @click="emit('reset')">
        Restore Default Cards
      </Button>
    </div>

    <!-- Active KPI Summary Grid (uses <dl>/<dt>/<dd> so J1's <p> tile assertions stay isolated) -->
    <dl
      v-else
      class="grid divide-y divide-border sm:divide-x sm:divide-y-0"
      :class="gridColsClass"
    >
      <div
        v-for="card in cards"
        :key="card.id"
        :data-testid="`kpi-card-${card.id}`"
        class="flex min-w-0 flex-col justify-between gap-2"
        :class="prefs.density === 'compact' ? 'px-4 py-3' : 'px-5 py-4'"
      >
        <div>
          <div class="flex items-center justify-between gap-2">
            <dt class="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-fg-tertiary">
              {{ card.label }}
            </dt>
            <span
              class="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium"
              :class="statusTextClass(card.status)"
            >
              <CheckCircle2 v-if="card.status === 'ok'" class="h-3 w-3" aria-hidden="true" />
              <AlertTriangle v-else-if="card.status === 'warn'" class="h-3 w-3" aria-hidden="true" />
              <XCircle v-else-if="card.status === 'error'" class="h-3 w-3" aria-hidden="true" />
              <Circle v-else class="h-2.5 w-2.5" aria-hidden="true" />
              <span>{{ card.statusLabel }}</span>
            </span>
          </div>

          <dd class="mt-1 flex items-baseline justify-between gap-2">
            <div class="flex items-baseline gap-1">
              <span
                :data-testid="`kpi-value-${card.id}`"
                class="font-semibold tracking-tight text-foreground tabular-nums"
                :class="prefs.density === 'compact' ? 'text-xl leading-tight' : 'text-2xl leading-tight'"
              >
                {{ card.value }}
              </span>
              <span v-if="card.unit" class="text-xs font-medium text-fg-secondary">
                {{ card.unit }}
              </span>
            </div>
            <span v-if="card.detail" class="truncate text-[10px] text-fg-tertiary tabular-nums">
              {{ card.detail }}
            </span>
          </dd>

          <!-- Ratio gauge bar when ratioPct is present -->
          <div
            v-if="card.ratioPct !== undefined && card.ratioPct !== null"
            class="mt-2 h-1 w-full overflow-hidden rounded-sm bg-surface-3"
            aria-hidden="true"
          >
            <div
              class="h-full transition-[width] duration-200"
              :class="barFillClass(card.status)"
              :style="{ width: `${Math.min(100, Math.max(0, card.ratioPct))}%` }"
            />
          </div>

          <!-- L0-L3 tier breakdown on Cache Hit Ratio card -->
          <div
            v-if="card.tierBreakdown && connected"
            data-testid="kpi-cache-tier-breakdown"
            class="mt-2 grid grid-cols-4 gap-1 font-mono text-[10px] text-fg-tertiary tabular-nums"
          >
            <div
              v-for="tier in card.tierBreakdown"
              :key="tier.key"
              class="truncate"
              :title="`${tier.key} ${tier.label}: ${tier.hits} hits, ${tier.misses} misses, ${tier.entries} entries`"
            >
              <span class="font-semibold text-fg-secondary">{{ tier.key }}</span>
              <span class="ml-1">{{ tier.hitRatePct === null ? '—' : `${Math.round(tier.hitRatePct)}%` }}</span>
            </div>
          </div>

          <!-- Live running query peek on Active Queries card -->
          <div
            v-if="card.id === 'active_queries' && connected && activeQueries.length > 0"
            class="mt-2 space-y-1 border-t border-border/60 pt-1.5"
          >
            <div
              v-for="aq in activeQueries.slice(0, 2)"
              :key="aq.requestId"
              class="flex items-center justify-between gap-2 text-[11px]"
            >
              <span class="truncate font-mono text-fg-secondary tabular-nums">
                {{ aq.cube || 'Cube' }} · {{ Math.round(aq.elapsedMs) }}ms
              </span>
              <button
                v-if="canManageQueries"
                type="button"
                class="shrink-0 text-[10px] font-medium text-destructive hover:underline"
                @click="emit('cancel-query', aq.requestId)"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-between gap-2 text-[11px] text-fg-tertiary">
          <span class="min-w-0 truncate tabular-nums">{{ card.subtitle }}</span>
          <button
            v-if="card.routeTo && connected"
            type="button"
            class="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-medium text-primary hover:underline"
            @click="emit('navigate', card.routeTo)"
          >
            <span>Inspect</span>
            <ArrowUpRight class="h-3 w-3" />
          </button>
        </div>
      </div>
    </dl>
  </section>
</template>
