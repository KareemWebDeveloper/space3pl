import { expect, test } from '@playwright/test'

test('owner grants consent, starts AI analysis, and reviews the findings', async ({ page }) => {
  let consent = false
  let reads = 0
  let created = 0
  const date = '2026-01-01T00:00:00Z'
  const inventory = {
    recommendation: { version: 1, explanation: 'Use backup warehouse stock', allocations: [{ productId: 'p1', warehouseId: 'w2', quantity: 2 }] },
    evidence: { primaryWarehouseId: 'w1', primaryCanFulfill: false, items: [{ productId: 'p1', requiredQuantity: 2, primaryAvailable: 1, missingQuantity: 1, unallocatedQuantity: 0, alternatives: [{ warehouseId: 'w2', availableQuantity: 3 }] }] },
  }
  const logistics = {
    recommendation: { version: 1, explanation: 'Use express delivery', strategy: { transferRouteIds: ['r1'], shippingOptionId: 'sh1' } },
    evidence: { currency: 'USD', transferRoutes: [{ id: 'r1', originWarehouseId: 'w2', destinationWarehouseId: 'w1', durationHours: 3, costCents: 500, currency: 'USD' }],
      shippingOptions: [{ id: 'sh1', warehouseId: 'w1', destinationZone: 'A', serviceName: 'Express', durationHours: 12, costCents: 1200, currency: 'USD' }],
      selectedTransferRoutes: [], selectedShippingOption: null },
  }
  const workflow = (done: boolean) => ({
    id: 'wf1', name: 'Order fulfillment', status: done ? 'COMPLETED' : 'RUNNING', executionMode: 'AI',
    orderId: 'o1', currentStep: done ? null : 'LOGISTICS_ANALYSIS', createdAt: date, events: [],
    steps: [
      { id: 's1', stepKey: 'INVENTORY_ANALYSIS', status: 'COMPLETED', output: inventory, error: null, startedAt: date, completedAt: date, agent: null },
      { id: 's2', stepKey: 'LOGISTICS_ANALYSIS', status: done ? 'COMPLETED' : 'RUNNING', output: done ? logistics : null, error: null, startedAt: date, completedAt: done ? date : null, agent: null },
      { id: 's3', stepKey: 'FULFILLMENT_PREPARATION', status: done ? 'COMPLETED' : 'PENDING', output: null, error: null, startedAt: null, completedAt: null, agent: null },
    ],
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const send = (json: unknown) => route.fulfill({ json })
    if (url.pathname === '/api/v1/auth/login') return send({ accessToken: 'test-token' })
    if (request.headers().authorization !== 'Bearer test-token') return route.fulfill({ status: 401 })
    if (url.pathname === '/api/v1/orders/o1') return send({
      id: 'o1', customerId: 'c1', primaryWarehouseId: 'w1', status: 'PENDING', destinationZone: 'A',
      currency: 'USD', placedAt: date, promisedDeliveryAt: date, createdAt: date, updatedAt: date,
      customer: { id: 'c1', name: 'Customer' }, primaryWarehouse: { id: 'w1', name: 'Primary' }, items: [],
      workflows: created ? [{ id: 'wf1', name: 'Order fulfillment', type: 'ORDER_FULFILLMENT', status: 'COMPLETED', currentStep: null, startedAt: date, completedAt: date, createdAt: date }] : [],
    })
    if (url.pathname === '/api/v1/ai/consent' && request.method() === 'GET') return send({
      active: consent, provider: 'openai', policyVersion: 1, dataShared: 'stock and routes', exclusions: 'names',
      retentionNotice: 'Review provider terms', grant: consent ? { id: 'g1', grantedById: 'owner', grantedAt: date } : null,
    })
    if (url.pathname === '/api/v1/ai/consent' && request.method() === 'POST') {
      expect(request.postDataJSON()).toEqual({ confirmed: true, policyVersion: 1 })
      consent = true
      return send({ id: 'g1' })
    }
    if (url.pathname === '/api/v1/ai/consent/revoke') {
      consent = false
      return send({ active: false, provider: 'openai' })
    }
    if (url.pathname === '/api/v1/orders/o1/workflows') {
      expect(request.postDataJSON()).toEqual({ executionMode: 'AI' })
      created++
      return send(workflow(false))
    }
    if (url.pathname === '/api/v1/workflows/wf1') return send(workflow(++reads > 1))
    if (url.pathname === '/api/v1/workflows/wf1/events') return send({
      data: [{ id: 'e1', eventType: 'STEP_COMPLETED', message: 'INVENTORY_ANALYSIS completed', metadata: { stepKey: 'INVENTORY_ANALYSIS' }, createdAt: date, agent: null }],
      page: 1, limit: 20, total: 1,
    })
    return route.fulfill({ status: 404 })
  })
  await page.goto('/orders/o1')
  await page.getByLabel('Email address').fill('owner@example.com')
  await page.getByLabel('Password', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: 'Enter workspace' }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Run AI workflow' }).click()
  const consentDialog = page.getByRole('dialog', { name: 'AI workflow configuration' })
  await expect(consentDialog).toBeVisible()
  const centerOffset = () => consentDialog.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return Math.max(Math.abs(rect.left + rect.width / 2 - window.innerWidth / 2), Math.abs(rect.top + rect.height / 2 - window.innerHeight / 2))
  })
  await expect.poll(centerOffset).toBeLessThan(1.5)
  await page.setViewportSize({ width: 1280, height: 900 })
  await expect.poll(centerOffset).toBeLessThan(1.5)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(centerOffset).toBeLessThan(1.5)
  await expect(consentDialog.getByRole('heading', { name: 'AI workflow configuration' })).toBeFocused()
  await expect(consentDialog.getByText('Important: review before continuing')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(consentDialog).toBeHidden()
  await expect(page.getByRole('button', { name: 'Run AI workflow' })).toBeFocused()
  await page.getByRole('button', { name: 'Run AI workflow' }).click()
  await expect(page.getByRole('button', { name: 'Start AI analysis' })).toBeDisabled()
  await page.getByLabel('I have reviewed the provider data-sharing and retention information above.').check()
  await page.getByRole('button', { name: 'Grant consent' }).click()
  await expect(page.getByText('Status: Active')).toBeVisible()
  await expect(consentDialog.getByRole('button', { name: 'Revoke consent' })).toHaveCount(0)
  await expect(consentDialog.getByRole('link', { name: 'Manage AI configuration' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Run AI workflow' }).click()
  await expect(page.getByText('Use backup warehouse stock').first()).toBeVisible()
  await expect(consentDialog).toHaveCount(0)
  await expect(page.getByText('Analysis in progress.')).toBeVisible()
  await expect(page.getByText('Use express delivery').first()).toBeVisible({ timeout: 10000 })
  await expect(page.getByText('USD 12.00')).toBeVisible()
  await expect(page.getByText('INVENTORY_ANALYSIS completed')).toBeVisible()
  expect(created).toBe(1)
  await page.getByRole('link', { name: 'Back to order' }).click()
  await page.getByRole('button', { name: 'Run AI workflow' }).click()
  const rerunDialog = page.getByRole('dialog', { name: 'Run a new workflow?' })
  await expect(rerunDialog).toBeVisible()
  await rerunDialog.getByRole('button', { name: 'Cancel' }).click()
  expect(created).toBe(1)
  await page.getByRole('button', { name: 'Run AI workflow' }).click()
  await rerunDialog.getByRole('button', { name: 'Run new workflow' }).click()
  await expect(page.getByText('Use express delivery').first()).toBeVisible()
  expect(created).toBe(2)
  await page.getByRole('link', { name: 'AI configuration' }).click()
  await expect(page.getByRole('heading', { name: 'AI configuration.' })).toBeVisible()
  await page.setViewportSize({ width: 2000, height: 900 })
  const widths = await page.locator('.consent-page').evaluate((element) => {
    const page = element.parentElement!
    const intro = page.querySelector('.configuration-intro')!
    return {
      card: element.getBoundingClientRect().width,
      intro: intro.getBoundingClientRect().width,
      available: page.getBoundingClientRect().width,
    }
  })
  expect(widths.available).toBeGreaterThan(1550)
  expect(Math.abs(widths.card - widths.available)).toBeLessThan(1)
  expect(Math.abs(widths.intro - widths.available)).toBeLessThan(1)
  await page.getByLabel('I understand revocation can interrupt running AI workflows.').check()
  await page.getByRole('button', { name: 'Revoke consent' }).click()
  await expect(page.getByText('Status: Not active')).toBeVisible()
})
