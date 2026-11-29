const assert = require('node:assert/strict');
const test = require('node:test');
const { demoPage, signIn } = require('./fixture.cjs');

for (const mobile of [false, true]) {
    test('peer navigation by keyboard on ' + (mobile ? 'phone' : 'desktop'), async t => {
        const page = await demoPage(t, mobile);
        await signIn(page);
        for (const [from, to] of [[0, 1], [1, 2]]) {
            const links = page.locator('nav.product-nav a');
            assert.deepEqual(await links.allTextContents(), ['Бюджет', 'Инвестиции', 'FIRE']);
            assert.ok(await links.nth(from).getAttribute('aria-current'));
            await links.nth(from).focus();
            await page.keyboard.press('Tab');
            assert.ok(await links.nth(to).evaluate(a => a === document.activeElement &&
                a.matches(':focus-visible') && getComputedStyle(a).outlineStyle !== 'none'));
            const target = await links.nth(to).getAttribute('href');
            await Promise.all([page.waitForURL(url => url.pathname === target || url.pathname.startsWith(target + '/')), page.keyboard.press('Enter')]);
            assert.ok(await links.nth(to).getAttribute('aria-current'));
        }
    });
}
