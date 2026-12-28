import { describe, expect, it } from "vitest";
import { editDistance, typoMatches, typoScore } from "@/lib/fuzzy-search";

const NAMES = ["Суановы", "Хетагуровы", "Абаевы", "Обаевы", "Тли", "Цмити", "Дагом", "Сугаровы"];
const find = (q: string) => typoMatches(q, NAMES, (n) => [n]);

describe("подсказка при опечатке", () => {
  it("находит фамилию и село с одной-двумя ошибками", () => {
    expect(find("Суаноы")[0]).toBe("Суановы");
    expect(find("Суонов")[0]).toBe("Суановы");
    expect(find("Хетогуров")[0]).toBe("Хетагуровы");
    expect(find("Тлии")[0]).toBe("Тли");
    expect(find("Цмиты")[0]).toBe("Цмити");
  });
  it("короткий запрос и совсем другое слово ничего не дают", () => {
    expect(find("Ц")).toEqual([]);
    expect(find("Москва")).toEqual([]);
  });
  it("перестановка соседних букв считается одной ошибкой", () => {
    expect(editDistance("суаонвы", "суановы")).toBe(1);
    expect(typoScore("Сунаовы", "Суановы")).toBe(1);
  });
});
