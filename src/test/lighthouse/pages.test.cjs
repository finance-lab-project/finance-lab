const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { baseURL, demoPage, signIn } = require('../browser/fixture.cjs');

const event = process.env.GITHUB_EVENT_PATH ? JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH)) : {};
const requested = process.env.RUN_LIGHTHOUSE === '1' ||
    (event.pull_request?.body || '').split(/\r?\n/).includes('### Hosted Lighthouse audit');

test('three Lighthouse passes per route and profile on the synthetic fixture', { skip: !requested }, async t => {
    const page = await demoPage(t);
    await signIn(page);
    const cookie = (await page.context().cookies(baseURL)).map(c => c.name + '=' + c.value).join('; ');
    assert.ok(cookie);
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'finance-lab-audit-'));
    t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
    const artifact = path.join(process.env.ACCEPTANCE_EVIDENCE, 'lighthouse.json');
    const routes = ['/months/2027-03', '/years/2027', '/investments/2027-03', '/fire'];
    const guest = await demoPage(t);
    if ((await guest.goto('/')).status() === 200 && new URL(guest.url()).pathname === '/' &&
            await guest.locator('a[href="/demo"]').count()) routes.push('/', '/demo');
    const results = { revision: execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim(),
        chrome: execFileSync(process.env.CHROME_BIN, ['--version'], {encoding: 'utf8'}).trim(),
        runner: os.platform() + ' ' + os.release() + ' ' + os.arch(), pages: [] };
    for (const route of routes) {
        const isPublic = ['/', '/demo'].includes(route);
        for (const profile of ['mobile', 'desktop']) {
            const scores = [];
            const categories = ['performance', 'accessibility', 'best-practices', ...(isPublic ? ['seo'] : [])];
            for (let i = 0; i < 3; i++) {
                const report = path.join(temp, 'page.json');
                const args = [new URL(route, baseURL).href, '--quiet', '--output=json', '--output-path=' + report,
                    '--chrome-flags=--headless --disable-dev-shm-usage', '--only-categories=' + categories.join(',')];
                if (profile === 'desktop') args.push('--preset=desktop');
                if (!isPublic) args.push('--extra-headers=' + JSON.stringify({Cookie: cookie}));
                // Keep command arguments and raw reports (including disposable session details) out of CI artifacts.
                const run = require('node:child_process').spawnSync('lighthouse', args, {
                    env: { ...process.env, CHROME_PATH: process.env.CHROME_BIN }, stdio: 'ignore', timeout: 100000 });
                assert.equal(run.status, 0, 'Lighthouse failed for ' + route + ' on ' + profile);
                const data = JSON.parse(fs.readFileSync(report));
                assert.ok(!data.runtimeError, data.runtimeError?.message);
                assert.equal(new URL(data.finalDisplayedUrl || data.finalUrl).pathname, route);
                const sample = Object.fromEntries(categories.map(c => [c, data.categories[c].score]));
                assert.ok(Object.values(sample).every(Number.isFinite));
                scores.push(sample);
            }
            const median = Object.fromEntries(categories.map(c => [c, scores.map(s => s[c]).sort((a,b) => a-b)[1]]));
            results.pages.push({ route, profile, scores, median });
            fs.writeFileSync(artifact, JSON.stringify(results, null, 2));
            console.log(route, profile, 'median of three', median);
        }
    }
});
