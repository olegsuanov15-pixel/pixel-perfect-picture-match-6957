import { describe, expect, it } from "vitest";
import type { LineageNode } from "@/lib/lineage";
import type { RodoNode, RodoTree } from "@/lib/rodoslovnaya";
import {
  brothersPhrase,
  placeLocative,
  CENTER,
  radialLayout,
  rodoTree,
  shortPlace,
  topDownLayout,
  teaserSummary,
  unknownGenerations,
} from "@/lib/rodoslovnaya";

const fam = (
  name: string,
  slug: string,
  children: LineageNode[] = [],
  current = false,
): LineageNode => ({
  key: `f:${slug}`,
  kind: "family",
  name,
  slug,
  evidence: [],
  children,
  ...(current ? { current } : {}),
});
const anc = (name: string, children: LineageNode[]): LineageNode => ({
  key: `a:${name}`,
  kind: "ancestor",
  name,
  village: "Ксурт",
  evidence: [],
  children,
});

const root: LineageNode = {
  key: "g",
  kind: "group",
  name: "Братья из с. Ксурт",
  evidence: [],
  children: [
    anc("Суан", [
      fam(
        "Суановы",
        "suanovy",
        [fam("Дзагоевы", "dzagoevy", [fam("Парастаевы", "parastaevy")])],
        true,
      ),
    ]),
    anc("Даур", [fam("Дауровы", "daurovy")]),
    anc("Мисик", [fam("Мисиковы", "misikovy")]),
  ],
};
const places = new Map([
  ["suanovy", { home_villages: ["Тли (Мамисонское ущелье) — где жили Суановы"] }],
]);

describe("rodoslovnaya", () => {
  it("cleans village names", () => {
    expect(shortPlace({ home_villages: ["Тли (Мамисонское ущелье) — где жили Суановы"] })).toBe(
      "Тли",
    );
    expect(shortPlace({ home_villages: [], region: "Дагом, Камунта" })).toBe("Дагом");
  });

  it("puts the common village in the centre and the current family's ancestor as main", () => {
    const tree = rodoTree(root, places, null);
    expect(tree.center).toBe("Ксурт");
    // Сначала предок, под ним его фамилия — у всех братьев одинаково; место у фамилии.
    expect(tree.root.map((n) => [n.name, n.role, n.slug])).toEqual([
      ["Суан", "main", undefined],
      ["Даур", "brother", undefined],
      ["Мисик", "brother", undefined],
    ]);
    expect(tree.root.map((n) => n.children.find((c) => c.slug)?.name)).toEqual([
      "Суановы",
      "Дауровы",
      "Мисиковы",
    ]);
    const suanovy = tree.root[0]!.children[0]!;
    expect(suanovy).toMatchObject({ role: "main", sub: "Тли", moved: "ушёл в Тли" });
    expect(tree.root[0]!.sub).toBeUndefined();
    expect(tree.mainFamily).toBe("Суановы");
  });

  it("places each generation on its ring and labels without overlaps", () => {
    const { placed, labels, step } = radialLayout(rodoTree(root, places, null));
    for (const p of placed)
      expect(Math.hypot(p.x - CENTER.x, p.y - CENTER.y)).toBeCloseTo(step * p.depth, 5);
    for (let i = 0; i < labels.length; i++)
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i]!.box,
          b = labels[j]!.box;
        expect(
          a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1,
          `${labels[i]!.name} / ${labels[j]!.name}`,
        ).toBe(false);
      }
  });

  it("adds the personal line only under its anchor", () => {
    const line = {
      anchor: "Суан",
      unknownGenerations: null,
      people: [
        { name: "Давид", short: "Давид" },
        { name: "Олег", short: "Олег" },
      ],
    };
    const tree = rodoTree(root, places, line);
    const main = tree.root[0]!.children[0]!;
    expect(main.children[0]!.role).toBe("unknown");
    expect(main.children[0]!.children[0]!.children[0]!.role).toBe("you");
    // Без своей линии у главной ветви только хвост неизвестных поколений.
    const other = rodoTree(root, places, { ...line, anchor: "Нет" }).root[0]!.children[0]!;
    expect(other.children.filter((n) => n.role === "unknown").map((n) => n.tail)).toEqual([true]);
    expect(other.children[0]!.children).toEqual([]);
  });

  it("main line of the page family goes outward, other families branch off", () => {
    const tree = rodoTree(root, places, null);
    const main = tree.root[0]!.children[0]!;
    const tail = main.children[0]!;
    expect(tail).toMatchObject({
      role: "unknown",
      tail: true,
      name: "Суановы · поколения неизвестны",
    });
    const { placed } = radialLayout(tree);
    const depth = Math.max(...placed.map((p) => p.depth));
    expect(placed.find((p) => p.node.key === "tail")!.depth).toBe(depth);
    // Ветвь в другую фамилию уходит в сторону от луча главной линии.
    const at = (name: string) => placed.find((p) => p.node.name === name)!.angle;
    const tailAngle = placed.find((p) => p.node.key === "tail")!.angle;
    expect(Math.abs(at("Дзагоевы") - tailAngle)).toBeGreaterThan(20);
  });

  it("lays the tree out by generation rows", () => {
    const { placed } = topDownLayout(rodoTree(root, places, null));
    for (const p of placed) expect(p.y).toBe(50 + p.depth * 96);
  });
});

