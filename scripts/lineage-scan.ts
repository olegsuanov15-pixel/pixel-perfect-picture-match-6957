// Проход по фамилиям: ищет каждую во всех книгах библиотеки и собирает черновики связей.
// Ничего не публикует: в базу (режим --write) попадают только черновики (status draft).
//
//   node scripts/lineage-scan.ts --dry --from-files --families "Суановы,Дзагоевы"   проба по файлам, без базы
//   node scripts/lineage-scan.ts --write                                            черновики в базу, только новое
//
// Режим --write читает страницы из базы и пишет черновики, ему нужен SUPABASE_SERVICE_ROLE_KEY
// в окружении (ключ не сохранять в файлы). Проба читает фамилии публичным ключом из .env.
import fs from "node:fs";
import path from "node:path";
import { checkCandidate, extractBook, type Candidate, type ScanFamily, type ScanPage } from "../src/lib/lineage-extract.ts";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const env = Object.fromEntries(
  fs.existsSync(path.join(root, ".env"))
    ? fs.readFileSync(path.join(root, ".env"), "utf8").split("\n").filter((line) => line.includes("=")).map((line) => {
        const at = line.indexOf("=");
        return [line.slice(0, at).trim(), line.slice(at + 1).trim().replace(/^"|"$/g, "")];
      })
    : [],
);
const URL_ = process.env.SUPABASE_URL ?? env.SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const KEY = SERVICE ?? env.SUPABASE_PUBLISHABLE_KEY;
if (!URL_ || !KEY) throw new Error("Нет SUPABASE_URL или ключа");
const write = flag("--write");
if (write && !SERVICE) throw new Error("Для --write нужен SUPABASE_SERVICE_ROLE_KEY в окружении");
if (write && flag("--from-files")) throw new Error("--write читает страницы только из базы");

