const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { demoPage, signIn } = require('./fixture.cjs');

test('ledger transition preserves the snapshot and counts a reinvested payout once', async t => {
    const page = await demoPage(t);
    await signIn(page);

    const money = async selector => (await page.locator(selector).innerText()).replace(/\s/g, '');
    const fill = async (form, fields) => {
        for (const [name, value] of Object.entries(fields)) {
            await form.locator('[name="' + name + '"]').fill(value);
        }
        await form.locator('button[type="submit"]').click();
    };

    await page.goto('/months/2027-02');
    const budgetIncome = await money('#actual-income');
    const contributions = await money('#actual-contributions');

    const name = 'Synthetic transition ' + randomUUID();
    await page.goto('/investments/2027-01');
    await fill(page.locator('#add-investment-account'), { name });
    const account = page.locator('.investment-account').filter({ hasText: name });
    await fill(account, { closingValue: '50000', creditedIncome: '700' });
    await account.getByRole('status').waitFor();

    await page.goto('/investments/2027-02');
    await account.locator('[data-investment-ledger]').click();
    await fill(page.locator('#opening-form'), { openingDate: '2027-02-01', openingValue: '52000' });
    await page.waitForURL('**/ledger#opening-position');
    const form = page.locator('section[aria-labelledby="add-transaction"] form');
    for (const [type, fields] of [
        ['COUPON', { date: '2027-01-31', amount: '700' }],
        ['COUPON', { date: '2027-02-02', amount: '300' }],
        ['BUY', { date: '2027-02-02', instrument: 'TEST-A', units: '1', unitPrice: '300' }],
        ['TRANSFER_IN', { date: '2027-02-04', amount: '9000' }],
    ]) {
        const count = await page.locator('[data-entry-id]').count();
        await form.locator('[name="type"]').selectOption(type);
        await fill(form, fields);
        await page.locator('[data-entry-id]').nth(count).waitFor();
    }
    await page.reload();
    assert.equal(await page.locator('#opening-form [name="openingDate"]').inputValue(), '2027-02-01');

    await page.goto('/investments/2027-02');
    assert.match(await account.locator('[data-ledger-income]').innerText(), /300\s*₽$/);
    await page.goto('/investments/2027-01');
    assert.equal((await account.locator('[name="closingValue"]').inputValue()).replace(/\s/g, ''), '50000₽');
    assert.equal((await account.locator('[name="creditedIncome"]').inputValue()).replace(/\s/g, ''), '700₽');

    await page.goto('/months/2027-02');
    assert.equal(await money('#actual-income'), budgetIncome);
    assert.equal(await money('#actual-contributions'), contributions);
});
