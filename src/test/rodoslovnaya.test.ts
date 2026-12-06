import { describe, expect, it } from "vitest";
import type { LineageNode } from "@/lib/lineage";
import { CENTER, radialLayout, rodoTree, shortPlace, topDownLayout } from "@/lib/rodoslovnaya";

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
    expect(tree.root.map((n) => [n.name, n.role])).toEqual([
      ["Суан", "main"],
      ["Дауровы", "brother"],
      ["Мисиковы", "brother"],
    ]);
    expect(tree.root[0]!.sub).toBe("ушёл в Тли");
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
    const main = tree.root[0]!;
    expect(main.children[0]!.role).toBe("unknown");
    expect(main.children[0]!.children[0]!.children[0]!.role).toBe("you");
    expect(
      rodoTree(root, places, { ...line, anchor: "Нет" }).root[0]!.children.some(
        (n) => n.role === "unknown",
      ),
    ).toBe(false);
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
    const main = tree.root[0]!;
    expect(main.role).toBe("main");
    expect(main.children[0]).toMatchObject({ name: "Загой", role: "branch", sub: "Кемульта" });
    const dzag = main.children[0]!.children[0]!;
    expect(dzag).toMatchObject({ name: "Дзагоевы", current: true, place: "Кемульта" });
    // Место подписано только у первого узла цепочки, где оно появилось.
    expect(dzag.sub).toBeUndefined();
    const { placed, step } = radialLayout(tree);
    expect(placed.find((p) => p.node.name === "Загой")!.depth).toBe(2);
    expect(placed.find((p) => p.node.name === "Дзагоевы")!.depth).toBe(3);
    expect(step).toBeGreaterThan(0);
  });
});
