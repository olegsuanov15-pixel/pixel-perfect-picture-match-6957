/** Надписи картинки превью: перенос строк и размер шрифта (без отрисовки, проверяется юнит-тестом). */
export type OgCard = {
  /** Крупно: название фамилии, села или страницы. */
  title: string;
  /** Одна-две строки под названием. */
  subtitle: string;
  /** Основа: «obshchaya» или имя заставки села. */
  background?: string;
};

/** Слева под текст отведено столько пикселей: дальше картинка без затемнения. */
const TEXT_WIDTH = 590;
const WIDE = new Set("ЖШЩМЮФЫДЦmwжшщмюфыдц".split(""));
const NARROW = new Set("ilj.,:;'!|()[]·« »-–ІіЇїгрстI".split(""));

/** Ширина строки в пикселях при размере size: приблизительно по ширине букв Manrope. */
export function textWidth(text: string, size: number, bold = true) {
  let em = 0;
  for (const char of text) {
    if (char === " ") em += 0.27;
    else if (WIDE.has(char)) em += 0.86;
    else if (NARROW.has(char)) em += 0.42;
    else if (char === char.toUpperCase() && char !== char.toLowerCase()) em += 0.7;
    else em += 0.6;
  }
  return em * size * (bold ? 1.04 : 1);
}

/** Перенос по словам в строки не шире width. Слово длиннее строки остаётся целым. */
export function wrap(text: string, size: number, width: number, bold = true) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, size, bold) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function clip(lines: string[], max: number) {
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  kept[max - 1] = `${kept[max - 1]!.replace(/[\s,.;:]+$/, "")}…`;
  return kept;
}

export function ogLayout(card: OgCard) {
  const title = card.title.replace(/ӕ/g, "æ").replace(/Ӕ/g, "Æ").trim() || "Иронкарта";
  let titleSize = 96;
  let titleLines = wrap(title, titleSize, TEXT_WIDTH);
  while (titleSize > 52 && (titleLines.length > 2 || titleLines.some((line) => textWidth(line, titleSize) > TEXT_WIDTH))) {
    titleSize -= 4;
    titleLines = wrap(title, titleSize, TEXT_WIDTH);
  }
  titleLines = clip(titleLines, 2);
  const titleLineHeight = Math.round(titleSize * 1.08);
  const subtitleLines = clip(wrap(card.subtitle.replace(/ӕ/g, "æ"), 32, TEXT_WIDTH, false), 2);
  // Блок «название + подпись» по центру высоты между «Иронкартой» и адресом сайта.
  const blockHeight = titleLines.length * titleLineHeight + 20 + subtitleLines.length * 42;
  const top = Math.round(160 + (500 - 160 - blockHeight) / 2);
  const titleY = top + Math.round(titleSize * 0.82);
  const subtitleY = top + titleLines.length * titleLineHeight + 20 + 30;
  return { titleSize, titleLines, titleLineHeight, titleY, subtitleLines, subtitleY };
}
