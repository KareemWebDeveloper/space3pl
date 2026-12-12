import { onUnmounted, ref, shallowRef, watch } from 'vue'
import { errorMessage } from './api'
import { lookupNames, type Page } from './business'

type Lookup = { path: 'customers' | 'warehouses' | 'products'; ids: string[] }

export function usePagedResource<T>(
  fetchPage: (page: number, limit: number, signal: AbortSignal) => Promise<Page<T>>,
  lookups: (data: T[]) => Lookup[],
) {
  const page = ref(1)
  const limit = 20
  const result = shallowRef<Page<T> | null>(null)
  const names = shallowRef<Record<string, Map<string, string>>>({})
  const loading = ref(false)
  const error = ref('')
  const lookupWarning = ref('')
  let controller: AbortController | undefined

  async function load() {
    controller?.abort()
    const request = new AbortController()
    controller = request
    loading.value = true
    error.value = ''
    lookupWarning.value = ''
    result.value = null
    names.value = {}
    try {
      const data = await fetchPage(page.value, limit, request.signal)
      if (request.signal.aborted) return
      result.value = data
      loading.value = false
      const requests = lookups(data.data)
      const responses = await Promise.allSettled(requests.map((entry) => lookupNames(entry.path, entry.ids, request.signal)))
      if (request.signal.aborted) return
      const resolved: Record<string, Map<string, string>> = {}
      let incomplete = false
      responses.forEach((response, index) => {
        const requestEntry = requests[index]
        if (!requestEntry) return
        if (response.status === 'fulfilled') {
          resolved[requestEntry.path] = response.value
          if (new Set(requestEntry.ids).size > response.value.size) incomplete = true
        } else {
          incomplete = true
        }
      })
      names.value = resolved
      if (incomplete) lookupWarning.value = 'Some names could not be loaded. Their IDs are shown instead.'
    } catch (caught) {
      if (!request.signal.aborted) error.value = errorMessage(caught)
    } finally {
      if (!request.signal.aborted) loading.value = false
    }
  }

  watch(page, () => { void load() }, { immediate: true })
  onUnmounted(() => controller?.abort())
  return { page, limit, result, names, loading, error, lookupWarning, load }
}
