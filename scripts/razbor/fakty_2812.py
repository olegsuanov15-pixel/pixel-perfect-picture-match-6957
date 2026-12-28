"""Шаг 6 (задание владельца 28.12.2026, «да» 28.12, предел $6): факты из текста книг для 225 фамилий из списка 1284,
у которых в книгах есть текст о роде, а пар «фамилия + страница» ещё нет в book_facts (в любом статусе).
Конвейер тот же, что у fakty_b1812.py (18.12): extract p1/p2 -> check -> second -> scan30 по блокам (порог <= 2)
-> scanall при непрохождении -> load. Свой журнал data/razbor/fakty-2812/rashod.json, стоп при выходе за предел.
Источники: книги библиотеки, кроме переписей, реестра АС-ИР, «Потерянной Осетии», списков Челехсаты (с. 866–871,
885–905), Цагаевой (разобрана в шаге 5), Тменова (только памятники) и Блиева–Бзарова (только общий фон).
  python3 -I scripts/razbor/fakty_2812.py build   вход pages.json (нужен SB в окружении)
  python3 -I scripts/razbor/fakty_2812.py plan
  ANTHROPIC_API_KEY=... SB=... venv/python -I scripts/razbor/fakty_2812.py extract p1|p2 | check | second | scan30 KIND | load write
Ключи только в переменных окружения."""
import json, os, re, sys, random, collections, urllib.request
sys.path.insert(0, 'scripts'); sys.path.insert(0, 'scripts/razbor')
import fakty_1512 as F
import fakty_1712 as G

OUT = 'data/razbor/fakty-2812'; BUDGET = 6.00; MODEL = 'claude-sonnet-5-5'
KINDS = ('origin', 'kinship', 'village', 'person')
CHELEKHSATY = '26dcb507-59cb-4169-af1e-da0ce809b04d'
TSAGAEVA = ('0c3ee87d-46d4-4d1c-9d75-61a8f6089da7', '500a986f-ec36-4499-8a92-5d45ebe2e7c0')
F.DOCS.update({k: v for k, v in G.F.DOCS.items()})

# --- журнал расходов части Б ---
def ledger():
    p = f'{OUT}/rashod.json'
    return json.load(open(p)) if os.path.exists(p) else {'steps': [], 'total': 0.0, 'budget': BUDGET}
def spend(step, cost, usage):
    l = ledger(); l['steps'].append({'step': step, 'cost': round(cost, 4), 'usage': usage}); l['total'] = round(l['total'] + cost, 4)
    json.dump(l, open(f'{OUT}/rashod.json', 'w'), ensure_ascii=False, indent=1); print(f'{step}: ${cost:.2f}, всего ${l["total"]:.2f} из ${BUDGET:.2f}')
def guard(estimate, step):
    t = ledger()['total']
    if t + estimate > BUDGET: raise SystemExit(f'{step}: оценка ${estimate:.2f}, потрачено ${t:.2f}, выйдет за ${BUDGET:.2f}. Стоп.')
    print(f'{step}: оценка ${estimate:.2f}, потрачено ${t:.2f}')
F.spend = spend; F.guard = guard; F.OUT = OUT

