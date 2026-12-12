import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAgentInstructions, saveAgentInstructions } from '../../agent-instructions.service'
import AgentConfiguration from '../AgentConfiguration.vue'

vi.mock('../../agent-instructions.service', () => ({ getAgentInstructions: vi.fn(), saveAgentInstructions: vi.fn() }))

const inventory = { id: 'agent-inventory', name: 'Inventory Agent', role: 'INVENTORY' as const, instruction: 'Default inventory', defaultInstruction: 'Default inventory', version: 0 }
const logistics = { id: 'agent-logistics', name: 'Logistics Agent', role: 'LOGISTICS' as const, instruction: 'Default logistics', defaultInstruction: 'Default logistics', version: 0 }

describe('AgentConfiguration', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getAgentInstructions).mockResolvedValue({ canEdit: true, agents: [inventory, logistics] })
  })

  it('lets owners edit, save and restore the predefined guidance', async () => {
    vi.mocked(saveAgentInstructions).mockResolvedValue({ ...inventory, instruction: 'Prefer nearby stock', version: 1 })
    const wrapper = mount(AgentConfiguration)
    await flushPromises()
    const input = wrapper.get('#instruction-agent-inventory')
    expect((input.element as HTMLTextAreaElement).value).toBe('Default inventory')
    await input.setValue('Prefer nearby stock')
    await wrapper.findAll('form')[0]!.trigger('submit.prevent')
    await flushPromises()
    expect(saveAgentInstructions).toHaveBeenCalledWith(inventory, 'Prefer nearby stock')
    expect(wrapper.text()).toContain('instructions saved for new workflows')
    expect(wrapper.text()).toContain('Version 1')
    await wrapper.findAll('button').find((button) => button.text() === 'Use default')!.trigger('click')
    expect((input.element as HTMLTextAreaElement).value).toBe('Default inventory')
    wrapper.unmount()
  })

  it('shows instructions read-only to operators', async () => {
    vi.mocked(getAgentInstructions).mockResolvedValue({ canEdit: false, agents: [inventory, logistics] })
    const wrapper = mount(AgentConfiguration)
    await flushPromises()
    expect(wrapper.get('#instruction-agent-inventory').attributes('readonly')).toBeDefined()
    expect(wrapper.text()).toContain('Only owners can edit')
    expect(wrapper.findAll('button').some((button) => button.text() === 'Save instructions')).toBe(false)
    wrapper.unmount()
  })

  it('requires a reload after an uncertain save', async () => {
    vi.mocked(saveAgentInstructions).mockRejectedValue(new Error('Network failed'))
    const wrapper = mount(AgentConfiguration)
    await flushPromises()
    await wrapper.get('#instruction-agent-inventory').setValue('Changed guidance')
    await wrapper.findAll('form')[0]!.trigger('submit.prevent')
    await flushPromises()
    expect(wrapper.text()).toContain('save may have been recorded')
    expect(wrapper.get('#instruction-agent-inventory').attributes('disabled')).toBeDefined()
    await wrapper.findAll('button').find((button) => button.text() === 'Reload instructions')!.trigger('click')
    await flushPromises()
    expect((wrapper.get('#instruction-agent-inventory').element as HTMLTextAreaElement).value).toBe('Default inventory')
    wrapper.unmount()
  })
})
