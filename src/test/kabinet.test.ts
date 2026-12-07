import { describe, expect, it } from "vitest";
import { hasFeminineForm, inboxNews, lineCountPhrase, nameFromPatronymic, ownMarkState, personName, shortWhen, surnameOf, surnameSingular, worldStats } from "@/lib/kabinet";
import type { Conversation } from "@/lib/messaging-rules";

describe("кабинет «Мой род»", () => {
  it("фамилия одного человека: «Олег Суанов», не «Олег Суановы»", () => {
    expect(personName("Олег", "Суановы")).toBe("Олег Суанов");
    expect(surnameSingular("Дзантиевы")).toBe("Дзантиев");
    expect(surnameSingular("Ильины")).toBe("Ильин");
    expect(personName("", "Суановы")).toBe("Суанов");
    expect(personName("Мария", "Суановы", "f")).toBe("Мария Суанова");
    expect(personName("Мария", "Дзантиевы", "f")).toBe("Мария Дзантиева");
    expect(personName("Мария", "Ильины", "f")).toBe("Мария Ильина");
    expect(personName("Мария", "Кусуанти", "f")).toBe("Мария Кусуанти");
  });

  it("у фамилий не на -ов/-ев/-ин женская форма совпадает с мужской, выбора нет", () => {
    for (const family of ["Дзаттиаты", "Челехсаты", "Гецати"]) {
      expect(surnameOf(family, "f")).toBe(family);
      expect(surnameOf(family, "m")).toBe(family);
      expect(personName("Мария", family, "f")).toBe(`Мария ${family}`);
      expect(hasFeminineForm(family)).toBe(false);
    }
    for (const family of ["Суановы", "Дзантиевы", "Ильины"]) expect(hasFeminineForm(family)).toBe(true);
    expect(hasFeminineForm("")).toBe(false);
    expect(hasFeminineForm("  ")).toBe(false);
  });

  it("город «больше всего» только если он один такой и отметок в нём больше одной", () => {
    const mark = (city: string, country = "Россия") => ({ id: city + Math.random(), country, city });
    expect(worldStats([mark("Москва"), mark("Москва"), mark("Барселона", "Испания")]).topCity).toEqual({ city: "Москва", count: 2 });
    expect(worldStats([mark("Москва"), mark("Барселона", "Испания")]).topCity).toBeNull();
    expect(worldStats([mark("Москва"), mark("Барселона", "Испания")]).countries).toEqual(["Испания", "Россия"]);
  });

  it("отметка: без отметки нет «показан на карте»", () => {
    expect(ownMarkState([], true).kind).toBe("none");
    expect(ownMarkState([{ id: "a", country: "Испания", city: "Барселона", status: "pending" }], true)).toMatchObject({ kind: "pending", place: "Барселона" });
    expect(ownMarkState([{ id: "a", country: "Испания", city: "Барселона", status: "approved" }], false).kind).toBe("hidden");
    expect(ownMarkState([{ id: "a", country: "Испания", city: null, status: "approved" }], true)).toMatchObject({ kind: "shown", place: "Испания", markId: "a" });
  });

  it("входящие: только новые запросы мне и непрочитанные сообщения", () => {
    const row = (over: Partial<Conversation>): Conversation => ({ id: "x", initiator_id: "p", recipient_id: "me", status: "accepted", updated_at: "", declined_at: null, peer_id: "p", name: "", family: "", city: "", avatar_path: null, blocked: false, banned: false, last_body: null, unread: 0, avatarUrl: null, ...over });
    const news = inboxNews([
      row({ id: "1", status: "pending" }),
      row({ id: "2", status: "pending", initiator_id: "me", recipient_id: "p" }),
      row({ id: "3", unread: 2 }),
      row({ id: "4" }),
      row({ id: "5", unread: 1, blocked: true }),
    ], "me");
    expect(news.map((item) => [item.id, item.kind])).toEqual([["1", "request"], ["3", "message"]]);
  });

  it("линия: число словом и все, кого оно считает; имя прадеда только из однозначного отчества", () => {
    expect(lineCountPhrase(["вы", "отец", "дед"])).toBe("Записано три поколения: вы, отец и дед");
    expect(nameFromPatronymic("Давидович")).toBe("Давид");
    expect(nameFromPatronymic("Валерьевич")).toBeNull();
    expect(nameFromPatronymic("Ильич")).toBeNull();
  });

  it("время во входящих", () => {
    const now = new Date(2026, 11, 7, 12);
    expect(shortWhen(new Date(2026, 11, 7, 9).toISOString(), now)).toBe("сегодня");
    expect(shortWhen(new Date(2026, 11, 6, 23).toISOString(), now)).toBe("вчера");
  });
});

describe("сводка рода в «Мой род» — как предание", () => {
  it("начинается с «По преданию, …»", async () => {
    const { legendSummary } = await import("@/lib/kabinet");
    expect(legendSummary("Предок Суан из с. Ксурт. От Суановых пошли Дзагоевы.")).toBe(
      "По преданию, предок Суан из с. Ксурт. От Суановых пошли Дзагоевы.",
    );
    expect(legendSummary("Дзагоевы пошли от Суановых.")).toBe("По преданию, Дзагоевы пошли от Суановых.");
    expect(legendSummary("")).toBe("");
  });
});
