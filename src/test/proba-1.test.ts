import { describe, expect, it } from "vitest";
import { buildLineage, type LineageClaim } from "@/lib/lineage";
import { relatedTeaser, rodoTree, teaserSummary, versionsTeaser } from "@/lib/rodoslovnaya";

// Связи пробной пачки конвейера (7 декабря 2026), как в базе; цитаты Гутнова, 2012.
const cards = [{ id: "g", type: "book", source_title: "Гутнов Ф. Х., «Осетинские фамилии», 2012", source_url: "" }];
let n = 0;
const claim = (relation: string, s: [string, string], o: [string, string], quote: string, page: string): LineageClaim => ({
  id: `c${++n}`,
  relation,
  subject_family_id: s[0] === "f" ? s[1] : null,
  subject_ancestor_id: s[0] === "a" ? s[1] : null,
  object_family_id: o[0] === "f" ? o[1] : null,
  object_ancestor_id: o[0] === "a" ? o[1] : null,
  source_card_id: "g",
  quote,
  page,
});
const trees = (id: string, claims: LineageClaim[], ancestors: { id: string; name: string; village: string | null }[], families: { id: string; name: string; slug: string }[]) => {
  const lineage = buildLineage(id, claims, ancestors, families, cards);
  const roots = lineage.versions.length ? lineage.versions.map((v) => v.root) : [lineage.root!];
  return roots.map((root) => rodoTree(root, new Map(), null));
};
const anc = (...names: string[]) => names.map((name) => ({ id: name, name, village: null }));

