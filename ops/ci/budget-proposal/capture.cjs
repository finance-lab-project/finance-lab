const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const sourceRevision = '571b0a35b52f583f7b22f139be24adfde7a9c5a2';
const sourcePath = 'docs/design/financial-workspaces/budget-monthly-r1/budget.html';
const [source, output] = process.argv.slice(2);
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
(async () => {
  assert.equal(process.platform, 'linux');
  assert.match(process.env.WORKFLOW_REVISION, /^[0-9a-f]{40}$/);
  await fs.mkdir(output, {recursive:false});
  const html = await fs.readFile(path.join(source, sourcePath));
  await fs.writeFile(path.join(output, 'budget.html'), html);
  const startedAt = new Date().toISOString();
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN});
  const captures = [];
  try {
    for (const [name,width,height,mobile] of [['desktop',1440,900,false],['phone',390,844,true]]) {
      const context = await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,locale:'ru-RU',offline:true});
      const page = await context.newPage();
      await page.goto(pathToFileURL(path.join(output,'budget.html')).href, {waitUntil:'load'});
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
      assert.equal(await page.locator('h1').innerText(), 'Бюджет');
      const cards = page.locator('article.category');
      assert.equal(await cards.count(), 2);
      const normalize = s => s.replace(/\s/g,'');
      assert.deepEqual((await cards.nth(0).locator('dd').allTextContents()).map(normalize), ['24000₽','6000₽','18000₽','−2000₽','16000₽']);
      assert.deepEqual((await cards.nth(1).locator('dd').allTextContents()).map(normalize), ['8000₽','0₽','8000₽','+5000₽','13000₽']);
      const geometry = await page.evaluate(() => ({innerWidth,innerHeight,dpr:devicePixelRatio,visualScale:visualViewport.scale,cssZoom:getComputedStyle(document.documentElement).zoom,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight}));
      assert.equal(geometry.innerWidth,width);
      assert.equal(geometry.innerHeight,height);
      assert.equal(geometry.dpr,1);
      assert.equal(geometry.visualScale,1);
      assert.equal(Number(geometry.cssZoom),1);
      const filename = name+'.png';
      const png = await page.screenshot({path:path.join(output,filename),animations:'disabled',fullPage:false});
      assert.equal(png.readUInt32BE(16),width);
      assert.equal(png.readUInt32BE(20),height);
      captures.push({filename,width,height,cssPixels:true,zoomPercent:100,sha256:hash(png),geometry});
      await context.close();
    }
    await fs.writeFile(path.join(output,'manifest.json'), JSON.stringify({
      sourceRevision,sourcePath,workflowRevision:process.env.WORKFLOW_REVISION,
      workflowPath:'.github/workflows/budget-proposal-preview.yml',
      runUrl:process.env.RUN_URL,platform:process.platform,browser:browser.version(),
      fixture:'Standalone FIN-78 r1, synthetic March 2027, ru-RU/RUB',
      offlinePreview:'budget.html',htmlSha256:hash(html),offline:true,
      startedAt,capturedAt:new Date().toISOString(),captures,
      limitation:'Capture and fixture checks only. Designer/Reviewer owns clipping, overflow, focus and visual verdict. Actions conclusion is verified separately after upload.'
    },null,2)+'\n');
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