KIND_RU = {
    'origin': 'origin — происхождение этой фамилии: от кого (предок, другая фамилия), откуда пришли, как образовалась; сюда же: к какому колену, роду или обществу источник относит фамилию. Предание годится, если источник его приводит; разные версии выписывай отдельными фактами',
    'kinship': 'kinship — родство этой фамилии с другой фамилией, которое источник называет прямо (æрвадæлтæ, «родственные», «произошли от», «ветвь», «от одного предка»)',
    'village': 'village — село или место, которое источник прямо связывает с этой фамилией (основали, жили, родовое, переселились туда, названо по фамилии)',
    'person': 'person — человек этой фамилии, известный общественно значимым (исторический деятель, военный, учёный, врач, педагог, писатель, артист, спортсмен, священник, общественный деятель, основатель рода). Не годится: информант, рассказчик, проситель, житель из списка или переписи, частное лицо, которое может быть живо, человек, известный судом или преступлением',
}
SYSTEM = """Ты выписываешь факты об осетинских фамилиях из страниц книги для редакционной базы. Правила:
- Только о фамилиях из списка в запросе. Только то, что прямо написано на этих страницах. Не додумывай, не обобщай, не используй знания вне текста.
- Каждый факт подтверждается дословной цитатой: точная подстрока текста страницы, как есть, с ошибками распознавания, 1–3 предложения, не длиннее 600 знаков. Не исправляй и не сокращай внутри цитаты. Цитата должна содержать всё, что сказано в summary (звания, годы, награды, названия).
- printed_page — печатный номер страницы, на которой стоит цитата (из пометки [стр. N]).
- family — фамилия из списка, ровно как в списке.
- summary — одна короткая фраза по-русски, без длинного тире «—», пересказ цитаты без новых сведений. Пометки источника («по преданию», «по другой версии») сохраняй.
- Для kinship: related — другая фамилия во множественном числе, именительный падеж; relation — «от», «ветвь» или «родственны».
- Для person: person — имя как в источнике; years — годы жизни из цитаты или null.
- Не выписывай имена людей из переписей и списков, суды и преступления.
- Если ничего подходящего нет, верни пустой список.
Ответ — только JSON: {"facts":[{"kind":"...","family":"...","summary":"...","quote":"...","printed_page":"...","related":null,"relation":null,"person":null,"years":null}]}"""

def data():
    return json.load(open(f'{OUT}/pages.json'))

def offsets(pages):
    off = collections.defaultdict(collections.Counter)
    for p in pages:
        if p['printed'] and str(p['printed']).isdigit(): off[p['doc']][int(p['printed']) - p['idx']] += 1
    return {d: c.most_common(1)[0][0] for d, c in off.items()}

def printed(p, off):
    if p['printed']: return str(p['printed'])
    return str(p['idx'] + off.get(p['doc'], 1))

def kinds_for(doc):
    if doc == CHELEKHSATY: return ['person']
    if doc in TSAGAEVA: return ['village']
    return list(KINDS)

