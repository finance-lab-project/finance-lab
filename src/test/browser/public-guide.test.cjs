const assert = require('node:assert/strict');
const test = require('node:test');
const { demoPage } = require('./fixture.cjs');

async function assertFitsViewport(page) {
    assert.ok(await page.evaluate(() =>
        document.documentElement.scrollWidth <= window.innerWidth), 'Public page overflows the viewport');
}

for (const mobile of [false, true]) {
    test('signed-out visitor follows the guide and checks the project evidence on ' +
        (mobile ? 'mobile' : 'desktop'), async t => {
        const page = await demoPage(t, mobile);
        const follow = (link, destination) => Promise.all([
            page.waitForURL('**' + destination),
            mobile ? link.tap() : link.click(),
        ]);
        assert.equal((await page.goto('/')).status(), 200);
        await follow(page.getByRole('link', { name: 'Как пользоваться Finance Lab' }), '/guide');
        assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
        assert.equal(await page.title(), 'Руководство пользователя · Finance Lab');
        assert.match(await page.locator('main').innerText(), /1 500 ₽/);
        await assertFitsViewport(page);

        const budgetLink = page.locator('a[href="/demo#budget"]');
        await page.locator('.language-picker button').focus();
        await page.keyboard.press('Tab');
        assert.equal(await budgetLink.evaluate(link => link === document.activeElement), true);
        await Promise.all([page.waitForURL('**/demo#budget'), page.keyboard.press('Enter')]);
        assert.ok(await page.locator('#budget h2').isVisible());
        await page.goBack();

        for (const target of ['investments-demo', 'fire']) {
            const destination = '/demo#' + target;
            await follow(page.locator(`a[href="${destination}"]`), destination);
            assert.ok(await page.locator('#' + target + ' h2').isVisible());
            await page.goBack();
        }

        await follow(page.getByRole('link', { name: 'О проекте Finance Lab' }), '/project');
        await page.locator('#interface-language').selectOption('en');
        await Promise.all([
            page.waitForResponse(response => new URL(response.url()).pathname === '/project' && response.status() === 200),
            page.locator('.language-picker button').click(),
        ]);
        await page.getByRole('heading', { level: 1, name: 'About Finance Lab' }).waitFor();
        assert.equal(new URL(page.url()).pathname, '/project');
        assert.equal(await page.locator('html').getAttribute('lang'), 'en');
        assert.equal(await page.title(), 'Architecture and releases · Finance Lab');
        assert.ok((await page.locator('meta[name="description"]').getAttribute('content')).length > 30);
        const repo = 'https://github.com/finance-lab-project/finance-lab';
        for (const [label, href] of [
            ['Read the architecture decision', repo + '/blob/main/docs/implementation-approach.md'],
            ['Release history on GitHub', repo + '/releases'],
            ['Public status page', 'https://finance-lab-project.com/status/'],
            ['Build and test instructions in the repository', repo + '/blob/main/docs/budget-pilot-guide.md#run-the-local-fixture'],
        ]) {
            assert.equal(await page.getByRole('link', { name: label }).getAttribute('href'), href);
        }
        await assertFitsViewport(page);

        await follow(page.getByRole('link', { name: 'How to use Finance Lab' }), '/guide');
        assert.equal(await page.title(), 'User guide · Finance Lab');
        await assertFitsViewport(page);
        assert.ok(await page.getByRole('heading', { name: 'Compare spending with the plan' }).isVisible());
        assert.ok((await page.locator('meta[name="description"]').getAttribute('content')).includes('sample data'));
    });
}
