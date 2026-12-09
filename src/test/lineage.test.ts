import { describe, expect, it } from "vitest";
import { buildLineage, lineageNames, relatedFamilies, type LineageClaim } from "@/lib/lineage";

const families = [
  { id: "suan", name: "Суановы", slug: "suanovy" },
  { id: "dzag", name: "Дзагоевы", slug: "dzagoevy" },
  { id: "para", name: "Парастаевы", slug: "parastaevy" },
  { id: "daur", name: "Дауровы", slug: "daurovy", is_stub: true },
  { id: "misik", name: "Мисиковы", slug: "misikovy" },
];
const ancestors = [
  { id: "a-suan", name: "Суан", village: "Ксурт" },
  { id: "a-daur", name: "Даур", village: "Ксурт" },
  { id: "a-misik", name: "Мисик", village: "Ксурт" },
];
const cards = [
  {
    id: "gutnov",
    type: "version",
    source_title: "Гутнов Ф. Х., Осетинские фамилии, 2012, с. 365",
    source_url: "",
  },
  {
    id: "lost",
    type: "version",
    source_title: "Потерянная Осетия: Тли",
    source_url: "https://lostosetia.ru/object/153/",
  },
];
let n = 0;
const claim = (
  relation: string,
  subject: [string, string],
  object: [string, string],
  card = "gutnov",
): LineageClaim => ({
  id: `c${++n}`,
  relation,
  subject_family_id: subject[0] === "f" ? subject[1] : null,
  subject_ancestor_id: subject[0] === "a" ? subject[1] : null,
  object_family_id: object[0] === "f" ? object[1] : null,
  object_ancestor_id: object[0] === "a" ? object[1] : null,
  source_card_id: card,
  quote: "цитата",
  page: card === "gutnov" ? "365" : null,
});
const claims = [
  claim("descends_from", ["f", "suan"], ["a", "a-suan"]),
  claim("sibling_of", ["a", "a-daur"], ["a", "a-suan"]),
  claim("sibling_of", ["a", "a-daur"], ["a", "a-suan"], "lost"),
  claim("sibling_of", ["a", "a-misik"], ["a", "a-suan"]),
  claim("descends_from", ["f", "daur"], ["a", "a-daur"]),
  claim("descends_from", ["f", "misik"], ["a", "a-misik"]),
  claim("branched_from", ["f", "dzag"], ["f", "suan"]),
  claim("branched_from", ["f", "para"], ["f", "dzag"]),
];

describe("buildLineage", () => {
  it("puts the brothers under one node with their families and branches", () => {
    const { root } = buildLineage("suan", claims, ancestors, families, cards);
    expect(root?.name).toBe("Братья из с. Ксурт");
    expect(root?.children.map((node) => node.name)).toEqual(["Суан", "Даур", "Мисик"]);
    const suanovy = root?.children[0]?.children[0];
    expect(suanovy?.current).toBe(true);
    expect(suanovy?.children[0]?.name).toBe("Дзагоевы");
    expect(suanovy?.children[0]?.children[0]?.name).toBe("Парастаевы");
    expect(root?.children[1]?.evidence).toHaveLength(2);
  });

  it("shows the same tree from a stub family, with its own source line", () => {
    const { root } = buildLineage("daur", claims, ancestors, families, cards);
    const daurovy = root?.children.find((node) => node.name === "Даур")?.children[0];
    expect(daurovy?.current).toBe(true);
    expect(daurovy?.stub).toBe(true);
    expect(daurovy?.evidence[0]?.card.source_title).toContain("с. 365");
    // Суан's line on the Дауровы page shows only the claims that tie him to Даур.
    expect(root?.children.find((node) => node.name === "Суан")?.evidence).toHaveLength(2);
  });

  it("climbs branches up to the founder", () => {
    const tree = buildLineage("para", claims, ancestors, families, cards);
    expect(lineageNames(tree)).toEqual(
      new Set(["Суановы", "Дзагоевы", "Парастаевы", "Дауровы", "Мисиковы"]),
    );
  });

  it("drops claims whose source card is not published", () => {
    expect(buildLineage("suan", claims, ancestors, families, []).root).toBeNull();
  });

  it("survives a cycle in the data", () => {
    const loop = [
      claim("branched_from", ["f", "dzag"], ["f", "suan"]),
      claim("branched_from", ["f", "suan"], ["f", "dzag"]),
    ];
    expect(() => buildLineage("suan", loop, ancestors, families, cards)).not.toThrow();
  });
});

