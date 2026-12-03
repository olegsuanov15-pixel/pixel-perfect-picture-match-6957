import { describe, expect, it } from "vitest";
import { checkCandidate, extractBook, normalizePage, printedPages, sentences, type ScanFamily } from "@/lib/lineage-extract";

const families: ScanFamily[] = ["Суановы", "Дзагоевы", "Парастаевы", "Бугаевы", "Цагараевы", "Кулаевы", "Зайтовы", "Джелиевы", "Гелдиевы", "Каллаговы", "Кочиевы", "Боциевы"].map((name, i) => ({
  id: `f${i}`,
  name,
  aliases: [],
}));
const page = (page_index: number, content: string, printed_page = "") => ({ page_index, printed_page, content });
const pairs = (content: string) =>
  extractBook([page(1, content, "365")], families).map((c) => `${c.subject.name} ${c.relation === "branched_from" ? "←" : "~"} ${c.object.name}`);

const reviewFamilies: ScanFamily[] = ["Кусовы", "Дзгоевы", "Елоевы", "Есеновы", "Фидаровы", "Козыревы", "Царуевы", "Хумаровы", "Габеевы", "Туриевы", "Бибоевы", "Бзыковы", "Бугаевы", "Циноевы", "Козаевы", "Карсановы", "Амбаловы", "Карацевы"].map((name, i) => ({ id: `r${i}`, name, aliases: [] }));
const review = (content: string) =>
  extractBook([page(1, content, "10")], reviewFamilies).map((c) => `${c.subject.name} ${c.relation === "branched_from" ? "←" : c.relation === "descends_from" ? "⇠" : "~"} ${c.object.name}`);

describe("filtering rules from the review of 3 Dec 2026", () => {
  it("skips sentences about particular people", () => {
    expect(review("Опасную жизнь с Б. Кусовым разделили, прежде всего, его братья — Тего и Заурбек, а также ближайшие родственники, среди которых были Гуда и Кавдын Дзгоевы.")).toEqual([]);
  });

  it("does not treat moving together or shared land as kinship", () => {
    expect(review("Поручик отмечал, что его родственники, наряду с Есеновыми и Кусовыми, имели в горах жительство на принадлежавших им собственно земле.")).toEqual([]);
    expect(review("Фидаровы, Козыревы и Кусовы поселились на урочище Кардиусар, оставив свои участки в Санибе родственникам.")).toEqual([]);
  });

  it("pairs a list of relatives only with the family whose relatives they are", () => {
    expect(review("ГАБЕЕВЫ (ГАБЕТÆ). Е. Г. Пчелина родственниками (аервадаелтае) Габеевых считает Туриевых и Кусовых.")).toEqual(["Габеевы ~ Туриевы", "Габеевы ~ Кусовы"]);
    expect(review("Родственные связи (аервадаелтае) Карсановы поддерживают с Амбаловыми и Карацевыми.")).toEqual(["Карсановы ~ Амбаловы", "Карсановы ~ Карацевы"]);
    // No family named as the owner of the list and no article: nothing, instead of pairing Царуевы with Елоевы.
    expect(review("Родственные отношения (аервадаелтае) поддерживали с Царуевыми, Хумаровыми и Елоевыми.")).toEqual([]);
  });

  it("records families from one forefather as his descendants", () => {
    expect(review("От Калока произошли следующие фамилии: Бибоевы, Бзыковы, Бугаевы.")).toEqual(["Бибоевы ⇠ Калок", "Бзыковы ⇠ Калок", "Бугаевы ⇠ Калок"]);
    expect(review("Сыновья Будзи тоже основали свои фамилии: Циноевы, Елоевы, Козаевы.")).toEqual(["Циноевы ⇠ Будзи", "Елоевы ⇠ Будзи", "Козаевы ⇠ Будзи"]);
    expect(review("Его сыновья отделились друг от друга и основали фамилии от своих имен: Циноевы, Козаевы.")).toEqual([]);
    expect(review("Гате основал фамилию Бибоевых, от Лола произошли Бзыковы, от Хаца — Бугаевы.")).toEqual(["Бзыковы ⇠ Лол", "Бугаевы ⇠ Хац"]);
    expect(review("Бибоевы произошли от Ос-Багатара.")).toEqual(["Бибоевы ⇠ Ос-Багатар"]);
  });
});

describe("alternative versions of descent", () => {
  const fams: ScanFamily[] = ["Габуевы", "Кубатиевы", "Алборовы", "Тотровы", "Багаевы"].map((name, i) => ({ id: `g${i}`, name, aliases: [] }));
  const read = (content: string) => extractBook([page(1, content, "124")], fams).map((c) => `${c.subject.name} ${c.relation === "branched_from" ? "←" : "~"} ${c.object.name}`);
  it("gives each «от …» parent its own link instead of making one parent a branch of the other", () => {
    expect(read("По одной из версий, Габуевы произошли от Кубатиевых, по другой — от Алборовых.")).toEqual(["Габуевы ← Кубатиевы", "Габуевы ← Алборовы"]);
  });
  it("keeps a single parent as before", () => {
    expect(read("Так от Багаевых произошла фамилия Тотровых.")).toEqual(["Тотровы ← Багаевы"]);
  });
});

