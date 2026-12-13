<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { useSchemaStore } from '@/stores/schema'
import { useToast } from '@/composables/useToast'
import { invoke } from '@/lib/tauri'
import { buildProfile } from '@/lib/profile'
import ProfilePanel from '@/components/ProfilePanel.vue'
import SchemaPicker from '@/components/SchemaPicker.vue'
import { useBreadcrumbs } from '@/composables/useBreadcrumbs'

const store = useSchemaStore()
const toast = useToast()
const { setBreadcrumbs } = useBreadcrumbs()

const cubes = ref<any[]>([])
const loading = ref(false)

const selectSchemaFile = async (path: string) => {
  try {
    await store.selectFile(path)
  } catch {
    toast.error('Could not open the selected schema file')
  }
}

onMounted(async () => {
  setBreadcrumbs([{ label: 'Profile', to: '/profile' }])
  try {
    await store.loadFiles()
  } catch {
    return
  }
  if (!store.activePath && store.files.length > 0) {
    try {
      await store.selectFile(store.files[0].path)
    } catch {
      toast.error('Could not open the first schema file')
    }
  }
  await loadProfile()
})

watch(
  () => store.activePath,
  async () => {
    await loadProfile()
  },
)

const loadProfile = async () => {
  if (!store.activePath) {
    cubes.value = []
    return
  }
  loading.value = true
  try {
    const graph = await invoke<{ cubes: any[] }>('get_cube_graph', {
      path: store.activePath,
    })
    cubes.value = buildProfile(graph)
  } catch (e: any) {
    toast.error(`Could not load profile: ${String(e?.message ?? e)}`)
    cubes.value = []
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-lg font-semibold tracking-tight">Profile</h1>
        <p class="text-sm text-muted-foreground">
          Schema model — unavailable values are shown as “—”, never invented.
        </p>
      </div>
      <div v-if="store.files.length > 0" class="flex items-center gap-2">
        <span class="text-xs text-muted-foreground">Schema:</span>
        <SchemaPicker
          :files="store.files"
          :active-path="store.activePath"
          @select="selectSchemaFile"
        />
      </div>
    </div>

    <div v-if="loading" class="p-6 text-center text-xs text-muted-foreground">
      Loading profile…
    </div>

    <div v-else-if="cubes.length === 0 && !loading" class="p-6 text-center text-xs text-muted-foreground">
      No model available.
    </div>

    <ProfilePanel v-else :cubes="cubes" />
  </div>
</template>