describe("chain through an ancestor", () => {
  it("shows Загой as its own node on the next ring, with the place from the quote", () => {
    const card = {
      id: "g",
      type: "version",
      source_title: "Гутнов Ф. Х., «Осетинские фамилии», 2012",
      source_url: "",
    };
    const quote = "Суанов Загой поселился в Кемульти. От Загоя пошла фамилия Дзагоевых";
    const zagoy: LineageNode = {
      key: "ancestor:z",
      kind: "ancestor",
      name: "Загой",
      evidence: [{ claimId: "z", quote, page: "365", card }],
      children: [
        {
          ...fam("Дзагоевы", "dzagoevy", [], true),
          evidence: [{ claimId: "d", quote, page: "365", card }],
        },
      ],
    };
    const chainRoot: LineageNode = {
      ...root,
      children: [anc("Суан", [fam("Суановы", "suanovy", [zagoy])]), ...root.children.slice(1)],
    };
    const tree = rodoTree(chainRoot, places, null, new Set());
    expect(tree.root[0]!.role).toBe("main");
    const main = tree.root[0]!.children[0]!;
    expect(main).toMatchObject({ name: "Суановы", role: "main", onLine: true });
    expect(main.children[0]).toMatchObject({ name: "Загой", role: "branch", sub: "Кемульта" });
    // На странице Дзагоевых их линия Суан → Загой → Дзагоевы тёмная, хвост — от Дзагоевых.
    expect(main.children[0]!.onLine).toBe(true);
    const dzag = main.children[0]!.children[0]!;
    expect(dzag.onLine).toBe(true);
    expect(dzag.children[0]).toMatchObject({
      tail: true,
      name: "Дзагоевы · поколения неизвестны",
    });
    expect(dzag).toMatchObject({ name: "Дзагоевы", current: true, place: "Кемульта" });
    // Место подписано только у первого узла цепочки, где оно появилось.
    expect(dzag.sub).toBeUndefined();
    const { placed, step } = radialLayout(tree);
    expect(placed.find((p) => p.node.name === "Загой")!.depth).toBe(3);
    expect(placed.find((p) => p.node.name === "Дзагоевы")!.depth).toBe(4);
    expect(step).toBeGreaterThan(0);
  });
});

describe("no mockup placeholders", () => {
  it("says how many generations are unknown in words", () => {
    expect(unknownGenerations(null)).toBe("поколения неизвестны");
    expect(unknownGenerations(1)).toBe("одно поколение неизвестно");
    expect(unknownGenerations(3)).toBe("три поколения неизвестны");
    expect(unknownGenerations(12)).toBe("двенадцать поколений неизвестно");
  });
});

describe("overview teaser", () => {
  it("summarises founder, brothers and descendant families", () => {
    const text = teaserSummary(rodoTree(root, places, null));
    expect(text).toMatch(
      /^Предок Суан из с\. Ксурт\. Суан и два его брата, Даур и Мисик, основали три фамилии: Суановых, Дауровых и Мисиковых\./,
    );
    expect(text).toContain("От Суановых пошли Дзагоевы");
    expect(text).not.toContain("[");
  });
});

