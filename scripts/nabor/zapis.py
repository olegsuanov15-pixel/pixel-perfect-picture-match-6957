#!/usr/bin/env python3
"""Пачка записи в базу из data/nabor/<slug>.checked.json.

  python3 scripts/nabor/zapis.py <пачка> slug1 slug2 ...
Пишет в data/nabor/<пачка>/:
  backup.sql  запрос: все затронутые строки (families, family_aliases, family_details, surname_cards,
              lineage_claims, ancestors) одним JSON; результат сохраняется в ~/ironkarta-backups/ ДО записи;
  write.sql   одна транзакция (DO-блок). Каждая цитата ещё раз ищется в source_pages.content_norm:
              не нашлась, и вся пачка откатывается (raise exception).
  plan.md     что меняется, по-человечески, для показа владельцу.
Пишет в базу один процесс по очереди: сначала backup, потом write; прогресс в data/nabor/progress.json.
"""
import json, sys, pathlib, re
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from proverka import norm

ROOT = pathlib.Path(__file__).resolve().parents[2]
NABOR = ROOT / "data" / "nabor"
BOOKS = json.loads((ROOT / "scripts/nabor/books.json").read_text())
WHY = "Конвейер набора: цитата проверена дословно (scripts/nabor/proverka.py и повторно в базе); после «да» владельца."

def q(s):  # SQL-литерал
    return "null" if s is None else "'" + str(s).replace("'", "''") + "'"

def printed(item):
    return str(item.get("printed_page") or "").strip()

def source_title(item):
    qs = item.get("quotes") or [item]
    parts = []
    for book in dict.fromkeys(x["book"] for x in qs):
        pages = sorted({printed(x) for x in qs if x["book"] == book and printed(x)}, key=lambda p: int(re.sub(r"\D", "", p) or 0))
        short = BOOKS[book]["short"]
        parts.append(f"{short}, с. {', '.join(pages)}" if pages else short)
    return "; ".join(parts)

def credit(item):
    b = BOOKS[item["book"]]
    pp = printed(item)
    if pp.startswith("http"):
        num = re.search(r"object/(\d+)", pp)
        return f"{b['credit']}, объект {num.group(1)}" if num else b["credit"]
    return f"{b['credit']}, с. {pp}"

