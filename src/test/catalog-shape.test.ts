import { describe, expect, it } from "vitest";
import HIDDEN_FAMILIES from "@/data/familii-skryty.json";
import { shapeCatalog } from "@/lib/catalog.functions";
import type { CatalogSnapshot } from "@/lib/catalog-snapshot";

const family = (id: string, name: string) => ({ id, name, slug: id, aliases: [] as string[] });
const detail = (family_id: string) => ({
  family_id,
  home_villages: ["Тли"],
  home_village_sources: null,
  region: "Мамисонское ущелье",
  progenitor: "",
});

const snapshot: CatalogSnapshot = {
  families: [family("a", "Суановы"), family("b", "Карточка"), family("c", "Толькокарта"), family("d", "Пустая")],
  details: [detail("a")],
  cards: [
    {
      id: "card",
      family_id: "b",
      title: "Предание",
      summary: "длинный текст карточки",
      type: "story",
      sort_order: 0,
      source_title: "",
      source_url: "",
    },
  ],
  cityRows: [
    {
      country: "Испания",
      city: "Барселона",
      family_id: "c",
      mark_count: 2,
      point_id: null,
      latitude: 41.3,
      longitude: 2.1,
      city_mark_count: 2,
      city_point_id: null,
    },
  ],
  markCounts: [{ family_id: "c", count: 2 }],
  participantCount: 4,
  participantCounts: [],
};

describe("catalog payload", () => {
  it("gives search only the matching surnames", () => {
    const page = shapeCatalog("search", "суан", snapshot);
    expect(page.families.map((item) => item.name)).toEqual(["Суановы"]);
    expect(page.cities).toEqual([]);
    expect(page.cards).toEqual([]);
    expect(page.details).toEqual([]);
    expect(JSON.stringify(page)).not.toContain("Барселона");
    expect(JSON.stringify(page)).not.toContain("длинный текст");
  });

  it("keeps a surname that exists only as a card or only on the map", () => {
    const page = shapeCatalog("search", "", { ...snapshot, cards: [] }, ["b"]);
    expect(page.families.map((item) => item.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("keeps a hidden surname out of search even when it has a mark", () => {
    const hiddenId = Object.keys(HIDDEN_FAMILIES)[0];
    expect(hiddenId).toBeTruthy();
    const hidden = shapeCatalog("search", "", {
      ...snapshot,
      families: [...snapshot.families, family(hiddenId!, "Скрытая")],
      cityRows: snapshot.cityRows.map((row) => ({ ...row, family_id: hiddenId! })),
    });
    expect(hidden.families.map((item) => item.id)).not.toContain(hiddenId);
  });

  it("gives the catalog list surnames, villages and counts, without cities or card text", () => {
    const page = shapeCatalog("list", "", snapshot);
    expect(page.allFamilies.map((item) => item.id)).toEqual(["a", "b", "c", "d"]);
    expect(page.details.map((row) => row.family_id)).toEqual(["a"]);
    expect(page.details[0]?.home_villages).toEqual(["Тли"]);
    expect(page.details[0]?.progenitor).toBe("");
    expect(page.markCounts).toEqual([{ family_id: "c", count: 2 }]);
    expect(page.cities).toEqual([]);
    expect(page.cards).toEqual([]);
  });

  it("gives a surname page the village directory without the map or the cards", () => {
    const page = shapeCatalog("places", "", snapshot);
    expect(page.details[0]?.home_villages).toEqual(["Тли"]);
    expect(page.cities).toEqual([]);
    expect(page.cards).toEqual([]);
  });

  it("keeps cities on the map and card text on the stories", () => {
    const map = shapeCatalog("map", "", snapshot);
    expect(map.cities.map((city) => city.city)).toEqual(["Барселона"]);
    expect(map.participantCount).toBe(4);
    const stories = shapeCatalog("stories", "", snapshot);
    expect(stories.cards[0]?.summary).toBe("длинный текст карточки");
    expect(stories.cities).toEqual([]);
  });
});

it("keeps the same city pins without sending the surname directory", () => {
  const pins = shapeCatalog("pins", "", { ...snapshot, cards: [], details: [], markCounts: [] });
  expect(pins.cities).toEqual(shapeCatalog("map", "", snapshot).cities);
  expect(pins.allFamilies).toEqual([]);
  expect(pins.families).toEqual([]);
});
