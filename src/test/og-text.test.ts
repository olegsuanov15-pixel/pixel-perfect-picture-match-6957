import { describe, expect, it } from "vitest";
import { ogLayout, textWidth, wrap } from "@/lib/og-text";
import { PAGE_CARDS } from "@/lib/og-cards";
import { pageHead } from "@/data/demo";

describe("картинка превью ссылки", () => {
  it("короткое название одной строкой крупно, длинное переносится и не шире затемнения", () => {
    expect(ogLayout({ title: "Тли", subtitle: "Селение" }).titleLines).toEqual(["Тли"]);
    const long = ogLayout({ title: "Инджинта (Алагирское общество)", subtitle: "Селение на карте Иронкарты: фамилии и источники" });
    expect(long.titleLines.length).toBeLessThanOrEqual(2);
    for (const line of long.titleLines) expect(textWidth(line, long.titleSize)).toBeLessThanOrEqual(600);
    expect(long.subtitleLines.length).toBeLessThanOrEqual(2);
  });

  it("слишком длинное название обрезается многоточием, а не уходит за край", () => {
    const layout = ogLayout({ title: "Очень длинное название которое никак не помещается в две строки картинки превью", subtitle: "" });
    expect(layout.titleLines.length).toBe(2);
    expect(layout.titleLines[1]!.endsWith("…")).toBe(true);
  });

  it("перенос по словам", () => {
    const lines = wrap("один два три четыре", 60, 300);
    expect(lines.join(" ")).toBe("один два три четыре");
    for (const line of lines) expect(textWidth(line, 60) <= 300 || !line.includes(" ")).toBe(true);
    expect(wrap("", 50, 300)).toEqual([]);
  });

  it("у каждой страницы og:image полным адресом, canonical без ?tab", () => {
    const head = pageHead("Суановы", "о фамилии", { path: "/surname/suanovy", image: "/og/surname/suanovy.jpg" });
    const meta = Object.fromEntries(head.meta.map((m) => [m["property"] ?? m["name"] ?? "title", m["content"] ?? m["title"]]));
    expect(meta["og:image"]).toBe("https://www.ossetia.live/og/surname/suanovy.jpg");
    expect(meta["twitter:image"]).toBe(meta["og:image"]);
    expect(head.links).toEqual([{ rel: "canonical", href: "https://www.ossetia.live/surname/suanovy" }]);
    const plain = pageHead("Вход", "вход");
    expect(plain.meta.find((m) => m["property"] === "og:image")?.["content"]).toBe("https://www.ossetia.live/og/page/obshchaya.jpg");
    expect(PAGE_CARDS["obshchaya"]).toBeTruthy();
  });
});