def run(batch, slugs):
    out = NABOR / batch; out.mkdir(exist_ok=True)
    files = [json.loads((NABOR / f"{s}.checked.json").read_text()) for s in slugs]
    catalog = {r["name"]: r["id"] for r in json.loads((NABOR / "families.json").read_text())}
    known = set(catalog)
    namesakes = set()
    qfile = NABOR / "ochered.json"
    old_queue = json.loads(qfile.read_text()) if qfile.exists() else []
    queue = []
    ready = [x for x in old_queue if all(m in known for m in x["missing"])]
    queue += [x for x in old_queue if x not in ready]
    ids = [d["family_id"] for d in files] + [x["family_id"] for x in ready] + [catalog[m] for x in ready for m in x["missing"]]
    ids = list(dict.fromkeys(ids))
    idlist = ",".join(q(i) for i in ids)
    backup = f"""select json_build_object(
 'families',(select json_agg(f) from families f where id in ({idlist})),
 'family_aliases',(select json_agg(a) from family_aliases a where family_id in ({idlist})),
 'family_details',(select json_agg(d) from family_details d where family_id in ({idlist})),
 'surname_cards',(select json_agg(c) from surname_cards c where family_id in ({idlist})),
 'lineage_claims',(select json_agg(l) from lineage_claims l where subject_family_id in ({idlist}) or object_family_id in ({idlist})),
 'ancestors',(select json_agg(x) from ancestors x where id in (select subject_ancestor_id from lineage_claims where subject_family_id in ({idlist}) union select object_ancestor_id from lineage_claims where subject_family_id in ({idlist})))
) as backup;"""
    (out / "backup.sql").write_text(backup)

    sql = ["""create or replace function pg_temp.chk(doc uuid, idx int, quote text) returns void language plpgsql as $f$
begin
  if position(quote in (select string_agg(content_norm,' ' order by page_index) from source_pages where document_id=doc and page_index in (idx,idx+1)))=0
     or not exists (select 1 from source_pages where document_id=doc and page_index=idx)
  then raise exception 'цитата не найдена: стр. % «%»', idx, left(quote,60); end if;
end $f$;""", "do $$", "declare fid uuid; oid uuid; aid uuid; n int;", "begin",
           "create temp table if not exists _anc(name text primary key, id uuid) on commit drop;"]
    plan = [f"# Пачка {batch}\n"]
    def guard(item):
        b = BOOKS[item["book"]]
        sql.append(f"  perform pg_temp.chk({q(b['id'])},{int(item['page_index'])},{q(norm(item['quote'].strip()))});")
    def fam_ref(ref, var, c=None):
        if "family" in ref:
            sql.append(f"  select id into {var} from families where name={q(ref['family'])};")
            sql.append(f"  if {var} is null then raise exception 'нет фамилии %', {q(ref['family'])}; end if;")
            return "family"
        # ключ кэша: имя + источник + страница, иначе «Цмити» со с. 199 подставлялся в связь со с. 90 (пачка 5)
        key = ref["ancestor"] if c is None else f"{ref['ancestor']}|{BOOKS[c['book']]['id']}|{int(c['page_index'])}"
        sql.append(f"  select id into {var} from _anc where name={q(key)};")
        if c is not None:
            # тот же предок уже в базе: то же имя и связь из того же источника на той же или соседней странице
            # (Гаха у Черджиевых и Гаховых, Гутнов, с. 147). Только по имени не склеиваем: дубли в отчёте дирижёра.
            doc = BOOKS[c["book"]]["id"]; idx = int(c["page_index"])
            sql.append(f"  if {var} is null then select a.id into {var} from ancestors a join lineage_claims l on a.id in (l.subject_ancestor_id,l.object_ancestor_id)"
                       f" where a.name={q(ref['ancestor'])} and l.source_document_id={q(doc)} and abs(l.source_page_index-{idx})<=1 limit 1;"
                       f" if {var} is not null then insert into _anc values ({q(key)},{var}) on conflict do nothing; end if; end if;")
        # тёзка уже есть: новое имя получает уточнение «у {Фамилии}» (решение владельца 8.12; триггер
        # ancestors_namesake_guard не даёт второго тёзку без уточнения); тот же род дважды: плюс страница
        fam = (d.get("family") or "") if isinstance(d, dict) else ""
        gen = fam[:-1] + "ых" if fam.endswith(("овы", "евы", "ины", "ывы")) else fam
        qual = f"у {gen}" if gen else "без рода"
        pp = (c.get("page") or c.get("printed_page")) if c is not None else None
        page = f", с. {pp}" if pp else ""
        nm = q(ref['ancestor'])
        sql.append(f"  if {var} is null then insert into ancestors(name,village,qualifier) values ({nm},null,"
                   f" case when not exists (select 1 from ancestors where lower(name)=lower({nm})) then null"
                   f" when not exists (select 1 from ancestors where lower(name)=lower({nm}) and qualifier={q(qual)}) then {q(qual)}"
                   f" else {q(qual + page)} end) returning id into {var}; insert into _anc values ({q(key)},{var}); end if;")
        return "ancestor"
    if ready:
        files = [{"family": "очередь", "family_id": None, "_queue": ready}] + files
    for d in files:
        if d.get("_queue"):
            sql.append("  -- очередь: фамилии появились в каталоге")
            for x in d["_queue"]:
                c = x["claim"]; guard(c)
                sk = fam_ref(c["subject"], "fid", c); ok = fam_ref(c["object"], "oid", c); b = BOOKS[c["book"]]
                key = ("least(fid::text,oid::text)||'|related_unspecified|'||greatest(fid::text,oid::text)" if c["relation"] == "related_unspecified" else f"fid::text||'|{c['relation']}|'||oid::text")
                sql.append(f"  delete from lineage_claims where status='draft' and draft_key={key}||'|{b['id']}|{int(c['page_index'])}';")
                sql.append(f"  insert into lineage_claims(relation,subject_{sk}_id,object_{ok}_id,source_document_id,source_page_index,page,quote,origin,status,reviewed_at,reason)"
                           f" values ({q(c['relation'])},fid,oid,{q(b['id'])},{int(c['page_index'])},{q(printed(c))},{q(norm(c['quote'].strip()))},'admin','approved',now(),{q(WHY)}) on conflict (draft_key) do nothing;")
                plan.append(f"- из очереди ({x['family']}): {c['subject']} {c['relation']} {c['object']} · {credit(c)}")
            continue
        name = d["family"]; plan.append(f"\n## {name}  →  /surname/{d['slug']}\n")
        sql.append(f"  -- {name}")
        sql.append(f"  fid := {q(d['family_id'])};")
        for an, aid in (d.get("ancestor_ids") or {}).items():
            sql.append(f"  insert into _anc values ({q(an)},{q(aid)}) on conflict (name) do update set id=excluded.id;")
        # старый адрес family-<uuid> ищется по family_aliases (source null) и ведёт 301 на новый
        sql.append(f"  insert into family_aliases(alias,family_id,source) select slug,fid,null from families where id=fid and slug like 'family-%' on conflict do nothing;")
        sql.append(f"  update families set slug={q(d['slug'])} where id=fid and slug like 'family-%';")
        for a in d.get("aliases", []):
            sql.append(f"  insert into family_aliases(alias,family_id,source) values ({q(a['alias'])},fid,{q(a['source'])}) on conflict do nothing;")
            plan.append(f"- написание: {a['alias']} ({a['source']})")
        vs = d.get("villages", [])
        merged = {}
        for v in vs:
            key = v["village"].split(" (")[0]
            if key in merged:
                m = merged[key]; m.setdefault("_extra", []).append(credit(v))
                if v.get("note") and v["note"] not in (m.get("note") or ""): m["note"] = (m.get("note") + "; " if m.get("note") else "") + v["note"]
                m.setdefault("_guards", []).append(v)
            else:
                merged[key] = dict(v)
        for v in vs: guard(v)
        vs = list(merged.values())
        if vs:
            names = "array[" + ",".join(q(v["village"]) for v in vs) + "]::text[]"
            src = "jsonb_build_array(" + ",".join(
                "jsonb_strip_nulls(jsonb_build_object('url',%s,'kind','селение','note',%s,'credit',%s,'source',%s,'context',%s,'village',%s))" % (
                    q(printed(v) if printed(v).startswith("http") else BOOKS[v["book"]]["url"]), q(v.get("note") or None), q("; ".join([credit(v)] + v.get("_extra", []))), q(BOOKS[v["book"]]["short"]), q(v.get("context") or None), q(v["village"]))
                for v in vs) + ")"
            sql.append(f"  insert into family_details(family_id,home_villages,region,home_village_sources) values (fid,{names},'',{src})"
                       f" on conflict (family_id) do update set home_villages=family_details.home_villages||coalesce((select array_agg(x) from unnest(excluded.home_villages) x where split_part(x,' (',1) not in (select split_part(e,' (',1) from unnest(family_details.home_villages) e)),'{{}}'),"
                       f" home_village_sources=coalesce(family_details.home_village_sources,'[]'::jsonb)||coalesce((select jsonb_agg(j) from jsonb_array_elements(excluded.home_village_sources) j where split_part(j->>'village',' (',1) not in (select split_part(e,' (',1) from unnest(family_details.home_villages) e)),'[]'::jsonb);")
            plan += [f"- село: {v['village']}{' ('+v['note']+')' if v.get('note') else ''} · {credit(v)}" for v in vs]
        for i, c in enumerate(d.get("cards", [])):
            for x in c.get("quotes") or [c]: guard(x)
            b = BOOKS[(c.get("quotes") or [c])[0]["book"]]
            sql.append(f"  insert into surname_cards(family_id,type,title,summary,source_title,source_url,sort_order,status,origin) values"
                       f" (fid,{q(c['type'])},{q(c['title'])},{q(c['summary'][:400])},{q(source_title(c))},{q(b['url'])},{i},'published','admin');")
            plan.append(f"- карточка «{c['title']}»: {c['summary']}  \n  _{source_title(c)}_")
        for c in d.get("claims", []):
            missing = [r["family"] for r in (c["subject"], c["object"]) if "family" in r and r["family"] not in known]
            if missing:
                queue.append({"family": name, "family_id": d["family_id"], "missing": missing, "claim": c})
                plan.append(f"- в очередь (нет фамилии {', '.join(missing)} в каталоге, встанет, когда появится): «{c['quote'][:140]}» · {credit(c)}")
                continue
            guard(c)
            sk = fam_ref(c["subject"], "fid", c); ok = fam_ref(c["object"], "oid", c)
            b = BOOKS[c["book"]]
            if sk == "family" and ok == "family":
                sql.append("  if not exists (select 1 from lineage_claims where status='approved' and ((subject_family_id=fid and object_family_id=oid) or (subject_family_id=oid and object_family_id=fid)) and (relation=" + q(c['relation']) + " or relation='related_unspecified' and " + ("true" if c['relation']=='related_unspecified' else "false") + ")) then")
            else:
                sql.append("  if true then")
            # проверенная цитата сильнее черновика ИИ (pravila, п. 3): черновик с тем же ключом удаляется,
            # его копия в бэкапе пачки; одобренные связи не трогаются
            key = ("least(fid::text,oid::text)||'|related_unspecified|'||greatest(fid::text,oid::text)" if c["relation"] == "related_unspecified"
                   else f"fid::text||'|{c['relation']}|'||oid::text")
            sql.append(f"  delete from lineage_claims where status='draft' and draft_key={key}||'|{b['id']}|{int(c['page_index'])}';")
            sql.append(f"  insert into lineage_claims(relation,subject_{sk}_id,object_{ok}_id,source_document_id,source_page_index,page,quote,origin,status,reviewed_at,reason)"
                       f" values ({q(c['relation'])},fid,oid,{q(b['id'])},{int(c['page_index'])},{q(printed(c))},{q(norm(c['quote'].strip()))},'admin','approved',now(),{q(WHY)})"
                       " on conflict (draft_key) do nothing;")
            sql.append("  end if;")
            sql.append(f"  fid := {q(d['family_id'])};")
            s = c["subject"].get("family") or c["subject"].get("ancestor"); o = c["object"].get("family") or c["object"].get("ancestor")
            plan.append(f"- связь: {s} {c['relation']} {o} · {credit(c)}: «{c['quote']}»")
        for p in d.get("people", []):
            plan.append(f"- известный представитель (в notable-people.json): {p['person']} {p.get('years','')}: {p['about']} · {credit(p)}")
        for m in d.get("monuments", []):
            plan.append(f"- памятник (после сверки со сканом): {m['title']} · {credit(m)}")
        if not (vs or d.get("cards") or d.get("claims")):
            plan.append("- данных в источниках нет, страница не меняется")
    extra = out / "extra.sql"
    if extra.exists(): sql.append(extra.read_text())
    sql += ["end $$;"]
    (out / "write.sql").write_text("\n".join(sql))
    full = "\n".join(sql); head, body = full.split("do $$\n", 1); decl, rest = body.split("begin\n", 1)
    rest = rest.rsplit("end $$;", 1)[0]
    if extra.exists(): rest = rest.replace(extra.read_text(), "")
    parts = re.split(r"(?m)^(?=  -- \S)", rest)
    for f in out.glob("write-*.sql"): f.unlink()
    for i, part in enumerate(parts[1:], 1):
        (out / f"write-{i:02d}.sql").write_text(head + "do $$\n" + decl + "begin\n" + parts[0] + part + "end $$;\n")
    if extra.exists(): (out / "write-99-extra.sql").write_text("do $$\nbegin\n" + extra.read_text() + "end $$;\n")
    qfile.write_text(json.dumps(queue, ensure_ascii=False, indent=1))
    (out / "plan.md").write_text("\n".join(plan) + "\n")
    print(out / "plan.md")

if __name__ == "__main__":
    run(sys.argv[1], sys.argv[2:])
