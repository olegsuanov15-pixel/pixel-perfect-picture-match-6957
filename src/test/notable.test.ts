import { describe, expect, it } from "vitest";
import { notableRows, yearsText } from "@/lib/notable";

const che = "26dcb507-59cb-4169-af1e-da0ce809b04d";
const gut = "fdb9ed6f-dbbe-49ec-a8ed-5bb515cc634a";
const p = (id: string, person: string, about: string, src = che, years: string | null = null, page = "10") => ({
  id, person, about, years, page, source_document_id: src,
});

describe("notableRows", () => {
  it("joins one person named in two books", () => {
    const rows = notableRows([
      p("1", "Аза Галуева", "певица"),
      p("2", "Аза Константиновна Галуева", "народная артистка РСО-Алания, солистка музыкального театра", gut, null, "140"),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.person).toBe("Аза Константиновна Галуева");
    expect(rows[0]!.about).toMatch(/народная артистка/);
    expect(rows[0]!.sources).toEqual([
      "Челехсаты К. С. (авт.-сост.), «Осетия и осетины», 2-е изд., 2009, с. 10",
      "Гутнов Ф. Х., «Осетинские фамилии», 2012, с. 140",
    ]);
  });
  it("joins names written in another order and the female form", () => {
    const rows = notableRows([p("1", "Кантемирова Тереза Махарбековна", "заслуженная артистка РФ"), p("2", "Тереза Махарбековна Кантемирова", "артистка", gut)]);
    expect(rows).toHaveLength(1);
  });
  it("orders by year, people without years last", () => {
    const rows = notableRows([p("1", "Борис Бараев", "x"), p("2", "Вано Вазиев", "y", che, "1920—1995"), p("3", "Аслан Агаев", "z", che, "1888—1938")]);
    expect(rows.map((r) => r.person)).toEqual(["Аслан Агаев", "Вано Вазиев", "Борис Бараев"]);
  });
  it("gives one caption per book with all its pages", () => {
    const rows = notableRows([p("1", "Мусса Кундухов", "генерал", gut, null, "329"), p("2", "Мусса Алхасович Кундухов", "генерал-лейтенант", gut, null, "303")]);
    expect(rows[0]!.sources).toEqual(["Гутнов Ф. Х., «Осетинские фамилии», 2012, с. 303, 329"]);
  });
  it("writes years without a long dash", () => {
    expect(yearsText("1891—1937")).toBe("1891–1937");
    expect(yearsText("1886-1963")).toBe("1886–1963");
  });
});
