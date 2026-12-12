<script setup lang="ts">
import { computed } from 'vue'
import type { Proposal } from '@/app/pages/dashboard/dashboard.types'

const props = defineProps<{ proposal: Proposal }>()

const transferHours = computed(() => props.proposal.transferRoutes.reduce((sum, route) => sum + route.durationHours, 0))
const totalCost = computed(() => {
  const options = [...props.proposal.transferRoutes, props.proposal.shippingSelection]
  if (options.some((option) => option.currency !== props.proposal.order.currency)) return null
  return options.reduce((sum, option) => sum + option.costCents, 0)
})

function price(cents: number, currency: string) {
  return `${currency} ${(cents / 100).toFixed(2)}`
}
</script>

<template>
  <div class="proposal-summary">
    <div class="proposal-header">
      <div><p class="eyebrow">FULFILLMENT PLAN</p><strong>Order {{ proposal.orderId }}</strong></div>
      <span class="proposal-zone">Zone {{ proposal.order.destinationZone }}</span>
    </div>
    <div class="proposal-metrics">
      <div><span>Promised delivery</span><strong>{{ new Date(proposal.order.promisedDeliveryAt).toLocaleString() }}</strong></div>
      <div><span>Recorded option costs</span><strong>{{ totalCost === null ? 'Multiple currencies' : price(totalCost, proposal.order.currency) }}</strong></div>
      <div><span>Recorded duration sum</span><strong>{{ transferHours + proposal.shippingSelection.durationHours }} hours</strong></div>
    </div>
    <h3>Proposed inventory actions</h3>
    <ul v-if="proposal.actions.length" class="proposal-action-list">
      <li v-for="(action, index) in proposal.actions" :key="`${action.type}-${action.productId}-${index}`">
        <template v-if="action.type === 'TRANSFER_STOCK'">
          Transfer {{ action.quantity }} × {{ action.productId }} from {{ action.originWarehouseId }} to {{ action.destinationWarehouseId }}
          <span class="muted small">· Route {{ action.routeId }}</span>
        </template>
        <template v-else>
          Reserve {{ action.quantity }} × {{ action.productId }} at {{ action.warehouseId }}
        </template>
      </li>
    </ul>
    <p v-else class="muted">No inventory actions are proposed.</p>
    <h3>Delivery estimate breakdown</h3>
    <ul class="proposal-action-list">
      <li v-for="route in proposal.transferRoutes" :key="route.id">
        Transfer {{ route.originWarehouseId }} → {{ route.destinationWarehouseId }} ({{ route.id }}) · {{ route.durationHours }} hours ·
        {{ price(route.costCents, route.currency) }}
      </li>
      <li v-if="!proposal.transferRoutes.length">No transfer routes required.</li>
      <li>Ship from {{ proposal.shippingSelection.warehouseId }} via {{ proposal.shippingSelection.serviceName }} ({{ proposal.shippingSelection.id }}) · {{ proposal.shippingSelection.durationHours }} hours ·
        {{ price(proposal.shippingSelection.costCents, proposal.shippingSelection.currency) }}</li>
    </ul>
    <p class="muted small">Duration is the sum of recorded route and shipping times, not an arrival date; scheduling, handling, and parallel transfers are not accounted for. Costs are recorded option costs, not a quote.</p>
    <p class="muted small">This is a proposal, not a reservation or shipment. Approval authorizes only the recorded simulated actions; estimates do not guarantee delivery.</p>
  </div>
</template>
