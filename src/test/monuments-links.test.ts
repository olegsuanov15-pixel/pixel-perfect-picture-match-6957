import { describe, expect, it } from "vitest";
import monumentsData from "@/data/monuments.json";
import { MONUMENT_PEOPLE, monumentsQuery, villageMonuments, type Monument } from "@/lib/monuments";

const load = async () => (await (monumentsQuery().queryFn as () => Promise<Monument[]>)());

describe("памятники: к фамилии только родовые", () => {
  it("памятники человеку и сельские объекты без фамилий", async () => {
    const byId = new Map((await load()).map((m) => [m.id, m]));
    for (const id of [337, 532, 791, 794, 536, 650, 1201, 19, 417, 523, 529]) expect(byId.get(id)!.families).toEqual([]);
    expect(byId.get(921)!.families).not.toEqual([]); // Тменикау, башня Мисиковых: родовая
  });

  it("связь человек и фамилия сохранена для блока «Известные представители»", () => {
    expect(MONUMENT_PEOPLE.filter((p) => p.family === "Хетагуровы").map((p) => p.monument).sort()).toEqual([337, 532, 791]);
    for (const item of MONUMENT_PEOPLE) expect((monumentsData as Monument[]).some((m) => m.id === item.monument)).toBe(true);
  });

  it("памятник павшим остаётся на странице Зинцара", async () => {
    expect(villageMonuments(await load(), "Зинцар (Ардонское ущелье, Алагирское общество)").map((m) => m.id)).toEqual([1201]);
  });
});
