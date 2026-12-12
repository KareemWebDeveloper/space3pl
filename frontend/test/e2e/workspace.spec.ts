import { expect, test } from '@playwright/test'

test('workforce instructions can be saved on desktop and viewed on mobile', async ({ page }) => {
  const agents = [
    { id: 'agent-inventory', name: 'Inventory Agent', role: 'INVENTORY', instruction: 'Check stock', defaultInstruction: 'Check stock', version: 0 },
    { id: 'agent-logistics', name: 'Logistics Agent', role: 'LOGISTICS', instruction: 'Check routes', defaultInstruction: 'Check routes', version: 0 },
  ]
  await page.addInitScript(() => sessionStorage.setItem('space3pl.accessToken', 'test-token'))
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/v1/agents') return route.fulfill({ json: { canEdit: true, agents } })
    if (url.pathname === '/api/v1/agents/agent-inventory/instructions') {
      const body = route.request().postDataJSON() as { instruction: string; version: number }
      return route.fulfill({ json: { ...agents[0], instruction: body.instruction, version: body.version + 1 } })
    }
    if (url.pathname === '/api/v1/dashboard') return route.fulfill({ json: { activeWorkflows: [], pendingApprovals: [], recentOrders: [], atRiskOrders: [] } })
    if (url.pathname === '/api/v1/workflows') return route.fulfill({ json: { data: [], page: 1, limit: 20, total: 0 } })
    return route.fulfill({ status: 404 })
  })
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/ai-workforce')
  const cards = page.locator('.agent-card')
  await expect(cards).toHaveCount(2)
  const positions = () => cards.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().top))
  const desktop = await positions()
  expect(desktop[0]).toBe(desktop[1])
  await cards.first().getByLabel('Agent instructions').fill('Prefer nearby stock')
  await cards.first().getByRole('button', { name: 'Save instructions' }).click()
  await expect(page.getByText('Inventory Agent instructions saved for new workflows.')).toBeVisible()
  await expect(cards.first().getByText('Version 1')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  const mobile = await positions()
  expect(mobile[1]).toBeGreaterThan(mobile[0]!)
  await expect(cards.first().locator('svg')).toBeVisible()
})

test('dashboard risk cards and approval review adapt to screen size', async ({ page }) => {
  const date = '2026-01-02T00:00:00Z'
  const order = (id: string) => ({
    id, status: 'PENDING', placedAt: date, promisedDeliveryAt: date, createdAt: date,
    customer: { id: 'c1', name: 'Customer' }, primaryWarehouse: { id: 'w1', name: 'Central warehouse' }, itemCount: 2,
    risks: [{ type: 'STOCK_SHORTAGE', description: 'Insufficient stock.', productId: 'p1', productName: 'Product', requestedQuantity: 2, availableQuantity: 1 }],
  })
  const approval = {
    id: 'a1', workflowId: 'wf1', orderId: 'o1', status: 'PENDING', title: 'Review fulfillment', description: 'Review proposed stock actions.', createdAt: date,
    proposalHash: 'a'.repeat(64), decisionNote: null, decidedBy: null, decidedAt: null,
    proposedActions: {
      version: 1, workflowId: 'wf1', orderId: 'o1',
      order: { primaryWarehouseId: 'w1', destinationZone: 'A', currency: 'USD', promisedDeliveryAt: date },
      actions: [{ type: 'RESERVE_STOCK', productId: 'p1', quantity: 2, warehouseId: 'w1' }], transferRoutes: [],
      shippingSelection: { id: 's1', warehouseId: 'w1', destinationZone: 'A', serviceName: 'Express', durationHours: 8, costCents: 500, currency: 'USD' },
    },
  }
  await page.addInitScript(() => sessionStorage.setItem('space3pl.accessToken', 'test-token'))
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/v1/dashboard') return route.fulfill({ json: {
      pendingApprovals: [approval], activeWorkflows: [], recentOrders: [], atRiskOrders: [order('o1'), order('o2'), order('o3')],
    } })
    if (path === '/api/v1/approvals') return route.fulfill({ json: { data: [], page: 1, limit: 100, total: 0 } })
    if (path === '/api/v1/approvals/a1') return route.fulfill({ json: approval })
    return route.fulfill({ status: 404 })
  })
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/')
  const cards = page.locator('.risk-order')
  await expect(cards).toHaveCount(3)
  const cardPositions = () => cards.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().top))
  let positions = await cardPositions()
  expect(new Set(positions).size).toBe(1)
  await page.setViewportSize({ width: 1100, height: 900 })
  positions = await cardPositions()
  expect(positions[0]).toBe(positions[1])
  expect(positions[2]).toBeGreaterThan(positions[1]!)
  await page.setViewportSize({ width: 390, height: 844 })
  positions = await cardPositions()
  expect(positions[1]).toBeGreaterThan(positions[0]!)
  await page.getByRole('checkbox', { name: 'Select order o1' }).check()
  await expect(page.getByText('1 of 3 selected')).toBeVisible()
  const toggle = page.getByRole('button', { name: 'Review proposal' })
  await toggle.click()
  await expect(page.getByText('Reserve 2 × p1 at w1')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Close proposal' })).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('button', { name: 'Close proposal' }).click()
  await expect(page.locator('#approval-review-a1')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Review proposal' })).toHaveAttribute('aria-expanded', 'false')
})