describe("several «пошла от» parents", () => {
  const fams = [
    { id: "gabu", name: "Габуевы", slug: "gabuevy" },
    { id: "kuba", name: "Кубатиевы", slug: "kubatievy" },
    { id: "albo", name: "Алборовы", slug: "alborovy" },
    { id: "legk", name: "Легкоевы", slug: "legkoevy" },
  ];
  // Гутнов, с. 124: «По одной из версий, Габуевы произошли от Кубатиевых, по другой — от Алборовых.»
  const versions = [
    claim("branched_from", ["f", "gabu"], ["f", "kuba"]),
    claim("branched_from", ["f", "gabu"], ["f", "albo"]),
    claim("branched_from", ["f", "legk"], ["f", "albo"]),
  ];
  const names = (node: {
    name: string;
    children: { name: string; children: unknown[] }[];
  }): unknown => [node.name, node.children.map((child) => names(child as never))];

  it("shows each parent as its own version instead of nesting one parent in the other", () => {
    const lineage = buildLineage("gabu", versions, [], fams, cards);
    expect(lineage.versions.map((version) => [version.label, names(version.root)])).toEqual([
      [
        "от Алборовых",
        [
          "Алборовы",
          [
            ["Габуевы", []],
            ["Легкоевы", []],
          ],
        ],
      ],
      ["от Кубатиевых", ["Кубатиевы", [["Габуевы", []]]]],
    ]);
    expect(
      lineage.versions.every((version) => version.root.children.some((child) => child.current)),
    ).toBe(true);
    expect(lineageNames(lineage)).toEqual(
      new Set(["Габуевы", "Кубатиевы", "Алборовы", "Легкоевы"]),
    );
  });

  it("puts the version from a XIX-century document before the monograph (owner, 8.12.2026)", () => {
    const marzoev = { id: "marz", type: "book", source_title: "Марзоев И. Т. (сост.) «Фамилии Осетии. Вып. 4» (СОИГСИ, 2024)", source_url: "" };
    const mixed = [
      claim("branched_from", ["f", "gabu"], ["f", "albo"]),
      claim("branched_from", ["f", "gabu"], ["f", "kuba"], "marz"),
    ];
    const lineage = buildLineage("gabu", mixed, [], fams, [...cards, marzoev]);
    expect(lineage.versions.map((version) => version.label)).toEqual(["от Кубатиевых", "от Алборовых"]);
    expect(lineage.root).toBe(lineage.versions[0]?.root);
  });

  it("names the other version on the parent's page", () => {
    const lineage = buildLineage("kuba", versions, [], fams, cards);
    expect(lineage.versions).toEqual([]);
    expect(names(lineage.root as never)).toEqual(["Кубатиевы", [["Габуевы", []]]]);
    expect(lineage.root?.children[0]?.otherParents).toEqual(["Алборовы"]);
  });

  it("splits into versions when the fork is higher up the line", () => {
    const lineage = buildLineage(
      "legk",
      [
        ...versions,
        claim("branched_from", ["f", "albo"], ["f", "kuba"]),
        claim("branched_from", ["f", "albo"], ["f", "gabu"]),
      ],
      [],
      fams,
      cards,
    );
    expect(lineage.versions.map((version) => version.label)).toEqual([
      "от Габуевых",
      "от Кубатиевых",
    ]);
  });
});

describe("several forefathers", () => {
  it("shows one version per forefather of the same family", () => {
    const people = [
      { id: "a-kalok", name: "Калок", village: null },
      { id: "a-tsakhil", name: "Цахил", village: null },
    ];
    const lineage = buildLineage(
      "suan",
      [
        claim("descends_from", ["f", "suan"], ["a", "a-tsakhil"]),
        claim("descends_from", ["f", "suan"], ["a", "a-kalok"]),
      ],
      people,
      families,
      cards,
    );
    expect(
      lineage.versions.map((version) => [
        version.label,
        version.root.name,
        version.root.children[0]?.name,
      ]),
    ).toEqual([
      ["предок Калок", "Калок", "Суановы"],
      ["предок Цахил", "Цахил", "Суановы"],
    ]);
  });
});

