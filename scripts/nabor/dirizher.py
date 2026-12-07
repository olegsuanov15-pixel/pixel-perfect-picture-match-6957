#!/usr/bin/env python3
"""Дирижёр конвейера набора фамилий. Запуск: scripts/nabor-run.sh [пачек=1] [размер=10] [параллельно=5]

Одна пачка:
  1. выбор: scripts/nabor/vybor.py (следующие фамилии, сначала со статьёй у Гутнова);
  2. сбор: до P сессий `claude -p` одновременно, одна фамилия на сессию, каждая пишет только
     data/nabor/<slug>.json и сама гоняет proverka.py (дословная проверка цитат); в базу не пишет;
  3. SQL: scripts/nabor/zapis.py (бэкап-запрос, write-NN.sql, plan.md, очередь связей);
  4. бэкап: одна сессия выполняет backup.sql, результат вынимается из её журнала и сохраняется
     в ~/ironkarta-backups/ ДО записи; бэкап не разобрался, и пачка не пишется;
  5. запись: одна сессия по очереди выполняет write-NN.sql (один пишущий процесс), потом itog.sql;
  6. проверка: e2e/stranicy-familiy.mjs на живом сайте, 1440 и 390, анонсы и ошибки JavaScript;
  7. отчёт: data/nabor/<пачка>/otchet.md, progress.json.
Остановка: ошибки JavaScript, не сохранился бэкап, упала запись. Ошибки формулировок анонсов
не останавливают (pravila, п. 7): они идут в отчёт для docs/oshibki-anonsov.md.
"""
import json, os, re, subprocess, sys, time, datetime, pathlib
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parents[2]
N = ROOT / "data/nabor"
BACKUPS = pathlib.Path.home() / "ironkarta-backups"
PROJECT = "husdrllnbhvspxaaaorx"
SITE = os.environ.get("SITE", "https://www.ossetia.live")
CLAUDE = os.environ.get("CLAUDE_BIN", "claude")
SBOR_TIMEOUT = 45 * 60


def log(msg):
    line = f"[{datetime.datetime.now():%H:%M:%S}] {msg}"
    print(line, flush=True)
    with open(N / "dirizher.log", "a") as f:
        f.write(line + "\n")


def claude(prompt, logfile, timeout):
    """Сессия claude -p; журнал stream-json целиком в logfile (из него вынимаются результаты SQL)."""
    with open(logfile, "w") as out:
        r = subprocess.run([CLAUDE, "-p", prompt, "--dangerously-skip-permissions", "--output-format", "stream-json", "--verbose"],
                           cwd=ROOT, stdout=out, stderr=subprocess.STDOUT, timeout=timeout)
    return r.returncode


def tool_results(logfile):
    """Тексты результатов инструментов из журнала stream-json, по порядку."""
    res = []
    for line in open(logfile):
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if ev.get("type") != "user":
            continue
        for c in ev.get("message", {}).get("content", []) or []:
            if not isinstance(c, dict) or c.get("type") != "tool_result":
                continue
            body = c.get("content")
            if isinstance(body, list):
                body = "".join(x.get("text", "") for x in body if isinstance(x, dict))
            res.append(body or "")
    return res


def sql_rows(text):
    """Строки результата execute_sql (JSON-массив внутри обёртки untrusted-data)."""
    try:
        outer = json.loads(text)
        text = outer.get("result", text) if isinstance(outer, dict) else text
    except ValueError:
        pass
    m = re.search(r"<untrusted-data-[^>]+>\s*(\[.*\])\s*</untrusted-data", text, re.S)
    return json.loads(m.group(1)) if m else None


def next_batch_name(prog):
    nums = [int(m.group(1)) for k in prog["batches"] for m in [re.match(r"pachka-(\d+)$", k)] if m]
    return f"pachka-{max(nums + [2]) + 1}"


def save_progress(prog):
    (N / "progress.json").write_text(json.dumps(prog, ensure_ascii=False, indent=1))


