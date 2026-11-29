const assert = require('node:assert/strict');
const test = require('node:test');
const { demoPage, signIn } = require('./fixture.cjs');

test('keyboard selects a month and Back restores the starting page', async t => {
    const page = await demoPage(t);
    await signIn(page);
    const month = page.locator('#period-picker [name=month]');
    await month.focus();
    await Promise.all([page.waitForURL('**/months/2027-04'), page.keyboard.press('ArrowDown')]);
    assert.ok(await page.locator('#month-form').isVisible());
    await page.goBack();
    assert.equal(new URL(page.url()).pathname, '/months/2027-03');
    assert.equal(await month.inputValue(), '3');
});

test('desktop keyboard changes the year after four digits without Enter', async t => {
    const page = await demoPage(t);
    await signIn(page);
    await page.goto('/years/2027');
    const year = page.locator('#period-picker [name=year]');
    const heading = page.locator('#year-report h1');
    await year.press('ControlOrMeta+a');
    await page.keyboard.press('2');
    assert.equal(await year.inputValue(), '2');
    assert.equal(new URL(page.url()).pathname, '/years/2027');
    assert.equal(await heading.innerText(), 'Итоги за 2027 год');
    await Promise.all([page.waitForURL('**/years/2026'), year.pressSequentially('026')]);
    assert.equal(await heading.innerText(), 'Итоги за 2026 год');
});

test('touch year field waits for all four digits', async t => {
    const page = await demoPage(t, true);
    await signIn(page);
    await page.goto('/years/2027');
    const year = page.locator('#period-picker [name=year]');
    await year.tap();
    await year.fill('2');
    assert.equal(await year.inputValue(), '2');
    assert.equal(new URL(page.url()).pathname, '/years/2027');
    await Promise.all([page.waitForURL('**/years/2026'), year.pressSequentially('026')]);
    assert.ok(await page.locator('main').isVisible());
});

test('touch selects an Investments month and Back restores the starting period', async t => {
    const page = await demoPage(t, true);
    await signIn(page);
    await page.goto('/investments/2027-03');
    const month = page.locator('#period-picker select[name=month]');
    const heading = page.locator('#investment-period');
    assert.equal(await month.inputValue(), '3');
    assert.equal(await heading.innerText(), 'Март 2027');

    // Headless Chromium's native dropdown popup is outside the page.
    // Render the same select as a listbox so a tap can commit an option.
    await month.evaluate(select => { select.size = 4; });
    await Promise.all([
        page.waitForURL('**/investments/2027-04'),
        month.locator('option[value="4"]').tap(),
    ]);
    assert.equal(await month.inputValue(), '4');
    assert.equal(await heading.innerText(), 'Апрель 2027');

    await page.goBack();
    assert.equal(new URL(page.url()).pathname, '/investments/2027-03');
    assert.equal(await month.inputValue(), '3');
    assert.equal(await heading.innerText(), 'Март 2027');
});

for (const editor of ['months', 'history']) {
    test(editor + ' keeps, discards and saves an edit before changing period', async t => {
        const page = await demoPage(t);
        await signIn(page);
        const start = '/' + editor + '/2025-03' + (editor === 'months' ? '?edit=true' : '');
        const next = '**/' + editor + '/2025-04';
        const income = page.locator('input[name=income]');
        const month = page.locator('#period-picker select[name=month]');
        await page.goto(start);
        const initial = await income.inputValue();
        const updated = initial.replace(/\D/g, '') === '23456' ? '34567' : '23456';
        await income.fill(updated);
        assert.ok(await page.locator('#unsaved').isVisible());
        await month.selectOption('4');
        await page.locator('dialog[open] button[value=stay][autofocus]').click();
        await month.locator('option[value="3"]:checked').waitFor({ state: 'attached' });
        const current = new URL(page.url());
        assert.equal(current.pathname + current.search, start);
        assert.equal((await income.inputValue()).replace(/\D/g, ''), updated);
        await month.selectOption('4');
        await Promise.all([page.waitForURL(next), page.locator('dialog[open] button[value=discard]').click()]);
        await page.goto(start);
        assert.equal(await income.inputValue(), initial);
        await income.fill(updated);
        await month.selectOption('4');
        await Promise.all([page.waitForURL(next), page.locator('dialog[open] button[value=save]').click()]);
        await page.goto(start);
        assert.equal((await income.inputValue()).replace(/\D/g, ''), updated);
    });
}
