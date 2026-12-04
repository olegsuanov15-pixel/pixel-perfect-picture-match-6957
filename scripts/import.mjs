// Загрузка библиотеки источников в Supabase (таблицы source_documents и source_pages).
// Запуск из корня проекта:  node scripts/import.mjs            (все книги из sources-library/)
//                            node scripts/import.mjs <папка>     (одна книга)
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
  await api("PATCH", `source_documents?id=eq.${doc.id}`, { pages_count: pages.length, status: "ready" });
  const file = path.join(dir, info.file || "");
  if (info.file && fs.existsSync(file)) {
    const r = await fetch(`${URL_}/storage/v1/object/${BUCKET}/${info.slug}/${info.file}`, {
      method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "x-upsert": "true", "Content-Type": "application/octet-stream" },
      body: fs.readFileSync(file),
    });
    console.log(r.ok ? `\n  оригинал загружен в ${BUCKET}` : `\n  оригинал не загружен (${r.status}), текст загружен`);
  } else console.log();
  return doc.id;
}

const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "sources-library");
const only = process.argv[2];
const dirs = fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, "info.json")) && (!only || d === only));
for (const d of dirs) await importBook(path.join(root, d));
console.log("Готово. content_norm и tsv база считает сама.");
