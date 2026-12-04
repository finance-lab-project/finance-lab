const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright-core');

async function check(browser, width, height, output) {
  const page = await browser.newPage({viewport: {width, height}});
  const failures = [];
  page.on('pageerror', err => failures.push(err.message));
  page.on('response', r => {
    if (r.url().startsWith('http://127.0.0.1:4173/') && r.status() >= 400) {
      failures.push(r.status() + ' ' + r.url());
    }
  });
  const start = await page.goto('http://127.0.0.1:4173/docs/');
  assert.equal(start.status(), 200);
  await page.getByRole('link', {name: 'Repository boundaries', exact: true}).click();
  await page.getByRole('heading', {name: 'Repository boundaries for the React migration', exact: true}).waitFor();
  assert.equal(new URL(page.url()).pathname, '/docs/repository-boundaries/');
  const reload = await page.reload();
  assert.equal(reload.status(), 200);
  const diagram = page.locator('article svg').filter({hasText: 'Budget application service'}).first();
  await diagram.scrollIntoViewIfNeeded();
  await diagram.waitFor({state: 'visible'});
  assert.match(await diagram.textContent(), /Owner-scoped SQLite storage/);
  const inventory = page.getByRole('link', {name: 'retention inventory'});
  assert.equal(await inventory.getAttribute('href'),
    'https://github.com/finance-lab-project/finance-lab/blob/e06fc91da968bedb02d11a0ac1b9193c89998a7e/docs/archive-retention.md');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  await page.screenshot({path: path.join(output, width + '.png')});
  assert.deepEqual(failures, []);
  await page.close();
  console.log(width + 'x' + height + ' passed navigation, reload, Mermaid and overflow checks');
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN});
  try {
    await check(browser, 1440, 900, process.argv[2]);
    await check(browser, 390, 844, process.argv[2]);
  } finally {
    await browser.close();
  }
})().catch(err => {console.error(err); process.exitCode = 1;});