def sbor(f, batch):
    name = f["name"]
    prompt = (ROOT / "scripts/nabor/prompt-sbor.md").read_text()
    for k, v in {"{NAME}": name, "{ID}": f["id"], "{SLUG}": f["slug"], "{STEMUP}": name.upper()[:-2], "{STEM}": name[:-2]}.items():
        prompt = prompt.replace(k, v)
    t0 = time.time()
    try:
        claude(prompt, N / batch / "logs" / f"{f['slug']}.log", SBOR_TIMEOUT)
    except subprocess.TimeoutExpired:
        log(f"  {name}: сбор не уложился в {SBOR_TIMEOUT // 60} мин")
    ok = (N / f"{f['slug']}.json").exists()
    if ok and not (N / f"{f['slug']}.checked.json").exists():
        subprocess.run([sys.executable, "scripts/nabor/proverka.py", f["slug"]], cwd=ROOT, capture_output=True)
    ok = (N / f"{f['slug']}.checked.json").exists()
    log(f"  {name}: {'собрана' if ok else 'НЕ собрана'} за {int(time.time() - t0) // 60} мин")
    return ok


ITOG = """select json_build_object(
 'itog',(select json_agg(json_build_object('name',f.name,'slug',f.slug,
   'cards',(select count(*) from surname_cards c where c.family_id=f.id and c.status='published'),
   'villages',coalesce((select array_length(home_villages,1) from family_details d where d.family_id=f.id),0),
   'claims',(select count(*) from lineage_claims l where l.status='approved' and (l.subject_family_id=f.id or l.object_family_id=f.id)),
   'drafts',(select count(*) from lineage_claims l where l.status='draft' and (l.subject_family_id=f.id or l.object_family_id=f.id))) order by f.name)
   from families f where f.id in ({ids})),
 'families',(select json_agg(json_build_object('name',f.name,'slug',f.slug,'id',f.id,
   'cards',(select count(*) from surname_cards c where c.family_id=f.id and c.status='published'),
   'det',(select count(*) from family_details d where d.family_id=f.id),
   'cl',(select count(*) from lineage_claims l where l.status='approved' and (l.subject_family_id=f.id or l.object_family_id=f.id))) order by f.name)
   from families f)
) as itog;"""