async function api(method: string, p: string, body?: unknown, extra: Record<string, string> = {}) {
  const response = await fetch(`${URL_}/rest/v1/${p}`, {
    method,
    headers: { apikey: KEY as string, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${p}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
}
async function all(p: string) {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await api("GET", p, undefined, { Range: `${from}-${from + 999}` });
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const startedAt = new Date().toISOString();
type Book = { id: string; slug: string; title: string; year: number | null; citation: string; pages: ScanPage[]; scannedAt: string | null };

const families: (ScanFamily & { created_at: string })[] = await (async () => {
  const list = (await all("families?select=id,name,created_at&order=name")) as { id: string; name: string; created_at: string }[];
  const aliases = (await all("family_aliases?select=family_id,alias")) as { family_id: string; alias: string }[];
  return list.map((family) => ({ ...family, aliases: aliases.filter((a) => a.family_id === family.id).map((a) => a.alias) }));
})();

async function books(): Promise<Book[]> {
  if (flag("--from-files")) {
    const dir = path.join(root, "sources-library");
    return fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, "pages.jsonl"))).map((d) => {
      const info = JSON.parse(fs.readFileSync(path.join(dir, d, "info.json"), "utf8"));
      // Страницы с плохим распознаванием (metadata.low_quality) в поиск связей не идут.
      const pages = fs.readFileSync(path.join(dir, d, "pages.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line) as ScanPage & { metadata?: { low_quality?: boolean } }).filter((page) => !page.metadata?.low_quality);
      return { id: d, slug: d, title: info.title, year: info.publication_year, citation: info.citation, pages, scannedAt: null };
    });
  }
  const documents = (await all("source_documents?select=id,title,publication_year,citation,status,lineage_scanned_at&status=eq.ready")) as { id: string; title: string; publication_year: number | null; citation: string; lineage_scanned_at: string | null }[];
  const result: Book[] = [];
  for (const doc of documents) {
    // Страницы с плохим распознаванием (metadata.low_quality) в поиск связей не идут.
    const pages = (await all(`source_pages?select=page_index,printed_page,content&document_id=eq.${doc.id}&or=(metadata.is.null,metadata->>low_quality.is.null)&order=page_index`)) as ScanPage[];
    result.push({ id: doc.id, slug: doc.title, title: doc.title, year: doc.publication_year, citation: doc.citation, pages, scannedAt: doc.lineage_scanned_at });
  }
  return result;
}

// Правило подписи: черновик ссылается на книгу, а её строка цитаты всегда с годом издания.
for (const book of await books())
  if (!book.year || !book.citation.includes(String(book.year))) throw new Error(`У книги «${book.title}» в citation нет года издания`);

const only = option("--families")?.split(",").map((name) => name.trim()).filter(Boolean);
if (only) for (const name of only) if (!families.some((f) => f.name === name)) throw new Error(`Нет фамилии в базе: ${name}`);

const report: (Candidate & { document: string; citation: string; checks: ReturnType<typeof checkCandidate> })[] = [];
for (const book of await books()) {
  // Повторный запуск: книгу, уже пройденную сканером, проходим только ради фамилий, добавленных после прохода.
  const fresh = book.scannedAt ? new Set(families.filter((f) => f.created_at > (book.scannedAt as string)).map((f) => f.name)) : null;
  const byIndex = new Map(book.pages.map((page) => [page.page_index, page.content]));
  for (const candidate of extractBook(book.pages, families)) {
    const names = [candidate.subject.name, candidate.object.name];
    if (only && !names.some((name) => only.includes(name))) continue;
    if (fresh && !names.some((name) => fresh.has(name))) continue;
    report.push({ ...candidate, document: book.slug, citation: book.citation, checks: checkCandidate(candidate, byIndex.get(candidate.pageIndex), true) });
  }
  if (write) {
    const rows = report.filter((c) => c.document === book.slug).map((c) => ({
      subject_family_id: c.subject.familyId,
      subject_name: c.subject.name,
      relation: c.relation,
      object_family_id: c.object.familyId,
      object_name: c.object.name,
      source_document_id: book.id,
      source_page_index: c.pageIndex,
      page: c.printedPage || null,
      quote: c.quote,
      origin: "ai",
      status: "draft",
      reason: `Правило: ${c.rule}${c.printedPageInferred && c.printedPage ? "; страница вычислена по соседним" : ""}`,
    }));
    for (let i = 0; i < rows.length; i += 200)
      await api("POST", "lineage_claims?on_conflict=draft_key", rows.slice(i, i + 200), { Prefer: "resolution=ignore-duplicates" });
    // Проба на нескольких фамилиях не отмечает книгу пройденной: полный проход потом возьмёт её целиком.
    if (!only) await api("PATCH", `source_documents?id=eq.${book.id}`, { lineage_scanned_at: startedAt });
    console.log(`${book.slug}: предложено ${rows.length} (уже известные и отклонённые пропущены базой)`);
  }
}

// --sql <файл>: те же черновики одним SQL-файлом (для запуска через консоль Supabase, без ключа service_role).
// Книга находится по названию и году; автопроверку всё равно считает триггер в базе.
// «Потомки предка» пишутся с именем предка (object_name) без ссылки: предка создаёт администратор
// кнопкой «создать предка» в очереди (миграция 20261203200000_lineage_ancestor_drafts).
const sqlOut = option("--sql");
if (sqlOut) {
  const lit = (value: string | number | null) => (value === null ? "null" : typeof value === "number" ? String(value) : `'${value.replace(/'/g, "''")}'`);
  const docs = new Map<string, { title: string; year: number | null }>();
  for (const book of await books()) docs.set(book.slug, { title: book.title, year: book.year });
  // Цитаты и книги перечислены один раз, строки черновиков ссылаются на них по номеру.
  const dbReport = report;
  const quotes = [...new Set(dbReport.map((c) => c.quote))];
  const books_ = [...new Set(dbReport.map((c) => c.document))];
  const rows = dbReport.map((c) => {
    const reason = `Правило: ${c.rule}${c.printedPageInferred && c.printedPage ? "; страница вычислена по соседним" : ""}`;
    return `(${lit(c.subject.familyId)}::uuid,${lit(c.subject.name)},${lit(c.relation)},${lit(c.object.familyId)}::uuid,${lit(c.object.name)},${books_.indexOf(c.document)},${c.pageIndex},${lit(c.printedPage || null)},${quotes.indexOf(c.quote)},${lit(reason)})`;
  });
  const docRows = books_.map((slug, i) => {
    const doc = docs.get(slug) as { title: string; year: number | null };
    return `(${i},(select id from public.source_documents where title=${lit(doc.title)} and publication_year ${doc.year === null ? "is null" : `=${doc.year}`}))`;
  });
  fs.writeFileSync(
    sqlOut,
    rows.length
      ? [
          "with b(n,id) as (values " + docRows.join(",") + "),",
          "q(n,quote) as (values\n" + quotes.map((q, i) => `(${i},${lit(q)})`).join(",\n") + "),",
          "r(sf,sn,rel,ofam,oname,bn,pi,pg,qn,reason) as (values\n" + rows.join(",\n") + ")",
          "insert into public.lineage_claims (subject_family_id,subject_name,relation,object_family_id,object_name,source_document_id,source_page_index,page,quote,reason,origin,status)",
          "select r.sf,r.sn,r.rel,r.ofam,r.oname,b.id,r.pi,r.pg,q.quote,r.reason,'ai','draft' from r join b on b.n=r.bn join q on q.n=r.qn",
          "on conflict (draft_key) do nothing;",
        ].join("\n") + "\n"
      : "-- нет черновиков\n",
  );
  // Полный проход отмечает все книги пройденными, как и --write: повторный запуск возьмёт только новые фамилии.
  if (!only) {
    const where = [...docs.values()].map((doc) => `(title=${lit(doc.title)} and publication_year ${doc.year === null ? "is null" : `=${doc.year}`})`).join(" or ");
    fs.appendFileSync(sqlOut, `update public.source_documents set lineage_scanned_at = ${lit(startedAt)} where ${where};\n`);
  }
  console.log(`SQL: ${sqlOut}`);
}

const out = option("--out") ?? path.join(root, "sources-library", "lineage-scan-report.json");
fs.writeFileSync(out, JSON.stringify(report, null, 2));
const failed = report.filter((c) => Object.values(c.checks).includes(false)).length;
console.log(`Черновиков: ${report.length}, из них не прошли автопроверку: ${failed}. Отчёт: ${out}`);
