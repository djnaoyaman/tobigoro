"""Render local release files at their canonical URLs, with external traffic blocked."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit,unquote,quote
from pathlib import Path
import json,os
from risk import tree,HTML
cfg=json.loads(Path(__file__).with_name('publication.json').read_text())
plan=json.loads((Path(os.environ['RUNNER_TEMP'])/'mina-risk.json').read_text())
root=Path('dist').resolve()
prefix=cfg['site_url']
site=urlsplit(prefix)
def serve(route):
    u=urlsplit(route.request.url)
    if u.netloc!=site.netloc or not u.path.startswith(site.path):
        return route.abort()
    file=(root/unquote(u.path[len(site.path):])).resolve()
    if file.is_dir():file=file/'index.html'
    if not file.is_relative_to(root) or not file.is_file():return route.fulfill(status=404,body='Missing')
    if route.request.resource_type=='media':
        return route.fulfill(status=204,body='')
    route.fulfill(path=file)
def controls(page):
    page.wait_for_function('document.querySelectorAll("#from option").length > 2',timeout=10000)
    airport=page.locator('#from option:not([value=""])').first.get_attribute('value')
    assert airport
    page.select_option('#from',airport)
    assert page.locator('#from').input_value()==airport
    page.wait_for_function('document.querySelectorAll("#destination option").length>1',timeout=6000)
pages=set(['index.html']+cfg['samples'])
pages.update(x.relative_to(root).as_posix() for x in root.rglob('*.html'))
with sync_playwright() as pw:
    for engine,width in [(pw.chromium,1366),(pw.webkit,390)]:
        browser=engine.launch()
        ctx=browser.new_context(viewport={'width':width,'height':860},service_workers='block',reduced_motion='reduce')
        ctx.route('**/*',serve)
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        for p in sorted(pages):
            url=prefix+quote(p.removesuffix('index.html') if Path(p).name=='index.html' else p)
            response=page.goto(url,wait_until='load',timeout=20000)
            assert response and response.ok,(p,response)
            if p==cfg['control'][0]:controls(page)
            assert page.title().strip() and page.locator('body').count(),p
            if p=='index.html' or p in cfg['samples']:
                assert page.locator('body').inner_text().strip(),p
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 2'),('overflow',width,p)
            assert not errors,(p,errors)
        print(engine.name,width,len(pages),'OK',flush=True)
        browser.close()
