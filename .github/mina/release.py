"""Replay the exact live release before changing the route catalog."""
from pathlib import Path
from urllib.request import urlopen,Request
from urllib.parse import quote
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
from datetime import datetime,timezone
import subprocess,sys,os,json,hashlib,time,concurrent.futures
from risk import Page
from publish_guard import sitemap
prefix='https://djnaoyaman.github.io/tobigoro/'
def live(path):
    url=prefix+quote('' if path=='index.html' else path)
    with urlopen(Request(url,headers={'Cache-Control':'no-cache'}),timeout=20) as res:
        assert res.status==200 and res.url==url, path
        return res.read()
def checkout(rev,folder):
    folder.mkdir()
    subprocess.run(['git','--work-tree='+str(folder),'restore','--source='+rev,'--worktree','--','.'],check=True)
    return folder
def build(folder,when,health=None):
    env=dict(os.environ,BUILD_AS_OF=when)
    if health:
        cache=folder/'build-cache'
        cache.mkdir(exist_ok=True)
        if health['sourceChecks']:
            (cache/'source-checks.json').write_text(json.dumps(health['sourceChecks'],ensure_ascii=False))
        if health['editionCheck'] is not None:
            (cache/'review-queue.json').write_text(json.dumps(health['editionCheck'],ensure_ascii=False))
        env['GITHUB_EVENT_NAME']='schedule' if 'lastSuccessfulScheduledRun' in health else 'push'
    subprocess.run(['node','scripts/build.mjs'],cwd=folder,env=env,check=True,timeout=90)
    root=folder/'dist'
    result={p.relative_to(root).as_posix():p.read_bytes() for p in root.rglob('*') if p.is_file()}
    for p in (folder/'site').rglob('*'):
        if p.is_file() and p.relative_to(folder/'site').as_posix()!='index.html':
            assert result[p.relative_to(folder/'site').as_posix()]==p.read_bytes(),p
    return result
def identical(a,b):
    diff=[p for p in a.keys()|b.keys() if a.get(p)!=b.get(p)]
    if diff: raise ValueError('Release mismatch: '+repr(diff[:20]))
def verify_live(folder,minimum=None):
    health=json.loads(live('data/health.json'))
    if minimum:
        assert datetime.fromisoformat(health['builtAt'].replace('Z','+00:00'))>=minimum,'Waiting for new build'
    expected=build(folder,health['builtAt'],health)
    keys=sorted(p for p in expected if not p.startswith('.'))
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        actual=dict(zip(keys,pool.map(live,keys)))
    identical({p:expected[p] for p in keys},actual)
    print('Live release',health['builtAt'],len(keys),'files',flush=True)
    return expected,len(keys)
def compare(old,new):
    assert not old.keys()-new.keys(),'Lost generated file'
    assert sitemap(old['sitemap.xml'])<=sitemap(new['sitemap.xml'])
    assert old['robots.txt']==new['robots.txt']
    assert old['mina-measure.js']==new['mina-measure.js']
    for f in new:
        if f.endswith('.html'):
            a=Page(new[f].decode())
            b=Page(old.get(f,b'').decode())
            if f in old:
                assert (a.canon,a.private(),a.tracking)==(b.canon,b.private(),b.tracking),f
                assert b.ids<=a.ids and b.articles<=a.articles,f
            assert not a.missing(f,prefix,new.keys())-b.missing(f,prefix,old.keys()),f
            assert not (a.fragments-a.targets)-(b.fragments-b.targets),f
    before,after=[json.loads(x['data/catalog.json']) for x in (old,new)]
    for k in ('airports','airlines','routes','offers','history','campaigns','updates','sources'):
        key='code' if k in ('airports','airlines') else 'id'
        ids=lambda db:[r[key] for r in db[k]]
        assert set(ids(before))<=set(ids(after)) and len(set(ids(after)))==len(after[k]),k
        print(k,len(after[k]))
    ET.fromstring(new['feed.xml'])
def run(tmp):
    if '--live' in sys.argv:
        minimum=datetime.fromisoformat(os.environ['STARTED'].replace('Z','+00:00'))
        for i in range(24):
            try:
                _,num=verify_live(checkout('HEAD',tmp/str(i)),minimum)
                print('Public files matching '+os.environ['GITHUB_SHA'][:12]+': '+str(num)+'/'+str(num))
                return
            except (OSError,ValueError,AssertionError) as e:
                print(e,flush=True)
                if i==23: raise
                time.sleep(12)
        raise RuntimeError('No verified deployment')
    base=os.environ['BASE_SHA']
    prev=checkout(base,tmp/'prior')
    if os.environ['GITHUB_EVENT_NAME']=='pull_request':
        old,_=verify_live(prev)
        when=json.loads(old['data/health.json'])['builtAt']
    else:
        when=datetime.now(timezone.utc).isoformat()
        old=build(prev,when)
    new=build(Path.cwd(),when)
    compare(old,new)
    if os.environ['LEVEL']=='4':
        other=build(checkout('HEAD',tmp/'repeat'),when)
        identical(new,other)
        print('Both independent builds match, including generated index and release catalog')
        for key in ['data/catalog.json','index.html']:
            broken=dict(other)
            del broken[key]
            for test in (identical,compare):
                try: test(new,broken)
                except (ValueError,AssertionError): pass
                else: raise RuntimeError('Injected loss passed '+key)
        print('Injected losses rejected')
if __name__=='__main__':
    with TemporaryDirectory() as tmp: run(Path(tmp))
