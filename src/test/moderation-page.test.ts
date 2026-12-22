import { describe, expect, it } from "vitest";
import { familyNamePattern, moderationRange, MODERATION_PAGE_SIZE } from "@/lib/moderation-page";

describe("moderation pages", () => {
  it("asks the database for fifty rows at a time", () => {
    expect(MODERATION_PAGE_SIZE).toBe(50);
    expect(moderationRange(0)).toEqual({ from: 0, to: 49 });
    expect(moderationRange(2)).toEqual({ from: 100, to: 149 });
    expect(moderationRange(-3)).toEqual({ from: 0, to: 49 });
  });

  it("matches a surname regardless of Cyrillic case and keeps like wildcards literal", () => {
    expect(familyNamePattern("  суан ")).toBe("[Сс][Уу][Аа][Нн]");
    expect(familyNamePattern("50%_")).toBe("50%_");
    expect(familyNamePattern("а.б")).toBe("[Аа]\\.[Бб]");
    expect(familyNamePattern("   ")).toBeNull();
    expect("Суановы".match(familyNamePattern("суан")!)).not.toBeNull();
  });
});
