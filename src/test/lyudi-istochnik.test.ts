import { describe, expect, it } from "vitest";
import fs from "fs";

// Решение владельца 17.12.2026: «Известные люди» берутся из одного источника (book_facts, kind person).
describe("Известные люди: один источник", () => {
  it("страница фамилии не читает notable_people", () => {
    expect(fs.readFileSync("src/lib/catalog.functions.ts", "utf8")).not.toContain("notable_people");
    expect(fs.readFileSync("src/components/ironkarta/surname-page.tsx", "utf8")).not.toContain("data.notable");
  });
});
