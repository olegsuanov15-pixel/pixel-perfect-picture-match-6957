import { describe, expect, it } from "vitest";
import monumentsData from "@/data/monuments.json";
import { MONUMENT_PEOPLE, monumentsQuery, villageMonumentGroups, type Monument } from "@/lib/monuments";

const load = async () => (await (monumentsQuery().queryFn as () => Promise<Monument[]>)());

describe("памятники: к фамилии только родовые", () => {
  it("памятники человеку и сельские объекты без фамилий", async () => {
    const byId = new Map((await load()).map((m) => [m.id, m]));
    for (const id of [337, 532, 791, 794, 536, 650, 1201, 19, 417, 523, 529, 796]) expect(byId.get(id)!.families).toEqual([]);
    // постройки человека фамилии в горах остаются у рода
    for (const id of [921, 32, 448, 565, 566, 455]) expect(byId.get(id)!.families).not.toEqual([]);
  });

  it("связь человек и фамилия сохранена для блока «Известные представители»", () => {
    expect(MONUMENT_PEOPLE.filter((p) => p.family === "Хетагуровы").map((p) => p.monument).sort()).toEqual([337, 532, 791]);
    for (const item of MONUMENT_PEOPLE) expect((monumentsData as Monument[]).some((m) => m.id === item.monument)).toBe(true);
  });

  const ids = async (raw: string, region = "") =>
    villageMonumentGroups(await load(), raw, region).map((g) => [g.name, g.monuments.map((m) => m.id).sort((a, b) => a - b)]);

  it("памятник павшим остаётся на странице Зинцара", async () => {
    expect(await ids("Зинцар (Ардонское ущелье, Алагирское общество)", "Алагирское ущелье")).toEqual([["Зинцар", [1201]]]);
  });

  it("памятники селения по координатам, не по названию: объекты посёлка «Верхний Мизур» у посёлка", async () => {
    const upper = await ids("Верхний Мизур");
    expect(upper[0]![1]).toEqual(expect.arrayContaining([30, 799, 800, 801, 802]));
    const lower = (await ids("Нижний Мизур"))[0]![1];
    expect(lower).toEqual(expect.arrayContaining([45, 372, 373, 532, 615]));
    expect(lower).not.toContain(30);
  });

  it("неясный «Мизур»: памятники обоих сёл-кандидатов, двумя группами", async () => {
    expect((await ids("Мизур")).map(([name]) => name)).toEqual(["Верхний Мизур", "Нижний Мизур"]);
  });
});
