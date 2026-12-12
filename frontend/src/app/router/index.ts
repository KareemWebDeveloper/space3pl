import { createRouter, createWebHistory } from 'vue-router'
import type { Pinia } from 'pinia'
import { useAuthStore } from '@/app/pages/auth/auth.store'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/app/pages/auth/views/LoginView.vue'),
    },
    {
      path: '/',
      component: () => import('@/app/layouts/AppLayout.vue'),
      meta: { requiresAuth: true },
      children: [
        {
          path: '',
          name: 'dashboard',
          component: () => import('@/app/pages/dashboard/views/DashboardView.vue'),
        },
        {
          path: 'orders',
          name: 'orders',
          component: () => import('@/app/pages/orders/views/OrderList.vue'),
        },
        {
          path: 'orders/:id',
          name: 'order-detail',
          component: () => import('@/app/pages/orders/views/OrderView.vue'),
        },
        {
          path: 'ai-workforce',
          name: 'ai-workforce',
          component: () => import('@/app/pages/workflows/views/WorkforceView.vue'),
        },
        {
          path: 'workflows/:id',
          name: 'workflow-detail',
          component: () => import('@/app/pages/workflows/views/WorkflowView.vue'),
        },
        {
          path: 'ai-consent',
          name: 'ai-consent',
          component: () => import('@/app/pages/workflows/views/AiConfigurationView.vue'),
        },
        {
          path: 'inventory',
          name: 'inventory',
          component: () => import('@/app/pages/inventory/views/InventoryList.vue'),
        },
        {
          path: 'warehouses',
          name: 'warehouses',
          component: () => import('@/app/pages/warehouses/views/WarehouseList.vue'),
        },
        {
          path: 'products',
          name: 'products',
          component: () => import('@/app/pages/products/views/ProductList.vue'),
        },
        {
          path: 'customers',
          name: 'customers',
          component: () => import('@/app/pages/customers/views/CustomerList.vue'),
        },
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/app/pages/not-found/NotFoundView.vue'),
    },
  ],
})

export function configureAuthGuard(pinia: Pinia) {
  router.beforeEach((to) => {
    const auth = useAuthStore(pinia)
    if (to.meta.requiresAuth && !auth.token) {
      return { name: 'login', query: { redirect: to.fullPath } }
    }
    if (to.name === 'login' && auth.token) return { name: 'dashboard' }
  })
}
