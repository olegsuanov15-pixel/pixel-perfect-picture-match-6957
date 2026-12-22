import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { banParticipant, closeSupportMessage, decideSurnameReview, getSupportInbox, restoreParticipant } from '@/lib/support.functions';
import { userMessage } from '@/lib/session';

const relationLabel = { self: 'я осетин, это осетинская фамилия', parent: 'мать или отец осетин', roots: 'осетинские корни' } as const;

export function SupportAdmin() {
  const inbox = useQuery({ queryKey: ['support-inbox'], queryFn: () => getSupportInbox() });
  const qc = useQueryClient();
  const decide = useServerFn(decideSurnameReview);
  const close = useServerFn(closeSupportMessage);
  const ban = useServerFn(banParticipant);
  const restore = useServerFn(restoreParticipant);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['support-inbox'] });
  const decision = useMutation({ mutationFn: decide, onSuccess: refresh });
  const closing = useMutation({ mutationFn: close, onSuccess: refresh });
  const banning = useMutation({ mutationFn: ban, onSuccess: refresh });
  const restoring = useMutation({ mutationFn: restore, onSuccess: refresh });
  if (inbox.isPending) return <p>Загружаем поддержку…</p>;
  if (inbox.error) return <p role="alert">{userMessage(inbox.error)}</p>;
  const reviews = inbox.data?.reviews ?? [];
  const messages = inbox.data?.messages ?? [];
  const bans = inbox.data?.bans ?? [];
  return (
    <section>
      <h2>Фамилии на проверке</h2>
      {!reviews.length && <p>Заявок пока нет.</p>}
      {reviews.map((review: { user_id: string; surname: string; relation: string; relative_surname: string; explanation: string }) => (
        <article key={review.user_id} className="border-t border-border py-5">
          <h3>{review.surname}</h3>
          <p>{relationLabel[review.relation as keyof typeof relationLabel] ?? review.relation}</p>
          {review.relative_surname ? <p>Фамилия родственника: {review.relative_surname}</p> : null}
          <p>{review.explanation}</p>
          <div className="flex flex-wrap gap-3">
            <Button disabled={decision.isPending} onClick={() => decision.mutate({ data: { userId: review.user_id, decision: 'accepted' } })}>Принять фамилию</Button>
            <Button variant="outline" disabled={decision.isPending} onClick={() => decision.mutate({ data: { userId: review.user_id, decision: 'rejected' } })}>Отклонить</Button>
            <Button variant="destructive" disabled={banning.isPending} onClick={() => { if (window.confirm('Заблокировать и стереть всё, что сделал этот человек?')) banning.mutate({ data: { userId: review.user_id } }); }}>Заблокировать</Button>
          </div>
        </article>
      ))}
      <h2>Поддержка</h2>
      {!messages.length && <p>Открытых сообщений нет.</p>}
      {messages.map((message: { id: string; user_id: string; body: string }) => (
        <article key={message.id} className="border-t border-border py-5">
          <p className="whitespace-pre-wrap">{message.body}</p>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" disabled={closing.isPending} onClick={() => closing.mutate({ data: { id: message.id } })}>Закрыть</Button>
            <Button variant="destructive" disabled={banning.isPending} onClick={() => { if (window.confirm('Заблокировать и стереть всё, что сделал этот человек?')) banning.mutate({ data: { userId: message.user_id } }); }}>Заблокировать</Button>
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
      {(decision.error || closing.error || banning.error || restoring.error) && <p role="alert" className="text-destructive">{userMessage(decision.error ?? closing.error ?? banning.error ?? restoring.error)}</p>}
    </section>
  );
}
