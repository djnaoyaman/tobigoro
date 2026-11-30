import { deflateSync } from 'node:zlib';
import { readFile, writeFile } from 'node:fs/promises';

const base = '/tobigoro/';
const canonical = 'https://djnaoyaman.github.io' + base;
const title = 'トビゴロ｜いま安い、まっすぐ行ける。';
const desc = '日本全国の空港から飛ぶ直行便。航空会社の公式セールと日程別の確認価格を分けて掲載します。';
const imageAlt = '生成りの背景に青とライムの直線で描いた、トビゴロの航空券ボード';
const brand = { paper: '#f7f3e7', blue:'#183eff', lime:'#deff52', ink:'#111a38' };
const crc32 = bytes => {
  let crc = 0xffffffff;
  for (const value of bytes) {
    crc ^= value;
    for (let i = 0; i < 8; i++) crc = ((crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)) >>> 0;
  }
  return (crc ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const kind = Buffer.from(type);
  const head = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([kind,data])));
  return Buffer.concat([head,kind,data,crc]);
}
function segment(x,y,x0,y0,x1,y1) {
  const l=Math.hypot(x1-x0,y1-y0);
  const ux=(x1-x0)/l, uy=(y1-y0)/l, dx=x-x0, dy=y-y0;
  const along=dx*ux+dy*uy;
  return along >= -2.5 && along <= l + 2.5 && Math.abs(dx*uy-dy*ux) <= 2.5;
}
export function touchIcon(size=180) {
  // Mirrors site/mark.svg. Opaque lime on all edges lets the browser apply its own mask.
  const rgb = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const ink=rgb(brand.ink), lime=rgb(brand.lime);
  const span = size*3+1;
  const pixels = Buffer.alloc(size*span);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size,0); ihdr.writeUInt32BE(size,4); ihdr[8]=8; ihdr[9]=2;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    let density=0;
    for(let ay=0;ay<4;ay++)for(let ax=0;ax<4;ax++){
      const u=(x+(ax+.5)/4)*48/size,v=(y+(ay+.5)/4)*48/size;
      if(segment(u,v,10,39,37,12)||segment(u,v,17,12,37,12)||segment(u,v,37,12,37,32)) density++;
    }
    for(let c=0;c<3;c++)pixels[y*span+1+x*3+c]=Math.round(lime[c]+(ink[c]-lime[c])*density/16);
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(pixels,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
const html404='<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><meta name="theme-color" content="'+brand.blue+'"><link rel="icon" href="'+base+'mark.svg" type="image/svg+xml"><title>ページが見つかりません｜トビゴロ</title><style>*{box-sizing:border-box}body{margin:0;background:'+brand.paper+';color:'+brand.ink+';font:18px system-ui,sans-serif}main{max-width:42rem;margin:auto;padding:clamp(2rem,10vw,7rem) 1.3rem}h1{font-size:clamp(1.6rem,6vw,3rem);line-height:1.25;margin:.6em 0}strong{display:inline-block;background:'+brand.lime+';font-weight:900;padding:.2em .55em}a{display:inline-block;background:'+brand.blue+';color:#fff;font-weight:700;padding:.75em .9em;border-radius:5px;margin-top:.75em}</style></head><body><main><strong>TOBIGORO / 404</strong><h1>ページが見つかりません</h1><p>リンクが古いか、アドレスが変わった可能性があります。直行便の検索はトップから続けられます。</p><a href="'+base+'#board">航空券・直行便を探す</a></main></body></html>\n';
export async function writeLaunchPack(out,metrics) {
  const primary=out+'/index.html';
  let html=await readFile(primary,'utf8');
  if(!/<\/head\s*>/i.test(html)||!/<\/body\s*>/i.test(html))throw new Error('Invalid launch document head/body');
  const ogPhoto=canonical+'og.png';
  const extra=[
    ['property','og:image:width','1200'],['property','og:image:height','630'],['property','og:image:type','image/png'],
    ['property','og:image:alt',imageAlt],['name','twitter:title',title],['name','twitter:description',desc],
    ['name','twitter:image',ogPhoto],['name','twitter:image:alt',imageAlt]
  ].filter(([,key])=>!html.includes('"'+key+'"')).map(([k,v,x])=>'<meta '+k+'="'+v+'" content="'+x+'">');
  if(!/rel=["']apple-touch-icon["']/i.test(html))extra.push('<link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png">');
  if(!html.includes('application/ld+json'))extra.push('<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@type':'WebSite','name':'トビゴロ','alternateName':'TOBIGORO','url':canonical,'description':desc,'inLanguage':'ja'})+'</script>');
  html=html.replace(/<\/head\s*>/i,extra.join('\n')+'\n</head>');
  if(!/id=["']launch-data-fallback["']/i.test(html)){
    const fallback='<noscript><section id="launch-data-fallback" aria-label="掲載データ"><h2>日本発の直行便を探す</h2><p>公式情報をもとに、日本の'+metrics.coveredOrigins+'空港からの直行区間を掲載しています。JavaScriptを有効にすると、出発空港・行き先・航空会社・予算で絞り込めます。価格や空席は販売元でご確認ください。</p><p><a href="./feed.xml">公式セールのRSS</a> ／ <a href="./data/health.json">掲載データの集計と確認状況</a></p></section></noscript>';
    html=html.replace(/<\/body\s*>/i,fallback+'\n</body>');
  }
  await Promise.all([
    writeFile(primary,html),
    writeFile(out+'/404.html',html404),
    writeFile(out+'/apple-touch-icon.png',touchIcon()),
  ]);
}