describe("пробная пачка: схема и анонс", () => {
  it("Кантемировы: родоначальник и три сына без склонения имени", () => {
    const q = "Черкезия (Царгас) … три сына";
    const claims = [
      claim("descends_from", ["f", "kant"], ["a", "Кантемир"], q, "374"),
      claim("descends_from", ["a", "Кантемир"], ["a", "Черкезия"], q, "374"),
      claim("sibling_of", ["a", "Кантемир"], ["a", "Карабугай"], q, "374"),
      claim("sibling_of", ["a", "Кантемир"], ["a", "Таймаз"], q, "374"),
    ];
    const [t] = trees("kant", claims, anc("Кантемир", "Черкезия", "Карабугай", "Таймаз"), [{ id: "kant", name: "Кантемировы", slug: "kantemirovy" }]);
    expect(teaserSummary(t!)).toBe(
      "Родоначальник Черкезия и его три сына: Кантемир (от него Кантемировы), Карабугай и Таймаз.",
    );
  });

  it("Будаевы: без отца и села в центре нет подписи, анонс по версиям", () => {
    const q = "Буда, Батар и Темур — были родными братьями";
    const claims = [
      claim("descends_from", ["f", "bud"], ["a", "Буда"], q, "66"),
      claim("sibling_of", ["a", "Буда"], ["a", "Батар"], q, "66"),
      claim("sibling_of", ["a", "Буда"], ["a", "Темур"], q, "66"),
      claim("descends_from", ["f", "bud"], ["a", "Туаз"], "предка фамилии Будаевых звали Туаз", "107"),
    ];
    const ts = trees("bud", claims, anc("Буда", "Батар", "Темур", "Туаз"), [{ id: "bud", name: "Будаевы", slug: "budaevy" }]);
    const group = ts.find((t) => t.ringOneAncestors)!;
    expect(group.center).toBe("");
    expect(teaserSummary(group)).toBe("Предок Буда и два его брата: Батар и Темур.");
    expect(versionsTeaser(ts)).toBe("По одной версии, предок Буда и два его брата: Батар и Темур. По другой версии, предок Туаз.");
    expect(versionsTeaser(ts)).not.toMatch(/Братья|с\. Братья/);
  });

  it("Хаевы: цепочка от самого раннего предка Газай → Дзау → Сата → Хай", () => {
    const claims = [
      claim("descends_from", ["f", "khay"], ["a", "Хай"], "У Сата родился сын Хай", "130"),
      claim("descends_from", ["a", "Хай"], ["a", "Сата"], "У Сата родился сын Хай", "130"),
      claim("descends_from", ["a", "Сата"], ["a", "Дзау"], "два сына: Сата и Бузар", "130"),
      claim("sibling_of", ["a", "Сата"], ["a", "Бузар"], "два сына: Сата и Бузар", "130"),
      claim("descends_from", ["a", "Дзау"], ["a", "Газай"], "младшего звали Дзау", "130"),
    ];
    const [t] = trees("khay", claims, anc("Хай", "Сата", "Дзау", "Газай", "Бузар"), [{ id: "khay", name: "Хаевы", slug: "khaevy" }]);
    expect(t!.center).toBe("Газай");
    expect(t!.root.map((node) => node.name)).toEqual(["Дзау"]);
    expect(t!.root[0]!.children.map((node) => node.name)).toEqual(["Сата", "Бузар"]);
    expect(t!.root[0]!.children[0]!.children[0]!.name).toBe("Хай");
    expect(teaserSummary(t!)).toBe("Родоначальник Газай. Предки Хаевых по линии: Газай, Дзау, Сата, Хай.");
  });

  it("Газзаевы: Кочиевы → Газа → Газзаевы, Хурум отдельной версией", () => {
    const q290 = "Последних относят к выделившимся от Кочиевых, хотя их предка звали Газа.";
    const claims = [
      claim("branched_from", ["f", "gaz"], ["f", "koch"], q290, "290"),
      claim("descends_from", ["f", "gaz"], ["a", "Газа"], q290, "290"),
      claim("descends_from", ["f", "gaz"], ["a", "Хурум"], "Родоначальником Газзаевых … был Хурум", "134"),
      claim("branched_from", ["f", "koch"], ["f", "kall"], "Кочиевы произошли от Каллаговых", "358"),
    ];
    const fams = [
      { id: "gaz", name: "Газзаевы", slug: "gazzaevy" },
      { id: "koch", name: "Кочиевы", slug: "kochievy" },
      { id: "kall", name: "Каллаговы", slug: "kallagovy" },
    ];
    const ts = trees("gaz", claims, anc("Газа", "Хурум"), fams);
    expect(ts).toHaveLength(2);
    const withParent = ts.find((t) => t.rootFamily)!;
    const kochievy = withParent.root.find((node) => node.name === "Кочиевы")!;
    expect(kochievy.children[0]!.name).toBe("Газа");
    expect(kochievy.children[0]!.children.some((node) => node.name === "Газзаевы")).toBe(true);
    expect(versionsTeaser(ts)).toBe("По одной версии, Газзаевы пошли от Кочиевых: их предок Газа. По другой версии, предок Хурум.");
  });

  it("Базаевы: только родственные фамилии", () => {
    expect(relatedTeaser(["Наниевы", "Нартикоевы", "Засеевы"])).toBe("Родственные фамилии: Наниевы, Нартикоевы и Засеевы.");
    expect(relatedTeaser([])).toBe("");
  });
});

