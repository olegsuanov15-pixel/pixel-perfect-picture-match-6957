import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { getMySupport, markMySupportRead, replyMySupport } from "@/lib/support.functions";
import { STATUS_LABEL } from "@/lib/support-threads";
import { shortWhen } from "@/lib/kabinet";
import { userMessage } from "@/lib/session";

export const mySupportKey = ["my-support"] as const;

/**
 * «Мои обращения»: вопрос, ответы поддержки и ответ на ответ (переписка по обращению).
 * compact — в кабинете: только обращения с ответами, без формы, ссылка на страницу поддержки.
 */
export function MySupport({ compact = false }: { compact?: boolean }) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: mySupportKey, queryFn: () => getMySupport() });
  const reply = useServerFn(replyMySupport);
  const markRead = useServerFn(markMySupportRead);
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const replying = useMutation({
    mutationFn: reply,
    onSuccess: () => {
      setOpen(null);
      setDraft("");
      void qc.invalidateQueries({ queryKey: mySupportKey });
    },
  });
  const threads = query.data?.threads ?? [];
  const unread = threads.some((thread) => thread.replies.some((item) => item.from_staff && !item.read_at));
  // Открыл страницу с обращениями: ответы прочитаны, колокольчик гаснет.
  useEffect(() => {
    if (compact || !unread) return;
    void markRead().then(() => {
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    });
  }, [compact, unread]);
  if (query.isPending) return compact ? null : <p className="kab-muted">Загружаем обращения…</p>;
  if (query.error) return compact ? null : <p role="alert">{userMessage(query.error)}</p>;
  const shown = compact ? threads.filter((thread) => thread.replies.some((item) => item.from_staff)).slice(0, 3) : threads;
  if (!shown.length) return null;
  const list = shown.map((thread) => {
    const last = thread.replies[thread.replies.length - 1];
    const waiting = !last || !last.from_staff;
    return (
      <article key={thread.id} className="support-thread" aria-label="Обращение">
        <header className="support-thread-head">
          <span className={`support-status is-${thread.status}`}>{STATUS_LABEL[thread.status]}</span>
          <small>{shortWhen(thread.createdAt)}</small>
        </header>
        <ol className="support-chat">
          <li className="support-bubble is-user"><small>Вы написали</small><p>{thread.body}</p></li>
          {thread.replies.map((item) => (
            <li key={item.id} className={item.from_staff ? "support-bubble is-staff" : "support-bubble is-user"}>
              <small>{item.from_staff ? "Ответ поддержки" : "Вы"} · {shortWhen(item.created_at)}</small>
              <p>{item.body}</p>
            </li>
          ))}
        </ol>
        {compact ? null : open === thread.id ? (
          <form className="support-reply" onSubmit={(event) => { event.preventDefault(); replying.mutate({ data: { id: thread.id, body: draft } }); }}>
            <label className="field">
              <span>Ваш ответ</span>
              <textarea autoFocus value={draft} maxLength={2000} required rows={3} onChange={(event) => setDraft(event.target.value)} className="w-full rounded-md border border-input bg-background p-3" />
            </label>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={replying.isPending || !draft.trim()}>{replying.isPending ? "Отправляем…" : "Отправить"}</Button>
              <Button type="button" variant="outline" onClick={() => { setOpen(null); setDraft(""); }}>Отмена</Button>
            </div>
            {replying.error && <p role="alert" className="text-destructive">{userMessage(replying.error)}</p>}
          </form>
        ) : waiting ? (
          <p className="support-hint">Ждёт ответа поддержки.</p>
        ) : (
          <Button variant="outline" onClick={() => { setOpen(thread.id); setDraft(""); }}>Ответить</Button>
        )}
      </article>
    );
  });
  if (compact)
    return (
      <section className="kab-card kab-full my-support" aria-label="Мои обращения">
        <div className="kab-card-head">
          <h2>Мои обращения</h2>
          <Link to="/support">Вся переписка</Link>
        </div>
        {list}
      </section>
    );
  return (
    <section className="my-support" aria-label="Мои обращения">
      <h2>Мои обращения</h2>
      {list}
    </section>
  );
}