test('login introduction respects reduced motion and remains usable on mobile', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/login')
  const scene = page.locator('.workforce-scene')
  await expect(scene).toHaveAttribute('aria-hidden', 'true')
  await expect(scene.locator('.workforce-core')).toHaveCSS('animation-name', 'none')
  await expect(page.getByRole('heading', { name: /sign in to your/i })).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByText('Designed for AI-assisted order and inventory insights, with people in control.')).toBeVisible()
  await expect(page.getByLabel('Email address')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Enter workspace' })).toBeVisible()
})

test('signs in and explores orders and inventory', async ({ page }) => {
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const send = (json: unknown) => route.fulfill({ json })
    const paged = (data: unknown[]) => ({ data, page: 1, limit: Number(url.searchParams.get('limit') || 20), total: data.length })
    if (url.pathname === '/api/v1/auth/login') return send({ accessToken: 'test-token' })
    if (route.request().headers().authorization !== 'Bearer test-token') return route.fulfill({ status: 401 })
    if (url.pathname === '/api/v1/orders/order-1042') return send({
      id: 'order-1042', status: 'PENDING', destinationZone: 'ZONE-A', customerId: 'customer-ada',
      primaryWarehouseId: 'warehouse-central', currency: 'USD', placedAt: '2026-01-01T00:00:00Z',
      promisedDeliveryAt: '2026-01-02T00:00:00Z', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
      customer: { id: 'customer-ada', name: 'Ada Example' }, primaryWarehouse: { id: 'warehouse-central', name: 'Central Warehouse' },
      items: [{ id: 'item-1', orderId: 'order-1042', productId: 'product-1', quantity: 2, unitPriceCents: 7500,
        product: { id: 'product-1', name: 'Wireless Headphones', sku: 'HEADPHONES-001' },
        inventory: { quantityOnHand: 1, reservedQuantity: 0, availableQuantity: 1 } }], workflows: [],
    })
    if (url.pathname === '/api/v1/orders') return send(paged([{
      id: 'order-1042', customerId: 'customer-ada', primaryWarehouseId: 'warehouse-central',
      status: 'PENDING', placedAt: '2026-01-01T00:00:00Z', items: [],
    }]))
    if (url.pathname === '/api/v1/customers') return send(paged([{ id: 'customer-ada', name: 'Ada Example', email: 'ada@example.com', createdAt: '2026-01-01T00:00:00Z' }]))
    if (url.pathname === '/api/v1/warehouses') return send(paged([{ id: 'warehouse-central', name: 'Central Warehouse', location: 'Central', createdAt: '2026-01-01T00:00:00Z' }]))
    if (url.pathname === '/api/v1/products') return send(paged([{ id: 'product-1', name: 'Wireless Headphones', sku: 'HEADPHONES-001', createdAt: '2026-01-01T00:00:00Z' }]))
    if (url.pathname === '/api/v1/inventory') return send(paged([{
      id: 'inventory-1', productId: 'product-1', warehouseId: 'warehouse-central',
      quantityOnHand: 5, reservedQuantity: 1, availableQuantity: 4, updatedAt: '2026-01-01T00:00:00Z',
    }]))
    return route.fulfill({ status: 404 })
  })

  await page.goto('/orders')
  await expect(page.getByRole('heading', { name: /sign in to your/i })).toBeVisible()
  await page.getByLabel('Email address').fill('owner@example.com')
  await page.getByLabel('Password', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: 'Enter workspace' }).click()
  await expect(page.getByRole('heading', { name: 'Orders.' })).toBeVisible()
  await expect(page.getByText('Ada Example')).toBeVisible()
  await page.getByRole('link', { name: 'order-1042', exact: true }).click()
  await expect(page.getByText('Wireless Headphones')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Run AI workflow' })).toBeEnabled()
  await page.reload()
  await expect(page.getByText('Wireless Headphones')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Run AI workflow' })).toBeEnabled()
  await page.getByRole('link', { name: 'Inventory', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Inventory.' })).toBeVisible()
  await expect(page.getByText('Wireless Headphones')).toBeVisible()
  await expect(page.getByText('Central Warehouse')).toBeVisible()
  await page.getByRole('link', { name: 'Warehouses', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Warehouses.' })).toBeVisible()
  await expect(page.getByText('Central Warehouse')).toBeVisible()
  await page.getByRole('link', { name: 'Products', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Products.' })).toBeVisible()
  await expect(page.getByText('HEADPHONES-001')).toBeVisible()
  await page.getByRole('link', { name: 'Customers', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Customers.' })).toBeVisible()
  await expect(page.getByText('ada@example.com')).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: /sign in to your/i })).toBeVisible()
  await page.reload()
  await page.goto('/orders')
  await expect(page.getByRole('heading', { name: /sign in to your/i })).toBeVisible()
})
