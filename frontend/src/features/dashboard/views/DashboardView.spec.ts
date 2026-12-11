import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DashboardView from './DashboardView.vue'

describe('DashboardView', () => {
  it('shows an honest empty state before operational data is connected', () => {
    const wrapper = mount(DashboardView)

    expect(wrapper.get('h1').text()).toBe('Your operations, in one place.')
    expect(wrapper.text()).toContain('No operational data yet')
    expect(wrapper.text()).toContain('Once the API is configured')
  })
})
