const assert = require('node:assert/strict');
const { mkdir } = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { demoPage, signIn } = require('./fixture.cjs');

const publicScreens = { landing: '/', demo: '/demo', login: '/login', register: '/register',
    recovery: '/recover', guide: '/guide', project: '/project', privacy: '/privacy' };
const ownerScreens = { budget: '/months/2027-03', editing: '/months/2027-03?edit=true',
    year: '/years/2027', history: '/history/2027-02', settings: '/settings',
    investments: '/investments/2027-03', fire: '/fire', allocation: '/fire/allocation',
    rates: '/exchange-rates', profile: '/profile' };

for (const phone of [false, true]) {
    const size = phone ? 'phone' : 'desktop';
    test('review the application design on ' + size, async t => {
        const page = await demoPage(t, phone);
        const output = process.env.ACCEPTANCE_EVIDENCE;
        const folder = output && path.join(output, 'design', size);
        if (folder) await mkdir(folder, { recursive: true });

        async function review(name, url) {
            const response = await page.goto(url);
            assert.equal(response.status(), 200, name);
            assert.equal(await page.locator('main h1').count(), 1, name);
            const overflow = await page.evaluate(() =>
                document.documentElement.scrollWidth - document.documentElement.clientWidth);
            assert.ok(overflow <= 1, name + ' overflows by ' + overflow + 'px');
            if (folder) await page.screenshot({ path: path.join(folder, name + '.png') });
        }

        for (const [name, url] of Object.entries(publicScreens)) await review(name, url);
        await signIn(page);
        for (const [name, url] of Object.entries(ownerScreens)) await review(name, url);
    });
}
