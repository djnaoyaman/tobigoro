import {readFile,writeFile,mkdir} from "node:fs/promises";
const root=process.argv[2]??"dist", out=process.argv[3]??"/tmp/tobigoro-review.html";
const read=n=>readFile(root+"/"+n,"utf8");
let html=await read("index.html");
const [style,app,raw,health,mark]=await Promise.all([read("style.css"),read("app.js"),read("data/catalog.json"),read("data/health.json"),read("mark.svg")]);
const safe=s=>s.replaceAll("<","\\u003c");
const inline=app.replace("byId('feeds').replaceChildren(","if (false) byId('feeds').replaceChildren(").replace(/fetch\('\.\/data\/(catalog|health)\.json'\)/g,(_,kind)=>`Promise.resolve({ok:true,json:async()=>JSON.parse(document.getElementById('review-${kind}').textContent)})`);
html=html.replace(/<link rel="stylesheet" href="\.\/style\.css">/,()=>"<style>"+style+"</style>")
    .replace(/<link rel="icon"[^>]*>/,()=>"<link rel='icon' href='data:image/svg+xml,"+encodeURIComponent(mark)+"'>")
    .replace(/<link rel="alternate"[^>]*>/,"")
    .replace(/<link rel="apple-touch-icon"[^>]*>/,"")
    .replace(/id="share-filter"/,'id="share-filter" hidden')
    .replace(/<script src="\.\/app\.js" defer><\/script>/,"")
    .replace("</body>",()=>'<script type="application/json" id="review-catalog">'+safe(raw)+'</script><script type="application/json" id="review-health">'+safe(health)+'</script><script>'+inline.replace(/<\/script/gi,"<\\/script")+'</script></body>')
    .replace(/<body([^>]*)>/,match=>match+'<p role="note" style="background:#182cc9;color:white;text-align:center;margin:0;padding:.5em;font-size:.9rem">非公開の試作ファイル。表示データは作成時点の記録です。</p>');
await writeFile(out,html);
