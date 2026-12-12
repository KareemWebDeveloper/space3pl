<script setup lang="ts">
import { Bot, Boxes, LayoutDashboard, LogOut, Package, PanelLeftClose, ShoppingBag, Sparkles, Users, Warehouse } from '@lucide/vue'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/app/pages/auth/auth.store'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const title = computed(() => {
  switch (route.name) {
    case 'inventory': return 'Inventory'
    case 'orders': return 'Orders'
    case 'order-detail': return 'Order details'
    case 'workflow-detail': return 'Workflow details'
    case 'ai-workforce': return 'AI Workforce Manager'
    case 'ai-consent': return 'AI configuration'
    case 'warehouses': return 'Warehouses'
    case 'products': return 'Products'
    case 'customers': return 'Customers'
    default: return 'Overview'
  }
})

function logout() {
  auth.logout()
  void router.replace({ name: 'login' })
}
</script>

<template>
  <div class="workspace">
    <aside class="sidebar">
      <RouterLink class="brand sidebar-brand" to="/"><span class="brand-mark">S</span><span>space<span class="brand-accent">3</span>pl<small>OPERATIONS INTELLIGENCE</small></span></RouterLink>
      <p class="nav-label">WORKSPACE</p>
      <nav class="sidebar-nav" aria-label="Main navigation">
        <RouterLink class="nav-link" :class="{ active: route.name === 'dashboard' }" to="/" :aria-current="route.name === 'dashboard' ? 'page' : undefined"><LayoutDashboard :size="18" /> Overview</RouterLink>
        <RouterLink class="nav-link" :class="{ active: route.name === 'orders' || route.name === 'order-detail' }" to="/orders" :aria-current="route.name === 'orders' || route.name === 'order-detail' ? 'page' : undefined"><ShoppingBag :size="18" /> Orders</RouterLink>
        <RouterLink class="nav-link" :class="{ active: route.name === 'inventory' }" to="/inventory" :aria-current="route.name === 'inventory' ? 'page' : undefined"><Boxes :size="18" /> Inventory</RouterLink>
        <RouterLink class="nav-link" :class="{ active: route.name === 'warehouses' }" to="/warehouses" :aria-current="route.name === 'warehouses' ? 'page' : undefined"><Warehouse :size="18" /> Warehouses</RouterLink>
        <RouterLink class="nav-link" :class="{ active: route.name === 'products' }" to="/products" :aria-current="route.name === 'products' ? 'page' : undefined"><Package :size="18" /> Products</RouterLink>
        <RouterLink class="nav-link" :class="{ active: route.name === 'customers' }" to="/customers" :aria-current="route.name === 'customers' ? 'page' : undefined"><Users :size="18" /> Customers</RouterLink>
        <RouterLink class="nav-link" :class="{ active: route.name === 'ai-workforce' || route.name === 'workflow-detail' }" to="/ai-workforce" :aria-current="route.name === 'ai-workforce' ? 'page' : undefined"><Bot :size="18" /> AI workforce</RouterLink>
        <RouterLink class="nav-link" :class="{ active: route.name === 'ai-consent' }" to="/ai-consent" :aria-current="route.name === 'ai-consent' ? 'page' : undefined"><Sparkles :size="18" /> AI configuration</RouterLink>
      </nav>
      <div class="sidebar-bottom">
        <div class="sidebar-callout"><Sparkles :size="17" /><div><strong>Built for clarity</strong><p>All your operations, one intelligent view.</p></div></div>
        <button class="nav-link logout" @click="logout"><LogOut :size="18" /> Sign out</button>
      </div>
    </aside>
    <div class="workspace-main">
      <header class="topbar"><div class="topbar-title"><PanelLeftClose :size="17" aria-hidden="true" /><span>Workspace</span><span class="topbar-slash">/</span><strong>{{ title }}</strong></div><div class="topbar-right"><span class="environment-pill"><span class="live-dot"></span> Workspace</span><span class="avatar" aria-hidden="true">S</span></div></header>
      <main id="main-content" class="content" :class="{ 'content-full-width': route.name === 'ai-consent' }"><RouterView /></main>
    </div>
  </div>
</template>
