<script setup lang="ts">
import { computed } from 'vue'
import StatusBadge from '@/common/components/StatusBadge.vue'
import { isInventoryResult, isLogisticsResult } from '../workflow-results'
import type { WorkflowStep } from '../workflows.types'

const props = defineProps<{ step: WorkflowStep; mode: 'AI' | 'DETERMINISTIC' }>()
const inventory = computed(() => props.step.stepKey === 'INVENTORY_ANALYSIS' && isInventoryResult(props.step.output) ? props.step.output : null)
const logistics = computed(() => props.step.stepKey === 'LOGISTICS_ANALYSIS' && isLogisticsResult(props.step.output) ? props.step.output : null)
const title = computed(() => props.step.stepKey === 'INVENTORY_ANALYSIS' ? 'Inventory Agent' : 'Logistics Agent')

function price(cents: number, currency: string) {
  return `${currency} ${(cents / 100).toFixed(2)}`
}
</script>

<template>
  <section class="card workflow-card">
    <div class="workflow-card-heading"><div><p class="eyebrow">AGENT FINDINGS</p><h2>{{ title }}</h2></div><StatusBadge :status="step.status" /></div>
    <p v-if="step.agent" class="muted small">{{ step.agent.name }}</p>
    <p v-if="step.error" class="form-error" role="alert">Analysis failed: {{ step.error.replaceAll('_', ' ') }}. Review the timeline for details.</p>
    <p v-if="step.status === 'PENDING'" class="muted">Waiting to start.</p>
    <p v-else-if="step.status === 'RUNNING'" class="muted">Analysis in progress.</p>
    <template v-if="inventory">
      <h3>Recommendation</h3>
      <p>{{ inventory.recommendation.explanation }}</p>
      <p v-if="!inventory.recommendation.allocations.length" class="muted">No inventory allocations proposed.</p>
      <ul v-else class="solution-tags"><li v-for="allocation in inventory.recommendation.allocations" :key="`${allocation.productId}-${allocation.warehouseId}`" class="solution-tag">
        <span class="solution-qty">{{ allocation.quantity }}×</span> {{ allocation.productId }}<span class="solution-sep">from</span>{{ allocation.warehouseId }}
      </li></ul>
      <h3>Stock evidence</h3>
      <p>Primary warehouse: {{ inventory.evidence.primaryWarehouseId }}.
        {{ inventory.evidence.primaryCanFulfill === null ? 'Fulfillment capability is unknown.' : inventory.evidence.primaryCanFulfill ? 'Recorded stock can fulfill the order.' : 'Recorded stock is insufficient.' }}
      </p>
      <div class="table-scroll"><table><thead><tr><th>PRODUCT</th><th>REQUIRED</th><th>PRIMARY AVAILABLE</th><th>SHORTAGE</th><th>UNALLOCATED</th><th>ALTERNATIVES</th></tr></thead><tbody>
        <tr v-for="item in inventory.evidence.items" :key="item.productId"><td>{{ item.productId }}</td><td>{{ item.requiredQuantity }}</td><td>{{ item.primaryAvailable ?? 'Unknown' }}</td><td>{{ item.missingQuantity ?? 'Unknown' }}</td><td>{{ item.unallocatedQuantity }}</td><td>{{ item.alternatives.length ? item.alternatives.map(a => `${a.warehouseId}: ${a.availableQuantity}`).join(', ') : 'None recorded' }}</td></tr>
      </tbody></table></div>
    </template>
    <template v-else-if="logistics">
      <h3>Recommendation</h3>
      <p>{{ logistics.recommendation.explanation }}</p>
      <p v-if="!logistics.recommendation.strategy" class="form-error">No fulfillment strategy was proposed.</p>
      <ul v-else class="solution-tags">
        <li class="solution-tag solution-tag-primary"><span class="solution-sep">Ship via</span>{{ logistics.recommendation.strategy.shippingOptionId }}</li>
        <li v-for="routeId in logistics.recommendation.strategy.transferRouteIds" :key="routeId" class="solution-tag"><span class="solution-sep">Transfer</span>{{ routeId }}</li>
        <li v-if="!logistics.recommendation.strategy.transferRouteIds.length" class="solution-tag solution-tag-muted">No transfers needed</li>
      </ul>
      <h3>Recorded cost and duration estimates</h3>
      <p class="muted small">Per route and shipping option; these are not a guaranteed delivery date or total.</p>
      <div v-if="!logistics.evidence.transferRoutes.length && !logistics.evidence.shippingOptions.length" class="muted">No route or shipping estimates recorded.</div>
      <div v-else class="table-scroll"><table><thead><tr><th>OPTION</th><th>DETAILS</th><th>COST</th><th>DURATION</th><th>RECOMMENDED</th></tr></thead><tbody>
        <tr v-for="route in logistics.evidence.transferRoutes" :key="`route-${route.id}`"><td>Transfer {{ route.id }}</td><td>{{ route.originWarehouseId }} → {{ route.destinationWarehouseId }}</td><td>{{ price(route.costCents, route.currency) }}</td><td>{{ route.durationHours }} hours</td><td>{{ logistics.recommendation.strategy?.transferRouteIds.includes(route.id) ? 'Yes' : 'No' }}</td></tr>
        <tr v-for="option in logistics.evidence.shippingOptions" :key="`shipping-${option.id}`"><td>Shipping {{ option.id }}</td><td>{{ option.serviceName }} · {{ option.warehouseId }} · {{ option.destinationZone }}</td><td>{{ price(option.costCents, option.currency) }}</td><td>{{ option.durationHours }} hours</td><td>{{ logistics.recommendation.strategy?.shippingOptionId === option.id ? 'Yes' : 'No' }}</td></tr>
      </tbody></table></div>
    </template>
    <p v-else-if="step.status === 'COMPLETED' && mode === 'AI'" class="form-error" role="alert">The server returned an unrecognized agent result. Findings cannot be displayed safely.</p>
    <p v-else-if="step.status === 'COMPLETED'" class="muted">This is a deterministic analysis, not an AI agent recommendation.</p>
  </section>
</template>