describe("пачка 2: исправления анонсов", () => {
  it("Адаевы: фамилия при имени того сына, который её основал", () => {
    const q = "Одного из его сыновей звали Кульчи, другого — Ада.";
    const claims = [
      claim("descends_from", ["f", "ada"], ["a", "Ада"], q, "301"),
      claim("descends_from", ["a", "Ада"], ["a", "Тарион Тулабег"], q, "301"),
      claim("descends_from", ["a", "Кульчи"], ["a", "Тарион Тулабег"], q, "301"),
      claim("sibling_of", ["a", "Ада"], ["a", "Кульчи"], q, "301"),
    ];
    const [t] = trees("ada", claims, anc("Ада", "Кульчи", "Тарион Тулабег"), [{ id: "ada", name: "Адаевы", slug: "adaevy" }]);
    expect(teaserSummary(t!)).toBe("Родоначальник Тарион Тулабег и его два сына: Ада (от него Адаевы) и Кульчи.");
  });

  it("Баразговы: фамилия-родитель в анонсе", () => {
    const q = "Своими родственниками считают Цопановых… Баразг";
    const claims = [
      claim("descends_from", ["f", "bar"], ["a", "Баразг"], q, "61"),
      claim("branched_from", ["f", "bar"], ["f", "tsop"], q, "61"),
    ];
    const fams = [{ id: "bar", name: "Баразговы", slug: "barazgovy" }, { id: "tsop", name: "Цопановы", slug: "tsopanovy" }];
    const [t] = trees("bar", claims, anc("Баразг"), fams);
    expect(teaserSummary(t!)).toBe("Баразговы пошли от Цопановых: их предок Баразг.");
  });

  it("Басаевы: три версии называются номерами, как на переключателе", () => {
    const claims = [
      claim("descends_from", ["f", "bas"], ["a", "Бас"], "Бас … От него произошли Басаевы.", "61"),
      claim("descends_from", ["f", "bas"], ["a", "Баса"], "Сыновей первой жены звали … Баса", "200"),
      claim("descends_from", ["a", "Баса"], ["a", "Дадаг"], "У Дадага было пятеро сыновей", "405"),
      claim("descends_from", ["a", "Дадаг"], ["a", "Цмити"], "основателя фамилии звали Цмити", "200"),
      claim("descends_from", ["f", "bas"], ["a", "Дадига"], "От Дадига произошли фамилии", "90"),
    ];
    const ts = trees("bas", claims, anc("Бас", "Баса", "Дадаг", "Цмити", "Дадига"), [{ id: "bas", name: "Басаевы", slug: "basaevy" }]);
    const text = versionsTeaser(ts);
    expect(text).toMatch(/^Версия 1: предок Бас\. Версия 2: родоначальник Цмити\..* Версия 3: предок Дадига\.$/);
    expect(text).not.toMatch(/По другой версии/);
  });
});

