import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const row = (generation: number, patch: Record<string, unknown> = {}) => ({
  id: `id-${generation}`,
  owner_id: "u",
  generation,
  given_name: `Имя${generation}`,
  patronymic: null,
  birth_year: null,
  death_year: null,
  is_living: false,
  place: null,
  note: null,
  evidence_kind: null,
  evidence_url: null,
  created_at: "",
  updated_at: "",
  ...patch,
});

describe("my line", () => {
  it("applies the living rule from pravila §4", async () => {
    const { isLiving } = await import("@/lib/my-line");
    expect(isLiving({ is_living: true, birth_year: 1900, death_year: null }, 2026)).toBe(true);
    expect(isLiving({ is_living: false, birth_year: null, death_year: null }, 2026)).toBe(true);
    expect(isLiving({ is_living: false, birth_year: 1950, death_year: null }, 2026)).toBe(true);
    expect(isLiving({ is_living: false, birth_year: 1920, death_year: null }, 2026)).toBe(false);
    expect(isLiving({ is_living: false, birth_year: 1950, death_year: 2000 }, 2026)).toBe(false);
  });

  it("switches «Жив» on by default for the user, father and grandfather only", async () => {
    const { defaultLiving } = await import("@/lib/my-line");
    expect([0, 1, 2, 3, 4].map(defaultLiving)).toEqual([true, true, true, false, false]);
  });

  it("validates rows like the database does", async () => {
    const { lineError } = await import("@/lib/my-line");
    expect(lineError(row(1, { given_name: " " }))).toBe("Отец: укажите имя");
    expect(lineError(row(2, { birth_year: 1950, death_year: 1940 }))).toMatch(/раньше/);
    expect(lineError(row(0, { is_living: true, death_year: 2000 }))).toMatch(/живого/);
    expect(lineError(row(3, { evidence_url: "http://x" }))).toMatch(/https/);
    expect(lineError(row(3, { evidence_url: "https://pamyat-naroda.ru/x" }))).toBeNull();
  });

  it("orders the line from the earliest ancestor to the user", async () => {
    const { personalLine } = await import("@/lib/my-line");
    const line = personalLine(
      [
        row(0, { place: "Барселона" }),
        row(2, {
          patronymic: "Петрович",
          birth_year: 1921,
          death_year: 1985,
          evidence_kind: "archive",
          note: "лётчик",
        }),
        row(1),
      ],
      "Суан",
    );
    expect(line.anchor).toBe("Суан");
    expect(line.unknownGenerations).toBeNull();
    expect(line.people.map((p) => p.name)).toEqual(["Имя2", "Имя1", "Имя0"]);
    expect(line.people[0]).toMatchObject({
      short: "Имя2 Петрович",
      note: "1921–1985 · лётчик",
      archive: true,
    });
    expect(line.people[2]!.note).toBeUndefined();
    expect(line.people[0]!.archiveUrl).toBeUndefined();
    const linked = personalLine(
      [
        row(1, { evidence_kind: "archive", evidence_url: "https://pamyat-naroda.ru/heroes/x" }),
        row(2, { evidence_url: "https://example.org" }),
      ],
      "Суан",
    );
    expect(linked.people.map((p) => p.archiveUrl)).toEqual([
      undefined,
      "https://pamyat-naroda.ru/heroes/x",
    ]);
    expect(line.place).toBe("Барселона");
  });

  it("puts the personal line on the circle under the page family", async () => {
    const { personalLine } = await import("@/lib/my-line");
    const { rodoTree } = await import("@/lib/rodoslovnaya");
    const root = {
      key: "f:root",
      kind: "group",
      name: "Ксурт",
      evidence: [],
      children: [
        {
          key: "a:suan",
          kind: "ancestor",
          name: "Суан",
          village: "Ксурт",
          evidence: [],
          children: [
            {
              key: "f:suanovy",
              kind: "family",
              name: "Суановы",
              slug: "suanovy",
              current: true,
              evidence: [],
              children: [],
            },
          ],
        },
      ],
    } as never;
    const tree = rodoTree(root, new Map(), personalLine([row(0), row(1)], "Суан"));
    const names: string[] = [];
    const walk = (node: { name: string; role: string; children: never[] }) => {
      names.push(`${node.role}:${node.name}`);
      node.children.forEach(walk);
    };
    tree.root.forEach((node) => walk(node as never));
    expect(names).toContain("you:Имя0");
    expect(names).toContain("person:Имя1");
    expect(names.some((name) => name.startsWith("unknown:"))).toBe(true);
  });
});
