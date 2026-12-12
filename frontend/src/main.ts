import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { configureAuthGuard, router } from '@/app/router'
import { configureApiAuth } from '@/services/api'
import '@/assets/styles/main.css'
import App from './App.vue'

const pinia = createPinia()
configureAuthGuard(pinia)
configureApiAuth(pinia, router)
createApp(App).use(pinia).use(router).mount('#app')
