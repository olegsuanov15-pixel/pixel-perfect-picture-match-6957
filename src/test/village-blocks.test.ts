import { describe, expect, it } from "vitest";
import { allVillageNames, familyGorge, inCensus, movedTo, villageBlocks } from "@/lib/village-blocks";
import type { CensusVillage } from "@/lib/family-villages";

const census = (name: string, year: number, dvory: number, pages: string[], tom: string | null = null): CensusVillage => ({
  village_id: `id-${name}`,
  name,
  qualifier: null,
  kind: null,
  lat: 43,
  sources: [],
  census_dvory: dvory,
  census: [{ год: year, том: tom, страницы: pages, дворы: dvory, "село в переписи": name }],
});
const G = "Гутнов Ф. Х., «Осетинские фамилии», 2012";

describe("вкладка «Селения»: родовое только по цитате", () => {
  it("Суановы: Ксурт → Тли цепочкой с цитатами, Ардон и Кадисар только в переписях", () => {
    const blocks = villageBlocks({
      homeVillages: ["Тли (Мамисонское ущелье) — где жили Суановы", "Ксурт — село четырёх братьев-предков"],
      region: "Мамисонское ущелье",
      sources: [
        { kind: "селение", village: "Тли", role: "родовое", order: 1, quote: "Суановы жили в с. Тли Туальского ущелья.", credit: `${G}, с. 365` },
        { kind: "селение", village: "Ксурт", role: "родовое", order: 0, quote: "Туда из с. Ксурт … перебрался предок фамилии Суан.", credit: `${G}, с. 365`, context: "Алагирское ущелье" },
      ],
      table: [census("Ардон", 1863, 1, ["151"]), census("Кадисар", 1863, 1, ["176"])],
      migrationSummaries: [],
    });
    expect(blocks.origins.map((o) => o.name)).toEqual(["Ксурт", "Тли"]);
    expect(blocks.chain).toBe(true);
    expect(blocks.origins[0]!.gorge).toBe("Алагирское ущелье");
    expect(blocks.origins[1]!.gorge).toBe("Мамисонское ущелье");
    expect(blocks.origins[0]!.credits).toEqual([{ text: `${G}, с. 365` }]);
    expect(blocks.census.map((c) => c.name)).toEqual(["Ардон", "Кадисар"]);
    expect(blocks.hidden).toEqual([]);
  });

  it("Елоевы: Цмити и Архон — две версии (не цепочка), Кадгарон — «Где ещё жил род», Гизель без источника скрыт", () => {
    const blocks = villageBlocks({
      homeVillages: ["Цмити", "Архон", "Кадгарон", "Гизель"],
      region: "Куртатинское ущелье",
      sources: [
        { kind: "селение", village: "Цмити", role: "родовое", order: 1, quote: "…назвав его Цмити.", credit: `${G}, с. 223` },
        { kind: "селение", village: "Архон", role: "родовое", order: 1, quote: "По другой версии, предок фамилии Ело жил в с. Архон Алагирского ущелья.", credit: `${G}, с. 224` },
        { kind: "селение", village: "Кадгарон", role: "жил", credit: "Марзоев И. Т., «Фамилии Осетии. Вып. 4», 2024, с. 491" },
      ],
      table: [],
      migrationSummaries: [],
    });
    expect(blocks.origins.map((o) => o.name)).toEqual(["Цмити", "Архон"]);
    expect(blocks.chain).toBe(false);
    expect(blocks.named.map((n) => n.name)).toEqual(["Кадгарон"]);
    expect(blocks.hidden).toEqual(["Гизель"]);
  });

  it("склеенный регион «ущелье · село» не попадает в подпись, два ущелья «А; Б» не ставятся оба", () => {
    expect(familyGorge("Мамисонское ущелье · Ксурт")).toBe("Мамисонское ущелье");
    expect(familyGorge("Куртатинское ущелье · Цимитинское общество")).toBe("Куртатинское ущелье · Цимитинское общество");
    expect(familyGorge("Алагирское ущелье; Трусовское ущелье")).toBe("");
    expect(familyGorge("Алагирское ущелье; Трусовское ущелье", "Трусовское ущелье")).toBe("Трусовское ущелье");
  });

  it("Кулаевы: переселения по фактам и по источнику, без цитаты происхождения село не родовое", () => {
    const summaries = ["После отмежевания земли аллагирцам часть Кулаевых переселилась в Ардон, а часть в Салугардан."];
    expect(movedTo(summaries).has("ардо")).toBe(true);
    const blocks = villageBlocks({
      homeVillages: ["Дагом (Алагирское общество)", "Лезгор → Дунта", "Ардон", "Салугардан", "Джимара"],
      region: "",
      sources: [
        { kind: "селение", village: "Дагом", role: "родовое", order: 1, quote: "Братья жили в с. Дагом.", credit: `${G}, с. 300` },
        { kind: "селение", village: "Лезгор", role: "переселение", credit: `${G}, с. 300` },
        { kind: "селение", village: "Дунта", role: "переселение", credit: `${G}, с. 300` },
        { kind: "селение", village: "Джимара", role: "жил", credit: "«Потерянная Осетия», объект 529", url: "https://lostosetia.ru/object/529/" },
      ],
      table: [],
      migrationSummaries: summaries,
    });
    expect(blocks.origins.map((o) => o.name)).toEqual(["Дагом"]);
    expect(blocks.moved.map((o) => o.name)).toEqual(["Лезгор", "Дунта", "Ардон", "Салугардан"]);
    expect(blocks.named.map((o) => o.name)).toEqual(["Джимара"]);
  });

  it("перепись по убыванию дворов; запись с переписью-источником — в переписи", () => {
    const table = [census("Б", 1886, 3, ["5"], "2"), census("А", 1886, 12, ["7", "8", "9"], "3"), { ...census("Кадгарон", 1886, 0, []), census: [], sources: [{ source: "Марзоев", page: "128" }] }];
    const blocks = villageBlocks({
      homeVillages: ["Тиб", "Зильги"],
      region: "Куртатинское ущелье",
      sources: [{ kind: "селение", village: "Зильги", credit: "Марзоев И. Т., Габолаев З. П., «Именной список… 1863 года», 2021, с. 285" }],
      table,
      migrationSummaries: [],
    });
    expect(blocks.census.map((c) => c.name)).toEqual(["А", "Б", "Зильги"]);
    expect(blocks.named.map((n) => n.name)).toEqual(["Кадгарон"]);
    expect(blocks.hidden).toEqual(["Тиб"]);
    expect(new Set(allVillageNames(blocks))).toEqual(new Set(["А", "Б", "Кадгарон", "Зильги"]));
    expect(inCensus(blocks.census[0]!.census)).toBe("есть в переписи 1886 года (т. 3, с. 7–9)");
  });
});

