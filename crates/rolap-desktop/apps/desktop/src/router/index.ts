import { createRouter, createWebHashHistory } from 'vue-router'
import DefaultLayout from '@/layouts/default.vue'
import Index from '@/pages/Index.vue'

/**
 * The whole route table, as a single top-level entry that *is* the layout.
 *
 * Every navigable path must be a child of it. A route added as a second
 * element of this array would render with no sidebar, no header and no
 * breadcrumb row, because `App.vue` renders whatever the matched record is and
 * nothing else wraps it. That failure is silent: it logs no console error, it
 * does not freeze the renderer, and no E2E spec hard-codes the new path, so
 * nothing would fail.
 *
 * What keeps the shape honest is a test, not a convention:
 * `e2e/journeys/navigation.spec.ts` (J3.0) reads every `path:` in this array -
 * including any that has escaped `children` - visits it, and asserts the app
 * shell rendered. A new route is therefore covered the moment it is added, and
 * one that loses the layout fails loudly instead of quietly.
 *
 * Exported for that test; the app only needs the default router instance.
 *
 * Non-landing pages are lazy-loaded so heavy dependencies (Monaco Editor,
 * VueFlow, TanStack Table) stay out of the initial `/` bundle.
 */
export const routes = [
  {
    path: '/',
    component: DefaultLayout,
    children: [
      { path: '', name: 'dashboard', component: Index, meta: { title: 'dashboard' } },
      { path: 'onboarding', name: 'onboarding', component: () => import('@/pages/OnboardingWizard.vue'), meta: { title: 'setup guide' } },
      { path: 'connections', name: 'connections', component: () => import('@/pages/Connections.vue'), meta: { title: 'connections' } },
      { path: 'connections/new', name: 'connection-wizard', component: () => import('@/pages/ConnectionWizard.vue'), meta: { title: 'new connection' } },
      { path: 'schema', name: 'schema', component: () => import('@/pages/Schema.vue'), meta: { title: 'schema' } },
      { path: 'cubes/new', name: 'cube-wizard', component: () => import('@/pages/CubeWizardPage.vue'), meta: { title: 'new cube' } },
      { path: 'explorer', name: 'explorer', component: () => import('@/pages/Explorer.vue'), meta: { title: 'explorer' } },
      { path: 'filter', name: 'filter', component: () => import('@/pages/Filter.vue'), meta: { title: 'filter' } },
      { path: 'profile', name: 'profile', component: () => import('@/pages/Profile.vue'), meta: { title: 'profile' } },
      { path: 'query', name: 'query', component: () => import('@/pages/Query.vue'), meta: { title: 'query' } },
      { path: 'xmla', name: 'xmla', component: () => import('@/pages/Xmla.vue'), meta: { title: 'xmla' } },
      { path: 'logs', name: 'logs', component: () => import('@/pages/Logs.vue'), meta: { title: 'logs' } },
      { path: 'lakehouse', name: 'lakehouse', component: () => import('@/pages/Lakehouse.vue'), meta: { title: 'lakehouse' } },
      { path: 'plans', name: 'plans', component: () => import('@/pages/Plans.vue'), meta: { title: 'plans & licensing' } },
      { path: 'settings', name: 'settings', component: () => import('@/pages/Settings.vue'), meta: { title: 'settings' } },
      // Without this, an unknown hash renders the shell around an empty
      // RouterView - a blank page with working navigation, which reads as a
      // broken app rather than a wrong link.
      {
        path: ':pathMatch(.*)*',
        name: 'not-found',
        component: () => import('@/pages/NotFound.vue'),
        meta: { title: 'not found' },
      },
    ],
  },
]

export default createRouter({
  history: createWebHashHistory(),
  routes,
})