describe("narrative village books («Века и люди»)", () => {
  const fams: ScanFamily[] = ["Кубатиевы", "Гатаговы", "Комеховы", "Бзыковы", "Агкацевы", "Басаевы", "Тхостовы", "Мамсуровы", "Кесаевы"].map((name, i) => ({ id: `v${i}`, name, aliases: [] }));
  const read = (content: string) =>
    extractBook([page(1, content, "86")], fams).map((c) => `${c.subject.name} ${c.relation === "branched_from" ? "←" : c.relation === "descends_from" ? "⇠" : "~"} ${c.object.name}`);
  it("reads descent from a forefather in running text", () => {
    expect(read("Как и другие баделята, Кубатиевы свое происхождение вели от легендарного предка Бадела.")).toEqual(["Кубатиевы ⇠ Бадел"]);
    expect(read("Так, потомками Царгаса считали себя такие фамилии, как Гатаговы и Комеховы.")).toEqual(["Гатаговы ⇠ Царгас", "Комеховы ⇠ Царгас"]);
  });
  it("ignores a denial of descent", () => {
    expect(read("Тхостовы, хотя и не происходят от Тагаура, пользовались одинаковыми правами.")).toEqual([]);
  });
  it("pairs «их ближайшие родственники» with the family named before", () => {
    expect(read("БЗЫКОВЫ (БЗЫКТÆ). Агкацевы и Басаевы — их родственники (æрвадæлтæ).")).toEqual(["Бзыковы ~ Агкацевы", "Бзыковы ~ Басаевы"]);
    expect(read("Версию родословной Бзыковых подтверждает то, что их ближайшие родственники — Агкацевы и Басаевы — жили в том же ауле.")).toEqual(["Бзыковы ~ Агкацевы", "Бзыковы ~ Басаевы"]);
  });
  it("takes a chapter title without parentheses as the article", () => {
    expect(read("МАМСУРОВЫ Мамсуровы жили во Владикавказе. Между ними и Кесаевыми поддерживались родственные отношения.")).toEqual(["Мамсуровы ~ Кесаевы"]);
  });
});

describe("lineage extraction", () => {
  it("reads a chain of branches through «от Загоя» and «от них»", () => {
    const text = "СУАНОВЫ (СУАНТÆ). Суанов Загой поселился в Кемульти. От Загоя пошла фамилия Дза-\nгоевых, а позже от них выделились Парастаевы.";
    expect(pairs(text)).toEqual(["Дзагоевы ← Суановы", "Парастаевы ← Дзагоевы"]);
    const [first] = extractBook([page(364, text, "365")], families);
    expect(first?.quote).toBe("Суанов Загой поселился в Кемульти. От Загоя пошла фамилия Дзагоевых, а позже от них выделились Парастаевы.");
    expect(first?.printedPage).toBe("365");
  });

  it("treats families from one forefather as related, not as branches of each other", () => {
    const text = "БУГАЕВЫ (БУГАТÆ). У Калога сыновья Цагара, Кула, Зайт. От них пошли фамилии Цагараевых, Кулаевых, Зайтовых.";
    expect(pairs(text)).toEqual(["Цагараевы ~ Кулаевы", "Цагараевы ~ Зайтовы"]);
  });

  it("reads «предками X были Y» and «X произошли от Y»", () => {
    expect(pairs("БУГАЕВЫ (БУГАТÆ). Предками Бугаевых были Цагараевы, жившие в Цмити.")).toEqual(["Бугаевы ← Цагараевы"]);
    expect(pairs("По преданию, Боциевы и Кочиевы произошли от Каллаговых.")).toEqual(["Боциевы ← Каллаговы", "Кочиевы ← Каллаговы"]);
  });

  it("keeps a branch only when «от них» follows a named family", () => {
    expect(pairs("ДЖЕЛИЕВЫ (ДЖЕЛИТÆ). Отделились потомки двух братьев Джелиевых, и от них пошла фамилия Гелдиевы.")).toEqual(["Гелдиевы ← Джелиевы"]);
  });

  it("does not split sentences after initials or «с.»", () => {
    const text = "Ф. Х. Гутнов пишет, что в с. Тли жили Суановы. Дзагоевы жили в Кемульти.";
    expect(sentences(text).map((s) => text.slice(s.start, s.end))).toEqual(["Ф. Х. Гутнов пишет, что в с. Тли жили Суановы.", "Дзагоевы жили в Кемульти."]);
  });

  it("marks surnames missing from the catalogue instead of dropping them", () => {
    const [claim] = extractBook([page(1, "СУАНОВЫ (СУАНТÆ). Родственниками Суановых считают Дауровых.", "365")], families);
    expect(claim?.object).toEqual({ name: "Дауровы", familyId: null });
    expect(checkCandidate(claim!, "СУАНОВЫ (СУАНТÆ). Родственниками Суановых считают Дауровых.", true).objectExists).toBe(false);
  });

  it("checks the quote against the page text as the database normalizes it", () => {
    const content = "От Загоя пошла фамилия Дза-\nгоевых.";
    expect(normalizePage(content)).toBe("От Загоя пошла фамилия Дзагоевых.");
    const [claim] = extractBook([page(1, "СУАНОВЫ (СУАНТÆ). Суанов Загой жил там. " + content, "1")], families);
    expect(checkCandidate(claim!, "другой текст", true).quoteOnPage).toBe(false);
  });

  it("counts a lost page number only when the numbered neighbours agree", () => {
    const pages = [page(1, "", "7"), page(2, ""), page(99, "", "100"), page(100, ""), page(101, "", "102")];
    const numbers = printedPages(pages);
    expect(numbers.get(100)).toEqual({ value: "101", inferred: true });
    expect(numbers.get(2)).toEqual({ value: "", inferred: true });
  });
});

describe("lineage extraction noise", () => {
  it("ends a sentence at «и др.» and skips the running header", () => {
    const text = "Моя Осетия\nНа землях жили Цагараевы, Кулаевы и др. Боциевы считают родственниками Кочиевых.";
    expect(extractBook([page(1, text, "1")], families).map((c) => c.quote)).toEqual(["Боциевы считают родственниками Кочиевых."]);
  });
});
