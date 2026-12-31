import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { banParticipant, closeSupportMessage, decideSurnameReview, getSupportInbox, replySupportMessage, restoreParticipant } from '@/lib/support.functions';
import { STATUS_LABEL, type SupportStatus } from '@/lib/support-threads';
import { shortWhen } from '@/lib/kabinet';
import { userMessage } from '@/lib/session';

const relationLabel = { self: 'я осетин, это осетинская фамилия', parent: 'мать или отец осетин', roots: 'осетинские корни' } as const;

const BAN_CONFIRM = 'Точно заблокировать? Всё, что человек добавил на сайт, будет стёрто.';
const EMAIL_NOTE: Record<string, string> = { sent: 'письмо отправлено', failed: 'письмо не ушло', no_key: 'письмо не ушло: на сервере нет ключа отправки' };
type Filter = SupportStatus | 'all';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'open', label: 'Новые' },
  { value: 'answered', label: 'Отвечено' },
  { value: 'closed', label: 'Закрыто' },
  { value: 'all', label: 'Все' },
];

/** Редкое опасное действие: серая маленькая кнопка в стороне от «Ответить» и подтверждение. */
function BanButton({ disabled, onBan }: { disabled: boolean; onBan: () => void }) {
  return (
    <button type="button" className="support-ban" disabled={disabled} onClick={() => { if (window.confirm(BAN_CONFIRM)) onBan(); }}>
      Заблокировать
    </button>
  );
}

