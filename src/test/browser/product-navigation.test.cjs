const assert = require('node:assert/strict');
const test = require('node:test');
const { demoPage, signIn } = require('./fixture.cjs');

async function assertCurrentHighlight(links, currentIndex) {
    const backgrounds = await links.evaluateAll(anchors =>
        anchors.map(anchor => getComputedStyle(anchor).backgroundColor));
    const currentBackground = backgrounds[currentIndex];
    const inactiveBackgrounds = backgrounds.filter((_, index) => index !== currentIndex);
    assert.equal(inactiveBackgrounds[0], inactiveBackgrounds[1],
        'Inactive peers should share the same background');
    assert.notEqual(currentBackground, inactiveBackgrounds[0],
        `The current peer ${await links.nth(currentIndex).innerText()} should have a distinct background`);
}

for (const mobile of [false, true]) {
    test('peer navigation by keyboard on ' + (mobile ? 'phone' : 'desktop'), async t => {
        const page = await demoPage(t, mobile);
        await signIn(page);
        const links = page.locator('nav.product-nav a');
        await assertCurrentHighlight(links, 0);
        for (const [from, to] of [[0, 1], [1, 2]]) {
            assert.deepEqual(await links.allTextContents(), ['Бюджет', 'Инвестиции', 'FIRE']);
            assert.ok(await links.nth(from).getAttribute('aria-current'));
            await links.nth(from).focus();
            await page.keyboard.press('Tab');
            assert.ok(await links.nth(to).evaluate(a => a === document.activeElement &&
                a.matches(':focus-visible') && getComputedStyle(a).outlineStyle !== 'none'));
            const target = await links.nth(to).getAttribute('href');
            await Promise.all([page.waitForURL(url => url.pathname === target || url.pathname.startsWith(target + '/')), page.keyboard.press('Enter')]);
            assert.ok(await links.nth(to).getAttribute('aria-current'));
            await assertCurrentHighlight(links, to);
        }

        await page.goto('/investments/2027-03');
        assert.equal(await links.nth(1).getAttribute('aria-current'), 'page');
        const treatments = await links.evaluateAll(anchors => {
            const baseProperties = [
                'display', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'color',
                'backgroundColor', 'border', 'borderRadius', 'padding', 'textDecoration',
                'alignItems', 'justifyContent', 'textAlign', 'opacity',
            ];
            return anchors.map(anchor => {
                const { width, height } = anchor.getBoundingClientRect();
                const current = anchor.getAttribute('aria-current');
                // Measure the shared styling without the current-area highlight.
                anchor.removeAttribute('aria-current');
                const style = getComputedStyle(anchor);
                const baseStyle = baseProperties.map(property => style[property]);
                if (current !== null) anchor.setAttribute('aria-current', current);
                return { width: Math.round(width), height: Math.round(height), baseStyle };
            });
        });
        assert.deepEqual(treatments, Array(3).fill(treatments[0]),
            'Budget, Investments and FIRE should have equal visual prominence');
        for (const link of await links.all()) {
            assert.ok(await link.isVisible());
            assert.ok(await link.evaluate(a => {
                const bounds = a.getBoundingClientRect();
                return bounds.top >= 0 && bounds.left >= 0 &&
                    bounds.bottom <= window.innerHeight && bounds.right <= window.innerWidth;
            }), 'Each peer link should fit within the viewport');
        }

        // The sign-out button is the first tab stop on a fresh page.
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        const budget = links.nth(0);
        assert.ok(await budget.evaluate(a => a === document.activeElement &&
            a.matches(':focus-visible') && getComputedStyle(a).outlineStyle !== 'none'));
        await Promise.all([
            page.waitForURL(url => url.pathname === '/months/2027-03'),
            page.keyboard.press('Enter'),
        ]);
        assert.equal(await budget.getAttribute('aria-current'), 'location');
        await assertCurrentHighlight(links, 0);
        assert.equal(await page.locator('nav.budget-nav [aria-current="page"]').innerText(), 'Месяц');
    });
}
