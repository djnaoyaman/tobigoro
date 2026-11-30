const assert = require("node:assert/strict");
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = process.env.TOBIGORO_URL || "http://127.0.0.1:8891/tobigoro/";
const issues = [];
(async () => {
  for (const [engine, browserType] of Object.entries({ chromium, webkit })) {
    const executablePath = process.env[engine.toUpperCase() + "_PATH"];
    const browser = await browserType.launch({ executablePath });
    try {
      for (const width of [320, 390, 430, 768, 1440]) {
        const page = await browser.newPage({viewport:{ width, height: 900 }, reducedMotion:"reduce"});
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        const response = await page.goto(root, {waitUntil:"networkidle"});
        assert.equal(response.status(),200);
        const observed = await page.evaluate(() => ({
          heading: document.querySelector("h1")?.textContent,
          title: document.title,
          brokenHash: [...document.querySelectorAll('a[href^="#"]')].map(a=>a.hash).filter(h=>h && !document.getElementById(h.slice(1))),
          overflows: [...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>innerWidth+2).map(e=>e.tagName).slice(0,5),
          docWidth: document.documentElement.scrollWidth,
          view: innerWidth,
          insecure: [...document.querySelectorAll('[href^="http:"],[src^="http:"]')].length
        }));
        if (!observed.heading || !/トビゴロ|TOBIGORO/.test(observed.title) || observed.brokenHash.length ||
            observed.docWidth > observed.view + 1 || observed.insecure || errors.length)
          issues.push({engine,width,observed,errors});
        if (width === 390) {
          await page.waitForFunction(() => (document.getElementById("from")?.options.length || 0) >= 2);
          const routeCount = await page.locator("#route-results").innerText();
          assert.ok(routeCount.length > 25, "route records are rendered");
          await page.locator("#from").selectOption({index:1});
          await page.locator("#destination").selectOption({index:1});
          await page.waitForTimeout(150);
          assert.notEqual(await page.locator("#route-results").innerText(),routeCount,"the two route choices narrow the results");
          await page.locator('#filters button[type="reset"]').click();
          await page.waitForTimeout(150);
          assert.equal(await page.locator("#destination").inputValue(),"");
          assert.equal(await page.locator("#route-results").innerText(),routeCount);
          assert.equal(await page.locator("#filters label").count()>=4,true);
          assert.equal(await page.locator('.guide-grid a[href^="#"]').count(),16);
        }
        if (process.env.ARTIFACT_DIR && width===390) await page.screenshot({path:process.env.ARTIFACT_DIR+"/"+engine+"-390.png",fullPage:true});
        if ([320,390].includes(width)) {
          await page.addStyleTag({content:"html{font-size:200%!important}"});
          const enlarged=await page.evaluate(()=>({page:document.documentElement.scrollWidth,viewport:innerWidth}));
          assert.ok(enlarged.page<=enlarged.viewport+2, engine+" text 200% at "+width+" "+JSON.stringify(enlarged));
        }
        await page.close();
      }
    } finally { await browser.close(); }
  }
  if (issues.length) throw Error(JSON.stringify(issues));
  console.log("Mobile-first route: 10/10 browser layout checks pass");
})().catch(e=>{console.error(e);process.exitCode=1});