export function SupportAdmin() {
  const inbox = useQuery({ queryKey: ['support-inbox'], queryFn: () => getSupportInbox() });
  const qc = useQueryClient();
  const decide = useServerFn(decideSurnameReview);
  const close = useServerFn(closeSupportMessage);
  const reply = useServerFn(replySupportMessage);
  const ban = useServerFn(banParticipant);
  const restore = useServerFn(restoreParticipant);
  const [filter, setFilter] = useState<Filter>('open');
  const [answering, setAnswering] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['support-inbox'] });
    void qc.invalidateQueries({ queryKey: ['notifications'] });
  };
  const decision = useMutation({ mutationFn: decide, onSuccess: refresh });
  const closing = useMutation({ mutationFn: close, onSuccess: refresh });
  const replying = useMutation({ mutationFn: reply, onSuccess: () => { setAnswering(null); setDraft(''); refresh(); } });
  const banning = useMutation({ mutationFn: ban, onSuccess: refresh });
  const restoring = useMutation({ mutationFn: restore, onSuccess: refresh });
  if (inbox.isPending) return <p>Загружаем поддержку…</p>;
  if (inbox.error) return <p role="alert">{userMessage(inbox.error)}</p>;
  const reviews = inbox.data?.reviews ?? [];
  const threads = inbox.data?.threads ?? [];
  const bans = inbox.data?.bans ?? [];
  const isAdmin = inbox.data?.isAdmin ?? false;
  const count = (value: Filter) => (value === 'all' ? threads.length : threads.filter((thread) => thread.status === value).length);
  const shown = filter === 'all' ? threads : threads.filter((thread) => thread.status === filter);
  const error = decision.error ?? closing.error ?? replying.error ?? banning.error ?? restoring.error;
  return (
    <section className="support-admin">
      <h2>Обращения</h2>
      <div className="support-filters" role="group" aria-label="Статус обращений">
        {FILTERS.map((item) => (
          <Button key={item.value} size="sm" variant={filter === item.value ? 'default' : 'outline'} aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}>
            {item.label} · {count(item.value)}
          </Button>
        ))}
      </div>
      {!shown.length && <p className="support-empty">{filter === 'open' ? 'Новых обращений нет.' : 'Здесь пока пусто.'}</p>}
      {shown.map((thread) => (
        <article key={thread.id} className="support-thread" data-status={thread.status} aria-label={`Обращение: ${STATUS_LABEL[thread.status]}`}>
          <header className="support-thread-head">
            <span className={`support-status is-${thread.status}`}>{STATUS_LABEL[thread.status]}</span>
            <span>{thread.who || 'Участник без имени'}</span>
            <small>{shortWhen(thread.createdAt)}{thread.copies > 1 ? ` · отправлено ${thread.copies} раза подряд` : ''}</small>
          </header>
          <ol className="support-chat">
            <li className="support-bubble is-user"><small>Вопрос</small><p>{thread.body}</p></li>
            {thread.replies.map((item) => (
              <li key={item.id} className={item.from_staff ? 'support-bubble is-staff' : 'support-bubble is-user'}>
                <small>{item.from_staff ? 'Поддержка' : 'Пользователь'} · {shortWhen(item.created_at)}{item.from_staff && item.email_status && EMAIL_NOTE[item.email_status] ? ` · ${EMAIL_NOTE[item.email_status]}` : ''}</small>
                <p>{item.body}</p>
              </li>
            ))}
          </ol>
          {answering === thread.id ? (
            <form className="support-reply" onSubmit={(event) => { event.preventDefault(); replying.mutate({ data: { id: thread.id, ids: thread.ids, body: draft } }); }}>
              <label className="field">
                <span>Ответ пользователю</span>
                <textarea autoFocus value={draft} maxLength={2000} required rows={4} onChange={(event) => setDraft(event.target.value)} className="w-full rounded-md border border-input bg-background p-3" />
              </label>
              <p className="support-hint">Ответ придёт человеку письмом и появится у него в колокольчике и в «Моих обращениях».</p>
              <div className="flex flex-wrap gap-3">
                <Button type="submit" disabled={replying.isPending || !draft.trim()}>{replying.isPending ? 'Отправляем…' : 'Отправить'}</Button>
                <Button type="button" variant="outline" onClick={() => { setAnswering(null); setDraft(''); }}>Отмена</Button>
              </div>
            </form>
          ) : (
            <div className="support-actions">
              <div className="flex flex-wrap gap-3">
                <Button onClick={() => { setAnswering(thread.id); setDraft(''); }}>Ответить</Button>
                {thread.status !== 'closed' && <Button variant="outline" disabled={closing.isPending} onClick={() => closing.mutate({ data: { ids: thread.ids } })}>Закрыть</Button>}
              </div>
              {isAdmin && <BanButton disabled={banning.isPending} onBan={() => banning.mutate({ data: { userId: thread.userId } })} />}
            </div>
          )}
        </article>
      ))}
      {isAdmin && (
        <>
          <h2>Фамилии на проверке</h2>
          {!reviews.length && <p>Заявок пока нет.</p>}
          {reviews.map((review: { user_id: string; surname: string; relation: string; relative_surname: string; explanation: string }) => (
            <article key={review.user_id} className="border-t border-border py-5">
              <h3>{review.surname}</h3>
              <p>{relationLabel[review.relation as keyof typeof relationLabel] ?? review.relation}</p>
              {review.relative_surname ? <p>Фамилия родственника: {review.relative_surname}</p> : null}
              <p>{review.explanation}</p>
              <div className="support-actions">
                <div className="flex flex-wrap gap-3">
                  <Button disabled={decision.isPending} onClick={() => decision.mutate({ data: { userId: review.user_id, decision: 'accepted' } })}>Принять фамилию</Button>
                  <Button variant="outline" disabled={decision.isPending} onClick={() => decision.mutate({ data: { userId: review.user_id, decision: 'rejected' } })}>Отклонить</Button>
                </div>
                <BanButton disabled={banning.isPending} onBan={() => banning.mutate({ data: { userId: review.user_id } })} />
              </div>
            </article>
          ))}
          <h2>Заблокированные</h2>
          {!bans.length && <p>Сейчас никто не заблокирован.</p>}
          {bans.map((banRow: { user_id: string }) => (
            <article key={banRow.user_id} className="border-t border-border py-5">
              <p>Право закрыто. Отметки, истории, сообщения и линия уже стёрты.</p>
              <Button variant="outline" disabled={restoring.isPending} onClick={() => restoring.mutate({ data: { userId: banRow.user_id } })}>Вернуть право</Button>
            </article>
          ))}
        </>
      )}
      {error && <p role="alert" className="text-destructive">{userMessage(error)}</p>}
    </section>
  );
}
