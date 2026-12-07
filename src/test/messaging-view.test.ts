import { describe, expect, it } from "vitest";
import type { Lineage, LineageNode } from "@/lib/lineage";
import { acceptedNote, avatarTone, commonAncestor, dayLabel, listWhen, peerName, rootPhrase } from "@/lib/messaging-view";

const node = (key: string, kind: LineageNode["kind"], name: string, children: LineageNode[] = [], slug?: string): LineageNode => ({
  key, kind, name, ...(slug ? { slug } : {}), evidence: [], children,
});
// Схема как у Суановых: село Ксурт → братья Суан и Даур → их фамилии; от Суановых через Загоя Дзагоевы, от них Парастаевы.
const ksurt = node("g:ksurt", "group", "Ксурт", [
  node("a:suan", "ancestor", "Суан", [
    node("f:suanovy", "family", "Суановы", [
      node("a:zagoy", "ancestor", "Загой", [
        node("f:dzagoevy", "family", "Дзагоевы", [node("f:parastaevy", "family", "Парастаевы", [], "parastaevy")], "dzagoevy"),
      ]),
    ], "suanovy"),
  ]),
  node("a:daur", "ancestor", "Даур", [node("f:daurovy", "family", "Дауровы", [], "daurovy")]),
]);
const lineage: Lineage = { root: ksurt, versions: [] };

describe("сообщения", () => {
  it("имя собеседника в его форме фамилии, не «Тест Суановы»", () => {
    expect(peerName({ name: "Тест", family: "Суановы" })).toBe("Тест Суанов");
    expect(peerName({ name: "Мария", family: "Суановы", surname_form: "f" })).toBe("Мария Суанова");
    expect(peerName({ name: "Алан", family: "Челехсаты", surname_form: "f" })).toBe("Алан Челехсаты");
    expect(peerName({ name: "", family: "" })).toBe("Участник Иронкарты");
  });

  it("общий предок только по одобренной схеме", () => {
    expect(commonAncestor(lineage, "suanovy", "suanovy")).toBe("Суан");
    expect(commonAncestor(lineage, "suanovy", "dzagoevy")).toBe("Суан");
    expect(commonAncestor(lineage, "dzagoevy", "parastaevy")).toBe("Загой");
    expect(commonAncestor(lineage, "suanovy", "daurovy")).toBeNull();
    expect(commonAncestor(lineage, "suanovy", "neizvestnye")).toBeNull();
    expect(commonAncestor(lineage, "suanovy", null)).toBeNull();
    expect(commonAncestor({ root: null, versions: [] }, "suanovy", "suanovy")).toBeNull();
  });

  it("при расходящихся версиях происхождения предка не называем", () => {
    const other = node("a:x", "ancestor", "Другой", [node("f:suanovy", "family", "Суановы", [], "suanovy")]);
    expect(commonAncestor({ root: ksurt, versions: [{ label: "1", root: ksurt }, { label: "2", root: other }] }, "suanovy", "suanovy")).toBeNull();
    expect(commonAncestor({ root: ksurt, versions: [{ label: "1", root: ksurt }, { label: "2", root: ksurt }] }, "suanovy", "suanovy")).toBe("Суан");
  });

  it("отметка о принятом запросе", () => {
    expect(acceptedNote({ status: "accepted", recipient_id: "me", name: "Олег" }, "me")).toBe("вы приняли запрос");
    expect(acceptedNote({ status: "accepted", recipient_id: "peer", name: "Мария", surname_form: "f" }, "me")).toBe("Мария приняла ваш запрос");
    expect(acceptedNote({ status: "accepted", recipient_id: "peer", name: "Олег" }, "me")).toBe("Олег принял ваш запрос");
    expect(acceptedNote({ status: "pending", recipient_id: "me", name: "Олег" }, "me")).toBeNull();
  });

  it("время и дни", () => {
    const now = new Date(2026, 11, 7, 12, 0);
    expect(listWhen(new Date(2026, 11, 7, 11, 8).toISOString(), now)).toBe("11:08");
    expect(listWhen(new Date(2026, 11, 6, 9, 0).toISOString(), now)).toBe("вчера");
    expect(dayLabel(new Date(2026, 11, 7, 9, 0).toISOString(), now)).toBe("Сегодня");
    expect(dayLabel(new Date(2026, 11, 6, 9, 0).toISOString(), now)).toBe("Вчера");
    expect(dayLabel(new Date(2026, 11, 3, 9, 0).toISOString(), now)).toBe("3 декабря");
    expect(dayLabel(new Date(2025, 11, 3, 9, 0).toISOString(), now)).toBe("3 декабря 2025 г.");
  });

  it("подпись о корне: не «общий предок», а «оба рода от Суана»", () => {
    expect(rootPhrase(commonAncestor(lineage, "suanovy", "suanovy"), true)).toBe("один род, от Суана");
    expect(rootPhrase(commonAncestor(lineage, "suanovy", "dzagoevy"), false)).toBe("оба рода от Суана");
    expect(rootPhrase(commonAncestor(lineage, "dzagoevy", "parastaevy"), false)).toBe("оба рода от Загоя");
    expect(rootPhrase(commonAncestor(lineage, "suanovy", "daurovy"), false)).toBeNull();
  });

  it("цвет кружка стабилен", () => {
    expect(avatarTone("abc")).toBe(avatarTone("abc"));
  });
});
