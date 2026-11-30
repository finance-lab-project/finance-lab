const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { demoPage, signIn } = require('./fixture.cjs');

test('ledger portfolio shows dated value, cash, flows, payouts and account drill-down', async t => {
    const page = await demoPage(t);
    await signIn(page);

    // November is the synthetic quote month.
    const overviewPath = '/investments/2026-11';
    await page.goto(overviewPath);
    const accountName = 'Synthetic overview ' + randomUUID();
    const create = page.locator('#add-investment-account');
    await create.locator('[name="name"]').fill(accountName);
    await create.locator('button[type="submit"]').click();
    const account = page.locator('.investment-account').filter({ hasText: accountName });
    await account.locator('[data-investment-ledger]').click();

    const ledgerUrl = page.url();
    const form = page.locator('section[aria-labelledby="add-transaction"] form');
    async function add(type, fields) {
        await form.locator('[name="type"]').selectOption(type);
        for (const [name, value] of Object.entries(fields)) {
            await form.locator('[name="' + name + '"]').fill(value);
        }
        const saved = page.waitForResponse(response =>
            response.request().method() === 'POST' && response.url().endsWith('/ledger'));
        await form.locator('button[type="submit"]').click();
        assert.equal((await saved).status(), 302);
        await page.waitForLoadState('domcontentloaded');
    }

    await add('TRANSFER_IN', { date: '2026-11-25', amount: '10000' });
    await add('BUY', {
        date: '2026-11-26', instrument: 'XX0000000017', units: '50', unitPrice: '120', fee: '20',
    });
    await add('DIVIDEND', { date: '2026-11-27', instrument: 'XX0000000017', amount: '100' });
    await add('TRANSFER_IN', { date: '2026-12-01', amount: '500' });

    await page.goto(ledgerUrl);
    const rub = page.locator('#ledger-overview [data-currency="RUB"]');
    await rub.waitFor();
    for (const [metric, expected] of Object.entries({
        cash: '4080', inflows: '10000', outflows: '0', payouts: '100',
        value: '10080', change: '10080', profit: '80',
    })) {
        assert.equal(await rub.locator('[data-' + metric + ']').innerText(), expected, metric);
    }
    assert.match(await page.locator('#portfolio-valuation-date').innerText(), /^2026-11-(2[7-9]|30)$/);
    await page.getByRole('link', { name: 'Позиции за выбранный месяц', exact: true }).click();
    assert.equal(new URL(page.url()).hash, '#portfolio-holdings');
    const holding = page.locator('#ledger-overview li').filter({ hasText: 'XX0000000017' });
    assert.match(await holding.innerText(), /Количество: 50.*2026-11-27.*6000 RUB/s);

    const narrow = { width: 390, height: 844 };
    await page.setViewportSize(narrow);
    async function assertFits() {
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    }
    await assertFits();
    await page.goto(overviewPath);
    await page.locator('#ledger-overview #portfolio-holdings').waitFor();
    await assertFits();
    await page.getByRole('link', { name: 'Операции по счетам', exact: true }).click();
    await account.locator('[data-investment-ledger]').click();
    await page.getByRole('link', { name: 'История операций', exact: true }).click();
    // The editor contains all operation labels, so identify the dividend by its visible summary.
    const dividendSummary = page.locator('summary').filter({ hasText: 'Дивиденды' });
    await dividendSummary.click();
    assert.match(await dividendSummary.innerText(), /100 RUB/);
    assert.equal(await page.locator('[data-entry-id]').filter({ has: dividendSummary }).locator('[name="amount"]').inputValue(), '100');
    await assertFits();

    await add('TRANSFER_IN', { date: '2026-11-27', amount: '250', currency: 'USD' });
    const usd = page.locator('#ledger-overview [data-currency="USD"]');
    await usd.waitFor();
    assert.equal(await usd.locator('[data-cash]').innerText(), '250');
    assert.equal(await rub.locator('[data-cash]').innerText(), '4080');

    await add('BUY', {
        date: '2026-11-27', instrument: 'UNQUOTED', units: '1', unitPrice: '25', currency: 'RUB',
    });
    await rub.locator('[data-value]').filter({ hasText: 'Нет полной оценки' }).waitFor();
    assert.equal(await rub.locator('[data-cash]').innerText(), '4055');
    assert.equal(await rub.locator('[data-inflows]').innerText(), '10000');
});
