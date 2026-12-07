import { describe, expect, it } from "vitest";
import { buildLineage, type LineageClaim } from "@/lib/lineage";
import { rodoTree, teaserSummary } from "@/lib/rodoslovnaya";

// Гутнов, 2012, с. 236: «У него было четыре сына — Толпар, Магка, Царак и Золо».
const families = [
  { id: "tolp", name: "Толпаровы", slug: "tolparovy" },
  { id: "magk", name: "Магкаевы", slug: "magkaevy" },
  { id: "tsar", name: "Цараковы", slug: "tsarakovy" },
  { id: "zolo", name: "Золоевы", slug: "zoloevy" },
];
const ancestors = [
  { id: "sahag", name: "Сахаг", village: "Сахагката" },
  { id: "a-tolp", name: "Толпар", village: "Сахагката" },
  { id: "a-magk", name: "Магка", village: "Сахагката" },
  { id: "a-tsar", name: "Царак", village: "Сахагката" },
  { id: "a-zolo", name: "Золо", village: "Сахагката" },
];
const cards = [{ id: "gutnov", type: "book", source_title: "Гутнов Ф. Х., «Осетинские фамилии», 2012", source_url: "" }];
let n = 0;
const claim = (relation: string, s: [string, string], o: [string, string]): LineageClaim => ({
  id: `c${++n}`,
  relation,
  subject_family_id: s[0] === "f" ? s[1] : null,
  subject_ancestor_id: s[0] === "a" ? s[1] : null,
  object_family_id: o[0] === "f" ? o[1] : null,
  object_ancestor_id: o[0] === "a" ? o[1] : null,
  source_card_id: "gutnov",
  quote: "У него было четыре сына — Толпар, Магка, Царак и Золо.",
  page: "236",
});
const sons = ["tolp", "magk", "tsar", "zolo"];
const claims = [
  ...sons.map((id) => claim("descends_from", ["f", id], ["a", `a-${id}`])),
  ...sons.map((id) => claim("descends_from", ["a", `a-${id}`], ["a", "sahag"])),
];
const tree = (id: string) => rodoTree(buildLineage(id, claims, ancestors, families, cards).root!, new Map(), null);

describe("отец братьев на схеме (Сахаг)", () => {
  it("в центре Сахаг с местом Сахагката, вокруг четыре сына", () => {
    const t = tree("zolo");
    expect(t.center).toBe("Сахаг");
    expect(t.father).toBe("Сахаг");
    expect(t.place).toBe("Сахагката");
    expect(t.root.map((node) => node.name)).toEqual(["Золо", "Магка", "Толпар", "Царак"]);
    // Место у сыновей не повторяется: оно уже у Сахага.
    expect(t.root.every((node) => !node.sub)).toBe(true);
  });
  it("анонс начинается с родоначальника, фамилия страницы первой", () => {
    expect(teaserSummary(tree("zolo"))).toBe(
      "Родоначальник Сахаг из с. Сахагката. У Сахага было четыре сына: Золо, Магка, Толпар и Царак. Они основали четыре фамилии: Золоевых, Магкаевых, Толпаровых и Цараковых.",
    );
    expect(teaserSummary(tree("tolp"))).toMatch(/^Родоначальник Сахаг из с\. Сахагката\. У Сахага было четыре сына: Толпар, Золо, Магка и Царак\./);
  });
  it("без связи с отцом схема прежняя: братья из села", () => {
    const plain = claims.filter((item) => !item.subject_ancestor_id);
    const sib = ["tolp", "magk", "tsar"].map((id) => claim("sibling_of", ["a", `a-${id}`], ["a", "a-zolo"]));
    const t = rodoTree(buildLineage("zolo", [...plain, ...sib], ancestors, families, cards).root!, new Map(), null);
    expect(t.father).toBeNull();
    expect(t.center).toBe("Сахагката");
  });
});

describe("предок в центре и две версии (Кулаевы)", () => {
  const fam = [
    { id: "kul", name: "Кулаевы", slug: "kulaevy" },
    { id: "gab", name: "Габуевы", slug: "gabuevy" },
    { id: "kar", name: "Караевы", slug: "karaevy" },
    { id: "seb", name: "Себетовы", slug: "sebetovy" },
    { id: "sin", name: "Синдировы", slug: "sindirovy" },
  ];
  const anc = [
    { id: "kula", name: "Кула", village: null },
    { id: "tsah", name: "Цахил", village: "Дагом" },
  ];
  const cl = [
    claim("descends_from", ["f", "kul"], ["a", "kula"]),
    ...["kul", "gab", "kar", "seb"].map((id) => claim("descends_from", ["f", id], ["a", "tsah"])),
    claim("branched_from", ["f", "sin"], ["f", "kul"]),
  ];
  it("анонс называет предка первым в каждой версии", async () => {
    const { versionsTeaser } = await import("@/lib/rodoslovnaya");
    const lineage = buildLineage("kul", cl, anc, fam, cards);
    expect(lineage.versions.map((v) => v.label)).toEqual(["предок Кула", "предок Цахил"]);
    const trees = lineage.versions.map((v) => rodoTree(v.root, new Map(), null));
    expect(trees[0]!.center).toBe("Кула");
    expect(versionsTeaser(trees)).toBe(
      "По одной версии, предок Кула. По другой версии, предок Цахил, от него пошли четыре фамилии: Кулаевых, Габуевых, Караевых и Себетовых. От Кулаевых пошли Синдировы.",
    );
  });
  it("у Себетовых один предок: Цахил первым", () => {
    const t = rodoTree(buildLineage("seb", cl, anc, fam, cards).root!, new Map(), null);
    expect(teaserSummary(t)).toBe("Предок Цахил, от него пошли четыре фамилии: Себетовых, Габуевых, Караевых и Кулаевых.");
  });
});

describe("фамилия-потомок при двух версиях предка", () => {
  it("Синдировы: анонс начинается с них самих", async () => {
    const { versionsTeaser } = await import("@/lib/rodoslovnaya");
    const fam = [
      { id: "kul", name: "Кулаевы", slug: "kulaevy" },
      { id: "sin", name: "Синдировы", slug: "sindirovy" },
      { id: "gab", name: "Габуевы", slug: "gabuevy" },
    ];
    const anc = [
      { id: "kula", name: "Кула", village: null },
      { id: "tsah", name: "Цахил", village: null },
    ];
    const cl = [
      claim("descends_from", ["f", "kul"], ["a", "kula"]),
      claim("descends_from", ["f", "kul"], ["a", "tsah"]),
      claim("descends_from", ["f", "gab"], ["a", "tsah"]),
      claim("branched_from", ["f", "sin"], ["f", "kul"]),
    ];
    const lineage = buildLineage("sin", cl, anc, fam, cards);
    expect(versionsTeaser(lineage.versions.map((v) => rodoTree(v.root, new Map(), null)))).toBe("Синдировы пошли от Кулаевых.");
  });
});
