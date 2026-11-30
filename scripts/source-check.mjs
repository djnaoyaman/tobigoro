import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { https,readCatalog } from './catalog.mjs';
import {inspectMlitIndex} from './mlit-index.mjs';
// Only explicitly documented, operator-permitted HEAD checks. Do not screen-scrape booking engines.
let entries=[];
try {entries=JSON.parse(await readFile('data/source-check-allowlist.json','utf8'));} catch(e){
 if(e.code!=='ENOENT')throw e;
 const c=await readCatalog();
 entries=c.sources.filter(s=>s.automaticAllowed===true && s.dataUrl && s.terms).map(s=>({url:s.dataUrl,terms:s.terms,publisher:s.name??s.title,automationAllowed:true}));
}
if(!Array.isArray(entries)||entries.length>12)throw new Error('allowlist must be an array (max 12 requests per run)');
const checkedAt=new Date().toISOString();
const records=[];
function isApprovedPath(u){
  return u.hostname==='www.mlit.go.jp'&&/^\/koku\/content\/[0-9]+\.xlsx$/.test(u.pathname)
    || u.hostname==='raw.githubusercontent.com'&&u.pathname==='/davidmegginson/ourairports-data/main/airports.csv';
}
for(const e of entries) {
  if(!e||!https(e.url)||!https(e.terms)||!e.publisher||e.automationAllowed!==true)throw new Error('Source missing explicit scope or terms');
  const u=new URL(e.url);
  // Refuse localhost/private hostnames and unexpected redirect targets.
  if(!isApprovedPath(u))throw new Error('HEAD source is outside the publication allowlist: '+u.hostname);
  if(!/^[a-z][a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)||/\.(?:local|internal|localhost)$/i.test(u.hostname))throw new Error('Public HTTPS origin required');
  if(records.some(r=>r.url===e.url))throw new Error('Duplicate source URL');
  let outcome='unavailable',status=null,lastModified=null;
  try{
    const res=await fetch(e.url,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(8_000),headers:{'User-Agent':'TOBIGORO-source-check/1.0 (+https://djnaoyaman.github.io/tobigoro/)'}});
    status=res.status;
    lastModified=res.headers.get('last-modified');
    outcome=res.ok?'reachable':'unavailable';
    // Intentionally no retries on rate limits; record the failure and leave the fare evidence untouched.
  }catch{}
  records.push({url:e.url,publisher:e.publisher,checkedAt,outcome,status,lastModified,kind:'HEAD-only'});
}
await mkdir('build-cache',{recursive:true});
await writeFile('build-cache/source-checks.json',JSON.stringify(records,null,2)+'\n');
const knownMlit=entries.map(e=>e.url).filter(url=>url.startsWith('https://www.mlit.go.jp/koku/content/'));
if(knownMlit.length){
 const review=await inspectMlitIndex(knownMlit);
 await writeFile('build-cache/review-queue.json',JSON.stringify(review,null,2)+'\n');
 console.log('MLIT edition check: '+review.outcome+' / '+review.reviewQueue.length+' queued');
}
console.log('Source reachability checks completed: '+records.length);