def chunks():
    d = data(); fams = d['families']; pages = [p for p in d['pages'] if not p['low']]
    off = offsets(d['pages'])
    rank = {f: i for i, f in enumerate(sorted(fams, key=lambda f: -fams[f]['chars']))}
    out, cur, size = [], [], 0
    for p in sorted(pages, key=lambda p: (p['doc'], min(rank[f] for f in p['targets']) // 40, p['idx'])):
        if cur and (p['doc'] != cur[-1]['doc'] or size > 8000 or min(rank[f] for f in p['targets']) // 40 != min(rank[f] for f in cur[-1]['targets']) // 40):
            out.append(cur); cur, size = [], 0
        cur.append({**p, 'pp': printed(p, off)}); size += len(p['text'])
    if cur: out.append(cur)
    res = []
    for ch in out:
        tg = sorted({f for p in ch for f in p['targets']}, key=lambda f: rank[f])
        res.append({'id': f"{ch[0]['doc'][:8]}_{ch[0]['idx']:04d}", 'doc': ch[0]['doc'], 'pages': ch, 'targets': tg, 'prio': min(rank[f] for f in tg)})
    return sorted(res, key=lambda c: c['prio']), fams

def request(c, fams):
    text = '\n\n'.join(f"[стр. {p['pp']}] (индекс {p['idx']})\n{p['text']}" for p in c['pages'])
    ask = ('Фамилии: ' + ', '.join(fams[f]['name'] for f in c['targets']) + '\n\nВыпиши факты только этих видов:\n'
           + '\n'.join('- ' + KIND_RU[k] for k in kinds_for(c['doc'])) + f'\n\nСтраницы:\n{text}')
    return {'model': MODEL, 'max_tokens': 3000, 'thinking': {'type': 'between_tools'},
            'system': [{'type': 'text', 'text': SYSTEM, 'cache_control': {'type': 'ephemeral'}}],
            'messages': [{'role': 'user', 'content': ask}]}

def parts():
    cs, fams = chunks(); half = len(cs) // 2
    return {'p1': cs[:half], 'p2': cs[half:]}, fams

def plan():
    ps, fams = parts(); res = {}
    for name, cs in ps.items():
        chars = sum(len(json.dumps(request(c, fams)['messages'], ensure_ascii=False)) for c in cs)
        tin = chars / 1.88
        res[name] = {'requests': len(cs), 'families': len({f for c in cs for f in c['targets']}), 'input_tokens': int(tin),
                     'expected_usd': round(tin / 1e6 + len(cs) * 600 * 5 / 1e6, 2), 'worst_usd': round(tin / 1e6 + len(cs) * 3000 * 5 / 1e6, 2)}
    json.dump(res, open(f'{OUT}/plan.json', 'w'), ensure_ascii=False, indent=1); print(json.dumps(res, ensure_ascii=False))

def extract(part):
    ps, fams = parts()
    if part == 'p3':  # куски без разобранного ответа (обрезка по длине): ещё раз с большим лимитом
        bad = {k for q in ('p1', 'p2') for k, v in json.load(open(f'{OUT}/extract_{q}.json'))['results'].items() if v is None}
        cs = [c for q in ('p1', 'p2') for c in ps[q] if c['id'] in bad]; est = len(cs) * 0.012
    else:
        cs = ps[part]; est = json.load(open(f'{OUT}/plan.json'))[part]['expected_usd']
    guard(est, f'extract_{part}')
    reqs = [{'custom_id': c['id'], 'params': {**request(c, fams), **({'max_tokens': 10000} if part == 'p3' else {})}} for c in cs]
    texts = F.run_batch(reqs, f'extract_{part}')
    res = {}
    for cid, t in texts.items():
        try: res[cid] = json.loads(t[t.index('{'):t.rindex('}') + 1]).get('facts', [])
        except Exception: res[cid] = None
    json.dump({'results': res, 'missing': [c['id'] for c in cs if c['id'] not in texts]}, open(f'{OUT}/extract_{part}.json', 'w'), ensure_ascii=False, indent=1)
    print(part, 'ответов', len(texts), 'из', len(cs), 'фактов', sum(len(v or []) for v in res.values()), 'не разобрано', sum(1 for v in res.values() if v is None))

# --- проверка цитаты кодом ---
n2 = lambda t: re.sub(r'\s+', ' ', re.sub(r'(\w)[-­]\s*\n\s*(\w)', r'\1\2', (t or '').replace('­', ''))).strip().lower().replace('ё', 'е')
def stem(name):
    n = name.lower().replace('ё', 'е')
    return n[:max(4, len(n) - 3)]

def check():
    cs, fams = chunks(); byid = {c['id']: c for c in cs}; byname = {fams[f]['name']: f for f in fams}
    rows, st = [], collections.Counter()
    for part in ('p1', 'p2', 'p3'):
        if not os.path.exists(f'{OUT}/extract_{part}.json'): continue
        for cid, facts in json.load(open(f'{OUT}/extract_{part}.json'))['results'].items():
            c = byid[cid]
            for k, f in enumerate(facts or []):
                st['всего'] += 1
                fid = byname.get((f.get('family') or '').strip())
                why = None
                if f.get('kind') not in kinds_for(c['doc']): why = 'вид не для этой книги'
                elif not fid or fid not in c['targets']: why = 'фамилия не из списка'
                q = n2(f.get('quote'))
                hit = next((p for p in c['pages'] if q and q in n2(p['text'])), None) if not why else None
                if not why and not hit: why = 'цитаты нет на странице'
                if not why and stem(fams[fid]['name']) not in q: why = 'фамилии нет в цитате'
                if not why and '—' in (f.get('summary') or ''): f['summary'] = re.sub(r'\s*—\s*', ', ', f['summary'])
                if why: st[why] += 1; continue
                rows.append({'id': f'{cid}_{k:02d}', 'family_id': fid, 'family': fams[fid]['name'], 'kind': f['kind'], 'summary': f.get('summary') or '',
                             'quote': f['quote'].strip(), 'source_document_id': c['doc'], 'source_page_index': hit['idx'], 'printed_page': hit['pp'],
                             'related': f.get('related'), 'relation': f.get('relation'), 'person': f.get('person'), 'years': f.get('years')})
    seen, keep = set(), []
    for r in rows:
        key = (r['family_id'], r['kind'], n2(r['quote'])[:150])
        if key in seen: st['повтор'] += 1; continue
        seen.add(key); keep.append(r)
    json.dump(keep, open(f'{OUT}/checked.json', 'w'), ensure_ascii=False, indent=1)
    print(dict(st), 'прошли кодом', len(keep), collections.Counter(r['kind'] for r in keep), 'фамилий', len({r['family_id'] for r in keep}))

VILLAGE = """Ты редактор. Для каждого факта о селе или месте рода проверь по одной лишь цитате:
1) ok: цитата прямо связывает село или место с этой фамилией (family): основали, жили, родовое, переселились туда, названо по фамилии. Не годится: имена из переписи, просто перечень сёл без фамилии, догадка, суд и преступления;
2) line: одна фраза простым языком, пересказ цитаты без добавлений, без длинного тире «—»;
3) village: название села или места как в цитате, в именительном падеже, или null;
4) living: названо ли по имени частное лицо, которое может быть живо сейчас.
Ответ только JSON: {"verdicts":[{"id":"...","ok":true|false,"reason":"коротко","line":"...","village":"..."|null,"living":true|false}]}"""
PROMPTS = {**G.PROMPTS, 'village': VILLAGE}

def second():
    rows = json.load(open(f'{OUT}/checked.json'))
    guard(len(rows) * 0.0013, 'second')
    reqs = []
    for kind in KINDS:
        rk = [r for r in rows if r['kind'] == kind]
        for k in range(0, len(rk), 20):
            text = '\n\n'.join(json.dumps({'id': f['id'], 'family': f['family'], 'summary': f['summary'], 'quote': f['quote']}, ensure_ascii=False) for f in rk[k:k+20])
            reqs.append({'custom_id': f'{kind}_{k:05d}', 'params': {'model': MODEL, 'max_tokens': 6000, 'thinking': {'type': 'between_tools'}, 'system': PROMPTS[kind], 'messages': [{'role': 'user', 'content': 'Факты:\n\n' + text}]}})
    v = F.verdicts(F.run_batch(reqs, 'second').values())
    json.dump(v, open(f'{OUT}/second.json', 'w'), ensure_ascii=False, indent=1)
    print('вердиктов', len(v), 'из', len(rows), 'да', sum(1 for x in v.values() if x.get('ok') and not x.get('living')))

def passed(kind=None):
    v = json.load(open(f'{OUT}/second.json'))
    return [{**r, 'v': v[r['id']]} for r in json.load(open(f'{OUT}/checked.json'))
            if (kind is None or r['kind'] == kind) and v.get(r['id'], {}).get('ok') and not v[r['id']].get('living')]

def shown(r):
    v = r['v']
    if r['kind'] == 'person': return f"{v.get('person') or r.get('person')}{', ' + v['years'] if v.get('years') else ''}: {v.get('line')}"
    s = v.get('line') or ''
    if r['kind'] in ('origin', 'kinship') and v.get('related'): s += f" (родство: {r['family']} {v.get('relation')} {v['related']})"
    return s

ASK = G.ASK
BLOCK = {**G.BLOCK, 'village': ('Места рода', 'источник прямо связывает это место с фамилией.')}

def scan30(kind, mode=''):
    import anthropic
    from concurrent.futures import ThreadPoolExecutor
    rows = passed(kind)
    if mode == 'confirmed':  # контроль после полной сверки: выборка только из подтверждённых
        full = json.load(open(f'{OUT}/scanall_{kind}.json')); rows = [r for r in rows if full.get(r['id'], {}).get('found') and full[r['id']].get('meaning_ok')]
    guard(min(30, len(rows)) * 0.012, f'scan30_{kind}{mode}')
    random.seed(281220 + KINDS.index(kind) + (7 if mode else 0)); sample = random.sample(rows, min(30, len(rows))); u = {'input': 0, 'output': 0}
    c = anthropic.Anthropic()
    def one(f):
        b, extra = BLOCK[kind]
        f2 = {**f, 'family_name_in_book': f['family']}
        m = c.messages.create(model=MODEL, max_tokens=1500, extra_body={'thinking': {'type': 'between_tools'}},
            messages=[{'role': 'user', 'content': F.images(f2) + [{'type': 'text', 'text': ASK.format(family=f['family'], block=b, shown=shown(f), quote=f['quote'], extra=extra)}]}])
        u['input'] += m.usage.input_tokens; u['output'] += m.usage.output_tokens
        t = ''.join(x.text for x in m.content if x.type == 'text')
        try: x = json.loads(t[t.index('{'):t.rindex('}') + 1])
        except Exception: x = {'found': False, 'raw': t[:300]}
        return {'id': f['id'], 'doc': F.DOCS[f['source_document_id']][0], 'scan_page': f['source_page_index'] + F.DOCS[f['source_document_id']][1], 'printed_page': f['printed_page'], 'family': f['family'], 'shown': shown(f), 'quote': f['quote'], **x}
    with ThreadPoolExecutor(6) as ex: res = list(ex.map(one, sample))
    spend(f'scan30_{kind}{mode}', u['input'] * 2 / 1e6 + u['output'] * 10 / 1e6, u)
    errs = [r for r in res if not (r.get('found') and r.get('meaning_ok'))]
    json.dump({'items': res, 'errors': len(errs), 'passed': len(errs) <= 2}, open(f'{OUT}/scan30_{kind}{"_" + mode if mode else ""}.json', 'w'), ensure_ascii=False, indent=1)
    for r in errs: print('  ОШИБКА', r['doc'], r['printed_page'], r['family'], 'не найдена' if not r.get('found') else r.get('meaning_error'))
    print(kind, 'выборка', len(res), 'ошибок', len(errs), 'ПОРОГ ПРОЙДЕН' if len(errs) <= 2 else 'ПОРОГ НЕ ПРОЙДЕН')

# --- подпись не шире цитаты (src/lib/podpis.ts, тот же код, что у сайта и e2e/lyudi-podpis.mjs) ---
def podpis(rows):
    import subprocess, tempfile
    data = [{'id': r['id'], 'person': r['v'].get('person') or r.get('person'), 'years': r['v'].get('years'), 'summary': G.DASH(r['v'].get('line')), 'quote': r['quote'], 'family_name': r['family']} for r in rows]
    tf = tempfile.NamedTemporaryFile('w', suffix='.json', delete=False); json.dump(data, tf, ensure_ascii=False); tf.close()
    js = ("import {podpisCheloveka} from '" + os.path.abspath('src/lib/podpis.ts') + "'; import fs from 'fs';"
          "const d=JSON.parse(fs.readFileSync(process.argv[1],'utf8')); const o={}; for (const f of d) o[f.id]=podpisCheloveka(f); console.log(JSON.stringify(o));")
    out = subprocess.run(['node', '--input-type=module', '-e', js, tf.name], capture_output=True, text=True, check=True).stdout
    return json.loads(out)

# Прошли скан, но сняты при чтении 28.12.2026 (фамилия, вид, начало строки): в список владельцу, на сайт не идут.
SNYATO = {
    ('Саралиевы', 'origin', 'Саралиевы по происхождению относятся к т'): 'чеченский тайп: возможно, однофамильцы из другого народа',
    ('Добриевы', 'kinship', 'Генеалогия фамилии Добриевых из рода Кар'): 'Картоевы, ингушский род: возможно, однофамильцы из другого народа',
    ('Дадаевы', 'person', 'художник'): 'книга о другом народе (Генеалогия народов Кавказа, 9): возможно, однофамилец',
    ('Бестаевы', 'person', 'председатель правления осетинской общины'): 'вероятно, живой частный человек',
    ('Бестаевы', 'person', 'актриса театра и кино'): 'повтор: Татьяна Владимировна Бестаева уже есть полной строкой',
}

def load(mode='dry'):
    """Прошедшие блоки (выборка 30 со сканом не больше 2 ошибок) -> published; не прошедшие -> second_pass, на сайт не идут."""
    idx, fams = G.fam_index(); st = collections.Counter(); ins = []
    have = {(r['family_id'], r['kind'], n2(r['quote'])[:150]) for r in F.get('book_facts?select=family_id,kind,quote&kind=in.(origin,kinship,village,person)')}
    for kind in KINDS:
        s = json.load(open(f'{OUT}/scan30_{kind}.json')) if os.path.exists(f'{OUT}/scan30_{kind}.json') else {'passed': False}
        rows = passed(kind)
        full = json.load(open(f'{OUT}/scanall_{kind}.json')) if not s['passed'] and os.path.exists(f'{OUT}/scanall_{kind}.json') else None
        # Блок меньше 30: «выборка» сверила со сканом каждый факт. Не прошёл порог: выходят только подтверждённые сканом.
        whole = not s['passed'] and len(s.get('items', [])) == len(rows)
        bad = podpis(rows) if kind == 'person' else {}
        drop = set()
        for f in (f'{OUT}/scan30_{kind}.json', f'{OUT}/scan30_{kind}_confirmed.json'):
            if os.path.exists(f): drop |= {x['id'] for x in json.load(open(f))['items'] if not (x.get('found') and x.get('meaning_ok'))}
        for r in rows:
            v = r['v']
            if r['id'] in drop: st[f'{kind}: ошибка в выборке со сканом'] += 1; continue
            if (r['family_id'], kind, n2(r['quote'])[:150]) in have: st[f'{kind}: уже есть'] += 1; continue
            ref = {'pipeline': f'fakty-2812/{kind}', 'summary_model': r['summary'], 'quote_only': False, 'scan30': s.get('errors')}
            line = G.DASH(v.get('line'))[:400]
            status = 'published' if s['passed'] or whole else 'second_pass'
            if whole: ref['scanall'] = 'сверено со сканом каждое 28.12.2026 (блок меньше 30)'
            if full is not None:
                x = full.get(r['id'], {})
                ctl = json.load(open(f'{OUT}/scan30_{kind}_confirmed.json')) if os.path.exists(f'{OUT}/scan30_{kind}_confirmed.json') else {'passed': False}
                if x.get('found') and x.get('meaning_ok'): status = 'published' if ctl['passed'] else 'second_pass'; ref['scanall'] = 'сверено со сканом целиком 28.12.2026'
                else: st[f'{kind}: снято полной сверкой'] += 1; continue
            if kind == 'person':
                ref.update({'person': G.DASH(v.get('person') or r.get('person')), 'years': v.get('years')})
                if bad.get(r['id']): status = 'second_pass'; ref['podpis'] = bad[r['id']]; st['person: подпись шире цитаты'] += 1
            elif kind in ('origin', 'kinship'):
                rel = G.match(idx, v.get('related')) if v.get('related') else None
                if rel == r['family_id']: rel = None
                if kind == 'kinship' and not rel: st['kinship: нет второй фамилии в каталоге'] += 1; continue
                ref.update({'related_family_id': rel, 'relation': v.get('relation') if rel else None, 'related_name': v.get('related')})
            elif kind == 'village':
                ref['village'] = v.get('village')
            why = SNYATO.get((r['family'], kind, line[:40]))
            if why and status == 'published': status = 'second_pass'; ref['snyato'] = why; st[f'{kind}: снято при чтении'] += 1
            if status == 'published': ref['published'] = '2026-12-28'
            ins.append({'family_id': r['family_id'], 'family_name_in_book': r['family'], 'kind': kind, 'summary': line, 'quote': r['quote'],
                        'source_document_id': r['source_document_id'], 'printed_page': str(r['printed_page'])[:20], 'source_page_index': r['source_page_index'],
                        'status': status, 'loaded_from': 'fakty-2812', 'site_ref': ref})
            st[f'{kind}: {status}'] += 1
    print(dict(st), 'фамилий с опубликованным', len({x['family_id'] for x in ins if x['status'] == 'published'}))
    json.dump(ins, open(f'{OUT}/load_{mode}.json', 'w'), ensure_ascii=False, indent=1)
    if mode != 'write': return
    b = os.path.expanduser('~/ironkarta-backups/fakty-2812'); os.makedirs(b, exist_ok=True)
    json.dump(F.get('book_facts?select=*&loaded_from=eq.fakty-2812'), open(f'{b}/book_facts_fakty-2812_before.json', 'w'), ensure_ascii=False)
    ok = 0
    for k in range(0, len(ins), 50):
        for x in ins[k:k+50]:
            try:
                urllib.request.urlopen(urllib.request.Request(f'{F.URL}/rest/v1/book_facts', data=json.dumps(x).encode(), headers={**F.H(), 'Prefer': 'return=minimal'}, method='POST'), timeout=60); ok += 1
            except urllib.error.HTTPError as e:
                st[f'ошибка {e.code}'] += 1
    print('записано', ok, dict(st))

# --- полная сверка со сканом для блоков, не прошедших выборку 30 ---
ASKALL = {**G.ASKALL,
'origin': """На картинках скан страницы книги и следующей за ней. Найди цитату и проверь строку для блока «Происхождение фамилии» на странице фамилии {family}: «{shown}».
Цитата: «{quote}»
meaning_ok=true только если ВСЁ верно:
- цитата есть на скане;
- фамилия на скане написана так же, как {family} (Кудаковы не Кулаковы, Цакоевы не Цокоевы), и цитата говорит именно о ней, а не о герое соседней статьи;
- строка говорит о происхождении этой фамилии только то, что есть в цитате, ничего не приписывает и не путает людей; фраза законченная;
- если источник подаёт это как предание или одну из версий, строка тоже говорит «по преданию» или «по одной из версий»;
- если в строке есть «родство: …», источник прямо называет это родство (не просто перечень фамилий от одного предка или рядом).
Ответ только JSON: {{"found": true|false, "meaning_ok": true|false, "meaning_error": "..."}}""",
'village': """На картинках скан страницы книги и следующей за ней. Найди цитату и проверь строку для блока «Места рода» на странице фамилии {family}: «{shown}».
Цитата: «{quote}»
meaning_ok=true только если ВСЁ верно:
- цитата есть на скане;
- фамилия на скане написана так же, как {family};
- источник прямо связывает это место с этой фамилией (жили, основали, родовое, переселились и осели, названо по фамилии), а не «ср.» или просто сравнение;
- строка не добавляет ничего, чего нет в цитате, и не обрывает смысл (переселились и сразу ушли дальше: место не родовое).
Ответ только JSON: {{"found": true|false, "meaning_ok": true|false, "meaning_error": "..."}}""",
}

def scanall(kind):
    import anthropic, time
    c = anthropic.Anthropic(); rows = passed(kind)
    guard(len(rows) * 0.0055, f'scanall_{kind}')
    reqs = [{'custom_id': f['id'], 'params': {'model': MODEL, 'max_tokens': 1500, 'thinking': {'type': 'between_tools'},
             'messages': [{'role': 'user', 'content': F.images({**f, 'family_name_in_book': f['family']}) + [{'type': 'text', 'text': ASKALL[kind].format(family=f['family'], shown=shown(f), quote=f['quote'])}]}]}} for f in rows]
    ids = []
    for k in range(0, len(reqs), 110):
        b = c.messages.batches.create(requests=reqs[k:k+110]); ids.append(b.id); print(kind, b.id, len(reqs[k:k+110]))
    json.dump(ids, open(f'{OUT}/scanall_{kind}_ids.json', 'w'))
    for bid in ids:
        while c.messages.batches.retrieve(bid).processing_status != 'ended': time.sleep(30)
    res, u, miss = {}, {'input': 0, 'output': 0}, 0
    for bid in ids:
        for r in c.messages.batches.results(bid):
            if r.result.type != 'succeeded': miss += 1; continue
            m = r.result.message; u['input'] += m.usage.input_tokens; u['output'] += m.usage.output_tokens
            t = ''.join(x.text for x in m.content if x.type == 'text')
            try: res[r.custom_id] = json.loads(t[t.index('{'):t.rindex('}') + 1])
            except Exception: res[r.custom_id] = {'found': False, 'raw': t[:200]}
    spend(f'scanall_{kind}', u['input'] / 1e6 + u['output'] * 5 / 1e6, u)
    json.dump(res, open(f'{OUT}/scanall_{kind}.json', 'w'), ensure_ascii=False, indent=1)
    v = list(res.values())
    print(kind, 'ответов', len(v), 'сбоев', miss, 'найдено', sum(1 for x in v if x.get('found')), 'годится', sum(1 for x in v if x.get('found') and x.get('meaning_ok')))

def build():
    """pages.json: страницы упоминаний 225 фамилий шага 6 без пар, уже бывших в book_facts."""
    import urllib.parse
    names = [n.split(' (')[0] for n in json.load(open('data/razbor/napolnenie-2612/pustye-2812.json'))['текст в книгах есть, ещё не разобран (шаг 6, платный)']]
    allf = F.get('families?select=id,name&order=id')
    byname = {f['name']: f['id'] for f in allf}; ids = [byname[n] for n in names]
    docs = {d['id']: d['title'] for d in F.get('source_documents?select=id,title')}
    skip = lambda t: any(x in t.lower() for x in ('посемейные', 'именной список', 'реестр', 'потерянная', 'топонимия', 'средневековые', 'история осетии с древнейших'))
    ok_docs = {d for d, t in docs.items() if not skip(t)}
    have = set()
    for k in range(0, len(ids), 50):
        for r in F.get('book_facts?select=family_id,source_document_id,printed_page&family_id=in.(' + ','.join(ids[k:k+50]) + ')'):
            have.add((r['family_id'], r['source_document_id'], str(r['printed_page'])))
    ment = []
    for k in range(0, len(ids), 50):
        ment += F.get('surname_mentions?select=family_id,document_id,page_index&family_id=in.(' + ','.join(ids[k:k+50]) + ')')
    ment = [m for m in ment if m['document_id'] in ok_docs]
    pages, fams, st = {}, {i: {'name': n, 'chars': 0} for n, i in zip(names, ids)}, collections.Counter()
    for doc in {m['document_id'] for m in ment}:
        idxs = sorted({m['page_index'] for m in ment if m['document_id'] == doc})
        for k in range(0, len(idxs), 100):
            for p in F.get(f'source_pages?select=page_index,printed_page,content,metadata&document_id=eq.{doc}&page_index=in.(' + ','.join(map(str, idxs[k:k+100])) + ')'):
                pages[(doc, p['page_index'])] = p
    out = {}
    for m in ment:
        p = pages.get((m['document_id'], m['page_index']))
        if not p: st['нет страницы'] += 1; continue
        pp = str(p.get('printed_page') or '')
        if docs[m['document_id']].startswith('Осетия и осетины') and pp.isdigit() and (866 <= int(pp) <= 871 or 885 <= int(pp) <= 905): st['списки Челехсаты'] += 1; continue
        if (m['family_id'], m['document_id'], pp) in have: st['пара уже в book_facts'] += 1; continue
        low = bool((p.get('metadata') or {}).get('low_quality'))
        if low: st['low_quality'] += 1; continue
        key = (m['document_id'], m['page_index'])
        o = out.setdefault(key, {'doc': m['document_id'], 'idx': m['page_index'], 'printed': p.get('printed_page'), 'low': False, 'text': p['content'] or '', 'targets': []})
        if m['family_id'] not in o['targets']: o['targets'].append(m['family_id']); fams[m['family_id']]['chars'] += len(o['text']); st['пар'] += 1
    fams = {k: v for k, v in fams.items() if v['chars']}
    os.makedirs(OUT, exist_ok=True)
    json.dump({'families': fams, 'pages': list(out.values())}, open(f'{OUT}/pages.json', 'w'), ensure_ascii=False)
    print(dict(st), 'страниц', len(out), 'фамилий', len(fams), 'из', len(names))

if __name__ == '__main__':
    {'build': build, 'plan': plan, 'extract': extract, 'check': check, 'second': second, 'scan30': scan30, 'load': load, 'scanall': scanall}[sys.argv[1]](*sys.argv[2:])
