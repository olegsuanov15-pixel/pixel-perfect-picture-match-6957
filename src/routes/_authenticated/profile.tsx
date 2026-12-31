import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useSuspenseQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { MapPin, Pencil, Eye, EyeOff, CheckCircle2, Clock3, XCircle, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { participantQuery } from '@/lib/participant-query';
import { saveProfile, deleteAccount } from '@/lib/marks.functions';
import { saveSurnameReview } from '@/lib/support.functions';
import { catalogQuery } from '@/lib/catalog-query';
import { knownFamily } from '@/lib/family-normalization';
import { useQuery } from '@tanstack/react-query';
import { initialProfileMode, profileInitials } from '@/lib/profile-view';
import { pageHead } from '@/data/demo';
import { useParticipant } from '@/hooks/use-participant';
import { Suspense } from 'react';
import { BlockedList } from '@/components/messaging/blocked-list';
import { LandscapeHero } from '@/components/ironkarta/landscape-hero';
import { googleDisplayName } from '@/lib/auth-flow';
import { SurnameInput } from '@/components/ironkarta/surname-input';
import { PlaceInput } from '@/components/ironkarta/place-input';
import { CaptchaField } from '@/components/ironkarta/captcha-field';
import { BookmarksPanel } from '@/components/ironkarta/bookmark-button';
import { MyLineSummary, DeleteMyLine } from '@/components/ironkarta/my-line-settings';
import { MySupport } from '@/components/ironkarta/my-support';
import { Kabinet, type KabinetSettings } from '@/components/ironkarta/kabinet';
import type { SurnameTab } from '@/components/ironkarta/surname-page';
import { hasFeminineForm, surnameOf, type SurnameForm } from '@/lib/kabinet';
import { ArrowLeft } from 'lucide-react';
import { useEffect } from 'react';
import { userMessage } from "@/lib/session";
import { withSession } from '@/lib/session';

export const Route = createFileRoute('/_authenticated/profile')({
  head: () => pageHead('Мой род', 'Личный кабинет: ваш род, линия, родовое село и отметка на карте.'),
  // ?tab= как на странице фамилии: без него активна «Обзор» (сам кабинет).
  validateSearch: (s: Record<string, unknown>): { edit?: KabinetSettings; tab?: SurnameTab } => ({
    ...((['profile', 'visibility', 'blocked', 'delete-line'] as const).includes(s['edit'] as KabinetSettings) ? { edit: s['edit'] as KabinetSettings } : {}),
    ...(s['tab'] === 'tree' || s['tab'] === 'villages' || s['tab'] === 'sources' ? { tab: s['tab'] as SurnameTab } : {}),
  }),
  loader: async ({ context }) => { await context.queryClient.ensureQueryData(participantQuery()); },
  component: Profile,
});
const statuses = {
  pending: { label: 'На проверке', icon: Clock3, color: 'text-muted-foreground bg-muted' },
  approved: { label: 'Одобрена', icon: CheckCircle2, color: 'text-primary bg-secondary' },
  rejected: { label: 'Отклонена', icon: XCircle, color: 'text-destructive bg-destructive/10' },
};
function Profile() {
  const { user } = useParticipant();
  const { data } = useSuspenseQuery(participantQuery());
  const qc = useQueryClient();
  const navigate = useNavigate();
  const save = useServerFn(saveProfile);
  const saveReview = useServerFn(saveSurnameReview);
  const names = useQuery(catalogQuery('', 'names'));
  const [relation, setRelation] = useState<'self' | 'parent' | 'roots'>('self');
  const [relativeSurname, setRelativeSurname] = useState('');
  const [explanation, setExplanation] = useState('');
  const remove = useServerFn(deleteAccount);
  const { edit: section, tab = 'overview' } = Route.useSearch();
  const [mode, setModeState] = useState(() => (section ? 'edit' : initialProfileMode(data.profile)));
  // Режим «редактирование» живёт в адресе (?edit=…), чтобы ссылки кабинета вели к нужному разделу.
  const setMode = (next: 'view' | 'edit', to: KabinetSettings = 'profile') => {
    setModeState(next);
    void navigate({ to: '/profile', search: next === 'edit' ? { edit: to } : {}, replace: true });
  };
  useEffect(() => { if (section) setModeState('edit'); else if (initialProfileMode(data.profile) === 'view') setModeState('view'); }, [section]);
  useEffect(() => {
    if (mode !== 'edit' || !section || section === 'profile') return;
    const timer = window.setTimeout(() => document.getElementById(`settings-${section}`)?.scrollIntoView({ block: 'center' }), 50);
    return () => window.clearTimeout(timer);
  }, [mode, section]);
  const [show, setShow] = useState(data.profile?.show_on_map ?? true);
  const [allowMessages,setAllowMessages]=useState(data.profile?.allow_messages??true);
  const [emailNotifications,setEmailNotifications]=useState(data.profile?.email_notifications??true);
  const [surnameForm,setSurnameForm]=useState<SurnameForm>(data.profile?.surname_form==='f'?'f':'m');
  const [familyDraft,setFamilyDraft]=useState(data.profile?.family_name??'');
  const [countryDraft,setCountryDraft]=useState(data.profile?.country??'');
  const [captcha,setCaptcha]=useState('');
  const formChoice=hasFeminineForm(familyDraft);
  const [confirm, setConfirm] = useState(false);
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const file = form.get('avatar');
      let avatarPath = data.profile?.avatar_path ?? null;
      if (file instanceof File && file.size) {
        if (file.size > 2 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Фото: JPG, PNG или WebP, до 2 МБ');
        const ext = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp';
        const path = `${data.userId}/${crypto.randomUUID()}.${ext}`;
        const upload = await withSession(() => supabase.storage.from('participant-avatars').upload(path, file));
        if (upload.error) throw new Error('Не удалось загрузить фото');
        const previous = await withSession(() => supabase.storage.from('participant-avatars').list(data.userId));
        const stale = (previous.data ?? []).map((item) => `${data.userId}/${item.name}`).filter((item) => item !== path);
        if (stale.length) await withSession(() => supabase.storage.from('participant-avatars').remove(stale));
        avatarPath = path;
      }
      const familyName = String(form.get('family') ?? '');
      const families = names.data?.allFamilies ?? [];
      if (familyName.trim() && families.length > 0 && !knownFamily(families, familyName)) {
        const needsRelative = relation !== 'self';
        if (needsRelative && !relativeSurname.trim()) throw new Error('Укажите фамилию родственника.');
        if (needsRelative && !explanation.trim()) throw new Error('Напишите пояснение.');
        return saveReview({ data: { surname: familyName, relation, relativeSurname: needsRelative ? relativeSurname : '', explanation: needsRelative ? explanation : 'Я осетин, это осетинская фамилия.', name: String(form.get('name') ?? '') } });
      }
      return save({ data: {
        name: String(form.get('name') ?? ''), familyName,
        country: String(form.get('country') ?? ''), city: String(form.get('city') ?? ''),
        about: String(form.get('about') ?? ''), showOnMap: show, allowMessages,emailNotifications, avatarPath, surnameForm: formChoice?surnameForm:'m', processingConsent: true, ...(captcha?{captcha}:{}),
      } });
    },
    onSuccess: async (result) => {
      await qc.invalidateQueries({ queryKey: participantQuery().queryKey }, { throwOnError: true });
      setMode('view');
      setConfirm(false);
      if (result.placed === 'ask') {
        void qc.invalidateQueries({ queryKey: ['place-question'] });
        await navigate({ to: '/', search: { q: '', mode: 'families' } });
        return;
      }
      toast.success(result.placed === 'review' ? 'Регистрация сохранена. Точку поставить нельзя, пока фамилия не принята.' : result.placed === 'created' || result.placed === 'claimed' ? 'Ваша точка создана и появилась на карте' : result.placed === 'moved' ? 'Страна и город на карте обновлены' : 'Профиль сохранён');
      void qc.invalidateQueries({ predicate: query => query.queryKey[0] !== 'participant' });
    },
  });
  const deletion = useMutation({ mutationFn: remove, onSuccess: async () => {
    await qc.cancelQueries(); qc.clear(); await supabase.auth.signOut({ scope: 'local' });
    await navigate({ to: '/auth', replace: true });
  } });
  function edit(to: KabinetSettings = 'profile') {
    mutation.reset(); deletion.reset(); setConfirm(false);
    setShow(data.profile?.show_on_map ?? true); setAllowMessages(data.profile?.allow_messages??true); setEmailNotifications(data.profile?.email_notifications??true); setMode('edit', to);
  }
  function cancel() {
    mutation.reset(); deletion.reset(); setConfirm(false);
    setShow(data.profile?.show_on_map ?? true); setMode('view');
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); mutation.mutate(new FormData(e.currentTarget));
  }
  const profile = data.profile;
  const visible = profile?.show_on_map ?? true;
  const families = names.data?.allFamilies ?? [];
  const unknownSurname = Boolean(familyDraft.trim() && families.length > 0 && !knownFamily(families, familyDraft));
  if (data.banned) return <main className="page-main app-content profile-page"><LandscapeHero title="Профиль"/><section className="prose-page"><p>Аккаунт заблокирован. Всё, что было добавлено с него, стёрто. Если хотите обжаловать, напишите в поддержку.</p><Button asChild><Link to="/support">Написать в поддержку</Link></Button><MySupport compact /></section></main>;
  if (data.review?.status === 'pending' || data.review?.status === 'rejected') return <main className="page-main app-content profile-page"><LandscapeHero title="Профиль"/><section className="prose-page"><p>Фамилия «{data.review.surname}» пока не принята. Точку поставить нельзя. Если нужно что-то сделать, напишите в поддержку: что хотите и почему.</p><div className="mt-4 flex flex-wrap gap-3"><Button asChild><Link to="/support">Написать в поддержку</Link></Button></div><MySupport compact /><MyLineSummary /></section></main>;
  if (mode === 'view') return <Kabinet data={data} tab={tab} onTab={next => void navigate({ to: '/profile', search: next === 'overview' ? {} : { tab: next } })} onSettings={to => { edit(to); }} />;
  return <main className="page-main app-content profile-page"><LandscapeHero title="Профиль и настройки"/>
    <section className="prose-page">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        
        {initialProfileMode(profile) === 'view' && <Button variant="ghost" onClick={cancel}><ArrowLeft className="size-4" />Мой род</Button>}
      </div>
      <>
        <form onSubmit={submit} className="max-w-md">
          <fieldset disabled={mutation.isPending || deletion.isPending}>
            {data.avatarUrl && <img src={data.avatarUrl} alt="Фото профиля" className="mb-4 size-20 rounded-full object-cover" />}
            <label className="field"><span>Имя</span><input name="name" maxLength={80} defaultValue={profile?.display_name || (initialProfileMode(profile) === 'edit' && user?.app_metadata['provider'] === 'google' ? googleDisplayName(user.user_metadata) : '')} /></label>
            {data.review?.status === 'accepted' && (!profile?.country?.trim() || !profile?.city?.trim()) ? <p>Фамилия «{data.review.surname}» принята. Укажите страну и город. После сохранения точка появится на карте.</p> : !profile?.family_name?.trim() || !profile?.country?.trim() || !profile?.city?.trim() ? <p>Укажите фамилию, страну и город. После сохранения точка появится на карте.</p> : null}
            <SurnameInput name="family" label="Фамилия (род)" initial={profile?.family_name??''} onValue={setFamilyDraft} required/>
            {unknownSurname ? <fieldset className="surname-review"><legend>Такой фамилии нет в списке</legend>
              <p>Регистрация пройдёт, но точку поставить будет нельзя. Если потом понадобится что-то сделать, напишите в поддержку.</p>
              <label className="surname-review-choice"><input type="radio" name="relation" checked={relation==='self'} onChange={()=>setRelation('self')} /><span>Я осетин, это осетинская фамилия</span></label>
              <label className="surname-review-choice"><input type="radio" name="relation" checked={relation==='parent'} onChange={()=>setRelation('parent')} /><span>Мать или отец осетин</span></label>
              <label className="surname-review-choice"><input type="radio" name="relation" checked={relation==='roots'} onChange={()=>setRelation('roots')} /><span>Есть осетинские корни</span></label>
              {relation !== 'self' ? <>
                <label className="field"><span>Фамилия родственника</span><input value={relativeSurname} maxLength={100} required onChange={e=>setRelativeSurname(e.target.value)} /></label>
                <label className="field"><span>Пояснение</span><textarea value={explanation} maxLength={1000} required onChange={e=>setExplanation(e.target.value)} className="w-full rounded-md border border-input bg-background p-3" /></label>
              </> : null}
            </fieldset> : null}
            {formChoice&&!unknownSurname&&<fieldset className="field surname-form"><legend>Как писать вашу фамилию</legend>
              <label><input type="radio" name="surname-form" checked={surnameForm==='m'} onChange={()=>setSurnameForm('m')}/><span>{surnameOf(familyDraft,'m')}</span></label>
              <label><input type="radio" name="surname-form" checked={surnameForm==='f'} onChange={()=>setSurnameForm('f')}/><span>{surnameOf(familyDraft,'f')}</span></label>
            </fieldset>}
            {!unknownSurname && <PlaceInput name="country" label="Страна" kind="country" initial={profile?.country ?? ''} maxLength={100} required onValue={setCountryDraft} />}
            {!unknownSurname && <PlaceInput name="city" label="Город" kind="city" country={countryDraft} initial={profile?.city ?? ''} maxLength={120} required />}
            <label className="field"><span>О себе · до 300 символов</span><textarea name="about" maxLength={300} defaultValue={profile?.about ?? ''} className="w-full rounded-md border border-input bg-background p-3" /></label>
            <label className="field"><span>Фотография · до 2 МБ</span><input name="avatar" type="file" accept="image/jpeg,image/png,image/webp" className="min-w-0 max-w-full" /></label>
            <label id="settings-visibility" className="my-5 flex items-center gap-3"><Switch checked={show} onCheckedChange={setShow} aria-label="Показывать меня на карте" /><span>Показывать меня на карте</span></label>
            <label className="my-5 flex items-center gap-3"><Switch checked={allowMessages} onCheckedChange={setAllowMessages} aria-label="Мне можно писать"/><span>Мне можно писать</span></label>
            <label className="my-5 flex items-center gap-3"><Switch checked={emailNotifications} onCheckedChange={setEmailNotifications} aria-label="Уведомления на почту"/><span>Уведомления на почту <small className="text-muted-foreground">· скоро</small></span></label>
            <CaptchaField onToken={setCaptcha} />
            <label className="consent"><input type="checkbox" required defaultChecked={data.consented || Boolean(profile?.processing_consent_at)} /><span>Согласен на обработку данных по <Link to="/privacy" className="underline">политике конфиденциальности</Link></span></label>
            <div className="flex flex-wrap gap-3"><Button disabled={mutation.isPending} type="submit">{mutation.isPending ? 'Сохраняем…' : 'Сохранить'}</Button>{profile?.family_name?.trim() && profile?.country?.trim() && profile?.city?.trim() ? <Button type="button" variant="outline" onClick={cancel}>Отмена</Button> : null}</div>
          </fieldset>
          {mutation.error && <p role="alert" className="mt-3 text-destructive">{userMessage(mutation.error)}</p>}
        </form>
      </>
      <MySupport compact />
      <MyLineSummary />
      <BookmarksPanel />
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="!mt-0">Мои точки</h2>
        <div className="flex flex-wrap gap-3"><Button asChild variant="outline"><Link to="/"><Plus className="size-4" />Добавить отметку</Link></Button>{data.moderator && <Button asChild variant="outline"><Link to="/admin">Админка</Link></Button>}</div>
      </div>
      {!data.marks.length && <p className="mt-4">Вы пока не отправили отметок.</p>}
      <div className="mt-4 divide-y divide-border">{data.marks.map(mark => {
        const status = mark.status === 'approved' ? statuses.approved : mark.status === 'rejected' ? statuses.rejected : statuses.pending;
        const Icon = status.icon;
        return <article key={mark.id} className="py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0"><strong className="[overflow-wrap:anywhere]">{mark.families?.name}</strong><p className="[overflow-wrap:anywhere]">{mark.country}{mark.city ? ` · ${mark.city}` : ''}</p></div>
            <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${status.color}`}><Icon className="size-3.5" />{status.label}</span>
          </div>
          {mark.moderation_note && <p className="mt-2 [overflow-wrap:anywhere]">Комментарий администратора: {mark.moderation_note}</p>}
        </article>;
      })}</div>
      <div id="settings-blocked"><Suspense fallback={<p>Загружаем список…</p>}><BlockedList/></Suspense></div>
      {<section aria-label="Опасная зона" className="mt-10 border-t border-destructive/30 pt-6">
        <h2 className="!mt-0 text-destructive">Опасная зона</h2>
        <div id="settings-delete-line"><DeleteMyLine /></div>
        <p className="mb-4 mt-2">Удаление аккаунта также удалит профиль, фотографии, все ваши точки, сообщения и диалоги.</p>
        {confirm ? <div><p className="mb-4">Удалить аккаунт без возможности восстановления?</p><div className="flex flex-wrap gap-3"><Button variant="destructive" disabled={deletion.isPending || mutation.isPending} onClick={() => deletion.mutate(undefined)}>Да, удалить аккаунт</Button><Button variant="outline" disabled={deletion.isPending} onClick={() => setConfirm(false)}>Отмена</Button></div></div> : <Button variant="destructive" disabled={mutation.isPending} onClick={() => setConfirm(true)}>Удалить аккаунт</Button>}
        {deletion.error && <p role="alert" className="mt-3 text-destructive">{userMessage(deletion.error)}</p>}
      </section>}
    </section>
  </main>;
}