describe("brothers phrase: every count matches the names next to it", () => {
  const b = (name: string, family?: string) => ({ name, families: family ? [family] : [] });

  it("Суановы: founder first, all four families counted", () => {
    const tree = rodoTree(
      {
        ...root,
        children: [...root.children, anc("Цаллаг", [fam("Цаллаговы", "tsallagovy")])],
      },
      places,
      null,
    );
    expect(teaserSummary(tree)).toBe(
      "Предок Суан из с. Ксурт. Суан и три его брата, Даур, Мисик и Цаллаг, основали четыре фамилии: Суановых, Дауровых, Мисиковых и Цаллаговых. От Суановых пошли Дзагоевы и Парастаевы.",
    );
  });

  it("one brother", () => {
    expect(brothersPhrase("Суан", "Суановы", [b("Даур", "Дауровы")])).toBe(
      "Суан и его брат Даур основали две фамилии: Суановых и Дауровых",
    );
  });

  it("names a family once when two brothers lead to it by different books", () => {
    expect(
      brothersPhrase("Калаог", null, [b("Дзити", "Дзитиевы"), { ...b("Бадзи", "Бугаевы"), families: ["Бугаевы", "Дзитиевы"] }]),
    ).toBe("Калаог и два его брата, Дзити и Бадзи, основали две фамилии: Дзитиевых и Бугаевых");
  });

  it("declines brothers and families for 2, 3, 4, 5 and 11 brothers", () => {
    const many = (n: number) =>
      brothersPhrase(
        "Суан",
        "Суановы",
        Array.from({ length: n }, (_, i) => b(`Брат${i + 1}`, `Фамилия${i + 1}вы`)),
      );
    expect(many(2)).toMatch(/^Суан и два его брата, .* основали три фамилии: Суановых, /);
    expect(many(3)).toMatch(/^Суан и три его брата, .* основали четыре фамилии: /);
    expect(many(4)).toMatch(/^Суан и четыре его брата, .* основали пять фамилий: /);
    expect(many(5)).toMatch(/^Суан и пять его братьев, .* основали шесть фамилий: /);
    expect(many(11)).toMatch(/^Суан и одиннадцать его братьев, .* основали двенадцать фамилий: /);
    for (const n of [2, 3, 4, 5, 11]) {
      const text = many(n);
      const listed = text.split(": ")[1]!.split(/, | и /);
      expect(listed).toHaveLength(n + 1);
      expect(listed[0]).toBe("Суановых");
    }
  });

  it("five brothers, one without his own family: named, but not counted as a family", () => {
    expect(
      brothersPhrase("Суан", "Суановы", [
        b("Даур", "Дауровы"),
        b("Мисик", "Мисиковы"),
        b("Цаллаг", "Цаллаговы"),
        b("Кудза"),
        b("Габо", "Габовы"),
      ]),
    ).toBe(
      "Суан и пять его братьев, Даур, Мисик, Цаллаг, Кудза и Габо, основали пять фамилий: Суановых, Дауровых, Мисиковых, Цаллаговых и Габовых",
    );
  });

  it("no brothers: nothing about brothers", () => {
    expect(brothersPhrase("Суан", "Суановы", [])).toBe("");
    const alone = rodoTree({ ...root, children: [root.children[0]!] }, places, null);
    expect(teaserSummary(alone)).not.toMatch(/брат/);
  });

  it("brothers without families of their own: names only, no family count", () => {
    expect(brothersPhrase("Суан", "Суановы", [b("Даур")])).toBe("Суан и его брат Даур");
    expect(brothersPhrase("Суан", "Суановы", [b("Даур"), b("Мисик")])).toBe(
      "Суан и два его брата: Даур и Мисик",
    );
  });
});

describe("teaser of a family that came from another family", () => {
  // Суан → Суановы → Загой (Кемульта) → Дзагоевы → Парастаевы, братья Суана рядом.
  const node = (key: string, name: string, extra: Partial<RodoNode> = {}): RodoNode => ({
    key,
    role: "branch",
    name,
    children: [],
    ...extra,
  });
  const treeFor = (current: "dzagoevy" | "parastaevy"): RodoTree => {
    const parastaevy = node("f:parastaevy", "Парастаевы", {
      slug: "parastaevy",
      current: current === "parastaevy",
    });
    const dzagoevy = node("f:dzagoevy", "Дзагоевы", {
      slug: "dzagoevy",
      current: current === "dzagoevy",
      children: [parastaevy],
    });
    const zagoy = node("a:zagoy", "Загой", { place: "Кемульта", children: [dzagoevy] });
    const suanovy = node("f:suanovy", "Суановы", {
      role: "main",
      slug: "suanovy",
      children: [zagoy],
    });
    return {
      center: "Ксурт",
      root: [
        node("a:suan", "Суан", { role: "main", children: [suanovy] }),
        node("a:daur", "Даур", {
          role: "brother",
          children: [node("f:daurovy", "Дауровы", { slug: "daurovy" })],
        }),
      ],
      mainFamily: "Суановы",
      mainAncestor: "Суан",
      ringOneAncestors: true,
      rootFamily: null,
      evidence: [],
    } as unknown as RodoTree;
  };

  it("Дзагоевы start with themselves, their forefather and place, then their descendants", () => {
    expect(teaserSummary(treeFor("dzagoevy"))).toBe(
      "Дзагоевы пошли от Суановых: их предок Загой поселился в Кемульте. От Дзагоевых пошли Парастаевы.",
    );
  });

  it("Парастаевы name the whole chain of families and not the brothers", () => {
    const text = teaserSummary(treeFor("parastaevy"));
    expect(text).toBe("Парастаевы пошли от Дзагоевых, а те от Суановых.");
    expect(text).not.toMatch(/брат|Даур/);
  });

  it("puts places in the locative", () => {
    expect(placeLocative("Кемульта")).toBe("Кемульте");
    expect(placeLocative("Нижний Унал")).toBe("Нижнем Унале");
    expect(placeLocative("Тли")).toBe("Тли");
    expect(placeLocative("Даргавское ущелье")).toBe("Даргавском ущелье");
  });
});
