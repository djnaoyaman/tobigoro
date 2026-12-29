import {cp, mkdir, rm, writeFile, readFile, readdir, stat, lstat} from 'node:fs/promises';
import {readCatalog, saleState, summarize} from './catalog.mjs';
import {applyApprovedUpdates,readApprovedUpdates} from './approved-updates.mjs';
import {writeLaunchPack} from './launch-pack.mjs';
const root='https://djnaoyaman.github.io/tobigoro/';
const now=process.env.BUILD_AS_OF?new Date(process.env.BUILD_AS_OF):new Date();
if(!Number.isFinite(+now)) throw new Error('BUILD_AS_OF must be a valid timestamp');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const xhead='<?xml version="1.0" encoding="utf-8"?>\n';
const {catalog,audit}=applyApprovedUpdates(await readCatalog(),await readApprovedUpdates(),+now);
let sourceChecks=[], editionCheck=null;
try{sourceChecks=JSON.parse(await readFile('build-cache/source-checks.json','utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
if(!Array.isArray(sourceChecks))throw new Error('Invalid source check records');
try{editionCheck=JSON.parse(await readFile('build-cache/review-queue.json','utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
// A push rebuilds the catalog, but does not perform a new source probe.
// Replay uses an explicit input so independent builds never consult a changing clock or URL.
const event=process.env.GITHUB_EVENT_NAME;
let scheduledAt=event==='schedule'?now.toISOString():undefined;
if(process.env.MINA_HEALTH_INPUT || (process.env.GITHUB_ACTIONS==='true' && !process.env.BUILD_AS_OF)){
  const readPrevious=async()=>{
    if(process.env.MINA_HEALTH_INPUT) return JSON.parse(await readFile(process.env.MINA_HEALTH_INPUT,'utf8'));
    const url=root+'data/health.json';
    const res=await fetch(url,{redirect:'error',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(20000)});
    if(res.status!==200 || res.url!==url)throw new Error('Cannot verify deployed source checks');
    return res.json();
  };
  const previous=await readPrevious();
  const validTime=t=>typeof t==='string' && Number.isFinite(Date.parse(t)) && Date.parse(t)<=+now;
  if(!validTime(previous.builtAt) || !validTime(previous.lastSuccessfulScheduledRun)
    || previous.lastSuccessfulScheduledRun>previous.builtAt || !Array.isArray(previous.sourceChecks)
    || !previous.sourceChecks.length || !previous.editionCheck?.source
    || !validTime(previous.editionCheck.checkedAt)
    || previous.sourceChecks.some(r=>!r.url || !validTime(r.checkedAt)))
    throw new Error('Incomplete or invalid published probe record');
  if(event!=='schedule')scheduledAt=previous.lastSuccessfulScheduledRun;
  if(event==='schedule' || event==='workflow_dispatch'){
    if(!editionCheck || previous.sourceChecks.some(r=>!sourceChecks.some(v=>v.url===r.url && validTime(v.checkedAt) && v.checkedAt>=r.checkedAt))
      || !validTime(editionCheck.checkedAt) || editionCheck.checkedAt<previous.editionCheck.checkedAt)
      throw new Error('Source probe missing or older than published evidence');
  }else{
    sourceChecks=previous.sourceChecks;
    editionCheck=previous.editionCheck;
  }
}
async function rejectSymlinks(dir){
  for(const name of await readdir(dir)){const target=dir+'/'+name;const s=await lstat(target);if(s.isSymbolicLink())throw new Error('Symlink in publication source: '+target);if(s.isDirectory())await rejectSymlinks(target);}
}
await rejectSymlinks('site');
await rm('dist',{recursive:true,force:true});
await cp('site','dist',{recursive:true});
await stat('dist/index.html');
await mkdir('dist/data',{recursive:true});
await mkdir('dist/dispatch',{recursive:true});
const offers = catalog.offers.map(o=>o.kind==='official-sale'?{...o,status:saleState(o,+now)}:o);
const publicCatalog={...catalog, offers};
const metrics=summarize(publicCatalog,+now);
publicCatalog.coverage={...publicCatalog.coverage,directionalMarkets:metrics.directRoutes};
await writeFile('dist/data/catalog.json',JSON.stringify(publicCatalog)+'\n');
await writeLaunchPack('dist',metrics);
await writeFile('dist/data/health.json',JSON.stringify({builtAt:now.toISOString(),...(scheduledAt?{lastSuccessfulScheduledRun:scheduledAt}:{}),metrics,approvedUpdates:audit,editionCheck,sourceChecks,sourceProbeMode:sourceChecks.length?'allowlisted-official-sources':'not-run-or-no-allowlist',verifiedFareCollection:false,syntheticPrices:false},null,2)+'\n');
await writeFile('dist/.nojekyll','');
await writeFile('dist/robots.txt','# Informational project copy. Robots rules are fetched from the host root.\nUser-agent: *\nAllow: /tobigoro/\nSitemap: '+root+'sitemap.xml\n');
await writeFile('dist/sitemap.xml',xhead+'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+root+'</loc></url></urlset>\n');
const active = offers.filter(o=>o.kind==='official-sale'&&o.status==='active').sort((a,b)=>a.price-b.price||a.id.localeCompare(b.id));
const currency = p=>new Intl.NumberFormat('ja-JP').format(p)+'円〜';
const first = [...new Map(active.map(o=>[o.eventId+'|'+o.from+'|'+o.to,o])).values()].slice(0,12);
const jstExpiry=value=>value.length===10 ? value+'（日本時間）' : new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value))+'（日本時間）';
const offerTitle=o=>o.from+' → '+(o.destination??o.to)+' '+currency(o.price);
const brief=o=>offerTitle(o)+'｜公式発表のセール価格。'+([o.eligibility,o.restrictions,o.priceNote,o.conditions].find(v=>typeof v==='string'&&v.trim())??'')+' 販売終了：'+jstExpiry(o.saleEnd)+'。空席・諸条件・総額は公式サイトで確認。';
const body=first.length?first.map(o=>brief(o)+'\n'+o.source).join('\n\n'):'開催中として掲載できる公式セールはありません。';
const generic='トビゴロ｜いま安い、まっすぐ行ける。\n\n'+body+'\n\n'+root;
const drafts={generatedAt:now.toISOString(),isDraft:true,editorReviewRequired:true,automaticPosting:false,newsletter:{subject:'トビゴロ｜直行便の公式セール情報',text:generic},line:generic,facebook:generic,instagram:{caption:generic+'\n#トビゴロ #直行便',suggestedImage:'既存OGPを使用。金額を素材に載せる場合は配信直前に有効性を再確認。'},threads:(first[0]?brief(first[0])+'\n':'掲載中の公式セールなし\n')+root,tiktok:{caption:'日本発の直行便を探す｜トビゴロ #トビゴロ #直行便',storyboard:['路線コードを表示','公式セール価格と取得日を区別','空席・総額は公式サイトへ'],mediaGenerated:false}};
await writeFile('dist/dispatch/drafts.json',JSON.stringify(drafts,null,2)+'\n');
const eventItems=first.map(o=>'<item><title>'+esc(offerTitle(o))+'</title><link>'+esc(o.source)+'</link><guid isPermaLink="false">'+esc('tobigoro-offer:'+o.id)+'</guid><description>'+esc(brief(o))+'</description></item>').join('');
await writeFile('dist/feed.xml',xhead+'<rss version="2.0"><channel><title>トビゴロ</title><link>'+root+'</link><description>日本発の直行便と公式セール情報</description><language>ja</language>'+eventItems+'</channel></rss>\n');
console.log(JSON.stringify(metrics));
