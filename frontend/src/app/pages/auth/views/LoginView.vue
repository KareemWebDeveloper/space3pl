<script setup lang="ts">
import { ArrowRight, Boxes, Eye, EyeOff, LockKeyhole, ShieldCheck, ShoppingBag, Sparkles, Truck } from '@lucide/vue'
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { errorMessage } from '@/services/api'
import { login } from '../auth.service'
import { useAuthStore } from '../auth.store'

const email = ref('')
const password = ref('')
const visible = ref(false)
const loading = ref(false)
const error = ref('')
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

async function submit() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const token = await login(email.value.trim(), password.value)
    auth.setToken(token)
    password.value = ''
    const target = route.query.redirect
    const destination = typeof target === 'string' && /^\/(?![/\\])/.test(target) ? target : '/'
    await router.replace(destination)
  } catch (caught) {
    error.value = errorMessage(caught)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="login-layout">
    <section class="login-story" aria-label="Space3PL introduction">
      <div class="brand brand-light"><span class="brand-mark">S</span><span>space<span class="brand-accent">3</span>pl<small>OPERATIONS INTELLIGENCE</small></span></div>
      <div class="story-content">
        <p class="eyebrow story-reveal"><span class="story-star">✦</span> OPERATIONS MEET INTELLIGENCE</p>
        <h1 class="story-reveal">Your operations.<br /><em>In better orbit.</em></h1>
        <p class="story-description story-reveal">One clear view of orders and inventory, designed for AI-assisted investigation and human-reviewed decisions.</p>
        <div class="workforce-scene" aria-hidden="true">
          <div class="scene-glow"></div>
          <div class="scene-ring scene-ring-outer"></div>
          <div class="scene-ring scene-ring-inner"></div>
          <svg class="scene-paths" viewBox="0 0 520 310" fill="none">
            <defs>
              <linearGradient id="workforce-path" x1="30" y1="0" x2="490" y2="310" gradientUnits="userSpaceOnUse">
                <stop stop-color="#92a5ff" stop-opacity=".15" />
                <stop offset=".5" stop-color="#a8bdff" stop-opacity=".85" />
                <stop offset="1" stop-color="#77e5d3" stop-opacity=".3" />
              </linearGradient>
            </defs>
            <path d="M119 94 C173 94 177 145 241 150" />
            <path d="M399 94 C345 94 341 145 279 150" />
            <path d="M260 176 C260 216 260 219 260 238" />
          </svg>
          <div class="workforce-core">
            <span class="core-icon"><Sparkles :size="25" /></span>
            <span><small>SPACE3PL</small><strong>Intelligence</strong></span>
          </div>
          <div class="signal-card signal-orders">
            <span class="signal-icon signal-icon-blue"><ShoppingBag :size="17" /></span>
            <span><small>ORDER SIGNALS</small><strong>Orders</strong></span>
          </div>
          <div class="signal-card signal-inventory">
            <span class="signal-icon signal-icon-mint"><Boxes :size="17" /></span>
            <span><small>STOCK CONTEXT</small><strong>Inventory</strong></span>
          </div>
          <div class="signal-card signal-logistics">
            <span class="signal-icon signal-icon-violet"><Truck :size="17" /></span>
            <span><small>FULFILLMENT</small><strong>Logistics</strong></span>
          </div>
          <span class="scene-spark scene-spark-one">✦</span>
          <span class="scene-spark scene-spark-two">✧</span>
          <div class="scene-caption"><ShieldCheck :size="13" /> DESIGNED FOR HUMAN OVERSIGHT</div>
        </div>
      </div>
      <p class="story-footer">SPACE3PL &nbsp; / &nbsp; YOUR OPERATIONS WORKSPACE</p>
    </section>

    <section class="login-panel">
      <div class="login-mobile-brand brand"><span class="brand-mark">S</span><span>space<span class="brand-accent">3</span>pl</span></div>
      <div class="login-card">
        <div class="login-icon"><LockKeyhole :size="21" /></div>
        <p class="eyebrow">WELCOME BACK</p>
        <h2>Sign in to your<br />workspace<span class="accent">.</span></h2>
        <p class="muted login-intro">Your operations are waiting. Let's pick up where you left off.</p>
        <p class="login-mobile-context">Designed for AI-assisted order and inventory insights, with people in control.</p>
        <p v-if="route.query.expired" class="notice" role="status">Your session has ended. Please sign in again.</p>
        <form class="login-form" @submit.prevent="submit">
          <label for="email">Email address</label>
          <input id="email" v-model="email" type="email" autocomplete="username" placeholder="you@company.com" maxlength="254" required />
          <label for="password">Password</label>
          <div class="password-field">
            <input id="password" v-model="password" :type="visible ? 'text' : 'password'" autocomplete="current-password" placeholder="Enter your password" maxlength="128" required />
            <button type="button" class="password-toggle" :aria-label="visible ? 'Hide password' : 'Show password'" @click="visible = !visible">
              <EyeOff v-if="visible" :size="18" /><Eye v-else :size="18" />
            </button>
          </div>
          <p v-if="error" class="form-error" role="alert">{{ error }}</p>
          <button type="submit" class="button button-primary login-submit" :disabled="loading">
            {{ loading ? 'Signing in...' : 'Enter workspace' }} <ArrowRight :size="17" aria-hidden="true" />
          </button>
        </form>
        <p class="login-note"><LockKeyhole :size="14" aria-hidden="true" /> Secure access to your operations</p>
      </div>
      <p class="login-bottom">BUILT FOR WHAT'S NEXT &nbsp; ✦ &nbsp; SPACE3PL</p>
    </section>
  </main>
</template>
