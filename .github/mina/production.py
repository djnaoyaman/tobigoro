"""Confirm the candidate and the most recent successful Pages deployment before release."""
import json, os, subprocess
from urllib.request import Request, urlopen
from pathlib import Path
env=os.environ
repo=env['GITHUB_REPOSITORY']
event=json.loads(Path(env['GITHUB_EVENT_PATH']).read_text())
def api(path):
    req=Request('https://api.github.com/repos/'+repo+'/'+path,
                headers={'Authorization':'Bearer '+env['GH_TOKEN'],'Accept':'application/vnd.github+json'})
    with urlopen(req,timeout=30) as res:
        return json.load(res)
def rev(ref):
    return subprocess.check_output(['git','rev-parse',ref],text=True).strip()
head=rev('HEAD')
assert head==env['GITHUB_SHA']
tip=api('branches/main')['commit']['sha']
kind=env['GITHUB_EVENT_NAME']
if kind=='pull_request':
    pr=event['pull_request']
    current=api('pulls/'+str(event['number']))
    base=pr['base']['sha']
    assert current['state']=='open' and current['base']['ref']=='main'
    assert base==tip==current['base']['sha']==rev('HEAD^1'), 'main moved'
    assert pr['head']['sha']==current['head']['sha']==rev('HEAD^2'), 'candidate moved'
elif kind=='push':
    base=event['before']
    assert head==tip==event['after'] and rev('HEAD^1')==base, 'unexpected main history'
elif kind in ('schedule','workflow_dispatch'):
    if env['GITHUB_REF']!='refs/heads/main' or head!=tip:
        raise SystemExit('Only the current main can be republished')
    base=None
else:
    raise SystemExit('Unrecognized publication event')
runs=api('actions/workflows/pages.yml/runs?branch=main&per_page=100')['workflow_runs']
for run in runs:
    if str(run['id'])==env['GITHUB_RUN_ID'] or run['event'] not in ('push','schedule','workflow_dispatch'):
        continue
    if run['head_branch']!='main' or run['path']!='.github/workflows/pages.yml':
        raise SystemExit('Unexpected Pages workflow')
    if run['status']!='completed':
        raise SystemExit('Other Pages release pending: '+run['html_url'])
    result=api('actions/runs/'+str(run['id'])+'/jobs?per_page=100')
    if result['total_count']!=len(result['jobs']):
        raise SystemExit('Incomplete Pages jobs')
    deployed=[j for j in result['jobs'] if j['name']=='deploy' and j['conclusion']=='success']
    if not deployed:
        continue
    if len(deployed)!=1 or run['conclusion']!='success' or deployed[0]['head_sha']!=run['head_sha']:
        raise SystemExit('Unverified last deployment: '+run['html_url'])
    if base is None:
        base=run['head_sha']
    if base!=run['head_sha'] or rev(base)!=base:
        raise SystemExit('Production differs from the expected base')
    print('Production base:',base,run['html_url'],'candidate:',head)
    with open(env['GITHUB_OUTPUT'],'a') as f:
        print('base='+base,file=f)
    break
else:
    raise SystemExit('No successful Pages baseline')
