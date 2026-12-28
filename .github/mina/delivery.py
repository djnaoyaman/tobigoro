import json, os
from urllib.request import Request, urlopen
env=os.environ
repo=env['GITHUB_REPOSITORY']
def api(path):
    req=Request('https://api.github.com/repos/'+repo+'/'+path,
                headers={'Authorization':'Bearer '+env['GH_TOKEN'],'Accept':'application/vnd.github+json'})
    with urlopen(req,timeout=30) as res:
        return json.load(res)
def confirm_pages(previous=None):
    sha=os.environ['GITHUB_SHA']
    if api('branches/main')['commit']['sha']!=sha:
        raise SystemExit('main moved during public verification')
    runs=api('actions/workflows/pages.yml/runs?branch=main&per_page=20')['workflow_runs']
    run=next(r for r in runs if r['event'] in ('push','schedule','workflow_dispatch'))
    if (run['head_sha']!=sha or str(run['id'])!=os.environ['GITHUB_RUN_ID']
            or str(run['run_attempt'])!=os.environ['GITHUB_RUN_ATTEMPT']
            or run['head_branch']!='main' or run['path']!='.github/workflows/pages.yml'):
        raise SystemExit('Pages release was superseded')
    jobs=api(f"actions/runs/{run['id']}/jobs?filter=latest&per_page=100")['jobs']
    deploy=[j for j in jobs if j['name']=='deploy' and j['conclusion']=='success' and j['head_sha']==sha]
    if len(deploy)!=1:
        raise SystemExit('Missing successful Pages deploy job for '+sha)
    identity=(run['id'],run['run_attempt'],deploy[0]['id'])
    if previous and identity!=previous:
        raise SystemExit('Pages deployment changed during public verification')
    print('Pages published',sha,run['html_url'],flush=True)
    return identity,run['created_at']

identity,started=confirm_pages()
if 'DEPLOY_JOB' in env and env['DEPLOY_JOB']!=str(identity[2]):
    raise SystemExit('Pages job changed during verification')
with open(env['GITHUB_ENV'],'a') as f:
    print('DEPLOY_JOB='+str(identity[2]),file=f)
    print('STARTED='+started,file=f)
