const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');

const event = process.env.GITHUB_EVENT_PATH ? JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH)) : {};
const requested = process.env.RUN_LIGHTHOUSE === '1' ||
    (event.pull_request?.body || '').split(/\r?\n/).includes('### Hosted Lighthouse audit');

const baseline = {
    revision: 'f3db3f3609',
    chrome: 'Google Chrome 158.0.8127.36',
    lighthouse: '12.8.2',
    runner: { platform: 'linux', distribution: 'ubuntu', version: '26.04', arch: 'x64' },
    runnerImageVersion: '20261122.9.1',
    median: { performance: 1, accessibility: 1, 'best-practices': 0.96 },
};
const minimumMedian = { ...baseline.median, performance: 0.95 };
const requiredPublic = ['/login', '/privacy'];

function runnerEnvironment() {
    const release = os.platform() === 'linux'
        ? fs.readFileSync('/etc/os-release', 'utf8') : '';
    const field = name => release.match(new RegExp('^' + name + '="?([^"\\r\\n]+)', 'm'))?.[1];
    return { platform: os.platform(), distribution: field('ID'), version: field('VERSION_ID'), arch: os.arch() };
}

function assertComparable(candidate) {
    assert.equal(candidate.chrome, baseline.chrome, 'Incompatible Chrome version for baseline comparison');
    assert.equal(candidate.lighthouse, baseline.lighthouse, 'Incompatible Lighthouse version for baseline comparison');
    assert.deepEqual(candidate.runner, baseline.runner, 'Incompatible runner for baseline comparison');
}

test('Lighthouse comparison rejects incompatible audit conditions', () => {
    assert.doesNotThrow(() => assertComparable(baseline));
    assert.throws(() => assertComparable({ ...baseline, chrome: 'different' }), /Incompatible Chrome/);
    assert.throws(() => assertComparable({ ...baseline, lighthouse: 'different' }), /Incompatible Lighthouse/);
    assert.throws(() => assertComparable({ ...baseline, runner: { ...baseline.runner, arch: 'arm64' } }),
        /Incompatible runner/);
});

