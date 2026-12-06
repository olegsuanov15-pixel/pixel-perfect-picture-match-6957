import type { Evidence } from "./lineage";

/*
 * Место ветви из самой связи: «Дауровы поселились в Даргавском ущелье» → «Даргавское ущелье»,
 * «Суанов Загой поселился в Кемульти. От Загоя пошла фамилия Дзагоевых» → «Кемульти».
 * Берётся только место, куда переселилась сама фамилия (или человек, от которого она пошла);
 * места других фамилий из той же цитаты и «из с. X» (откуда ушли) не берутся.
 */

export type ClaimPlace = {
  /** Название в именительном падеже, если его удалось надёжно получить. */
  name: string | null;
  /** Как в источнике, с предлогом: «в Нижнем Унале». */
  phrase: string;
  evidence: Evidence;
};

const MOVE =
  /(поселил|посели|осел|осели|осела|ушл|ушёл|ушел|перебрал|переселил|обосновал|выселил|перешл|перешёл)/i;
/** Нарицательные географические слова: именительный падеж. */
const COMMON: Record<string, string> = {
  ущелье: "ущелье",
  ущелья: "ущелье",
  равнину: "равнина",
  равнине: "равнина",
  плоскость: "плоскость",
  плоскости: "плоскость",
  долину: "долина",
  долине: "долина",
};
const SETTLEMENT = /^(с\.|селе|село|селение|селении|ауле|аул)$/i;
const QUALIFIER = /^(нижн|верхн|средн|стар|нов|мал|больш)/i;
const SOFT = /^(нижн|верхн|средн)/i;
const upper = (word: string) => /^[А-ЯЁ]/.test(word);
const lower = (word: string) => word.toLowerCase().replace(/ё/g, "е");

/** Фамилии во множественном числе в тексте: «Дауровы», «Цаллаговы» (не «Суанов Загой»). */
const familyTokens = (text: string) =>
  [...text.matchAll(/(?<![А-ЯЁа-яё])[А-ЯЁ][а-яё]+(?:ов|ев|ёв|ин|ын)ы(?![а-яё])/g)].map((m) => m[0]);

/** Основа фамилии для поиска любых падежей: «Дзагоевы» → «дзагоев». */
const stem = (family: string) => lower(family).replace(/[ыи]$/, "");

/** Прилагательное в именительном падеже по роду существительного. */
function adjective(word: string, gender: "m" | "f" | "n") {
  const base = word.replace(/(ом|ем|ой|ей|ую|юю|ий|ый|ое|ее|ая|яя)$/i, "");
  const soft = SOFT.test(base);
  return base + { m: soft ? "ий" : "ый", f: soft ? "яя" : "ая", n: soft ? "ее" : "ое" }[gender];
}

/**
 * Имя собственное в именительном падеже. «Тли», «Кемульти», «Цмити» не склоняются; «Унале» → «Унал»,
 * если такое селение известно. Без подтверждения именительный падеж не угадывается (null).
 */
/**
 * Формы из книг, именительный падеж которых подтвердил владелец: у Гутнова «в Кемульти» — предлог
 * и падеж, само село называется Кемульта (06.12.2026).
 */
const CONFIRMED: Record<string, string> = { кемульти: "Кемульта" };

function properName(word: string, known: Set<string>) {
  const confirmed = CONFIRMED[lower(word)];
  if (confirmed) return confirmed;
  // «Тли», «Цмити» не склоняются — но только если такое селение известно.
  if (known.has(lower(word))) return word;
  if (/[еи]$/i.test(word)) {
    const stemWord = word.slice(0, -1);
    const found = [stemWord, `${stemWord}а`, `${stemWord}я`, `${stemWord}ь`].filter((item) =>
      known.has(lower(item)),
    );
    if (found.length === 1) return found[0]!;
  }
  // Именительный падеж не подтверждён — не угадываем.
  return null;
}

const gender = (noun: string): "m" | "f" | "n" =>
  /[ая]$/i.test(noun) ? "f" : /[оеё]$/i.test(noun) ? "n" : "m";

/** Место после предлога «в/во/на»: первое, похожее на географическое название. */
function destination(
  words: string[],
  known: Set<string>,
): { name: string | null; phrase: string } | null {
  for (let i = 0; i < words.length - 1; i++) {
    const prep = words[i]!.toLowerCase();
    if (prep !== "в" && prep !== "во" && prep !== "на") continue;
    const w1 = words[i + 1]!;
    const w2 = words[i + 2];
    if (SETTLEMENT.test(w1) && w2 && upper(w2)) {
      return { name: properName(w2, known), phrase: `${prep} ${w1} ${w2}` };
    }
    if (upper(w1) && w2 && COMMON[lower(w2)]) {
      const noun = COMMON[lower(w2)]!;
      return { name: `${adjective(w1, gender(noun))} ${noun}`, phrase: `${prep} ${w1} ${w2}` };
    }
    if (upper(w1) && QUALIFIER.test(w1) && w2 && upper(w2)) {
      const noun = properName(w2, known);
      return {
        name: noun ? `${adjective(w1, gender(noun))} ${noun}` : null,
        phrase: `${prep} ${w1} ${w2}`,
      };
    }
    if (upper(w1)) return { name: properName(w1, known), phrase: `${prep} ${w1}` };
    if (COMMON[lower(w1)]) return { name: COMMON[lower(w1)]!, phrase: `${prep} ${w1}` };
  }
  return null;
}

/** Место ветви `family` из цитаты одной связи. */
export function placeFromQuote(
  family: string,
  quote: string,
  known: Set<string>,
): { name: string | null; phrase: string } | null {
  const own = stem(family);
  if (!lower(quote).includes(own)) return null;
  for (const sentence of quote.split(/(?<=[.!?])\s+/)) {
    let moved = false;
    for (const clause of sentence.split(/[,;]\s*(?:а\s+|и\s+)?/)) {
      const hasVerb = MOVE.test(clause);
      // «Цаллаговы — в Нижнем Унале»: глагол из предыдущей части предложения.
      const elliptic = moved && /—\s*(в|во|на)\s/.test(clause);
      if (hasVerb) moved = true;
      if (!hasVerb && !elliptic) continue;
      const tokens = familyTokens(clause);
      // В части предложения названа другая фамилия — это её место, не наше.
      if (tokens.length && !tokens.some((token) => lower(token).startsWith(own))) continue;
      const tail = hasVerb ? clause.slice(clause.search(MOVE)) : clause.slice(clause.indexOf("—"));
      const words = tail
        .replace(/[«»"().:]/g, " ")
        .split(/\s+/)
        .filter(Boolean);
      const found = destination(words, known);
      if (found) return found;
    }
  }
  return null;
}

/** Место из связей узла: первая цитата, где оно названо. */
export function placeFromEvidence(
  family: string,
  evidence: Evidence[],
  known: Set<string>,
): ClaimPlace | null {
  for (const item of evidence) {
    const found = placeFromQuote(family, item.quote, known);
    // В подписи — только именительный падеж; форму из цитаты без него не показываем.
    if (found?.name) return { ...found, evidence: item };
  }
  return null;
}
