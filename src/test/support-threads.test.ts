import { describe, expect, it } from "vitest";
import { groupSupportThreads, openThreadCount, sameTextKey, supportReplyEmail } from "@/lib/support-threads";

const msg = (id: string, user: string, body: string, at: string, status = "open") => ({ id, user_id: user, body, status, created_at: at });

describe("обращения в поддержку", () => {
  it("одинаковый текст подряд за 10 минут от одного человека: одно обращение", () => {
    const threads = groupSupportThreads([
      msg("a", "u1", "Не могу поставить точку", "2026-12-29T21:40:59Z"),
      msg("b", "u1", "Не могу поставить точку!", "2026-12-29T21:41:05Z"),
    ]);
    expect(threads).toHaveLength(1);
    expect(threads[0]!.ids).toEqual(["a", "b"]);
    expect(threads[0]!.copies).toBe(2);
  });
  it("через 10 минут, другой текст или другой человек: разные обращения", () => {
    expect(groupSupportThreads([msg("a", "u1", "Привет", "2026-12-29T10:00:00Z"), msg("b", "u1", "Привет", "2026-12-29T10:10:01Z")])).toHaveLength(2);
    expect(groupSupportThreads([msg("a", "u1", "Привет", "2026-12-29T10:00:00Z"), msg("b", "u1", "Пока", "2026-12-29T10:01:00Z")])).toHaveLength(2);
    expect(groupSupportThreads([msg("a", "u1", "Привет", "2026-12-29T10:00:00Z"), msg("b", "u2", "Привет", "2026-12-29T10:01:00Z")])).toHaveLength(2);
  });
  it("цепочка дублей: каждое следующее в 10 минутах от предыдущего", () => {
    const t = groupSupportThreads([msg("a", "u", "x1", "2026-12-29T10:00:00Z"), msg("b", "u", "x1", "2026-12-29T10:08:00Z"), msg("c", "u", "x1", "2026-12-29T10:16:00Z")]);
    expect(t).toHaveLength(1);
  });
  it("новые сверху, ответы привязаны к обращению, закрытые внизу", () => {
    const threads = groupSupportThreads(
      [msg("a", "u1", "старое", "2026-12-28T10:00:00Z", "closed"), msg("b", "u2", "вопрос", "2026-12-29T10:00:00Z", "answered"), msg("c", "u3", "новое", "2026-12-30T10:00:00Z")],
      [{ id: "r", message_id: "b", from_staff: true, body: "ответ", created_at: "2026-12-29T11:00:00Z" }],
    );
    expect(threads.map((t) => t.id)).toEqual(["c", "b", "a"]);
    expect(threads[1]!.replies).toHaveLength(1);
    expect(openThreadCount([msg("a", "u", "x", "2026-12-29T10:00:00Z"), msg("b", "u", "x", "2026-12-29T10:01:00Z")])).toBe(1);
  });
  it("ключ сравнения без регистра, знаков и пробелов", () => {
    expect(sameTextKey("Ёлка, привет!")).toBe(sameTextKey("елка привет"));
  });
  it("письмо: тема, вопрос и ответ экранированы, ссылка на сайт, без длинного тире", () => {
    const mail = supportReplyEmail("<b>как</b> быть?", "Вот так\nи так");
    expect(mail.subject).toBe("Ответ поддержки Иронкарты");
    expect(mail.html).toContain("&lt;b&gt;как&lt;/b&gt;");
    expect(mail.html).toContain("Вот так<br>и так");
    expect(mail.html).toContain("https://www.ossetia.live/support");
    expect(mail.text).toContain("как");
    expect(mail.html + mail.text).not.toContain("—");
  });
});
