const assert=require("node:assert/strict");
const { chromium }=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const app=process.env.TOBIGORO_URL||"http://127.0.0.1:8891/tobigoro/";
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try {
  const use=async (date)=>{const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await p.clock.setFixedTime(new Date(date));await p.goto(app);await p.waitForFunction(()=>document.querySelector('#from').options.length>2);return p;};
  const p=await use("2026-12-01T02:00:00+09:00");
  await p.locator('#from').selectOption('NRT');
  await p.locator('#destination').selectOption('CITY-TPE');
  assert.match(await p.locator('#offers').innerText(),/64,000/);
  assert.match(await p.locator('#offers').innerText(),/往復/);
  assert.match(await p.locator('#offers').innerText(),/施設使用料など別/);
  assert.match(await p.locator('#route-results').innerText(),/台北/);
  assert.match(await p.locator('#route-results').innerText(),/到着空港は未特定/);
  await p.locator('#budget').selectOption('10000');
  assert.doesNotMatch(await p.locator('#offers').innerText(),/64,000/);
  assert.match(await p.locator('#route-results').innerText(),/台北/);
  assert.match(await p.locator('#weekend-results').innerText(),/まだありません|取得/);
  assert.match(await p.locator('#forecast-results').innerText(),/判断保留/);
  const q=await use("2026-12-02T00:00:01+09:00");
  const expired=q.locator('#offers');
  assert.doesNotMatch(await expired.innerText(),/フジドリーム|5,800/);
  assert.match(await expired.innerText(),/日本航空/);
  console.log("旅程の探し方・未取得の表示・JST日付を越えた終了時の再現が合格");
 } finally { await b.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
