import { expect, it } from "vitest";
import { directoryRows, filterDirectory } from "@/lib/catalog-directory";

const rows = directoryRows(
  [
    { name: "Суановы", id: "s", slug: "suanovy", aliases: ["Шуантæ"] },
    { name: "Абаевы", id: "a", slug: "abaevy", aliases: [] },
    { name: "Газзаевы", id: "g", slug: "gazzaevy", aliases: [] },
  ],
  { s: "Тли", a: "a", g: "g" },
  new Map([["s", 3]]),
);

it("matches alternate spellings and transliteration across the full directory", () => {
  for (const q of ["шуан", "suan", "СУАН"]) {
    expect(filterDirectory(rows, q, "alphabet")).toEqual([["Суановы", "suanovy", ["Шуантæ"], "Тли", 3]]);
  }
});

it("keeps alphabetical ties and leaves cached rows unchanged", () => {
  expect(filterDirectory(rows, "", "count").map(row => row[0])).toEqual(["Суановы", "Абаевы", "Газзаевы"]);
  expect(rows.map(row => row[0])).toEqual(["Абаевы", "Газзаевы", "Суановы"]);
});
