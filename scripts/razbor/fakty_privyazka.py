"""Привязка фактов без фамилии к каталогу после сквозного прогона (15.12.2026): точный family_key названия
в книге и вариантов со скана (site_ref.name_variants) против названий и family_aliases. Только однозначные.
SB=... python3 scripts/razbor/fakty_privyazka.py plan|write"""
import json,os,urllib.request,sys,collections,time
sys.path.insert(0,'scripts'); from lostosetia_families import key
K=os.environ['SB'];U='https://husdrllnbhvspxaaaorx.supabase.co/rest/v1/'
H={'apikey':K,'Authorization':'Bearer '+K,'Content-Type':'application/json'}
OUT='data/razbor/fakty-1512'
def get(p):
    out=[];a=0
    while True:
        for t in range(5):
            try: d=json.load(urllib.request.urlopen(urllib.request.Request(U+p,headers={**H,'Range':f'{a}-{a+999}'}),timeout=60)); break
            except Exception as e: time.sleep(5*(t+1))
        else: raise SystemExit('сеть')
        out+=d;a+=1000
        if len(d)<1000:return out
def plan():
    fam=get('families?select=id,name&order=id'); al=get('family_aliases?select=family_id,alias,alias_key&order=alias')
    idx=collections.defaultdict(set)
    for f in fam: idx[key(f['name'])].add(f['id'])
    for a in al: idx[a['alias_key'] or key(a['alias'])].add(a['family_id'])
    bf=json.load(open(os.path.expanduser('~/ironkarta-backups/book_facts_before_fakty_2026-12-15.json')))
    st=collections.Counter(); res=[]; ex=collections.Counter()
    for f in bf:
        if f['family_id'] or f['status'] not in ('scan_checked','second_pass','quote_found') or f['kind'] not in ('migration','event','monument','village'): continue
        vs=[f['family_name_in_book']]+list((f.get('site_ref') or {}).get('name_variants') or [])
        ids=set()
        for v in vs:
            if v: ids|=idx.get(key(v),set())
        r='one' if len(ids)==1 else 'many' if ids else 'none'
        st[(f['status'],r)]+=1
        if r=='one': res.append({'id':f['id'],'family_id':ids.pop(),'name':f['family_name_in_book'],'status':f['status']})
        elif r=='none': ex[f['family_name_in_book']]+=1
    print(sorted(st.items())); print(ex.most_common(30))
    json.dump(res,open(f'{OUT}/privyazka.json','w'),ensure_ascii=False)
def write():
    n=0
    for r in json.load(open(f'{OUT}/privyazka.json')):
        body={'family_id':r['family_id']}
        urllib.request.urlopen(urllib.request.Request(U+f"book_facts?id=eq.{r['id']}&family_id=is.null",data=json.dumps(body).encode(),headers={**H,'Prefer':'return=minimal'},method='PATCH'),timeout=60); n+=1
    print('привязано',n)
{'plan':plan,'write':write}[sys.argv[1]]()