describe("relatedFamilies", () => {
  it("lists only approved related links with a public source, one entry per family with all its sources", () => {
    const book = {
      ...claim("related_unspecified", ["f", "misik"], ["f", "suan"]),
      source_card_id: null,
      source_document_id: "book",
    };
    const list = relatedFamilies(
      "suan",
      [
        claim("related_unspecified", ["f", "suan"], ["f", "misik"]),
        book,
        claim("related_unspecified", ["f", "suan"], ["f", "para"], "hidden"),
        claim("branched_from", ["f", "dzag"], ["f", "suan"]),
      ],
      families,
      [...cards, { id: "book", type: "book", source_title: "Гутнов, 2012", source_url: "" }],
    );
    expect(
      list.map((item) => [
        item.name,
        item.evidence.length,
        item.evidence.map((e) => e.card.type).join(","),
      ]),
    ).toEqual([["Мисиковы", 2, "version,book"]]);
  });
});

describe("chain through an ancestor (Суановы → Загой → Дзагоевы)", () => {
  const zagoy = { id: "a-zagoy", name: "Загой", village: null };
  const chainClaims = [
    ...claims,
    claim("descends_from", ["a", "a-zagoy"], ["f", "suan"]),
    claim("descends_from", ["f", "dzag"], ["a", "a-zagoy"]),
  ];
  const shortcutId = claims.find(
    (c) => c.subject_family_id === "dzag" && c.object_family_id === "suan",
  )!.id;

  it("merges the direct link into the chain instead of a second version", () => {
    const lineage = buildLineage("dzag", chainClaims, [...ancestors, zagoy], families, cards);
    expect(lineage.versions).toEqual([]);
    const suanovy = lineage.root!.children.find((n) => n.name === "Суан")!.children[0]!;
    expect(suanovy.name).toBe("Суановы");
    const zagoyNode = suanovy.children.find((n) => n.kind === "ancestor")!;
    expect(zagoyNode.name).toBe("Загой");
    const dzag = zagoyNode.children[0]!;
    expect(dzag).toMatchObject({ name: "Дзагоевы", current: true });
    // The shortcut's quote stays with the chain's sources.
    expect(dzag.evidence.map((e) => e.claimId)).toContain(shortcutId);
    expect(dzag.children.map((n) => n.name)).toEqual(["Парастаевы"]);
  });

  it("without «Загой от Суановых» the family's own forefather still stands under its parent family", () => {
    // Одна цитата связывает Дзагоевых и с Суановыми, и с Загоем: Суановы → Загой → Дзагоевы.
    const withoutChain = [...claims, claim("descends_from", ["f", "dzag"], ["a", "a-zagoy"])];
    const lineage = buildLineage("dzag", withoutChain, [...ancestors, zagoy], families, cards);
    expect(lineage.versions).toEqual([]);
    const suanovy = lineage.root!.children.find((n) => n.name === "Суан")!.children[0]!;
    expect(suanovy.children.map((n) => n.name)).toEqual(["Загой"]);
    expect(suanovy.children[0]!.children.map((n) => n.name)).toEqual(["Дзагоевы"]);
  });
});

