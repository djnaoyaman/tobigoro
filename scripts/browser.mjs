import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve,extname,sep } from 'node:path';
import { pathToFileURL } from 'node:url';
const pw=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
let server,url=process.env.TOBIGORO_TEST_URL;
if(!url){
  const root=resolve('dist');
  const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.xml':'application/xml','.txt':'text/plain'};
  server=createServer(async(req,res)=>{
    try{
      const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      if(!p.startsWith('/tobigoro/'))throw new Error();
      let file=resolve(root,p.slice('/tobigoro/'.length));
      if(file!==root&&!file.startsWith(root+sep))throw new Error();
      if((await stat(file)).isDirectory())file=resolve(file,'index.html');
      const data=await readFile(file);
      res.writeHead(200,{'content-type':types[extname(file)]??'application/octet-stream'});
      res.end(data);
    }catch{
      const body=await readFile(root+'/404.html').catch(()=>Buffer.from('Page not found'));
      res.writeHead(404,{'content-type':'text/html; charset=utf-8'});res.end(body);
    }
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  url='http://127.0.0.1:'+server.address().port+'/tobigoro/';
}
try{
  const catalog=await (await fetch(new URL('data/catalog.json',url))).json();
  const firstRoute=catalog.routes[0];
  const airCode=firstRoute.from, destination=firstRoute.to, carrier=firstRoute.airline;
  const allowedDestinations=[...new Set([...catalog.routes,...catalog.offers]
    .filter(r=>r.from===airCode && (catalog.routes.includes(r) ||
      (Date.parse(r.saleStart)<=Date.now() && Date.parse(r.saleEnd)>=Date.now())))
    .map(r=>r.to))].sort();
  const bad=[];
  const checkExtraneous=page=>page.on('response',r=>{if(new URL(r.url()).origin===new URL(url).origin&&r.status()>=400) bad.push(r.status()+' '+r.url());});
  for(const name of (process.env.BROWSERS??'chromium,webkit').split(',')){
    const executablePath=process.env[name.toUpperCase()+'_EXECUTABLE_PATH'];
    const b=await pw[name].launch({...(executablePath?{executablePath}:{}),...(name==='chromium'?{args:['--no-sandbox']}:{}),headless:true});
    try{
      for(const width of [320,390,1440]){
        const p=await b.newPage({viewport:{width,height:844},hasTouch:width<500,isMobile:width<500,reducedMotion:'reduce'});
        const errors=[];
        p.on('pageerror',e=>errors.push(e.message));checkExtraneous(p);
        const ready=p.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/data/catalog.json')&&r.ok());
        await p.goto(url,{waitUntil:'domcontentloaded'});await ready;
        assert.match(await p.title(),/トビゴロ/);
        assert.equal(await p.locator('html').getAttribute('lang'),'ja');
        assert.ok(await p.locator('main').isVisible());
        assert.match(await p.locator('.hero-copy').innerText(),/日本発の直行便だけ.*[\s\S]*乗り継ぎ便は載せません/);
        assert.match(await p.locator('#board .intro').innerText(),/公式セール.*搭乗日を指定/);
        const from=p.locator('#from');
        await from.locator('option[value="'+airCode+'"]').waitFor({state:'attached',timeout:10_000});
        await from.selectOption(airCode);
        assert.equal(await from.inputValue(),airCode);
        assert.equal(await p.locator('#count-routes').innerText(),new Intl.NumberFormat('ja-JP').format(catalog.coverage.directionalMarkets));
        const routes=p.locator('#route-results .route-group .flight');
        await routes.first().waitFor({timeout:5_000});
        assert.ok((await routes.allTextContents()).every(x=>x.startsWith(airCode+' ')),'origin filter did not limit route rows');
        const choices=field=>p.locator(field+' option').evaluateAll(items=>items.map(x=>x.value).filter(Boolean).sort());
        assert.deepEqual(await choices('#destination'),allowedDestinations,'destination list must equal routes from the selected origin');
        await p.locator('#destination').selectOption(destination);
        assert.equal(await p.locator('#destination').inputValue(),destination);
        assert.equal(new URL(p.url()).searchParams.get('q'),destination);
        assert.ok((await choices('#carrier')).includes(carrier));
        const incompatible=catalog.routes.find(r=>r.from!==airCode&&!allowedDestinations.includes(r.to));
        assert.ok(incompatible && !(await choices('#destination')).includes(incompatible.to));
        await p.locator('#carrier').selectOption(carrier);
        assert.ok((await routes.allTextContents()).every(x=>x.startsWith(airCode+' ')));
        const chosenScope=firstRoute.scope;
        if(chosenScope) {
          const otherScope=chosenScope==='domestic'?'international':'domestic';
          assert.equal(await p.locator('input[name=scope][value="'+otherScope+'"]').isEnabled(),false);
        }
        await p.locator('#budget').selectOption('5000');
        assert.equal(await p.locator('#destination').inputValue(),destination,'budget must not hide valid routes');
        const reset=p.locator('button[type="reset"]');
        if(width<500)await reset.tap();else await reset.click();
        await p.waitForFunction(()=>!document.querySelector('#destination').value&&!new URLSearchParams(location.search).has('from'));
        assert.equal(await p.locator('#carrier').inputValue(),'');
        await routes.first().waitFor({timeout:5_000});
        assert.equal(new URL(p.url()).searchParams.has('from'),false);
        const metrics=await p.evaluate(()=>({page:document.documentElement.scrollWidth, viewport:innerWidth}));
        assert.ok(metrics.page<=metrics.viewport+1, name+' '+width+' has horizontal overflow: '+JSON.stringify(metrics));
        assert.equal(errors.length,0,errors.join('\n'));
        assert.equal(bad.length,0,bad.join('\n'));
        await p.close();
        console.log(name+' '+width+'px: header, no overflow, live local data, form interaction');
      }
        const resume=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
      const saved=new URL(url);
      saved.searchParams.set('from',airCode);
      saved.searchParams.set('q',firstRoute.destination); // legacy shared links used names, not IDs
      saved.hash='board';
      await resume.goto(saved.href,{waitUntil:'domcontentloaded'});
      const visibleRoutes=resume.locator('#route-results .route-group .flight');
      await visibleRoutes.first().waitFor({timeout:5_000});
      assert.equal(await resume.locator('#from').inputValue(),airCode);
      assert.equal(await resume.locator('#destination').inputValue(),destination);
      assert.ok((await visibleRoutes.allTextContents()).every(x=>x.startsWith(airCode+' ')));
      await resume.reload({waitUntil:'domcontentloaded'});
      await visibleRoutes.first().waitFor({timeout:5_000});
      assert.equal(await resume.locator('#from').inputValue(),airCode);
      assert.equal(await resume.locator('#destination').inputValue(),destination);
      assert.equal(new URL(resume.url()).hash,'#board');
      const missing=await resume.goto(new URL('this-page-does-not-exist/verify-deep-path',url).href);
      assert.equal(missing?.status(),404);
      assert.equal(await resume.getByRole('heading',{name:'ページが見つかりません'}).count(),1);
      const home=resume.getByRole('link',{name:'航空券・直行便を探す'});
      await home.tap();
      await visibleRoutes.first().waitFor({timeout:5_000});
      assert.equal(new URL(resume.url()).pathname,'/tobigoro/');
      assert.equal(new URL(resume.url()).hash,'#board');
      await resume.close();
      const noJs=await b.newPage({javaScriptEnabled:false,viewport:{width:390,height:844}});
      await noJs.goto(url);
      assert.ok(await noJs.locator('#launch-data-fallback').isVisible());
      assert.ok(await noJs.locator('#launch-data-fallback a[href="./feed.xml"]').isVisible());
      assert.equal(await noJs.locator('#offers article').count(),0);
      await noJs.close();
      console.log(name+' 390px: shared URL/reload, real 404 recovery, no-JS fallback');
      const failure=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
      await failure.route('**/data/catalog.json',r=>r.fulfill({status:503,body:'test unavailable'}));
      await failure.goto(url,{waitUntil:'domcontentloaded'});
      await failure.locator('#data-warning').waitFor({state:'visible',timeout:10_000});
      assert.equal(await failure.locator('#offers article').count(),0);
      await failure.close();
      console.log(name+' 390px: unavailable data does not show unverified fares');
    }finally{await b.close();}
  }
}finally{if(server)server.close();}
