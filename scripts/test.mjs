import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat,readdir} from 'node:fs/promises';
import {readCatalog, validateCatalog, date,saleState,summarize} from './catalog.mjs';
import {applyApprovedUpdates,readApprovedUpdates} from './approved-updates.mjs';
import {latestMlitDirectDocument} from './mlit-index.mjs';
const read=p=>readFile('dist/'+p,'utf8');
const sample={airports:[{code:'HND',name:'羽田'}],airlines:[{code:'HD',name:'エア・ドゥ'}],routes:[{from:'HND',to:'CTS',airline:'HD',source:'https://www.airdo.jp/'}],offers:[{id:'test',eventId:'test-event',from:'HND',to:'CTS',airline:'HD',price:12345,kind:'official-sale',status:'active',checkedAt:'2026-11-30',source:'https://www.airdo.jp/',saleStart:'2026-11-30T00:00:00+09:00',saleEnd:'2026-12-01T01:00:00+09:00'}],history:[],sources:[]};
test('data provenance and reject unsafe, mismatched or ambiguous values',async()=>{
  const c=await readCatalog();
  assert.ok(c.airports.length);
  assert.throws(()=>validateCatalog({...sample,offers:[{...sample.offers[0],price:null}]}),/positive integer/);
  assert.throws(()=>validateCatalog({...sample,routes:[{...sample.routes[0],source:'http://www.airdo.jp/'}]}),/HTTPS/);
  assert.throws(()=>validateCatalog({...sample,offers:[{...sample.offers[0],kind:'live-fare'}]}),/itinerary/);
  assert.throws(()=>validateCatalog({...sample,routes:[...sample.routes,...sample.routes]}),/duplicate/);
  assert.equal(date('2026-02-31'),false);
});
test('JST sale boundaries, deterministic counts and separation of sale versus actual checkout fares',()=>{
  let s=sample.offers[0];
  assert.equal(saleState(s,Date.parse('2026-11-29T23:59:59+09:00')),'upcoming');
  assert.equal(saleState(s,Date.parse('2026-12-01T01:00:00+09:00')),'active');
  assert.equal(saleState(s,Date.parse('2026-12-01T01:00:01+09:00')),'ended');
  assert.equal(saleState({...s,saleEnd:'2026-12-01'},Date.parse('2026-12-01T23:59:59+09:00')),'active');
  assert.equal(summarize(sample,Date.parse('2026-11-30T15:00:00Z')).checkedItineraries,0);
});
test('build, entry point and data payload', async()=>{
  const html=await read('index.html');
  assert.match(html,/<html[^>]*lang=["']ja/i);
  assert.match(html,/<meta[^>]*name=["']viewport/i);
  assert.match(html,/トビゴロ/);
  assert.ok((await stat('dist/data/catalog.json')).isFile());
  const c=JSON.parse(await read('data/catalog.json'));
  const health=JSON.parse(await read('data/health.json'));
  const at=Date.parse(health.builtAt);
  // dist already includes the reviewed deltas. Replay only from the immutable source.
  const result=applyApprovedUpdates(await readCatalog(),await readApprovedUpdates(),at);
  assert.deepEqual(health.approvedUpdates,result.audit);
  assert.deepEqual(c.routes,result.catalog.routes);
  assert.deepEqual(c.history,result.catalog.history);
  assert.deepEqual(c.offers,result.catalog.offers.map(o=>o.kind==='official-sale'?{...o,status:saleState(o,at)}:o));
  assert.deepEqual(health.metrics,summarize(c,at));
  assert.equal(health.syntheticPrices,false);
});
test('SEO & local asset path integrity on GitHub Pages subpath',async()=>{
  const html=await read('index.html');
  assert.match(html,/<link[^>]*rel=["']canonical/i);
  assert.match(html,/property=["']og:title/i);
  assert.match(html,/property=["']og:image["'] content=["']https:\/\/djnaoyaman\.github\.io\/tobigoro\/og\.png/i);
  const og=await readFile('dist/og.png');
  assert.deepEqual([...og.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  assert.equal(og.readUInt32BE(16),1200);
  assert.equal(og.readUInt32BE(20),630);
  assert.match(await read('sitemap.xml'),/<loc>https:\/\/djnaoyaman\.github\.io\/tobigoro\/<\/loc>/);
  assert.match(await read('robots.txt'),/Sitemap:/);
  for(const match of html.matchAll(/<(?:script|link|img)[^>]*(?:src|href)=["']([^"']+)["']/gi)){
    let p=match[1];
    if(/^https?:|^data:|^#|^\/\/|^mailto:/.test(p))continue;
    assert.ok(!p.startsWith('/')||p.startsWith('/tobigoro/'),'asset outside project base: '+p);
    p=p.replace(/^\/tobigoro\//,'').split(/[?#]/)[0];
    if(p) await stat('dist/'+p);
  }
});
test('distribution materials are drafts, no subscriber data or automatic posts',async()=>{
  const d=JSON.parse(await read('dispatch/drafts.json'));
  assert.equal(d.isDraft,true);
  assert.equal(d.automaticPosting,false);
  assert.equal(d.editorReviewRequired,true);
  for(const k of ['newsletter','line','facebook','instagram','threads','tiktok'])assert.ok(d[k]);
  assert.match(await read('feed.xml'),/<rss version="2.0">/);
  assert.ok(!(await readdir('dist')).some(x=>/\.env|subscriber|\.git/i.test(x)));
});

test('unapproved or mismatched deltas cannot publish',()=>{
 const base=sample.offers[0];
 const data={schema:1,approved:true,verifiedAt:'2026-11-30T15:00:00Z',source:base.source,evidence:'airline fare terms and route statement manually checked',changes:[{operation:'add',section:'offers',value:{...base,id:'tested-update'}}]};
 const now=Date.parse('2026-11-30T16:00:00Z');
 assert.throws(()=>applyApprovedUpdates(sample,[['x',{...data,approved:false}]],now),/Invalid\/unsourced/);
 assert.throws(()=>applyApprovedUpdates(sample,[['x',{...data,source:'https://www.ana.co.jp/'}]],now),/Invalid editorial change/);
 assert.throws(()=>applyApprovedUpdates(sample,[['x',data],['y',data]],now),/Conflicting/);
 const r=applyApprovedUpdates(sample,[['x',data]],now);
 assert.equal(r.audit.length,1);
 assert.equal(r.catalog.offers.length,2);
 assert.equal(sample.offers.length,1);
});

test('government edition index queues only the national direct schedule file, not connecting flights',()=>{
  const h='<h3 class="title">国際線就航状況</h3><table><tr><th>国際定期便</th><th>直行便<br>（データ）</th></tr>'
  const row=(label,direct,connection)=>'<tr><td>'+label+'</td><td>0</td><td>1</td><td>2</td><td>'+direct+'</td><td>'+connection+'</td></tr>';
  const sheet=i=>'<a href="/koku/content/00'+i+'.xlsx">Excel</a>';
  let source=h+row('2026年冬期',sheet(1),sheet(2))+row('2027年夏期',sheet(3),sheet(4))+'</table>';
  assert.equal(latestMlitDirectDocument(source).url,'https://www.mlit.go.jp/koku/content/003.xlsx');
  source=h+row('2027年夏期','missing',sheet(4))+'</table>';
  assert.equal(latestMlitDirectDocument(source).url,null);
  assert.equal(latestMlitDirectDocument(source.replace('国際線就航状況','別の表')),null);
});

test('prototype does not load ads, affiliate/payment widgets or collect personal data', async()=>{
  const web=(await Promise.all(['index.html','app.js','style.css'].map(read))).join('\n');
  assert.doesNotMatch(web,/adsbygoogle|googlesyndication|googletagmanager|doubleclick\.net|amazon-adsystem|checkout\.stripe|paypal\.com\/sdk|affiliat(?:e|ed)[_-]id|<input[^>]*type=["'](?:email|password|tel)/i);
  assert.doesNotMatch(web,/<form[^>]*method=["']post["']/i);
});
test('sale count separates campaign windows, prices and exact dates without double counting',()=>{
  const e=sample.offers[0];
  const past={...e,saleStart:'2025-11-30',saleEnd:'2025-11-30',eventId:'past',id:'past-route'};
  const c={...sample,history:[past],campaigns:[{...past,id:'past-overview',price:undefined},{...past,eventId:'past-no-price',id:'past-no-price',price:undefined},{...e,eventId:'active-no-price',id:'active-no-price',price:undefined}]};
  const m=summarize(c,Date.parse('2026-11-30T15:00:00Z'));
  assert.equal(m.activeSales,2);
  assert.equal(m.activePricedSales,1);
  assert.equal(m.activeCampaignsWithoutRoutePrice,1);
  assert.equal(m.historicalSales,2);
  assert.equal(m.historicalSalesWithPrice,1);
  assert.equal(m.historicalCampaignsWithoutRoutePrice,1);
});

test('launch kit: touch icon, structured data, OGP alt and genuine 404 recovery',async()=>{
 const main=await read('index.html'), fallback=await read('404.html');
 const icon=await readFile('dist/apple-touch-icon.png');
 assert.match(main,/rel="apple-touch-icon"[^>]+sizes="180x180"/);
 assert.deepEqual([...icon.subarray(0,8)],[137,80,78,71,13,10,26,10]);
 assert.equal(icon.readUInt32BE(16),180);
 assert.equal(icon.readUInt32BE(20),180);
 assert.match(main,/property="og:image:alt"/);
 assert.match(main,/name="twitter:image:alt"/);
 const jsonld=JSON.parse(main.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1]??'');
 assert.equal(jsonld['@type'],'WebSite');
 assert.equal(jsonld.url,'https://djnaoyaman.github.io/tobigoro/');
 assert.match(fallback,/name="robots" content="noindex, follow"/);
 assert.match(fallback,/href="\/tobigoro\/#board"/);
 assert.doesNotMatch(fallback,/<meta[^>]+http-equiv="refresh"|location\.replace/i);
 assert.ok(!(await read('sitemap.xml')).includes('404.html'));
});

test('scheduled launch checks cover JST date rollover, morning, midday and evening',async()=>{
 const workflow=await readFile('.github/workflows/pages.yml','utf8');
 const line=workflow.match(/^    - cron: '([0-9]+) ([0-9,]+) \* \* \*'$/m);
 assert.ok(line,'expected a fixed UTC schedule');
 const jst=line[2].split(',').map(h=>(Number(h)+9)%24).sort((a,b)=>a-b);
 assert.deepEqual(jst,[0,9,12,18,21]);
 assert.equal(Number(line[1]),7,'avoid top-of-hour queue congestion');
 assert.match(workflow,/push:\s+branches: \[main\]/);
});
