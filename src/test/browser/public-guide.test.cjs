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
            page.waitForURL(destination.startsWith('/') ? '**' + destination : destination),
            mobile ? link.tap() : link.click(),
        ]);
        assert.equal((await page.goto('/')).status(), 200);
        await follow(page.getByRole('link', { name: 'Как пользоваться Finance Lab' }), '/guide');
        assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
        assert.equal(await page.title(), 'Руководство пользователя · Finance Lab');
        assert.match(await page.locator('main').innerText(), /1 500 ₽/);
        await assertFitsViewport(page);
        const fireHeading = page.getByRole('heading', { name: 'Сверьте капитал с целью FIRE' });
        const budgetHeading = page.getByRole('heading', { name: 'Сверьте план с расходами' });
        const headingPadding = heading => heading.evaluate(element => getComputedStyle(element).padding);
        assert.equal(await headingPadding(fireHeading), await headingPadding(budgetHeading),
            'Guide headings should share the same layout');

        const budgetLink = page.locator('a[href="/demo#budget"]');
        await page.locator('.language-picker button').focus();
        await page.keyboard.press('Tab');
        assert.equal(await budgetLink.evaluate(link => link === document.activeElement), true);
        await Promise.all([page.waitForURL('**/demo#budget'), page.keyboard.press('Enter')]);
        assert.ok(await page.locator('#budget h2').isVisible());
        const groceries = page.locator('#budget tbody tr').filter({
            has: page.getByRole('rowheader', { name: 'Продукты', exact: true }),
        });
        assert.deepEqual((await groceries.getByRole('cell').allTextContents())
            .map(text => text.replace(/\s+/g, ' ')), ['18 000 ₽', '16 500 ₽']);
        await page.goBack();

        for (const [target, figures] of [
            ['investments-demo', ['780 000 ₽', '420 000 ₽', '1 200 000 ₽', '6 500 ₽']],
            ['fire', ['1 200 000 ₽', '6 000 000 ₽', '20%', '4 800 000 ₽']],
        ]) {
            const destination = '/demo#' + target;
            await follow(page.locator(`a[href="${destination}"]`), destination);
            const section = page.locator('#' + target);
            assert.ok(await section.locator('h2').isVisible());
            for (const figure of figures) {
                await section.getByText(figure, { exact: true }).waitFor({ state: 'visible' });
            }
            await page.goBack();
        }

        await follow(page.getByRole('link', { name: 'О проекте Finance Lab' }), '/project');
        assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
        await assertFitsViewport(page);
        await follow(page.getByRole('link', { name: 'Как пользоваться Finance Lab' }), '/guide');
        await page.locator('#interface-language').selectOption('en');
        await Promise.all([
            page.waitForResponse(response => new URL(response.url()).pathname === '/guide' && response.status() === 200),
            page.locator('.language-picker button').click(),
        ]);
        await page.getByRole('heading', { name: 'Compare spending with the plan' }).waitFor();
        assert.equal(new URL(page.url()).pathname, '/guide');
        assert.equal(await page.locator('html').getAttribute('lang'), 'en');
        assert.equal(await page.title(), 'User guide · Finance Lab');
        assert.ok((await page.locator('meta[name="description"]').getAttribute('content')).includes('sample data'));
        await assertFitsViewport(page);

        for (const [label, target, heading, example] of [
            ['View the demo budget', 'budget', 'Budget · March 2027', '16 500 ₽'],
            ['View the demo accounts', 'investments-demo', 'Investments · March 2027', '1 200 000 ₽'],
            ['View the demo goal', 'fire', 'FIRE · Capital target', '20%'],
        ]) {
            await follow(page.getByRole('link', { name: label, exact: true }), '/demo#' + target);
            assert.equal(await page.locator('html').getAttribute('lang'), 'en');
            const section = page.locator('#' + target);
            await section.getByRole('heading', { level: 2, name: heading, exact: true }).waitFor();
            await section.getByText(example, { exact: true }).waitFor();
            await page.goBack();
        }

        await follow(page.getByRole('link', { name: 'About Finance Lab' }), '/project');
        await page.getByRole('heading', { level: 1, name: 'About Finance Lab' }).waitFor();
        assert.equal(new URL(page.url()).pathname, '/project');
        assert.equal(await page.locator('html').getAttribute('lang'), 'en');
        assert.equal(await page.title(), 'Architecture and releases · Finance Lab');
        assert.ok((await page.locator('meta[name="description"]').getAttribute('content')).length > 30);
        const repo = 'https://github.com/finance-lab-project/finance-lab';
        assert.equal(await page.getByRole('link', { name: 'Public status page' }).getAttribute('href'),
            'https://finance-lab-project.com/status/');
        await assertFitsViewport(page);

        for (const [label, url] of [
            ['Read the architecture decision', repo + '/blob/main/docs/implementation-approach.md'],
            ['Release history on GitHub', repo + '/releases'],
        ]) {
            const link = page.getByRole('link', { name: label });
            assert.ok(await link.isVisible());
            assert.equal(await link.getAttribute('href'), url);
            const response = await page.request.get(url, { timeout: 15_000 });
            assert.ok(response.ok(), `${url} returned HTTP ${response.status()}`);
            assert.equal(new URL(response.url()).pathname, new URL(url).pathname);
            await response.dispose();
        }

        const instructionsUrl = repo + '/blob/main/docs/budget-pilot-guide.md#run-the-local-fixture';
        const instructions = page.getByRole('link', { name: 'Build and test instructions in the repository' });
        assert.equal(await instructions.getAttribute('href'), instructionsUrl);
        await follow(instructions, instructionsUrl);
        const renderedGuide = page.locator('article.markdown-body');
        await renderedGuide.getByRole('heading', { level: 2, name: 'Run the local fixture', exact: true })
            .waitFor({ timeout: 15_000 });
        await renderedGuide.locator('[id="run-the-local-fixture"], [id="user-content-run-the-local-fixture"]')
            .first().waitFor({ state: 'attached', timeout: 15_000 });
    });
}

test('public crawl policy allows the guide and project page', async t => {
    const page = await demoPage(t);
    const robots = await page.request.get('/robots.txt');
    assert.equal(robots.status(), 200);
    const policy = (await robots.text()).split(/\r?\n/);
    for (const path of ['/guide', '/project']) {
        assert.ok(policy.includes(`Allow: ${path}$`), `${path} must be crawlable`);
    }
});
