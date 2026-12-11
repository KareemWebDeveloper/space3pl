import { expect, test } from '@playwright/test'

test('opens the Space3PL workspace', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Your operations, in one place.' })).toBeVisible()
  await expect(page.getByText('No operational data yet')).toBeVisible()
})
