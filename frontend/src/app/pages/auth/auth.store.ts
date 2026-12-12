import { defineStore } from 'pinia'
import { ref } from 'vue'

const TOKEN_KEY = 'space3pl.accessToken'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(sessionStorage.getItem(TOKEN_KEY))

  function setToken(value: string) {
    sessionStorage.setItem(TOKEN_KEY, value)
    token.value = value
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY)
    token.value = null
  }

  return { token, setToken, logout }
})