import { repeatsQuote } from "@/lib/book-facts";
describe("пересказ без повтора цитаты", () => {
  it("почти дословный пересказ скрывается, пересказ с новым смыслом остаётся", () => {
    expect(repeatsQuote("Тедтоевы из-за кровной мести переселились из Кадгарона в Суадаг, где их приютили Бритаевы.", "Тедтоевы на почве кровной мести переселились из Кадгарона \nв Суадаг, где их приютили Бритаевы.")).toBe(true);
    expect(repeatsQuote("Кулаевы ушли в Дигорское ущелье, в Лезгор, а позже в Дунту.", "Братья жили в с. Дагом.")).toBe(false);
  });
});

describe("написания одного села", () => {
  it("Цимити в старом списке и Цмити в таблице — одно село, без повтора; цитата «жил» показывается", () => {
    const blocks = villageBlocks({
      homeVillages: ["Цмити", "Цимити"],
      region: "",
      sources: [
        { kind: "селение", village: "Цмити", role: "родовое", order: 1, quote: "…назвав его Цмити.", credit: "Гутнов Ф. Х., «Осетинские фамилии», 2012, с. 223" },
        { kind: "селение", village: "Мизур", role: "жил", quote: "Дзиовы из Мизура … разделились на шесть фамилий: … Елоевых …", credit: "Марзоев И. Т., «Фамилии Осетии. Вып. 5», 2025, с. 29" },
      ],
      table: [census("Цмити", 1886, 4, ["10"], "5"), { ...census("Мизур", 1886, 0, []), census: [], sources: [{ source: "Марзоев И. Т., «Фамилии Осетии. Вып. 5», 2025", page: "29" }] }],
      migrationSummaries: [],
    });
    expect(blocks.origins.map((o) => o.name)).toEqual(["Цмити"]);
    expect(blocks.hidden).toEqual([]);
    expect(blocks.named.map((n) => [n.name, n.quote?.slice(0, 5), n.credits.length])).toEqual([["Мизур", "Дзиов", 1]]);
  });
});