def run_batch(size, par):
    prog = json.loads((N / "progress.json").read_text())
    batch = next_batch_name(prog)
    out = N / batch
    (out / "logs").mkdir(parents=True, exist_ok=True)
    fams = json.loads(subprocess.run([sys.executable, "scripts/nabor/vybor.py", str(size)], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    if not fams:
        log("фамилий для сбора не осталось")
        return "empty"
    (out / "semya.json").write_text(json.dumps(fams, ensure_ascii=False, indent=1))
    prog["batches"][batch] = {"families": [f["name"] for f in fams], "stage": "sbor"}
    save_progress(prog)
    t0 = time.time()
    log(f"{batch}: сбор {len(fams)} фамилий, по {par} одновременно: {', '.join(f['name'] for f in fams)}")

    with ThreadPoolExecutor(par) as ex:
        oks = list(ex.map(lambda f: sbor(f, batch), fams))
    got = [f for f, ok in zip(fams, oks) if ok]
    failed = [f["name"] for f, ok in zip(fams, oks) if not ok]
    t_sbor = time.time() - t0
    if not got:
        log(f"{batch}: ни одна фамилия не собрана, остановка")
        return "stop"

    subprocess.run([sys.executable, "scripts/nabor/zapis.py", batch] + [f["slug"] for f in got], cwd=ROOT, check=True, capture_output=True)
    ids = ",".join(f"'{f['id']}'" for f in got)
    (out / "itog.sql").write_text(ITOG.format(ids=ids))

    # бэкап до записи
    blog = out / "logs" / "_backup.log"
    claude(f"Выполни через инструмент Supabase execute_sql (project_id {PROJECT}) SQL из файла {out / 'backup.sql'}: "
           "прочитай файл и передай его содержимое без изменений одним вызовом. Больше ничего не делай, ничего не пиши в файлы. "
           "Ответь одним словом: ГОТОВО или ОШИБКА.", blog, 15 * 60)
    backup = None
    for text in tool_results(blog):
        rows = sql_rows(text)
        if rows and isinstance(rows[0], dict) and "backup" in rows[0]:
            backup = rows[0]["backup"]
    if backup is None:
        log(f"{batch}: бэкап не получен, запись отменена (журнал {blog})")
        prog["batches"][batch]["stage"] = "sobrana, bekap ne poluchen"
        save_progress(prog)
        return "stop"
    bfile = BACKUPS / f"nabor-{batch}_before_{datetime.date.today()}.json"
    BACKUPS.mkdir(exist_ok=True)
    bfile.write_text(json.dumps(backup, ensure_ascii=False))
    log(f"{batch}: бэкап {bfile}")

    # запись: один процесс, файлы по очереди
    files = sorted(out.glob("write-[0-9][0-9]*.sql"))
    wlog = out / "logs" / "_zapis.log"
    flist = "\n".join(str(p) for p in files)
    claude(f"Ты единственный процесс, который пишет пачку {batch} в базу Иронкарты. По очереди, по одному вызову на файл, "
           f"выполни через инструмент Supabase execute_sql (project_id {PROJECT}) SQL из этих файлов, передавая содержимое файла "
           f"без единого изменения:\n{flist}\n"
           "Если вызов вернул ошибку, ничего не исправляй и не повторяй, запомни имя файла и текст ошибки и переходи к следующему. "
           f"После всех файлов так же выполни {out / 'itog.sql'}. Файлы не меняй и не создавай. "
           "В конце ответь списком: имя файла и ОК или ОШИБКА с текстом.", wlog, 40 * 60)
    results = tool_results(wlog)
    errors = [t[:300] for t in results if re.search(r'"error"|ERROR:|цитата не найдена|нет фамилии', t or "")]
    itog = None
    for text in results:
        rows = sql_rows(text)
        if rows and isinstance(rows[0], dict) and "itog" in rows[0]:
            itog = rows[0]["itog"]
    if itog and itog.get("families"):
        fam_all = itog["families"]
        (N / "families.json").write_text(json.dumps(fam_all, ensure_ascii=False, indent=1))
    t_zap = time.time() - t0 - t_sbor

    # проверка страниц на живом сайте
    slugs = ",".join(r["slug"] for r in (itog or {}).get("itog") or [])
    shots = subprocess.run(["node", "e2e/stranicy-familiy.mjs", SITE, batch, slugs], cwd=ROOT, capture_output=True, text=True)
    m = re.search(r"ОШИБКИ_JS (\d+)", shots.stdout)
    js = int(m.group(1)) if m else -1
    teasers = {ln.split("\t")[0]: ln.split("\t")[1:] for ln in shots.stdout.splitlines() if "\t" in ln}

    total = time.time() - t0
    rep = [f"# {batch}: отчёт дирижёра", "",
           f"Сбор {int(t_sbor // 60)} мин, запись {int(t_zap // 60)} мин, всего {int(total // 60)} мин; "
           f"{len(got)} фамилий, {len(got) / (total / 3600):.1f} фамилий в час (по {par} сессий).", "",
           "| Фамилия | Карточки | Сёла | Связи | Черновики ИИ | Анонс |", "|---|---|---|---|---|---|"]
    for r in (itog or {}).get("itog") or []:
        t = teasers.get(r["slug"], ["?"])
        rep.append(f"| {r['name']} | {r['cards']} | {r['villages']} | {r['claims']} | {r['drafts']} | {t[0]}{' · версии: ' + t[1] if len(t) > 1 and t[1] else ''} |")
    if failed:
        rep += ["", "Не собраны (вернутся в следующую пачку): " + ", ".join(failed)]
    if errors:
        rep += ["", "## Ошибки записи"] + [f"- {e}" for e in errors]
    rep += ["", f"Ошибки JavaScript: {js if js >= 0 else 'проверка не прошла'}", "", "Планы и спорное: plan.md, docs/spornoe.md."]
    (out / "otchet.md").write_text("\n".join(rep) + "\n")

    prog = json.loads((N / "progress.json").read_text())
    prog["batches"][batch]["families"] = [f["name"] for f in got]
    prog["batches"][batch]["stage"] = "zapisana" if not errors else "zapisana s oshibkami"
    prog["batches"][batch]["minutes"] = round(total / 60)
    prog["done"] = list(dict.fromkeys(prog.get("done", []) + [f["name"] for f in got]))
    save_progress(prog)
    log(f"{batch}: готово за {int(total // 60)} мин, {len(got) / (total / 3600):.1f} фамилий в час; отчёт {out / 'otchet.md'}")
    if js != 0 or errors or itog is None:
        log(f"{batch}: ОСТАНОВКА: ошибки JavaScript {js}, ошибки записи {len(errors)}, итог {'есть' if itog else 'нет'}")
        return "stop"
    return "ok"


if __name__ == "__main__":
    batches = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    size = int(sys.argv[2]) if len(sys.argv) > 2 else 10
    par = min(int(sys.argv[3]) if len(sys.argv) > 3 else 5, 5)
    for _ in range(batches):
        if run_batch(size, par) != "ok":
            break
