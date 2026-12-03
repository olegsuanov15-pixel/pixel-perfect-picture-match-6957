/**
 * Finds candidate surname links in book pages from the source library.
 * Rule-based and deliberately conservative: a candidate is only a draft for a moderator,
 * it carries the verbatim sentence it came from, and nothing here decides what is true.
 * Kept free of imports so the scanner (scripts/lineage-scan.ts) runs it under plain Node.
 */

export type ScanFamily = { id: string; name: string; aliases: string[] };
export type ScanPage = { page_index: number; printed_page: string; content: string };
export type ExtractRelation = "branched_from" | "related_unspecified" | "descends_from";

export type Candidate = {
  /** Family the claim is about; for branched_from the newer family. */
  subject: { name: string; familyId: string | null };
  relation: ExtractRelation;
  /** For branched_from the family it came from; for descends_from the forefather (ancestor: true). */
  object: { name: string; familyId: string | null; ancestor?: boolean };
  /** Exact substring of the page's normalized text. */
  quote: string;
  pageIndex: number;
  printedPage: string;
  printedPageInferred: boolean;
  /** Which rule matched, shown to the moderator. */
  rule: string;
  /** Surname article the sentence stands in, if any. */
  entry: string | null;
};

/** Same normalization as the generated column source_pages.content_norm. */
export function normalizePage(content: string): string {
  return content.replace(/(\p{L})-\s*\n\s*(\p{L})/gu, "$1$2").replace(/\s+/gu, " ");
}

const LETTER = "\\p{L}";
const ENDINGS = "(?:ы|ых|ым|ыми|а|у|ом|ой|е)?";
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Stems as in the database function family_search_stems: name without the plural ending. */
export function familyStems(families: ScanFamily[]) {
  const stems: { stem: string; family: ScanFamily }[] = [];
  for (const family of families)
    for (const raw of [family.name, ...family.aliases]) {
      const stem = raw.trim().replace(/(ы|и|а|ая)$/u, "");
      if (/^[А-ЯЁа-яё-]+$/u.test(stem) && stem.length >= 4) stems.push({ stem, family });
    }
  // Longer stems first, so «Дзагоев» wins over a shorter stem inside it.
  return stems.sort((a, b) => b.stem.length - a.stem.length);
}

type Mention = { start: number; end: number; name: string; familyId: string | null };

function mentions(text: string, stems: ReturnType<typeof familyStems>): Mention[] {
  const found: Mention[] = [];
  const taken = (start: number, end: number) => found.some((m) => start < m.end && end > m.start);
  for (const { stem, family } of stems) {
    const pattern = new RegExp(`(?<!${LETTER})${escape(stem)}${ENDINGS}(?!${LETTER})`, "giu");
    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      // Upper-case headings (СУАНОВЫ) are entries, handled separately; a capital first letter is required in prose.
      if (!taken(start, end) && /^\p{Lu}/u.test(match[0])) found.push({ start, end, name: family.name, familyId: family.id });
    }
  }
  // Surname-shaped words that are not in the catalogue (Дауровы): plural forms only, to keep noise down.
  for (const match of text.matchAll(/(?<!\p{L})(\p{Lu}\p{Ll}{2,}(?:ов|ев|ёв|ин))(ы|ых|ым|ыми)(?!\p{L})/gu)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (!taken(start, end)) found.push({ start, end, name: `${match[1]}ы`, familyId: null });
  }
  return found.sort((a, b) => a.start - b.start);
}

const ABBREVIATIONS = new Set(["с", "г", "р", "ст", "им", "гг", "вв", "в", "тыс", "т", "п", "ул", "пос", "вып", "см", "кн", "св", "ок", "ср"]);

