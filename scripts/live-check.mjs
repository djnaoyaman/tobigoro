import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const base=new URL(process.env.TOBIGORO_TEST_URL??'https://djnaoyaman.github.io/tobigoro/');
const probe=async (path,kind,status=200)=>{
  const u=new URL(path,base);
  const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(25_000)});
  assert.equal(r.status,status,u+' returned status '+r.status);
  assert.ok(r.headers.get('content-type')?.includes(kind),u+' returned unexpected content-type');
  return Buffer.from(await r.arrayBuffer());
};
const [main,data,og,icon,map,feed,missing] = await Promise.all([
  probe('./','text/html'),probe('data/catalog.json','application/json'),probe('og.png','image/png'),
  probe('apple-touch-icon.png','image/png'),probe('sitemap.xml','xml'),probe('feed.xml','xml'),
  probe('launch-check-missing/page','text/html',404)
]);
const html=main.toString();
assert.ok(html.includes('<link rel="canonical" href="'+base.href+'">'));
assert.ok(html.includes('<meta property="og:image" content="'+new URL('og.png',base).href+'">'));
assert.equal(og.readUInt32BE(16),1200);assert.equal(og.readUInt32BE(20),630);
assert.equal(icon.readUInt32BE(16),180);assert.equal(icon.readUInt32BE(20),180);
assert.match(map.toString(),/<urlset\b/);assert.ok(map.includes(base.href));assert.ok(!map.includes('404.html'));
assert.match(feed.toString(),/<rss version="2.0">/);
assert.match(missing.toString(),/ページが見つかりません/);
assert.match(missing.toString(),/href="\/tobigoro\/#board"/);
const catalog=JSON.parse(data.toString());assert.ok(catalog.routes?.length);
const sha=b=>createHash('sha256').update(b).digest('hex');
if(process.env.CHECK_LOCAL_PUBLIC_BYTES==='1'){
  for(const [path, body] of [['index.html',main],['data/catalog.json',data],['og.png',og],['apple-touch-icon.png',icon],['sitemap.xml',map],['feed.xml',feed],['404.html',missing]])
    assert.equal(sha(body),sha(await readFile('dist/'+path)),path+' content differs from the checked build');
}
console.log(JSON.stringify({url:base.href,status:200,custom404:404,routeRecords:catalog.routes.length,htmlHash:sha(main),catalogHash:sha(data),ogHash:sha(og)}));
