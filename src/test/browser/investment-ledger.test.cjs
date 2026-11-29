const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { demoPage, signIn } = require('./fixture.cjs');

async function addEntry(form, type, fields) {
    await form.locator('[name="type"]').selectOption(type);
    for (const [name, value] of Object.entries(fields)) {
        await form.locator('[name="' + name + '"]').fill(value);
    }
    await form.locator('button[type="submit"]').click();
}

test('dated manual entries can be reopened and edited from the investment account', async t => {
    const page = await demoPage(t);
    await signIn(page);

    const accountName = 'Synthetic ledger ' + randomUUID();
    await page.goto('/investments/2026-11');
    const createAccount = page.locator('#add-investment-account');
    await createAccount.locator('[name="name"]').fill(accountName);
    await createAccount.locator('button[type="submit"]').click();
    await page.locator('.investment-account').filter({ hasText: accountName })
        .locator('[data-investment-ledger]').click();
    const ledgerUrl = page.url();
    const form = page.locator('section[aria-labelledby="add-transaction"] form');
    const entries = page.locator('[data-entry-id]');
    assert.equal(await entries.count(), 0);

    await addEntry(form, 'TRANSFER_IN', { date: '2026-11-28', amount: '10000', currency: 'RUB' });
    const transfer = entries.filter({ has: page.locator('summary').filter({ hasText: 'Пополнение' }) });
    await transfer.waitFor();
    const transferId = await transfer.getAttribute('data-entry-id');

    await addEntry(form, 'BUY', {
        date: '2026-11-29', instrument: 'TEST-A', units: '2', unitPrice: '3000', currency: 'RUB', fee: '20',
    });
    await page.locator('summary').filter({ hasText: 'TEST-A' }).waitFor();
    await page.goto(ledgerUrl);
    const purchase = entries.filter({ hasText: 'TEST-A' });
    const purchaseId = await purchase.getAttribute('data-entry-id');
    assert.equal(await purchase.locator('[data-cash-change]').innerText(), '-6020 RUB');
    await purchase.locator('summary').click();
    for (const [name, value] of Object.entries({
        date: '2026-11-29', instrument: 'TEST-A', units: '2', unitPrice: '3000', currency: 'RUB', fee: '20',
    })) {
        assert.equal(await purchase.locator('[name="' + name + '"]').inputValue(), value);
    }
    await purchase.locator('[name="units"]').fill('1');
    await purchase.locator('button[type="submit"]').click();
    await purchase.locator('[data-cash-change]').filter({ hasText: /^-3020 RUB$/ }).waitFor();
    assert.deepEqual(await entries.evaluateAll(rows => rows.map(row => row.dataset.entryId)), [purchaseId, transferId]);
    assert.equal(await transfer.locator('[data-cash-change]').innerText(), '10000 RUB');

    await page.locator('nav.product-nav a').first().click();
    await page.locator('.actions a.primary').click();
    const contributions = page.locator('#month-form [name="contributions"]');
    assert.ok(await contributions.isEditable());
    await contributions.fill('1500');
    await page.locator('button[form="month-form"]').click();
    await page.locator('#save-success').waitFor();
    assert.equal((await page.locator('#actual-contributions').innerText()).replace(/\s/g, ''), '1500₽');
});
