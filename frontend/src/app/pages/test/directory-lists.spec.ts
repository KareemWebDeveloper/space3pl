import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getWarehouses } from '../warehouses/warehouses.service'
import { getProducts } from '../products/products.service'
import { getCustomers } from '../customers/customers.service'
import WarehouseList from '../warehouses/views/WarehouseList.vue'
import ProductList from '../products/views/ProductList.vue'
import CustomerList from '../customers/views/CustomerList.vue'

vi.mock('../warehouses/warehouses.service', () => ({ getWarehouses: vi.fn() }))
vi.mock('../products/products.service', () => ({ getProducts: vi.fn() }))
vi.mock('../customers/customers.service', () => ({ getCustomers: vi.fn() }))

const record = {
  id: 'record-1',
  name: 'Example record',
  location: 'Central',
  sku: 'SKU-123',
  email: 'example@example.com',
  createdAt: '2026-01-01T00:00:00Z',
}

const cases = [
  { resource: 'warehouses', view: WarehouseList, fetch: vi.mocked(getWarehouses), field: 'Central' },
  { resource: 'products', view: ProductList, fetch: vi.mocked(getProducts), field: 'SKU-123' },
  { resource: 'customers', view: CustomerList, fetch: vi.mocked(getCustomers), field: 'example@example.com' },
]

describe.each(cases)('$resource page', ({ resource, view, fetch, field }) => {
  beforeEach(() => vi.resetAllMocks())

  it('renders records and filters only the current page', async () => {
    fetch.mockResolvedValue({ data: [record], page: 1, limit: 20, total: 1 })
    const wrapper = mount(view)
    await flushPromises()
    expect(wrapper.text()).toContain('Example record')
    expect(wrapper.text()).toContain(field)
    expect(wrapper.text()).toContain('Filtering applies to the current page only.')
    await wrapper.get('input').setValue('not present')
    expect(wrapper.text()).toContain(`No ${resource} found on this page.`)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('loads the next server page', async () => {
    fetch.mockResolvedValueOnce({ data: [record], page: 1, limit: 20, total: 21 })
      .mockResolvedValueOnce({ data: [{ ...record, id: 'record-2', name: 'Next record' }], page: 2, limit: 20, total: 21 })
    const wrapper = mount(view)
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Next')!.trigger('click')
    await flushPromises()
    expect(fetch).toHaveBeenLastCalledWith(2, 20, expect.any(AbortSignal))
    expect(wrapper.text()).toContain('Next record')
  })

  it('surfaces failures and retries', async () => {
    fetch.mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValueOnce({ data: [record], page: 1, limit: 20, total: 1 })
    const wrapper = mount(view)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Something went wrong')
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Example record')
  })
})
