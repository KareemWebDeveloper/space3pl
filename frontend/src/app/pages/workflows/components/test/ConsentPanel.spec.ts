import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getConsent, grantConsent, revokeConsent } from '../../workflows.service'
import ConsentPanel from '../ConsentPanel.vue'

vi.mock('../../workflows.service', () => ({
  getConsent: vi.fn(), grantConsent: vi.fn(), revokeConsent: vi.fn(), workflowError: () => 'Request failed',
}))

const inactive = {
  active: false, provider: 'openai', policyVersion: 3, dataShared: 'stock',
  exclusions: 'names', retentionNotice: 'Review terms', grant: null,
}
const active = {
  ...inactive, active: true, grant: { id: 'g1', grantedById: 'owner', grantedAt: '2026-01-01T00:00:00Z' },
}

describe('ConsentPanel', () => {
  beforeEach(() => vi.resetAllMocks())

  it('requires explicit acknowledgment and submits the policy returned by the server', async () => {
    vi.mocked(getConsent).mockResolvedValueOnce(inactive).mockResolvedValueOnce(active)
    const wrapper = mount(ConsentPanel)
    await flushPromises()
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    await wrapper.get('input').setValue(true)
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(grantConsent).toHaveBeenCalledWith(3)
    expect(wrapper.text()).toContain('Status: Active')
    expect(wrapper.emitted('status')?.at(-1)).toEqual([true])
    wrapper.unmount()
  })

  it('supports revoking an invalid existing grant, with confirmation', async () => {
    vi.mocked(getConsent).mockResolvedValueOnce({ ...active, active: false }).mockResolvedValueOnce(inactive)
    const wrapper = mount(ConsentPanel)
    await flushPromises()
    expect(wrapper.text()).toContain('no longer valid')
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    await wrapper.get('input').setValue(true)
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(revokeConsent).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('Status: Not active')
    wrapper.unmount()
  })

  it.each([active, { ...active, active: false }])('moves revocation to settings from workflow launch', async (status) => {
    vi.mocked(getConsent).mockResolvedValue(status)
    const wrapper = mount(ConsentPanel, { props: { manageInSettings: true }, global: { stubs: { RouterLink: RouterLinkStub } } })
    await flushPromises()
    expect(wrapper.text()).toContain('Manage AI configuration')
    expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'ai-consent' })
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    expect(wrapper.findAll('button').some((button) => button.text() === 'Revoke consent')).toBe(false)
    if (!status.active) expect(wrapper.text()).toContain('no longer valid')
    wrapper.unmount()
  })

  it('surfaces consent access errors and does not allow grant', async () => {
    vi.mocked(getConsent).mockRejectedValue(new Error('forbidden'))
    const wrapper = mount(ConsentPanel)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Request failed')
    expect(grantConsent).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
