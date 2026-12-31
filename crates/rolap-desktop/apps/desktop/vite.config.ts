import path from 'path'
import { fileURLToPath } from 'url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import vueLayouts from 'vite-plugin-vue-layouts'
import type { UserConfig } from 'vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// E2E normally tests the REAL monaco-editor, because that is what ships and it
// is the most likely place for a freeze to live. Stubbing it is opt-in via
// OLAP_E2E_MONACO=stub, for when a test needs the page to stay cheap.
// Historical note: with the *dev server*, real Monaco wedged the main thread so
// hard that page.evaluate never returned. Serving a built bundle (see
// playwright.config.ts) avoids that, so the stub is no longer the default.
const stubMonaco = process.env.OLAP_E2E_MONACO === 'stub'

export default {
  plugins: [vue(), vueLayouts(), tailwindcss()],
  resolve: {
    alias: {
      // Order matters. Aliases are matched as prefixes in declaration order, and
      // '@/monaco' starts with '@', so the bare '@' rule below would swallow it
      // and resolve to src/monaco (the real editor) before this one is reached.
      ...(stubMonaco ? { '@/monaco': path.resolve(__dirname, './src/monaco.e2e-stub.ts') } : {}),
      '@': path.resolve(__dirname, './src'),
    },
  },
  clearScreen: false,
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: true,
  },
  build: {
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari13',
    minify: !process.env.TAURI_ENV_DEBUG ? 'esbuild' : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('monaco-editor')) return 'vendor-monaco'
          if (id.includes('@vue-flow')) return 'vendor-vue-flow'
          if (id.includes('@tanstack')) return 'vendor-tanstack'
          if (
            id.includes('/vue/') ||
            id.includes('/@vue/') ||
            id.includes('/vue-router/') ||
            id.includes('/pinia/') ||
            id.includes('/vue-i18n/')
          ) {
            return 'vendor-vue'
          }
          if (id.includes('reka-ui') || id.includes('@lucide/vue') || id.includes('lucide')) {
            return 'vendor-ui'
          }
          return undefined
        },
      },
    },
  },
} satisfies UserConfig