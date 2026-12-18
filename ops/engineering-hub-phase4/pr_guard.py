"""Read-only PR guard. Exact changed-path overlap, not semantic dependency analysis."""
import json, os, subprocess, urllib.request, urllib.parse

def evaluate(base, head, fresh_base, ancestor, mergeable, paths, peers):
    errors=[]
    if base != fresh_base or not ancestor: errors.append("production baseline stale; integrate current production and retest")
    if mergeable is not True: errors.append("GitHub mergeability not confirmed")
    if not paths: errors.append("empty or unavailable diff")
    overlaps=[]
    for p in peers:
        common=sorted(set(paths)&set(p['paths']))
        if common: overlaps.append({'pr':p['number'],'base':p['base'],'paths':common})
    if overlaps: errors.append("overlapping paths in open PRs; coordinate before release")
    return {'ok':not errors,'base':base,'head':head,'errors':errors,'overlaps':overlaps}

def git(*args):
    return subprocess.check_output(['git',*args],text=True).strip()
def api(path):
    url="https://api.github.com/repos/"+os.environ['GITHUB_REPOSITORY']+path
    req=urllib.request.Request(url,headers={'Authorization':'Bearer '+os.environ['GH_TOKEN'],'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'})
    with urllib.request.urlopen(req,timeout=30) as resp: return json.load(resp)
def paged(path,limit=30):
    join='&' if '?' in path else '?'
    result=[]
    for page in range(1,limit+1):
        rows=api(path+join+'per_page=100&page='+str(page))
        if not isinstance(rows,list): raise RuntimeError('invalid GitHub list')
        result.extend(rows)
        if len(rows)<100: return result
    raise RuntimeError('incomplete GitHub pagination; fail closed')
def files(n):
    # GitHub caps PR file listing at 3000. Reject potentially truncated input.
    rows=paged(f'/pulls/{n}/files')
    return sorted({s for x in rows for s in [x['filename'],x.get('previous_filename')] if s})
def main():
    event=json.load(open(os.environ['GITHUB_EVENT_PATH']))
    number=event['number']
    pr=api(f'/pulls/{number}')
    if pr['base']['ref']!='production': raise SystemExit('target must be production')
    head=pr['head']['sha']; base=pr['base']['sha']
    if head!=event['pull_request']['head']['sha']: raise SystemExit('PR advanced; rerun')
    subprocess.run(['git','fetch','--no-tags','origin','production',f'refs/pull/{number}/head'],check=True)
    fresh=git('rev-parse','origin/production')
    ancestor=subprocess.run(['git','merge-base','--is-ancestor',fresh,head]).returncode==0
    paths=files(number)
    peers=[{'number':p['number'],'base':p['base']['ref'],'paths':files(p['number'])} for p in paged('/pulls?state=open') if p['number']!=number]
    out=evaluate(base,head,fresh,ancestor,pr['mergeable'],paths,peers)
    # Re-read head and production after scan; no claim that check freezes them.
    latest=api(f'/pulls/{number}')
    if latest['head']['sha']!=head or latest['base']['sha']!=fresh: out['ok']=False; out['errors'].append('PR baseline changed during scan')
    print(json.dumps(out,indent=2))
    if not out['ok']: raise SystemExit(1)
if __name__=='__main__': main()