test('three Lighthouse passes per route and profile on the synthetic fixture', { skip: !requested }, async t => {
    const { baseURL, demoPage, signIn } = require('../browser/fixture.cjs');
    const guest = await demoPage(t);
    const robots = await guest.request.get('/robots.txt', { maxRedirects: 0 });
    assert.equal(robots.status(), 200);
    assert.match(robots.headers()['content-type'], /^text\/plain\b/);
    const icon = await guest.request.get('/favicon.svg', { maxRedirects: 0 });
    assert.equal(icon.status(), 200);
    assert.match(icon.headers()['content-type'], /^image\/svg\+xml\b/);
    const publicRoutes = [];
    for (const route of [...requiredPublic, '/', '/demo']) {
        const expectedUrl = new URL(route, baseURL).href;
        const response = await guest.goto(expectedUrl);
        assert.ok(response && response.status() < 500, 'Guest request failed for ' + route);
        const available = response.status() === 200 && guest.url() === expectedUrl;
        if (requiredPublic.includes(route)) assert.ok(available, 'Expected public page at ' + route);
        if (available) publicRoutes.push(route);
    }

    const page = await demoPage(t);
    await signIn(page);
    const cookie = (await page.context().cookies(baseURL)).map(c => c.name + '=' + c.value).join('; ');
    assert.ok(cookie);
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'finance-lab-audit-'));
    t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
    const artifact = path.join(process.env.ACCEPTANCE_EVIDENCE, 'lighthouse.json');
    const authenticatedRoutes = ['/months/2027-03', '/years/2027', '/investments/2027-03', '/fire'];
    const results = { revision: execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim(),
        chrome: execFileSync(process.env.CHROME_BIN, ['--version'], {encoding: 'utf8'}).trim(),
        lighthouse: execFileSync('lighthouse', ['--version'], { encoding: 'utf8' }).trim(),
        runner: runnerEnvironment(), runnerImageVersion: process.env.ImageVersion, kernel: os.release(),
        baseline, minimumMedian, unavailablePublicRoutes: ['/', '/demo'].filter(route => !publicRoutes.includes(route)),
        pages: [] };
    fs.writeFileSync(artifact, JSON.stringify(results, null, 2));
    assertComparable(results);
    const regressions = [];
    for (const route of [...authenticatedRoutes, ...publicRoutes]) {
        const isPublic = publicRoutes.includes(route);
        const expectedUrl = new URL(route, baseURL).href;
        for (const profile of ['mobile', 'desktop']) {
            const scores = [];
            const auditFindings = [];
            const categories = ['performance', 'accessibility', 'best-practices', ...(isPublic ? ['seo'] : [])];
            const requiredAudits = isPublic ? ['robots-txt'] : ['errors-in-console'];
            if (requiredPublic.includes(route)) requiredAudits.push('meta-description');
            for (let i = 0; i < 3; i++) {
                const report = path.join(temp, 'page.json');
                const args = [expectedUrl, '--quiet', '--output=json', '--output-path=' + report,
                    '--chrome-flags=--headless --disable-dev-shm-usage', '--only-categories=' + categories.join(',')];
                if (profile === 'desktop') args.push('--preset=desktop');
                if (!isPublic) args.push('--extra-headers=' + JSON.stringify({Cookie: cookie}));
                // Keep command arguments and raw reports (including disposable session details) out of CI artifacts.
                const run = spawnSync('lighthouse', args, {
                    env: { ...process.env, CHROME_PATH: process.env.CHROME_BIN }, stdio: 'ignore', timeout: 100000 });
                assert.equal(run.status, 0, 'Lighthouse failed for ' + route + ' on ' + profile);
                const data = JSON.parse(fs.readFileSync(report));
                assert.ok(!data.runtimeError, data.runtimeError?.message);
                assert.equal(data.finalDisplayedUrl || data.finalUrl, expectedUrl);
                assert.equal(data.lighthouseVersion, results.lighthouse, 'Unexpected Lighthouse report version');
                const sample = Object.fromEntries(categories.map(c => [c, data.categories[c].score]));
                assert.ok(Object.values(sample).every(Number.isFinite));
                scores.push(sample);
                auditFindings.push(Object.fromEntries(categories.map(category => [
                    category,
                    data.categories[category].auditRefs.flatMap(({ id, weight }) => {
                        const { score, scoreDisplayMode } = data.audits[id];
                        return (score !== null && score < 1) || scoreDisplayMode === 'error'
                            ? [{ id, weight, score, scoreDisplayMode }]
                            : [];
                    }),
                ])));
                for (const id of requiredAudits) {
                    const audit = data.audits[id];
                    if (audit?.score === 1) continue;
                    const sources = id === 'errors-in-console' ? (audit?.details?.items ?? []).map(item => {
                        const url = URL.canParse(item.sourceLocation?.url) ? new URL(item.sourceLocation.url) : null;
                        return url?.origin === new URL(baseURL).origin ? url.pathname : item.source;
                    }) : [];
                    regressions.push(`${route} ${profile} pass ${i + 1} failed ${id}` +
                        (sources.length ? ' (' + [...new Set(sources)].join(', ') + ')' : ''));
                }
            }
            const median = Object.fromEntries(categories.map(c => [c, scores.map(s => s[c]).sort((a,b) => a-b)[1]]));
            const result = { route, profile, scores, median, auditFindings };
            if (!isPublic) {
                result.deltaPoints = Object.fromEntries(categories.map(category => [
                    category, Math.round((median[category] - baseline.median[category]) * 100),
                ]));
                for (const category of categories) {
                    if (Math.round(median[category] * 100) < Math.round(minimumMedian[category] * 100)) {
                        regressions.push(`${route} ${profile} ${category} median ${median[category]} fell below ${minimumMedian[category]}`);
                    }
                }
            }
            results.pages.push(result);
            fs.writeFileSync(artifact, JSON.stringify(results, null, 2));
            const findingIds = [...new Set(auditFindings.flatMap(pass => Object.values(pass).flat().map(audit => audit.id)))];
            console.log(route, profile, 'median of three', median, 'delta points', result.deltaPoints ?? {},
                'audit findings', findingIds);
        }
    }
    assert.deepEqual(regressions, []);
});
