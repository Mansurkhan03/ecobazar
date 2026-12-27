const { chromium, expect } = require(require.resolve('@playwright/test', { paths: [process.cwd() + '/../app'] }))
const { spawn, execFileSync } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')

async function replay(page, response) {
  expect(response.ok()).toBeTruthy()
  const request = response.request()
  expect(request.headers()['idempotency-key']).toBeTruthy()
  const first = await response.json()
  expect(first.id).toBeGreaterThan(0)
  const repeated = await page.request.fetch(request)
  expect(repeated.status()).toBe(200)
  expect(await repeated.json()).toMatchObject({ id: first.id })
  return first
}

async function run() {
  const servers = []
  let browser
  const password = randomBytes(24).toString('hex')
  const email = 'release-owner@example.test'
  execFileSync('bin/compose', ['exec', '-T', '-u', 'www-data', 'php', 'bin/console', 'shop:create-admin', email], {
    input: password + '\n', stdio: ['pipe', 'ignore', 'inherit'],
  })
  try {
    for (const [client, port] of [['app', 18521], ['admin', 18522]]) {
      servers.push(spawn('./node_modules/.bin/vite', ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
        cwd: '../' + client, stdio: 'inherit',
      }))
      let ready = false
      for (let i = 0; i < 100; i++) {
        ready = await fetch('http://127.0.0.1:' + port).then(r => r.ok, () => false)
        if (ready) break
        await delay(200)
      }
      if (!ready) throw Error(client + ' preview did not start')
    }
    browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
    const owner = await browser.newPage()
    owner.setDefaultTimeout(15000)
    owner.on('dialog', dialog => dialog.accept())
    await owner.goto('http://127.0.0.1:18522')
    await owner.getByLabel('Email address').fill(email)
    await owner.getByLabel('Password').fill(password)
    await owner.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(owner.locator('.metrics')).toBeVisible()
    async function create(section, fields) {
      await owner.getByRole('link', { name: section, exact: true }).click()
      await owner.getByRole('button', { name: 'Create new' }).click()
      for (const [label, value] of Object.entries(fields)) {
        if (typeof value === 'boolean') await owner.getByLabel(label, { exact: true }).setChecked(value)
        else await owner.getByLabel(label, { exact: true }).fill(value)
      }
    }
    async function save() {
      await owner.getByRole('button', { name: 'Save changes' }).click()
      await expect(owner.getByText('Changes saved.', { exact: true })).toBeVisible()
    }
    await create('Categories', { Name: 'Release fruit', Visible: true })
    await save()
    await create('Products', {
      'Product name': 'Release apples', Description: 'Release verification fruit',
      'Price (minor units)': '40000', 'Currency code': 'UZS', 'Stock quantity': '3',
      'Sales unit': 'kg', Published: true,
    })
    await owner.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Release fruit' })
    await owner.getByRole('button', { name: 'Add variant' }).click()
    const pack = owner.locator('.variant-fields').last()
    await pack.getByLabel('SKU').fill('RELEASE-500G')
    await pack.getByLabel('Label').fill('500 g')
    await pack.getByLabel('Pack price').fill('21500')
    await pack.getByLabel('Pack stock').fill('3')
    const upload = owner.waitForResponse(r => r.url().endsWith('/admin/media') && r.request().method() === 'POST')
    await owner.getByLabel('Add images').setInputFiles({
      name: 'apple.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNg+M8AAAICAQB7CYF4AAAAAElFTkSuQmCC', 'base64'),
    })
    expect((await upload).status()).toBe(201)
    await save()
    await create('Delivery zones', { 'Zone name': 'North', 'Zone code': 'UZ-N', Active: true })
    await save()
    await create('Delivery methods', {
      'Delivery method': 'Release courier', 'Fee (minor units)': '3500',
      'Currency code': 'UZS', Enabled: true,
    })
    const zone = 'North (UZ-N)'
    await owner.getByRole('combobox', { name: 'Delivery zone' }).selectOption({ label: zone })
    await save()
    await owner.getByRole('link', { name: /Promo codes/ }).click()
    await owner.getByText('New promo code').click()
    await owner.getByLabel('Code', { exact: true }).fill('RELEASE10')
    await owner.getByLabel('Value (%)').fill('10')
    await owner.getByLabel('Global limit').fill('1')
    await owner.getByText('Save promo code').click()
    await expect(owner.getByText('0 / 1')).toBeVisible()
    const customer = await browser.newPage()
    customer.setDefaultTimeout(15000)
    await customer.goto('http://127.0.0.1:18521/shop')
    await customer.getByLabel('Minimum price').fill('215')
    await customer.getByLabel('Maximum price').fill('215')
    await customer.getByRole('button', { name: 'Apply price' }).click()
    await expect(customer).toHaveURL(/minPrice=21500/)
    await customer.getByLabel('In stock only').check()
    await expect(customer).toHaveURL(/inStock=1/)
    await expect(customer.locator('.card .packs')).toContainText('RELEASE-500G')
    await customer.getByRole('heading', { name: 'Release apples', exact: true }).click()
    await expect(customer.getByRole('heading', { name: 'Release apples' })).toBeVisible()
    await expect(customer.getByAltText('Release apples')).toBeVisible()
    await expect.poll(() => customer.getByAltText('Release apples').evaluate(img => img.naturalWidth)).toBeGreaterThan(0)
    await expect(customer.getByRole('button', { name: '500 g', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await customer.getByLabel('Quantity').fill('2')
    const cart = customer.waitForResponse(r => r.url().includes('/cart/items/') && r.request().method() === 'PUT')
    await customer.getByRole('button', { name: 'Add to cart', exact: true }).click()
    expect((await cart).ok()).toBeTruthy()
    await customer.goto('http://127.0.0.1:18521/register')
    await customer.getByLabel('Email', { exact: true }).fill('release-customer@example.test')
    await customer.getByLabel('Password', { exact: true }).fill(password)
    await customer.getByRole('button', { name: 'Create account', exact: true }).click()
    await expect(customer).toHaveURL(/\/login/)
    await customer.getByLabel('Email', { exact: true }).fill('release-customer@example.test')
    await customer.getByLabel('Password', { exact: true }).fill(password)
    await customer.getByRole('button', { name: 'Sign in', exact: true }).click()
    await customer.waitForURL('**/account')
    await customer.goto('http://127.0.0.1:18521/checkout')
    await customer.getByLabel('Delivery address').fill('Market Street')
    await customer.getByLabel('Delivery zone').selectOption({ label: zone })
    await customer.getByLabel('Delivery method').selectOption({ label: 'Release courier' })
    await customer.getByLabel('Cash on delivery').check()
    await expect(customer.getByRole('button', { name: 'Confirm order' })).toBeEnabled()
    await customer.getByLabel('Promo code').fill('release10')
    await customer.getByText(/^Apply$/).click()
    await expect(customer.getByText('Discount (RELEASE10)')).toBeVisible()
    const placed = customer.waitForResponse(r => r.url().endsWith('/orders') && r.request().method() === 'POST')
    await customer.getByRole('button', { name: 'Confirm order' }).click()
    const receipt = await replay(customer, await placed)
    expect(receipt.address).toContain('North')
    expect(receipt.items[0]).toMatchObject({ sku: 'RELEASE-500G', variantLabel: '500 g', price: 21500 })
    expect(receipt).toMatchObject({ promoCode: 'RELEASE10', subtotalBeforeDiscount: 43000, discountAmount: 4300, total: 42200 })
    await customer.waitForURL('**/orders/*')
    await expect(customer.getByText('Discount (RELEASE10)')).toBeVisible()
    await owner.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(owner.getByText('1 / 1')).toBeVisible()
    expect(receipt.paymentStatus).toBe('pending')
    await expect(customer.getByText('placed · Payment pending')).toBeVisible()
    await owner.getByRole('link', { name: /Inventory/ }).click()
    await expect(owner.locator('tbody tr').filter({ hasText: 'RELEASE-500G' }).locator('td').nth(2)).toHaveText('1')
    await expect(owner.locator('tbody tr').filter({ hasText: 'ECO-' }).locator('td').nth(2)).toHaveText('3')
    await owner.getByRole('link', { name: 'Orders', exact: true }).click()
    await owner.locator('tbody tr').filter({ hasText: receipt.reference }).getByRole('button', { name: 'View' }).click()
    await expect(owner.getByText('Discount (RELEASE10)')).toBeVisible()
    for (const [action, status] of [['pack', 'packing'], ['ship', 'shipped'], ['deliver', 'delivered']]) {
      if (action === 'ship') {
        await owner.getByLabel('Carrier').fill('Test courier')
        await owner.getByLabel('Tracking number').fill('ECO-101')
        await owner.getByLabel('Tracking URL').fill('https://carrier.example/ECO-101')
      }
      await owner.getByRole('button', { name: action, exact: true }).click()
      await expect(owner.locator('.card > .pill')).toHaveText(status)
    }
    await expect(owner.locator('dd').filter({ hasText: /^paid$/ })).toBeVisible()
    const analytics = owner.waitForResponse(r => r.request().method() === 'GET' && r.url().includes('/admin/analytics'))
    await owner.getByRole('link', { name: 'Overview', exact: true }).click()
    const metrics = await (await analytics).json()
    expect(metrics).toMatchObject({ grossRevenue: 42200, refundedAmount: 0, netRevenue: 42200 })
    expect(metrics.orders).toBe(1)
    expect(metrics.units).toBe(2)
    expect(metrics.currency).toBe('UZS')
    await expect(owner.locator('.metrics [data-metric="orders"] strong')).toHaveText('1')
    await expect(owner.locator('.metrics [data-metric="units"] strong')).toHaveText('2')
    await customer.reload()
    await expect(customer.getByText('delivered · Payment paid')).toBeVisible()
    await expect(customer.getByRole('link', { name: /Track shipment/ })).toHaveAttribute('href', 'https://carrier.example/ECO-101')
    await customer.getByRole('button', { name: /Return request/ }).click()
    await customer.getByRole('checkbox', { name: /Release apples/ }).check()
    await customer.getByLabel('Reason', { exact: true }).fill('One extra item')
    await customer.getByRole('button', { name: 'Submit return' }).click()
    await expect(customer.getByText(/Return #.*requested/)).toBeVisible()
    await owner.getByRole('link', { name: 'Returns', exact: true }).click()
    await owner.getByRole('button', { name: 'View', exact: true }).click()
    await owner.getByRole('button', { name: 'Approve', exact: true }).click()
    await owner.getByLabel(/Condition/).selectOption('resellable')
    await owner.getByRole('button', { name: 'Mark received' }).click()
    await expect(owner.getByText('Resellable · restocked')).toBeVisible()
    await owner.getByLabel('Linked return').selectOption({ index: 1 })
    await owner.getByLabel('Amount (tiyin)').fill('19350')
    await owner.getByLabel('Refund reason').fill('Returned item')
    await owner.getByLabel('Refund status').selectOption('completed')
    const refunded = owner.waitForResponse(r => r.url().endsWith('/refunds') && r.request().method() === 'POST')
    await owner.getByRole('button', { name: 'Record refund' }).click()
    const refund = await replay(owner, await refunded)
    expect(refund.amount).toBe(19350)
    await expect(owner.getByText(/Refund #.*completed/)).toBeVisible()
    await owner.getByRole('button', { name: 'Complete return' }).click()
    await expect(owner.getByText(/Return #.*completed/)).toBeVisible()
    await customer.getByRole('button', { name: 'Refresh status' }).click()
    await expect(customer.getByText(/Refund · completed/)).toBeVisible()
    await expect(customer.getByText(/Return #.*completed/)).toBeVisible()
    await owner.getByRole('link', { name: /Inventory/ }).click()
    await expect(owner.locator('tbody tr').filter({ hasText: 'RELEASE-500G' }).locator('td').nth(2)).toHaveText('2')
    await expect(owner.locator('tbody tr').filter({ hasText: 'ECO-' }).locator('td').nth(2)).toHaveText('3')
    const updated = owner.waitForResponse(r => r.request().method() === 'GET' && r.url().includes('/admin/analytics'))
    await owner.getByRole('link', { name: 'Overview', exact: true }).click()
    expect(await (await updated).json()).toMatchObject({ grossRevenue: 42200, refundedAmount: 19350, netRevenue: 22850 })
    await expect(owner.locator('.metrics [data-metric="netRevenue"] strong')).toContainText('228.50')
    await customer.goto('http://127.0.0.1:18521/account/orders')
    await customer.getByRole('button', { name: 'Order again' }).click()
    await expect(customer.getByRole('dialog')).toContainText('500 g')
    await customer.getByRole('button', { name: 'Add available items' }).click()
    await customer.waitForURL('**/cart')
    await customer.reload()
    await expect(customer.getByLabel('Quantity', { exact: true })).toHaveValue('2')
    await expect(customer.locator('article.basket-row')).toContainText('500 g')
    console.log('Verified live price and stock filters, selected pack and saved reorder cart.')
    console.log('Verified guest cart, zone, checkout and refund replays. Gross 42200, refunded 19350, net 22850 tiyin.')
    console.log('Verified live tracking, return approval, inspection, restocking, refund history and net revenue.')
    console.log('Verified live promo redemption, Admin creation and image upload, storefront checkout, stock, delivery, COD collection and analytics.')
  } finally {
    if (browser) await browser.close()
    await Promise.all(servers.map(server => new Promise(resolve => {
      if (server.exitCode !== null) return resolve()
      server.once('exit', resolve)
      server.kill('SIGTERM')
    })))
  }
}
const timeout = setTimeout(() => { console.error('Browser lifecycle timed out'); process.exit(1) }, 180000)
run().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => clearTimeout(timeout))
