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