describe("пачка 3: схема", () => {
  it("Богиевы: фамилия-родитель и свой предок на одной странице дают одну линию", () => {
    const claims = [
      claim("descends_from", ["f", "bog"], ["a", "Боги"], "Тасоев Боги стал кровником и бежал в Северную Осетию.", "101"),
      claim("branched_from", ["f", "bog"], ["f", "tas"], "Согласно фамильному преданию, Богиевы произошли от Тасоевых.", "101"),
    ];
    const fams = [{ id: "bog", name: "Богиевы", slug: "bogievy" }, { id: "tas", name: "Тасоевы", slug: "tasoevy" }];
    const ts = trees("bog", claims, anc("Боги"), fams);
    expect(ts).toHaveLength(1);
    expect(versionsTeaser(ts)).toBe("Богиевы пошли от Тасоевых: их предок Боги.");
  });

  it("Газзаевы: свой предок на другой странице остаётся отдельной версией", () => {
    const claims = [
      claim("descends_from", ["f", "gaz"], ["a", "Хурум"], "Хурум", "134"),
      claim("branched_from", ["f", "gaz"], ["f", "koch"], "от Кочиевых", "290"),
    ];
    const fams = [{ id: "gaz", name: "Газзаевы", slug: "gazzaevy" }, { id: "koch", name: "Кочиевы", slug: "kochievy" }];
    expect(trees("gaz", claims, anc("Хурум"), fams)).toHaveLength(2);
  });

  it("Бесоловы: прямая связь с дальним предком из цепочки не даёт своей версии", () => {
    const claims = [
      claim("descends_from", ["f", "bes"], ["a", "Габа"], "фамилия произошла от Габа", "81"),
      claim("descends_from", ["f", "bes"], ["a", "Бесол"], "От Бесола пошли три фамилии", "82"),
      claim("descends_from", ["a", "Бесол"], ["a", "Тега"], "Тега … Бесол", "82"),
      claim("descends_from", ["a", "Тега"], ["a", "Габа"], "Габа … Тега", "82"),
    ];
    const ts = trees("bes", claims, anc("Габа", "Тега", "Бесол"), [{ id: "bes", name: "Бесоловы", slug: "besolovy" }]);
    expect(ts).toHaveLength(1);
    expect(versionsTeaser(ts)).toMatch(/Габа, Тега, Бесол/);
  });

  it("Кулаевы и Бесоловы после склейки Цахила (8.12): перечень фамилий от Цахила, одна линия у Бесоловых", () => {
    const q300 = "Их предком был Цахил";
    const chain = "у Кусагона был сын Цахил, у Цахила — Гарсо, у Гарсо — Тега, у Тега — Бесол";
    const claims = [
      claim("descends_from", ["f", "kul"], ["a", "Цахил"], q300, "300"),
      claim("descends_from", ["f", "gab"], ["a", "Цахил"], q300, "300"),
      claim("descends_from", ["f", "kar"], ["a", "Цахил"], q300, "300"),
      claim("descends_from", ["f", "seb"], ["a", "Цахил"], q300, "300"),
      claim("descends_from", ["f", "kul"], ["a", "Кула"], "Кула, внука Кусагона", "300"),
      claim("descends_from", ["a", "Цахил"], ["a", "Кусагон"], chain, "82"),
      claim("descends_from", ["a", "Кусагон"], ["a", "Габа"], "Старшим из них был Кусагон", "82"),
      claim("descends_from", ["a", "Гарсо"], ["a", "Цахил"], chain, "82"),
      claim("descends_from", ["a", "Тега"], ["a", "Гарсо"], chain, "82"),
      claim("descends_from", ["a", "Бесол"], ["a", "Тега"], chain, "82"),
      claim("descends_from", ["a", "Дежи"], ["a", "Бесол"], "У Бесола было семь сыновей", "82"),
      claim("descends_from", ["f", "bes"], ["a", "Бесол"], "От Бесола пошли три фамилии", "82"),
      claim("descends_from", ["f", "bes"], ["a", "Дежи"], "являются потомками Дежи", "82"),
      claim("descends_from", ["f", "bes"], ["a", "Габа"], "фамилия произошла от Габа", "81"),
    ];
    const ancestors = anc("Цахил", "Кула", "Кусагон", "Габа", "Гарсо", "Тега", "Бесол", "Дежи");
    const families = [["kul", "Кулаевы"], ["gab", "Габуевы"], ["kar", "Караевы"], ["seb", "Себетовы"], ["bes", "Бесоловы"]].map(
      ([id, name]) => ({ id: id!, name: name!, slug: id! }),
    );
    expect(versionsTeaser(trees("kul", claims, ancestors, families))).toBe(
      "По одной версии, предок Кула. По другой версии, родоначальник Габа. Предки Кулаевых по линии: Габа, Кусагон, Цахил. От предка Цахил пошли четыре фамилии: Кулаевых, Габуевых, Караевых и Себетовых.",
    );
    const bes = trees("bes", claims, ancestors, families);
    expect(bes).toHaveLength(1);
    expect(versionsTeaser(bes)).toBe("Родоначальник Габа. Предки Бесоловых по линии: Габа, Кусагон, Цахил, Гарсо, Тега, Бесол, Дежи.");
  });

  it("Брциевы: один сын Калока и две фамилии от него, без «Сыновья основали»", () => {
    const q = "У него было четыре сына: Калока, Дадига, Таджи и Баджи. От Калока произошли следующие фамилии: … Брциевы, … Бугаевы.";
    const claims = [
      claim("descends_from", ["a", "Калока"], ["a", "Цмити"], q, "90"),
      claim("descends_from", ["f", "brc"], ["a", "Калока"], q, "90"),
      claim("descends_from", ["f", "bug"], ["a", "Калока"], q, "90"),
    ];
    const families = [{ id: "brc", name: "Брциевы", slug: "brtsievy" }, { id: "bug", name: "Бугаевы", slug: "bugaevy" }];
    const text = versionsTeaser(trees("brc", claims, anc("Калока", "Цмити"), families));
    expect(text).toBe("Родоначальник Цмити и его сын Калока (от него Брциевы и Бугаевы).");
    expect(text).not.toMatch(/Сыновья/);
  });
});