describe("versions of kinship between ancestors", () => {
  const fams = [{ id: "kund", name: "Кундуховы", slug: "kundukhovy" }, { id: "tul", name: "Тулатовы", slug: "tulatovy" }];
  const anc = [
    { id: "tulat", name: "Тулат", village: null },
    { id: "kundukh", name: "Кундух", village: null },
  ];
  const books = [
    { id: "tag", type: "version", source_title: "Марзоев И.-Б., «Тагаурские князья в Северной Осетии», 2018", source_url: "" },
    { id: "gut", type: "version", source_title: "Гутнов Ф. Х., «Осетинские фамилии», 2012", source_url: "" },
  ];
  const list = [
    claim("descends_from", ["f", "kund"], ["a", "kundukh"], "tag"),
    claim("descends_from", ["f", "tul"], ["a", "tulat"], "tag"),
    claim("descends_from", ["a", "kundukh"], ["a", "tulat"], "tag"),
    claim("sibling_of", ["a", "tulat"], ["a", "kundukh"], "gut"),
  ];
  const names = (node: { name: string; children: { name: string; children: unknown[] }[] }): string =>
    `${node.name}(${node.children.map((c) => names(c as never)).join(",")})`;

  it("shows «son» and «brother» as two versions, the lineage book first", () => {
    const lineage = buildLineage("kund", list, anc, fams, books);
    expect(lineage.versions).toHaveLength(2);
    // Основная: Тулат → Кундух → Кундуховы.
    expect(names(lineage.versions[0]!.root as never)).toMatch(/^Тулат\(.*Кундух\(Кундуховы/);
    // Вторая: Тулат и Кундух братья, ни один не над другим.
    expect(names(lineage.versions[1]!.root as never)).not.toMatch(/Тулат\([^)]*Кундух\(/);
    expect(new Set(lineage.versions.map((v) => v.label)).size).toBe(2);
  });

  it("gives one version per father when two sources name different fathers", () => {
    const a2 = [...anc, { id: "ruvas", name: "Рувасон", village: null }, { id: "mizur", name: "Мизур", village: null }];
    const l2 = [
      claim("descends_from", ["f", "kund"], ["a", "kundukh"], "gut"),
      claim("descends_from", ["a", "kundukh"], ["a", "mizur"], "gut"),
      claim("descends_from", ["a", "kundukh"], ["a", "ruvas"], "gut"),
      claim("descends_from", ["a", "ruvas"], ["a", "mizur"], "gut"),
    ];
    const lineage = buildLineage("kund", l2, a2, fams, books);
    expect(lineage.versions).toHaveLength(2);
    const shapes = lineage.versions.map((v) => names(v.root as never));
    expect(shapes).toContain("Мизур(Кундух(Кундуховы()),Рувасон())");
    expect(shapes).toContain("Мизур(Рувасон(Кундух(Кундуховы())))");
  });

  it("does not move a brother with his own named father under the founder's father", () => {
    // Сидамон — сын Ос-Багатара; в версии «Габа и его сын Кусагон» он не сын Габы, хотя брат Кусагона.
    const f3 = [{ id: "koz", name: "Козаевы", slug: "kozaevy" }];
    const a3 = [
      { id: "gaba", name: "Габа", village: null },
      { id: "osb", name: "Ос-Багатар", village: null },
      { id: "kus", name: "Кусагон", village: null },
      { id: "sid", name: "Сидамон", village: null },
    ];
    const l3 = [
      claim("descends_from", ["f", "koz"], ["a", "kus"], "gut"),
      claim("descends_from", ["a", "kus"], ["a", "gaba"], "gut"),
      claim("descends_from", ["a", "sid"], ["a", "osb"], "gut"),
      claim("sibling_of", ["a", "sid"], ["a", "kus"], "gut"),
    ];
    const lineage = buildLineage("koz", l3, a3, f3, books);
    const shapes = (lineage.versions.length ? lineage.versions.map((v) => v.root) : [lineage.root]).map((r) => names(r as never));
    expect(shapes.some((s) => /^Габа\(.*Сидамон/.test(s))).toBe(false);
    expect(shapes.some((s) => /^Габа\(Кусагон\(Козаевы/.test(s))).toBe(true);
  });

  it("shows the family tradition only as a later version and never in place of the book", () => {
    // Гутнов: Суан, Даур, Мисик — братья. Предание Суановых: Суан, Даур, Мальсаг — сыновья Сосмага.
    const f4 = [
      { id: "suan", name: "Суановы", slug: "suanovy" },
      { id: "daur", name: "Дауровы", slug: "daurovy" },
      { id: "misik", name: "Мисиковы", slug: "misikovy" },
    ];
    const a4 = [
      { id: "a-suan", name: "Суан", village: null },
      { id: "a-daur", name: "Даур", village: null },
      { id: "a-misik", name: "Мисик", village: null },
      { id: "a-sosmag", name: "Сосмаг", village: null },
      { id: "a-malsag", name: "Мальсаг", village: null },
    ];
    const c4 = [
      ...cards,
      { id: "arh", type: "legend", source_title: "Воспоминания С. С. Суанова, семейный архив · по семейному преданию Суановых", source_url: "" },
    ];
    const l4 = [
      claim("descends_from", ["f", "suan"], ["a", "a-suan"]),
      claim("descends_from", ["f", "daur"], ["a", "a-daur"]),
      claim("descends_from", ["f", "misik"], ["a", "a-misik"]),
      claim("sibling_of", ["a", "a-daur"], ["a", "a-suan"]),
      claim("sibling_of", ["a", "a-misik"], ["a", "a-suan"]),
      claim("descends_from", ["a", "a-suan"], ["a", "a-sosmag"], "arh"),
      claim("descends_from", ["a", "a-daur"], ["a", "a-sosmag"], "arh"),
      claim("descends_from", ["a", "a-malsag"], ["a", "a-sosmag"], "arh"),
      claim("sibling_of", ["a", "a-malsag"], ["a", "a-suan"], "arh"),
    ];
    const suan = buildLineage("suan", l4, a4, f4, c4);
    expect(suan.versions).toHaveLength(2);
    const [book, told] = suan.versions;
    expect(book!.tradition).toBeFalsy();
    expect(names(book!.root as never)).not.toMatch(/Сосмаг|Мальсаг/);
    expect(names(book!.root as never)).toMatch(/Мисик/);
    expect(told!.tradition).toBe(true);
    expect(told!.basis?.source).toBe("по семейному преданию Суановых");
    expect(names(told!.root as never)).toMatch(/^Сосмаг\(/);
    expect(names(told!.root as never)).toMatch(/Мальсаг/);
    expect(names(told!.root as never)).not.toMatch(/Мисик/);
    // Мисиковы в предании не названы: у них схема только по книге.
    expect(buildLineage("misik", l4, a4, f4, c4).versions.some((v) => v.tradition)).toBe(false);
    expect(buildLineage("daur", l4, a4, f4, c4).versions.some((v) => v.tradition)).toBe(true);
  });
});

describe("separate branch of a family (decision of 9 Dec 2026: Digor Abaevs from Basluk)", () => {
  it("shows the branch as its own labelled version and keeps the main line first", () => {
    const fams = [...families, { id: "abae", name: "Абаевы", slug: "abaevy" }];
    const ancs = [...ancestors, { id: "a-agu", name: "Агуз", village: null }, { id: "a-bas", name: "Баслук", village: null }];
    const main = claim("descends_from", ["f", "abae"], ["a", "a-agu"]);
    const branch = { ...claim("descends_from", ["f", "abae"], ["a", "a-bas"]), page: "10", reason: "ветвь: дигорские Абаевы" };
    const lineage = buildLineage("abae", [main, branch], ancs, fams, cards);
    expect(lineage.versions).toHaveLength(2);
    expect(lineage.versions[0]!.branch).toBeUndefined();
    expect(lineage.versions[0]!.root.name).toBe("Агуз");
    expect(lineage.versions[1]!.branch).toBe("дигорские Абаевы");
    expect(lineage.versions[1]!.root.name).toBe("Баслук");
    expect(lineage.versions[1]!.basis?.page).toBe("10");
  });
  it("shows only the branch when the family has no other line", () => {
    const fams = [...families, { id: "abae", name: "Абаевы", slug: "abaevy" }];
    const ancs = [...ancestors, { id: "a-bas", name: "Баслук", village: null }];
    const branch = { ...claim("descends_from", ["f", "abae"], ["a", "a-bas"]), reason: "ветвь: дигорские Абаевы" };
    const lineage = buildLineage("abae", [branch], ancs, fams, cards);
    expect(lineage.versions).toHaveLength(1);
    expect(lineage.versions[0]!.branch).toBe("дигорские Абаевы");
  });
});
