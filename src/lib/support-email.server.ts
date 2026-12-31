import { supportReplyEmail } from "./support-threads";

export type SupportEmailResult = { status: "sent" | "failed" | "no_key"; id: string | null };

/**
 * Письмо пользователю об ответе поддержки через Resend (тот же отправщик noreply@ossetia.live, что у писем входа).
 * Ключ только в переменной окружения сервера RESEND_API_KEY (Vercel), в репозитории его нет.
 * Нет ключа или Resend отказал: ответ всё равно сохранён и виден на сайте, в админке пометка, что письмо не ушло.
 */
export async function sendSupportReplyEmail(to: string, question: string, answer: string, replyId: string): Promise<SupportEmailResult> {
  const key = process.env['RESEND_API_KEY'];
  if (!key) return { status: "no_key", id: null };
  const mail = supportReplyEmail(question, answer);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        // Повтор того же ответа не отправит второе письмо.
        "Idempotency-Key": `support-reply/${replyId}`,
      },
      body: JSON.stringify({ from: "Иронкарта <noreply@ossetia.live>", to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      console.error("Resend: письмо поддержки не ушло", response.status);
      return { status: "failed", id: null };
    }
    const body = (await response.json()) as { id?: string };
    return { status: "sent", id: body.id ?? null };
  } catch (error) {
    console.error("Resend: письмо поддержки не ушло", error instanceof Error ? error.message : "ошибка сети");
    return { status: "failed", id: null };
  }
}
