const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { demoPage, signIn } = require('./fixture.cjs');

test('synthetic valuation refresh retains the last dated quote on failure and retries on the selected interval', async t => {
    const page = await demoPage(t);
    await signIn(page);
    await page.goto('/investments/2026-11');

    const accountName = 'Synthetic valuation ' + randomUUID();
    const accountForm = page.locator('#add-investment-account');
    await accountForm.locator('[name="name"]').fill(accountName);
    await accountForm.locator('button[type="submit"]').click();
    await page.locator('.investment-account').filter({ hasText: accountName })
        .locator('[data-investment-ledger]').click();

    const form = page.locator('section[aria-labelledby="add-transaction"] form');
    await form.locator('[name="type"]').selectOption('BUY');
    for (const [name, value] of Object.entries({
        date: '2026-11-26', instrument: 'XX0000000025', units: '2', unitPrice: '100', currency: 'RUB',
    })) {
        await form.locator('[name="' + name + '"]').fill(value);
    }
    await form.locator('button[type="submit"]').click();

    const panel = page.locator('#market-valuations');
    const row = panel.locator('[data-positions] li');
    const status = panel.getByRole('status');
    const refresh = panel.getByRole('button', { name: 'Обновить котировки' });
    const interval = panel.locator('[data-interval]');
    await row.waitFor();
    const lastQuote = await row.innerText();
    for (const detail of [
        'XX0000000025', 'Синтетические данные (формат MOEX)', 'DEMO-B', '95 % от номинала',
        'Дата торгов: 2026-11-27', 'Номинал: 1000 RUB', 'НКД за единицу: 10 RUB',
        'Оценка без НКД: 1900 RUB', 'Оценка: 1920 RUB',
    ]) {
        assert.ok(lastQuote.includes(detail), detail);
    }
    const age = Number(lastQuote.match(/Возраст \(дней\): (\d+)/)[1]);
    assert.equal(lastQuote.includes('Котировка устарела'), age > 7);

    const endpoint = '**/ledger/valuations';
    let attempts = 0;
    await page.route(endpoint, route => {
        attempts++;
        return attempts === 1 ? route.fulfill({ status: 503 }) : route.continue();
    });
    await refresh.click();
    await status.filter({ hasText: 'Показаны последние полученные данные' }).waitFor();
    assert.equal(await row.innerText(), lastQuote);
    await refresh.click();
    await status.filter({ hasText: 'Котировки проверены' }).waitFor();
    assert.equal(attempts, 2);

    await page.clock.install();
    await interval.selectOption('1');
    const updated = page.waitForResponse(response => response.url().endsWith('/ledger/valuations'));
    await page.clock.fastForward(60_000);
    assert.equal((await updated).status(), 200);
    await status.filter({ hasText: 'Котировки проверены' }).waitFor();
    assert.equal(attempts, 3);
    await interval.selectOption('0');
    await page.clock.fastForward(120_000);
    assert.equal(attempts, 3);
});

test('manual and scheduled refresh render advancing dated quotes from the valuation endpoint', async t => {
    const page = await demoPage(t);
    await signIn(page);
    await page.goto('/investments/2026-11');
    const accountName = 'Advancing valuation ' + randomUUID();
    const accountForm = page.locator('#add-investment-account');
    await accountForm.locator('[name="name"]').fill(accountName);
    await accountForm.locator('button[type="submit"]').click();

    const quotes = [
        { price: '120', tradeDate: '2026-11-03', ageDays: 3, value: '240' },
        { price: '125', tradeDate: '2026-11-05', ageDays: 1, value: '250' },
        { price: '130', tradeDate: '2026-11-06', ageDays: 0, value: '260' },
        { price: '130', tradeDate: '2026-11-06', ageDays: 22, value: '260', stale: true },
    ];
    let revision = 0;
    let requests = 0;
    await page.route('**/ledger/valuations', route => {
        requests++;
        return route.fulfill({ json: [{
            instrument: 'TEST', units: '2', source: 'MOEX ISS', board: 'TQBR',
            currency: 'RUB', quoteUnit: 'за единицу', stale: false, nominal: null,
            ...quotes[revision],
        }] });
    });
    await page.locator('.investment-account').filter({ hasText: accountName })
        .locator('[data-investment-ledger]').click();

    const panel = page.locator('#market-valuations');
    const row = panel.locator('[data-positions] li');
    async function assertQuote(quote) {
        await row.filter({ hasText: 'Дата торгов: ' + quote.tradeDate }).waitFor();
        const details = await row.innerText();
        for (const expected of [
            'MOEX ISS', 'Режим торгов: TQBR', 'Валюта: RUB',
            'Котировка: ' + quote.price + ' за единицу',
            'Возраст (дней): ' + quote.ageDays, 'Оценка: ' + quote.value + ' RUB',
        ]) {
            assert.ok(details.includes(expected), expected);
        }
    }

    await assertQuote(quotes[0]);
    revision = 1;
    await panel.getByRole('button', { name: 'Обновить котировки' }).click();
    await assertQuote(quotes[1]);
    await page.clock.install();
    await panel.locator('[data-interval]').selectOption('1');
    revision = 2;
    await page.clock.fastForward(60_000);
    await assertQuote(quotes[2]);
    assert.equal(requests, 3);

    await panel.locator('[data-interval]').selectOption('0');
    revision = 3;
    await panel.getByRole('button', { name: 'Обновить котировки' }).click();
    await row.filter({ hasText: 'Котировка устарела' }).waitFor();
    await assertQuote(quotes[3]);
});
