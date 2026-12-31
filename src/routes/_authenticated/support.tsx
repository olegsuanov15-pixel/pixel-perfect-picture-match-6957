import { createFileRoute } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MySupport, mySupportKey } from '@/components/ironkarta/my-support';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { LandscapeHero } from '@/components/ironkarta/landscape-hero';
import { sendSupportMessage } from '@/lib/support.functions';
import { pageHead } from '@/data/demo';
import { userMessage } from '@/lib/session';

export const Route = createFileRoute('/_authenticated/support')({
  head: () => pageHead('Поддержка', 'Написать в поддержку Иронкарты.'),
  component: SupportPage,
});

function SupportPage() {
  const send = useServerFn(sendSupportMessage);
  const [body, setBody] = useState('');
  const qc = useQueryClient();
  const mutation = useMutation({ mutationFn: send, onSuccess: () => { setBody(''); void qc.invalidateQueries({ queryKey: mySupportKey }); } });
  function submit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate({ data: { body } });
  }
  return (
    <main className="page-main app-content">
      <LandscapeHero title="Поддержка" />
      <section className="prose-page max-w-md">
        <p>Напишите, что хотите сделать и почему. Если аккаунт заблокирован, здесь же можно обжаловать.</p>
        <form onSubmit={submit}>
          <label className="field">
            <span>Сообщение</span>
            <textarea value={body} maxLength={2000} required onChange={(event) => setBody(event.target.value)} className="w-full rounded-md border border-input bg-background p-3" />
          </label>
          <Button disabled={mutation.isPending} type="submit">{mutation.isPending ? 'Отправляем…' : 'Отправить'}</Button>
        </form>
        {mutation.isSuccess && <p role="status">Сообщение отправлено. Ответ придёт на почту и появится ниже, в «Моих обращениях».</p>}
        {mutation.error && <p role="alert" className="text-destructive">{userMessage(mutation.error)}</p>}
      </section>
      <section className="prose-page max-w-2xl mt-8">
        <MySupport />
      </section>
    </main>
  );
}
