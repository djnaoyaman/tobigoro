// The government edition index is a permitted source. Never parse fare HTML here.
export const MLIT_INDEX='https://www.mlit.go.jp/koku/koku_tk1_000013.html';
export function latestMlitDirectDocument(html) {
  const heading=html.match(/<h[1-6][^>]*>\s*国際線就航状況\s*<\/h[1-6]>/);
  if(!heading) return null;
  const table=html.slice(heading.index+heading[0].length).match(/<table\b[^>]*>([\s\S]*?)<\/table>/i)?.[1];
  if(!table||!/国際定期便/.test(table)||!/直行便\s*<br\s*\/?>\s*（データ）/i.test(table))return null;
  const rows=[];
  for(const tr of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
    const cells=[...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>m[1]);
    const season=cells[0]?.replace(/<[^>]*>/g,'').replace(/&nbsp;|\s/g,'').normalize('NFKC').match(/^(20\d{2})年(夏|冬)期$/);
    if(!season)continue;
    const cell=cells[4]?.match(/href\s*=\s*["'](\/koku\/content\/[0-9]+\.xlsx)["']/i);
    if(!cell) {
      rows.push({label:season[0],year:Number(season[1]),winter:season[2]==='冬',url:null});
      continue;
    }
    rows.push({label:season[0],year:Number(season[1]),winter:season[2]==='冬',url:new URL(cell[1],MLIT_INDEX).href});
  }
  rows.sort((a,b)=>b.year-a.year||Number(b.winter)-Number(a.winter));
  return rows[0]??null;
}
export async function inspectMlitIndex(knownUrls){
  const checkedAt=new Date().toISOString();
  try{
    const response=await fetch(MLIT_INDEX,{redirect:'error',signal:AbortSignal.timeout(10_000),headers:{'User-Agent':'TOBIGORO-source-check/1.0 (+https://djnaoyaman.github.io/tobigoro/)'}});
    if(!response.ok||!response.headers.get('content-type')?.includes('text/html')) throw new Error('Source is unavailable');
    const chunks=[];let bytes=0;
    const reader=response.body.getReader();
    for(;;) {
      const x=await reader.read();
      if(x.done)break;
      bytes+=x.value.byteLength;
      if(bytes>500_000){await reader.cancel();throw new Error('Edition index grew beyond safe bound');}
      chunks.push(x.value);
    }
    const v=latestMlitDirectDocument(Buffer.concat(chunks).toString('utf8'));
    if(!v?.url) return {source:MLIT_INDEX,checkedAt,outcome:'layout-changed-or-source-missing',reviewQueue:[]};
    return {source:MLIT_INDEX,checkedAt,outcome:'checked',latestEdition:v.label,latestDirectTable:v.url,reviewQueue:knownUrls.includes(v.url)?[]:[{kind:'new-official-route-edition',source:MLIT_INDEX,url:v.url,edition:v.label,publication:'manual review required'}]};
  }catch{return {source:MLIT_INDEX,checkedAt,outcome:'unavailable',reviewQueue:[]};}
}
