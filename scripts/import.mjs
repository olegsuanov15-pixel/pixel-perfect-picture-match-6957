// Загрузка библиотеки источников в Supabase (таблицы source_documents и source_pages).
// Запуск из корня проекта:  node scripts/import.mjs            (все книги из sources-library/)
//                            node scripts/import.mjs <папка> …   (одна или несколько книг)
//                            node scripts/import.mjs --new       (только то, чего ещё нет в базе или чей текст изменился)
// Нужны переменные окружения SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY (секретный ключ, не коммитить).
// content_norm и tsv в базе вычисляемые колонки, скрипт их не отправляет.
// Повторный запуск безопасен: страницы обновляются по (document_id, page_index), дублей нет.
import fs from "node:fs";
import path from "node:path";

const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) { console.error("Нет SUPABASE_URL или SUPABASE_SERVICE_ROLE_KEY"); process.exit(1); }
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
const BUCKET = "source-files";

async function api(method, p, body, extra = {}) {
  const r = await fetch(`${URL_}/rest/v1/${p}`, { method, headers: { ...H, ...extra }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${t}`);
  return t ? JSON.parse(t) : null;
}

// Лимит размера файла в хранилище source-files (storage.buckets.file_size_limit).
const FILE_LIMIT = 50 * 1048576;
const NEW_ONLY = process.argv.includes("--new");

// jsonb в базе возвращает ключи в своём порядке, поэтому сравниваем с отсортированными ключами.
const canon = (v) => JSON.stringify(v ?? null, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

/** Книга уже в базе с тем же текстом: готова, то же число страниц и совпадают три страницы (первая, средняя, последняя). */
async function same(id, pages) {
  const [doc] = await api("GET", `source_documents?select=status,pages_count&id=eq.${id}`);
  if (doc?.status !== "ready" || doc.pages_count !== pages.length) return false;
  const probe = [pages[0], pages[Math.floor(pages.length / 2)], pages[pages.length - 1]];
  for (const p of probe) {
    const [row] = await api("GET", `source_pages?select=content,printed_page,metadata&document_id=eq.${id}&page_index=eq.${p.page_index}`);
    if (!row || row.content !== p.content || (row.printed_page ?? "") !== (p.printed_page ?? "")
      || canon(row.metadata) !== canon(p.metadata)) return false;
  }
  return true;
}

async function importBook(dir) {
  const info = JSON.parse(fs.readFileSync(path.join(dir, "info.json"), "utf8"));
  // House rules: the caption (citation) always names the edition year; the book title carries no author.
  if (!info.publication_year || !String(info.citation ?? "").includes(String(info.publication_year)))
    throw new Error(`${dir}: в citation нет года издания ${info.publication_year ?? "(год не указан)"}`);
  const author = String(info.author_or_organization ?? "").match(/^\p{Lu}\p{Ll}+/u)?.[0];
  if (author && info.title.includes(author)) throw new Error(`${dir}: уберите автора «${author}» из title, он есть в citation`);
  const pages = fs.readFileSync(path.join(dir, "pages.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  const q = `source_documents?select=id&title=eq.${encodeURIComponent(info.title)}&publication_year=eq.${info.publication_year}`;
  let [doc] = await api("GET", q);
  if (doc && NEW_ONLY && (await same(doc.id, pages))) {
    console.log(`${info.slug}: уже в базе, пропускаю`);
    return doc.id;
  }
  if (!doc) {
    [doc] = await api("POST", "source_documents", {
      title: info.title, author_or_organization: info.author_or_organization,
      publication_year: info.publication_year, url: info.url || "", citation: info.citation,
      pages_count: 0, status: "processing",
    }, { Prefer: "return=representation" });
  }
  for (let i = 0; i < pages.length; i += 50) {
    // metadata (миграция 20261204150000) есть у страниц сайтов: координаты, ущелье, «Связь с фамилиями», URL.
    const batch = pages.slice(i, i + 50).map(({ page_index, printed_page, content, metadata }) => ({ document_id: doc.id, page_index, printed_page, content, ...(metadata ? { metadata } : {}) }));
    await api("POST", "source_pages?on_conflict=document_id,page_index", batch, { Prefer: "resolution=merge-duplicates" });
    process.stdout.write(`\r${info.slug}: ${Math.min(i + 50, pages.length)}/${pages.length}`);
  }
  // Новая версия книги может быть короче прежней: страницы, которых в ней нет, убираем.
  await api("DELETE", `source_pages?document_id=eq.${doc.id}&page_index=not.in.(${pages.map((p) => p.page_index).join(",")})`);
  await api("PATCH", `source_documents?id=eq.${doc.id}`, { pages_count: pages.length, status: "ready" });
  const file = path.join(dir, info.file || "");
  if (info.file && fs.existsSync(file) && fs.statSync(file).size > FILE_LIMIT) {
    console.log(`\n  оригинал больше ${FILE_LIMIT / 1048576} МБ (лимит хранилища ${BUCKET}), не загружен; текст загружен`);
  } else if (info.file && fs.existsSync(file)) {
    const r = await fetch(`${URL_}/storage/v1/object/${BUCKET}/${info.slug}/${info.file}`, {
      method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "x-upsert": "true", "Content-Type": "application/octet-stream" },
      body: fs.readFileSync(file),
    });
    console.log(r.ok ? `\n  оригинал загружен в ${BUCKET}` : `\n  оригинал не загружен (${r.status}), текст загружен`);
  } else console.log();
  return doc.id;
}

const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "sources-library");
// Папки из аргументов (можно несколько) или все; без pages.jsonl (реестр, сайты) пропускаются.
const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
for (const d of only) if (!fs.existsSync(path.join(root, d, "pages.jsonl"))) { console.error(`Нет sources-library/${d}/pages.jsonl`); process.exit(1); }
const dirs = fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, "info.json")) && fs.existsSync(path.join(root, d, "pages.jsonl")) && (!only.length || only.includes(d)));
for (const d of dirs) await importBook(path.join(root, d));
console.log("Готово. content_norm и tsv база считает сама.");
