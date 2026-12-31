/**
 * Обращения в поддержку: сообщение пользователя и переписка по нему (решение владельца 31.12.2026).
 * Одинаковые сообщения одного человека подряд в пределах 10 минут показываются одним обращением.
 * Данные в базе при этом не меняются: склейка только при показе.
 */
export type SupportStatus = "open" | "answered" | "closed";
export type SupportMessageRow = { id: string; user_id: string; body: string; status: string; created_at: string };
export type SupportReplyRow = { id: string; message_id: string; from_staff: boolean; body: string; created_at: string; email_status?: string; read_at?: string | null };

export type SupportThread = {
  /** Первое сообщение обращения: к нему пишутся ответы. */
  id: string;
  /** Все сообщения обращения (дубли): статус меняется у всех сразу. */
  ids: string[];
  userId: string;
  body: string;
  status: SupportStatus;
  createdAt: string;
  /** Последнее событие: сообщение или ответ. По нему новые сверху. */
  lastAt: string;
  copies: number;
  replies: SupportReplyRow[];
};

export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

export const STATUS_LABEL: Record<SupportStatus, string> = { open: "новое", answered: "отвечено", closed: "закрыто" };

/** Текст для сравнения дублей: только буквы и цифры, без регистра («Привет!» и «привет» одно и то же). */
export function sameTextKey(body: string) {
  return body.toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, "");
}

const rank: Record<SupportStatus, number> = { open: 0, answered: 1, closed: 2 };
const asStatus = (value: string): SupportStatus => (value === "answered" || value === "closed" ? value : "open");

export function groupSupportThreads(messages: readonly SupportMessageRow[], replies: readonly SupportReplyRow[] = []): SupportThread[] {
  const sorted = [...messages].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const threads: SupportThread[] = [];
  const lastByUser = new Map<string, { thread: SupportThread; key: string; at: number }>();
  for (const message of sorted) {
    const key = sameTextKey(message.body);
    const at = Date.parse(message.created_at);
    const previous = lastByUser.get(message.user_id);
    if (previous && key && previous.key === key && at - previous.at <= DUPLICATE_WINDOW_MS) {
      const thread = previous.thread;
      thread.ids.push(message.id);
      thread.copies += 1;
      // Статус обращения: самый «живой» из дублей (новое важнее закрытого).
      const status = asStatus(message.status);
      if (rank[status] < rank[thread.status]) thread.status = status;
      if (message.created_at > thread.lastAt) thread.lastAt = message.created_at;
      previous.at = at;
      continue;
    }
    const thread: SupportThread = {
      id: message.id,
      ids: [message.id],
      userId: message.user_id,
      body: message.body,
      status: asStatus(message.status),
      createdAt: message.created_at,
      lastAt: message.created_at,
      copies: 1,
      replies: [],
    };
    threads.push(thread);
    lastByUser.set(message.user_id, { thread, key, at });
  }
  const byMessage = new Map<string, SupportThread>();
  for (const thread of threads) for (const id of thread.ids) byMessage.set(id, thread);
  for (const reply of [...replies].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const thread = byMessage.get(reply.message_id);
    if (!thread) continue;
    thread.replies.push(reply);
    if (reply.created_at > thread.lastAt) thread.lastAt = reply.created_at;
  }
  return threads.sort((a, b) => rank[a.status] - rank[b.status] || b.lastAt.localeCompare(a.lastAt));
}

/** Сколько обращений ждут ответа (счётчик на вкладке и в колокольчике). */
export function openThreadCount(messages: readonly SupportMessageRow[]) {
  return groupSupportThreads(messages).filter((thread) => thread.status === "open").length;
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const paragraphs = (text: string) => escapeHtml(text).replace(/\r?\n/g, "<br>");

/** Письмо с ответом поддержки: тема, HTML и текст. Тексты пользователя экранируются. */
export function supportReplyEmail(question: string, answer: string, siteUrl = "https://www.ossetia.live") {
  const link = `${siteUrl}/support`;
  const subject = "Ответ поддержки Иронкарты";
  const html = `<!doctype html><html lang="ru"><body style="margin:0;padding:24px;background:#f6f1e8;font-family:Arial,sans-serif;color:#2b211c">
<div style="max-width:560px;margin:0 auto;background:#fffaf2;border-radius:14px;padding:28px">
<p style="margin:0 0 8px;font-size:20px;font-weight:bold">Ответ поддержки Иронкарты</p>
<p style="margin:0 0 18px">Здравствуйте! Вы писали в поддержку:</p>
<blockquote style="margin:0 0 18px;padding:12px 16px;border-left:3px solid #b9766f;background:#f3ebe0">${paragraphs(question)}</blockquote>
<p style="margin:0 0 8px">Наш ответ:</p>
<div style="margin:0 0 22px;padding:12px 16px;background:#ffffff;border-radius:10px">${paragraphs(answer)}</div>
<p style="margin:0 0 22px"><a href="${link}" style="display:inline-block;background:#7a1f1f;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:10px">Открыть переписку на сайте</a></p>
<p style="margin:0;font-size:13px;color:#6b5d55">Ответить можно на сайте в разделе «Мои обращения». На это письмо отвечать не нужно, его отправил робот.<br><a href="${siteUrl}" style="color:#7a1f1f">ossetia.live</a></p>
</div></body></html>`;
  const text = `Ответ поддержки Иронкарты\n\nЗдравствуйте! Вы писали в поддержку:\n\n${question}\n\nНаш ответ:\n\n${answer}\n\nОткрыть переписку и ответить: ${link}\n\nНа это письмо отвечать не нужно, его отправил робот.`;
  return { subject, html, text };
}