/** Sentence spans in normalized text; does not split after initials or common abbreviations. */
export function sentences(text: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  let start = 0;
  for (const match of text.matchAll(/[.!?…](?:»)?\s+(?=[«"(]?\p{Lu})/gu)) {
    const at = match.index ?? 0;
    const before = text.slice(Math.max(0, at - 6), at).match(/(\p{L}+)$/u)?.[1] ?? "";
    if (before.length === 1 && /\p{Lu}/u.test(before)) continue;
    if (ABBREVIATIONS.has(before.toLowerCase())) continue;
    const end = at + match[0].trimEnd().length;
    spans.push({ start, end });
    start = at + match[0].length;
  }
  if (start < text.length) spans.push({ start, end: text.trimEnd().length });
  return spans.filter((span) => span.end > span.start);
}

/** Upper-case article headings such as «СУАНОВЫ (СУАНТÆ).» with their positions. */
function headings(text: string, stems: ReturnType<typeof familyStems>) {
  const result: { at: number; name: string }[] = [];
  // «СУАНОВЫ (СУАНТÆ).» in «Осетинские фамилии»; «МАМСУРОВЫ Согласно …» (a chapter title) in «Века и люди».
  for (const match of text.matchAll(/(?<!\p{L})(\p{Lu}{3,}(?:-\p{Lu}+)?(?:Ы|И))(?:\s*\(|\s+(?=\p{Lu}\p{Ll}))/gu)) {
    // Without the parenthesis only a surname-shaped title counts (not abbreviations such as НИИПИ).
    if (!text.slice((match.index ?? 0) + match[0].length - 1).startsWith("(") && !/(?:ОВ|ЕВ|ЁВ|ИН)Ы$/u.test(match[1] ?? "")) continue;
    const word = match[1] ?? "";
    const stem = word.replace(/(Ы|И)$/u, "").toLowerCase();
    const family = stems.find((item) => item.stem.toLowerCase() === stem)?.family;
    result.push({ at: match.index ?? 0, name: family?.name ?? `${word.charAt(0)}${word.slice(1).toLowerCase()}` });
  }
  return result;
}

const BRANCH = /(пош(?:ла|ли|ло|ел)|произош(?:ла|ли|ел)|выделил(?:ась|ись|ся)|отделил(?:ась|ись|ся)|ответвил(?:ась|ись)|отпочковал(?:ась|ись)|ведут\s+сво[её]\s+происхождение|берут\s+начало)/iu;
const RELATED = /(родствен|родня|[æӕ]рвад|аервад|одного\s+(?:рода|корня|происхождения)|общего\s+(?:предка|происхождения|корня)|считают\s+(?:ещ[её]\s+)?и\s|однофамил|основали\s+свои\s+фамилии)/iu;
// Living together, moving together or sharing land is not kinship of surnames (review of 3 Dec 2026).
const COHABIT = /(пересел|поселил|переехал|жительств|владел|владени|земл[еияюё]|участк|урочищ|наравне)/iu;
const STRONG_KIN = /(родственн\p{L}*\s+(?:фамили|связ|отношени)|[æӕ]рвад|аервад|одного\s+(?:рода|корня))/iu;
// «родственниками (æрвадæлтæ) Габеевых», «Родственные связи (…) Карсановы»: the family named right after the kin word.
const KIN_WORD = /(?<!\p{L})(?:близкими\s+)?(?:родственн\p{L}*|родн[яиюе]|[æӕ]рвад\p{L}*|аервад\p{L}*)(?:\s+(?:связи|связей|отношения|отношений))?(?:\s+\([^)]{1,40}\))?\s+/iu;

/** Nominative of a forefather's name from «от Калока», «от Загоя»; marked for the moderator to check. */
function forefather(genitive: string) {
  if (/я$/u.test(genitive)) return genitive.replace(/я$/u, "й");
  if (/[^аеиоуыэюя]а$/u.test(genitive)) return genitive.slice(0, -1);
  return genitive;
}

const FROM_PRONOUN = /от\s+(?:него|неё|нее|них|этой\s+фамилии|этого\s+рода)/iu;

/**
 * Candidates on one page. `entry` is the article the page starts in (carried over from the previous page);
 * the returned `entry` is the article the page ends in.
 */
export function extractPage(page: ScanPage, stems: ReturnType<typeof familyStems>, entryAtStart: string | null, printed: { value: string; inferred: boolean }) {
  const text = normalizePage(page.content);
  const heads = headings(text, stems);
  // Running header («Моя Осетия», «Ф. Гутнов. Осетинские фамилии») is the short first line of a page.
  const firstLine = page.content.trimStart().split("\n", 1)[0]?.trim() ?? "";
  const headerEnd = firstLine.length > 0 && firstLine.length < 60 && !/[.!?]$/u.test(firstLine) ? text.indexOf(normalizePage(firstLine)) + normalizePage(firstLine).length : 0;
  const spans = sentences(text)
    .map((span) => (span.start < headerEnd ? { start: Math.min(span.end, headerEnd + (text[headerEnd] === " " ? 1 : 0)), end: span.end } : span))
    .filter((span) => span.end - span.start > 1);
  const byName = new Map(stems.map(({ family }) => [family.name, family]));
  const candidates: Candidate[] = [];
  const entryAt = (position: number) => {
    let current = entryAtStart;
    for (const head of heads) if (head.at <= position) current = head.name;
    return current;
  };
  const ref = (name: string) => ({ name, familyId: byName.get(name)?.id ?? null });

  spans.forEach((span, index) => {
    const sentence = text.slice(span.start, span.end);
    const entry = entryAt(span.start);
    const all = mentions(sentence, stems).map((m) => ({ ...m, start: m.start + span.start, end: m.end + span.start }));
    // A surname right after an initial («Б. Кусовым») or a given name («Кавдын Дзгоевы») is about a person,
    // not a family: such mentions never form links.
    const isPerson = (m: Mention) => {
      const before = text.slice(Math.max(span.start, m.start - 40), m.start);
      if (/(?<!\p{L})\p{Lu}\.\s*$/u.test(before)) return true;
      const word = before.match(/(?<![\p{L}.])(\p{Lu}\p{Ll}+)\s+$/u);
      if (!word || word.index === undefined) return false;
      const wordStart = m.start - before.length + word.index;
      if (wordStart <= span.start) return false;
      return !all.some((o) => o.start === wordStart);
    };
    const found = all.filter((m) => !isPerson(m));
    const names = [...new Set(found.map((m) => m.name))];
    const push = (subject: string, relation: ExtractRelation, object: string, rule: string, quoteStart = span.start) => {
      if (subject === object) return;
      const quote = text.slice(quoteStart, span.end).trim();
      const same = (c: Candidate) =>
        c.relation === relation &&
        ((c.subject.name === subject && c.object.name === object) || (relation === "related_unspecified" && c.subject.name === object && c.object.name === subject));
      if (candidates.some(same)) return;
      candidates.push({ subject: ref(subject), relation, object: ref(object), quote, pageIndex: page.page_index, printedPage: printed.value, printedPageInferred: printed.inferred, rule, entry });
    };

    if (BRANCH.test(sentence)) {
      // Split into clauses («…, а позже от них выделились…») and read each one on its own:
      // «от X пошла фамилия Y» → Y branched from X. «от него/них» → the family named just before
      // in this sentence, otherwise the article's family. «от <имя предка>» → the family the previous
      // sentence names (Суанов Загой → Суановы), otherwise the article's family; both sentences are quoted.
      const clauses: { start: number; end: number }[] = [];
      let from = span.start;
      for (const cut of sentence.matchAll(/,\s+(?:а|и|но)\s+|;\s+/gu)) {
        const at = span.start + (cut.index ?? 0);
        clauses.push({ start: from, end: at });
        from = at + cut[0].length;
      }
      clauses.push({ start: from, end: span.end });
      const previous = index > 0 ? spans[index - 1] : undefined;
      const previousFamilies = previous ? mentions(text.slice(previous.start, previous.end), stems).filter((m) => m.familyId) : [];
      let matched = false;
      for (const clause of clauses) {
        const part = text.slice(clause.start, clause.end);
        if (!BRANCH.test(part)) continue;
        const inClause = found.filter((m) => m.start >= clause.start && m.end <= clause.end);
        const fromWord = part.match(/(?<!\p{L})от\s+/iu);
        if (!fromWord || fromWord.index === undefined) continue;
        const at = clause.start + fromWord.index + fromWord[0].length;
        let object: string | null = null;
        let rule = "ветвь: «от X пошли Y»";
        let quoteStart = span.start;
        const hit = inClause.find((m) => m.start === at);
        if (hit) object = hit.name;
        else if (FROM_PRONOUN.test(text.slice(at - fromWord[0].length, at + 20))) {
          // «от них» is a family only when this sentence named one just before; otherwise it usually
          // means people (сыновья, братья), and the families listed share that forefather.
          const before = found.filter((m) => m.end <= clause.start).at(-1);
          if (before) {
            object = before.name;
            rule = "ветвь: «от них пошли Y» (о фамилии, названной перед этим)";
          } else {
            const listed = [...new Set(inClause.map((m) => m.name))];
            const anchor = entry && listed.includes(entry) ? entry : listed[0];
            if (anchor && listed.length > 1) {
              for (const name of listed) if (name !== anchor) push(anchor, "related_unspecified", name, "родственные: «от них (предков) пошли фамилии …»");
              matched = true;
            }
            continue;
          }
        } else if (/^\p{Lu}/u.test(text.slice(at, at + 1))) {
          // «От Загоя пошла фамилия Дзагоевых» is a branch only when the previous sentence names this man
          // together with his surname («Суанов Загой»). Otherwise the listed families share a forefather.
          const person = text.slice(at).match(/^\p{Lu}\p{Ll}+(?:-\p{Lu}\p{Ll}+)?/u)?.[0] ?? "";
          const root = person.slice(0, Math.max(3, person.length - 2)).toLowerCase();
          const named = previous
            ? previousFamilies.find((m) => {
                const after = text.slice(previous.start + m.end, previous.start + m.end + 30).match(/^\s+(\p{Lu}\p{Ll}+)/u)?.[1] ?? "";
                return after.toLowerCase().startsWith(root);
              })
            : undefined;
          if (named && previous) {
            object = named.name;
            quoteStart = previous.start;
            rule = `ветвь: «от ${person} пошли Y», а ${person} — из фамилии ${named.name} (предыдущая фраза)`;
          } else {
            // «От Калока произошли фамилии A, B, C»: each family descends from the forefather, not from each other.
            // «от Лола произошли Лолаевы, от Хаца — Хадаевы»: each family goes to the nearest «от <имя>» before it.
            const froms = [...part.matchAll(/(?<!\p{L})[Оо]т\s+(\p{Lu}\p{Ll}+(?:-\p{Lu}\p{Ll}+)?)/gu)].map((m) => ({ at: clause.start + (m.index ?? 0), person: m[1] as string }));
            for (const m of inClause) {
              // «Галаовы произошли от Ос-Багатара»: with a single forefather the family may stand before «от».
              const source = froms.filter((f) => f.at < m.start).at(-1) ?? (froms.length === 1 ? froms[0] : undefined);
              if (!source || found.some((f) => f.start === source.at + source.person.length)) continue;
              const name = forefather(source.person);
              push(m.name, "descends_from", name, `потомки предка: «от ${source.person} произошли …» (имя предка ${name} восстановлено, проверить)`);
              matched = true;
            }
            continue;
          }
        }
        if (!object) continue;
        // «По одной из версий, Габуевы произошли от Кубатиевых, по другой — от Алборовых»: every family right
        // after «от» is a parent (one version each), and only the other families went from them.
        const parents = hit ? inClause.filter((m) => /(?<!\p{L})от\s+$/iu.test(text.slice(Math.max(clause.start, m.start - 4), m.start))) : [];
        const objects = parents.length > 1 ? [...new Set(parents.map((m) => m.name))] : [object];
        if (objects.length > 1) rule = "ветвь: версии «X произошли от Y, по другой — от Z»";
        for (const m of inClause) if (!objects.includes(m.name)) for (const parent of objects) push(m.name, "branched_from", parent, rule, quoteStart);
        matched = true;
      }
      if (matched) return;
    }

    // «Кубатиевы свое происхождение вели от легендарного предка Бадела», «Мамсуровы … происходили от легендарного
    // царевича Тага», «все шесть фамилий, включая Кучиевых, происходят от одного предка по имени Каир».
    const origin = sentence.match(/(?:происход\p{L}*|происхождени\p{L}*\s+(?:вел\p{L}*|ведут))\s+от\s+((?:\p{Ll}+\s+){0,5})(\p{Lu}\p{Ll}+(?:-\p{Lu}\p{Ll}+)?)/u);
    // «хотя и не происходят от Тагаура»: a denial is not a link.
    if (origin?.[2] && origin.index !== undefined && !/(?<!\p{L})не\s+(?:\p{Ll}+\s+)?$/u.test(sentence.slice(Math.max(0, origin.index - 20), origin.index))) {
      const nameAt = span.start + origin.index + origin[0].length - origin[2].length;
      if (!found.some((m) => m.start === nameAt)) {
        const name = forefather(origin[2]);
        let listed = [...new Set(found.filter((m) => m.start < nameAt).map((m) => m.name))];
        if (!listed.length && entry && /(?<!\p{L})(их|они|фамилия)(?!\p{L})/iu.test(sentence)) listed = [entry];
        for (const family of listed) push(family, "descends_from", name, `потомки предка: «происходят от … ${origin[2]}» (имя предка ${name} восстановлено, проверить)`);
        if (listed.length) return;
      }
    }

    // «потомками Царгаса считали себя такие фамилии, как A, B», «потомки Оси-Багатара — A, B и C».
    const offspring = sentence.match(/(?<!\p{L})потомк(?:и|ами)\s+(\p{Lu}\p{Ll}+(?:-\p{Lu}\p{Ll}+)?)/u);
    if (offspring?.[1] && offspring.index !== undefined) {
      const nameAt = span.start + offspring.index + offspring[0].length - offspring[1].length;
      if (!found.some((m) => m.start === nameAt)) {
        const name = forefather(offspring[1]);
        const listed = [...new Set(found.filter((m) => m.start > nameAt).map((m) => m.name))];
        for (const family of listed) push(family, "descends_from", name, `потомки предка: «потомки ${offspring[1]} — …» (имя предка ${name} восстановлено, проверить)`);
        if (listed.length) return;
      }
    }

    // «Сыновья Будзи основали свои фамилии: A, B»: the families descend from that forefather.
    const sons = sentence.match(/(?<!\p{L})[Сс]ыновья\s+(\p{Lu}\p{Ll}+(?:-\p{Lu}\p{Ll}+)?)[^.]*?основали/u);
    if (sons?.[1]) {
      const listed = [...new Set(found.map((m) => m.name))];
      for (const family of listed) push(family, "descends_from", sons[1], `потомки предка: «сыновья ${sons[1]} основали фамилии …»`);
      if (listed.length) return;
    }

    // «Предками Бугаевых были Цагараевы»: the first family after «предками» comes from the ones named after the verb.
    const forebear = sentence.match(/(?<!\p{L})предк(?:ами|ом)\s+/iu);
    if (forebear && forebear.index !== undefined) {
      const after = span.start + forebear.index + forebear[0].length;
      const subject = found.find((m) => m.start === after);
      const verb = sentence.slice(forebear.index).match(/(?<!\p{L})(?:был|были|являются|являлись|считаются)(?!\p{L})/iu);
      if (subject && verb && verb.index !== undefined) {
        const verbAt = span.start + forebear.index + verb.index;
        const objects = found.filter((m) => m.start > verbAt && m.name !== subject.name);
        for (const m of objects) push(subject.name, "branched_from", m.name, "ветвь: «предками X были Y»");
        if (objects.length) return;
      }
    }

    // «Их предки на рубеже XVII—XVIII вв. известны как Елихановы»: the article's family came from that one.
    const known = sentence.match(/(?<!\p{L})[Ии]х\s+предки[^.]{0,80}?(?:известны\s+как|носили\s+фамилию)\s+/u);
    if (known && known.index !== undefined && entry) {
      const after = span.start + known.index + known[0].length;
      const object = found.find((m) => m.start === after);
      if (object && object.name !== entry) {
        push(entry, "branched_from", object.name, "ветвь: «их предки известны как Y» (о фамилии статьи)");
        return;
      }
    }

    // Very long sentences are mostly quoted archive documents and lists; a short statement is what we want.
    if (RELATED.test(sentence) && names.length && sentence.length <= 400) {
      if (COHABIT.test(sentence) && !STRONG_KIN.test(sentence)) return;
      // Pairs only with the family whose relatives are listed, never between the listed ones.
      const kin = sentence.match(KIN_WORD);
      const kinAt = kin?.index === undefined ? -1 : span.start + kin.index;
      const explicit = kin && kinAt >= 0 ? found.find((m) => m.start === kinAt + kin[0].length) : undefined;
      const owner = kinAt >= 0 ? found.find((m) => m.end < kinAt && /(?<!\p{L})у\s+$/u.test(text.slice(Math.max(span.start, m.start - 3), m.start))) : undefined;
      // «их ближайшие родственники — Агкацевы и Басаевы»: the family named just before in this sentence, else the article.
      const possessive = kinAt >= 0 && /(?<!\p{L})(?:их|его|её|ее)\s+(?:\p{Ll}+\s+)?$/u.test(text.slice(Math.max(span.start, kinAt - 30), kinAt));
      // «Залоевы, Солаевы и Цариевы — их родственники»: the list itself stands before «их», so «их» is the article.
      const last = possessive ? found.filter((m) => m.end < kinAt).at(-1) : undefined;
      const listBefore = last !== undefined && /^\s*[—–-]\s*(?:их|его|её|ее)(?!\p{L})/u.test(text.slice(last.end, kinAt));
      const before = possessive ? ((listBefore ? entry : last?.name) ?? entry ?? undefined) : undefined;
      const first = found[0];
      const opensWithKin = kinAt === span.start;
      const anchor =
        explicit?.name ??
        owner?.name ??
        before ??
        (entry && (names.includes(entry) || opensWithKin || /(?<!\p{L})(их|они|ними|эта фамилия|фамилия)(?!\p{L})/iu.test(sentence)) ? entry : undefined) ??
        (first && first.start === span.start ? first.name : undefined);
      if (!anchor) return;
      for (const name of names.filter((name) => name !== anchor)) push(anchor, "related_unspecified", name, "родственные: слово-признак родства");
    }
  });

  return { candidates, entryAtEnd: entryAt(text.length) };
}

/**
 * Printed page number. When the scan lost it, it is counted from the nearest numbered pages before and
 * after, but only if both give the same offset (printed − file index), so a gap of plates or a
 * misread number never produces a guessed page.
 */
export function printedPages(pages: ScanPage[]): Map<number, { value: string; inferred: boolean }> {
  const result = new Map<number, { value: string; inferred: boolean }>();
  const numbered = pages.filter((page) => /^\d+$/.test(page.printed_page)).sort((a, b) => a.page_index - b.page_index);
  for (const page of pages) {
    if (/^\d+$/.test(page.printed_page)) {
      result.set(page.page_index, { value: page.printed_page, inferred: false });
      continue;
    }
    const before = numbered.filter((other) => other.page_index < page.page_index).at(-1);
    const after = numbered.find((other) => other.page_index > page.page_index);
    const offset = (other: ScanPage | undefined) => (other ? Number(other.printed_page) - other.page_index : NaN);
    const value = before && after && offset(before) === offset(after) ? page.page_index + offset(before) : NaN;
    result.set(page.page_index, Number.isFinite(value) && value > 0 ? { value: String(value), inferred: true } : { value: "", inferred: true });
  }
  return result;
}

/** All candidates of one book, pages in order so articles carry across page breaks. */
export function extractBook(pages: ScanPage[], families: ScanFamily[]) {
  const stems = familyStems(families);
  const numbers = printedPages(pages);
  const sorted = [...pages].sort((a, b) => a.page_index - b.page_index);
  const all: Candidate[] = [];
  let entry: string | null = null;
  for (const page of sorted) {
    const { candidates, entryAtEnd } = extractPage(page, stems, entry, numbers.get(page.page_index) ?? { value: "", inferred: true });
    all.push(...candidates);
    entry = entryAtEnd;
  }
  return all;
}

export type CheckResult = { quoteOnPage: boolean; sourceAllowed: boolean; subjectExists: boolean; objectExists: boolean; pageKnown: boolean };

/** The same checks the database repeats on insert; anything false is shown to the moderator, not hidden. */
export function checkCandidate(candidate: Candidate, pageContent: string | undefined, sourceAllowed: boolean): CheckResult {
  return {
    quoteOnPage: pageContent !== undefined && normalizePage(pageContent).includes(candidate.quote),
    sourceAllowed,
    subjectExists: candidate.subject.familyId !== null,
    objectExists: candidate.object.familyId !== null,
    pageKnown: candidate.printedPage !== "",
  };
}
