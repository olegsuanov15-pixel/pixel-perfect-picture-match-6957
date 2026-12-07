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
      "Родоначальник Черкезия и его три сына: Кантемир, Карабугай и Таймаз. Один из них основал фамилию Кантемировых.",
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