describe("версии происхождения (решение владельца 12.12.2026)", () => {
  const M = "Марзоев И. Т., «Фамилии Осетии. Вып. 5», 2025";
  const elo = () =>
    villageBlocks({
      homeVillages: ["Цмити", "Архон"],
      region: "",
      sources: [
        { kind: "селение", village: "Цмити", role: "родовое", order: 1, quote: "…назвав его Цмити.", credit: `${G}, с. 223` },
        { kind: "селение", village: "Архон", role: "родовое", order: 1, version: true, quote: "По другой версии, предок фамилии Ело жил в с. Архон Алагирского ущелья.", credit: `${G}, с. 224` },
        { kind: "селение", village: "Мизур", role: "родовое", order: 1, version: true, quote: "Дзиовы из Мизура … позже разделились на шесть фамилий: … Елоевых …", credit: `${M}, с. 29` },
        { kind: "селение", village: "Мизур", role: "жил", credit: `${M}, с. 220–222 (прошение 1900 года)` },
        { kind: "селение", village: "Гулар", role: "жил", quote: "Со временем многие из Елоевых из Гулара перебрались в Чиколу.", credit: `${G}, с. 224` },
        { kind: "селение", village: "Чикола", role: "жил", quote: "Со временем многие из Елоевых из Гулара перебрались в Чиколу.", credit: `${G}, с. 224` },
      ],
      table: [
        census("Цмити", 1886, 4, ["10"], "5"),
        { ...census("Мизур", 1886, 0, []), census: [], sources: [{ source: M, page: "29" }] },
        { ...census("Гулар", 1863, 3, ["120"]), sources: [{ source: G, page: "224" }] },
        { ...census("Чикола", 1886, 0, []), census: [], sources: [{ source: G, page: "224" }] },
      ],
      migrationSummaries: [],
    });
  it("Елоевы: Цмити родовое, Архон и Мизур — версии после него, не цепочка", () => {
    const b = elo();
    expect(b.origins.map((o) => [o.name, !!o.version])).toEqual([["Цмити", false], ["Архон", true], ["Мизур", true]]);
    expect(b.chain).toBe(false);
  });
  it("Елоевы: Мизур ещё и «жили» по прошению 1900 года, без цитаты с именами; Гулар и Чикола — «жили» с цитатой", () => {
    const b = elo();
    const named = Object.fromEntries(b.named.map((n) => [n.name, n]));
    expect(Object.keys(named).sort()).toEqual(["Гулар", "Мизур", "Чикола"]);
    expect(named["Мизур"]!.quote).toBeUndefined();
    expect(named["Мизур"]!.credits.map((c) => c.text)).toEqual([`${M}, с. 220–222 (прошение 1900 года)`]);
    expect(named["Гулар"]!.quote).toMatch(/из Гулара/);
    expect(named["Гулар"]!.version).toBeUndefined();
  });
  it("версия в «Где ещё жил род» тоже с пометкой; цепочка Ксурт → Тли не ломается версией", () => {
    const b = villageBlocks({
      homeVillages: ["Ксурт", "Тли", "Лисри"],
      region: "",
      sources: [
        { kind: "селение", village: "Ксурт", role: "родовое", order: 0, quote: "Из Ксурта пришёл предок…", credit: `${G}, с. 1` },
        { kind: "селение", village: "Тли", role: "родовое", order: 1, quote: "…обосновался в Тли.", credit: `${G}, с. 1` },
        { kind: "селение", village: "Лисри", role: "родовое", order: 1, version: true, quote: "По преданию, предок жил в Лисри.", credit: `${G}, с. 2` },
      ],
      table: [],
      migrationSummaries: [],
    });
    expect(b.chain).toBe(true);
    expect(b.origins.map((o) => o.name)).toEqual(["Ксурт", "Тли", "Лисри"]);
  });
});

describe("подпись источника без повтора", () => {
  it("«Потерянная Осетия», объект 88 и Потерянная Осетия из таблицы — одна подпись", () => {
    const b = villageBlocks({
      homeVillages: [],
      region: "",
      sources: [{ kind: "селение", village: "Калак", role: "жил", quote: "В село Калак переселились так же фамилия Елоевых…", credit: "«Потерянная Осетия», объект 88" }],
      table: [{ ...census("Калак", 1863, 1, ["177"]), sources: [{ source: "Потерянная Осетия", page: null }] }],
      migrationSummaries: [],
    });
    expect(b.named[0]!.credits.map((c) => c.text)).toEqual(["«Потерянная Осетия», объект 88"]);
  });
});
