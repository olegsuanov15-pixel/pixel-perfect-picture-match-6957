import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { familyKey } from './family-normalization';
import { dayAgo, overDailyLimit, requireConfirmedEmail, SUPPORT_PER_DAY } from './write-guard';
import { groupSupportThreads, type SupportMessageRow, type SupportReplyRow } from './support-threads';

const reviewInput = z.object({
  surname: z.string().trim().min(1).max(100),
  relation: z.enum(['self', 'parent', 'roots']),
  relativeSurname: z.string().trim().max(100).default(''),
  explanation: z.string().trim().min(1).max(1000),
  name: z.string().trim().max(80).default(''),
});

type RoleClient = { supabase: { rpc: (fn: 'has_role', args: { _user_id: string; _role: 'admin' | 'moderator' }) => PromiseLike<{ data: boolean | null }> }; userId: string };
type AnyDb = { from: (table: string) => any };

/** Кто отвечает в поддержке: admin и moderator (решение владельца 31.12.2026). has_role проверяется клиентом самого человека. */
async function supportRoles(context: RoleClient) {
  const [admin, moderator] = await Promise.all([
    context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' }),
    context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'moderator' }),
  ]);
  return { isAdmin: admin.data === true, isStaff: admin.data === true || moderator.data === true };
}

async function staffDb(context: RoleClient) {
  const roles = await supportRoles(context);
  if (!roles.isStaff) throw new Error('Нет прав на поддержку');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return { db: supabaseAdmin as unknown as AnyDb & { auth: typeof supabaseAdmin.auth }, isAdmin: roles.isAdmin };
}

async function adminDb(context: { supabase: { rpc: (fn: 'has_role', args: { _user_id: string; _role: 'admin' }) => PromiseLike<{ data: boolean | null }> }; userId: string }) {
  const role = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (!role.data) throw new Error('Нет прав администратора');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin as unknown as { from: (table: string) => any; rpc: (fn: string, args: Record<string, string>) => PromiseLike<{ data: boolean | string | null; error: { message: string } | null }> };
}

export async function familyExists(db: { from: (table: 'families' | 'family_aliases') => any }, surname: string) {
  const key = familyKey(surname);
  if (!key) return false;
  const alias = await db.from('family_aliases').select('family_id').eq('alias_key', key).limit(1).maybeSingle();
  if (alias.data?.family_id) return true;
  const family = await db.from('families').select('id').eq('canonical_key', key).limit(1).maybeSingle();
  return Boolean(family.data?.id);
}

export const saveSurnameReview = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => reviewInput.parse(v)).handler(async ({ data, context }) => {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  if (await familyExists(db as never, data.surname)) throw new Error('Эта фамилия уже есть в списке. Выберите её из подсказки.');
  const banned = await db.from('site_bans').select('user_id').eq('user_id', context.userId).maybeSingle();
  if (banned.data) throw new Error('Аккаунт заблокирован. Напишите в поддержку, если хотите обжаловать.');
  await requireConfirmedEmail(context.supabase);
  const profile = await context.supabase.from('profiles').upsert({
    id: context.userId,
    display_name: data.name,
    family_name: '',
    show_on_map: false,
    processing_consent_at: new Date().toISOString(),
  });
  if (profile.error) throw new Error('Не удалось сохранить профиль');
  const saved = await (db as unknown as { from: (table: string) => any }).from('surname_reviews').upsert({
    user_id: context.userId,
    surname: data.surname,
    relation: data.relation,
    relative_surname: data.relativeSurname,
    explanation: data.explanation,
    status: 'pending',
  });
  if (saved.error) throw new Error('Не удалось сохранить пояснение. Нужно обновление базы.');
  return { saved: true as const, placed: 'review' as const };
});

export const sendSupportMessage = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ body: z.string().trim().min(1).max(2000) }).parse(v)).handler(async ({ data, context }) => {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  await checkSupportLimit(db as unknown as AnyDb, context.userId);
  const saved = await (db as unknown as { from: (table: string) => any }).from('support_messages').insert({ user_id: context.userId, body: data.body });
  if (saved.error) throw new Error('Не удалось отправить сообщение. Нужно обновление базы.');
  return { saved: true as const };
});

/** Сообщения в поддержку и ответы пользователя за сутки: не больше десяти. */
async function checkSupportLimit(db: AnyDb, userId: string) {
  const [messages, replies] = await Promise.all([
    db.from('support_messages').select('id', { count: 'exact', head: true }).eq('user_id', userId).gte('created_at', dayAgo()),
    db.from('support_replies').select('id', { count: 'exact', head: true }).eq('author_id', userId).eq('from_staff', false).gte('created_at', dayAgo()),
  ]);
  if (messages.error || replies.error) throw new Error('Не удалось проверить сообщения');
  if (overDailyLimit((messages.count ?? 0) + (replies.count ?? 0), SUPPORT_PER_DAY)) throw new Error('За сутки можно отправить не больше десяти сообщений в поддержку.');
}

const REPLY_FIELDS = 'id,message_id,from_staff,body,created_at,email_status,read_at';

export const getSupportInbox = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { db, isAdmin } = await staffDb(context as never);
  const [reviews, messages, bans] = await Promise.all([
    isAdmin ? db.from('surname_reviews').select('user_id,surname,relation,relative_surname,explanation,status,created_at').eq('status', 'pending').order('created_at', { ascending: false }) : Promise.resolve({ data: [], error: null }),
    db.from('support_messages').select('id,user_id,body,status,created_at').order('created_at', { ascending: false }).limit(500),
    isAdmin ? db.from('site_bans').select('user_id,created_at').order('created_at', { ascending: false }) : Promise.resolve({ data: [], error: null }),
  ]);
  if (reviews.error || messages.error || bans.error) throw new Error('Не удалось загрузить поддержку');
  const rows = (messages.data ?? []) as SupportMessageRow[];
  const ids = rows.map((row) => row.id);
  const userIds = [...new Set(rows.map((row) => row.user_id))];
  const [replies, profiles] = await Promise.all([
    ids.length ? db.from('support_replies').select(REPLY_FIELDS).in('message_id', ids) : Promise.resolve({ data: [], error: null }),
    userIds.length ? db.from('profiles').select('id,display_name,family_name').in('id', userIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (replies.error || profiles.error) throw new Error('Не удалось загрузить переписку');
  const names = Object.fromEntries(((profiles.data ?? []) as { id: string; display_name: string | null; family_name: string | null }[]).map((p) => [p.id, [p.display_name, p.family_name].filter(Boolean).join(', ')]));
  const threads = groupSupportThreads(rows, (replies.data ?? []) as SupportReplyRow[]).map((thread) => ({ ...thread, who: names[thread.userId] ?? '' }));
  return { isAdmin, reviews: reviews.data ?? [], threads, bans: bans.data ?? [] };
});

const threadIds = z.array(z.string().uuid()).min(1).max(20);

export const closeSupportMessage = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ ids: threadIds }).parse(v)).handler(async ({ data, context }) => {
  const { db } = await staffDb(context as never);
  const saved = await db.from('support_messages').update({ status: 'closed' }).in('id', data.ids);
  if (saved.error) throw new Error('Не удалось закрыть обращение');
  return { saved: true as const };
});

/** Ответ сотрудника: сохраняется, обращение становится «отвечено», пользователю уходит письмо. */
export const replySupportMessage = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), ids: threadIds, body: z.string().trim().min(1).max(2000) }).parse(v)).handler(async ({ data, context }) => {
  const { db } = await staffDb(context as never);
  const message = await db.from('support_messages').select('id,user_id,body').in('id', data.ids).order('created_at', { ascending: true }).limit(1).maybeSingle();
  if (message.error || !message.data || message.data.id !== data.id) throw new Error('Обращение не найдено');
  const saved = await db.from('support_replies').insert({ message_id: data.id, author_id: context.userId, from_staff: true, body: data.body }).select('id').single();
  if (saved.error || !saved.data) throw new Error('Не удалось сохранить ответ. Нужно обновление базы.');
  const status = await db.from('support_messages').update({ status: 'answered' }).in('id', data.ids);
  if (status.error) throw new Error('Ответ сохранён, но статус не обновился');
  // Письмо: вопрос в письме — последнее, что написал человек (первое сообщение или его последний ответ).
  const lastUser = await db.from('support_replies').select('body').eq('message_id', data.id).eq('from_staff', false).order('created_at', { ascending: false }).limit(1).maybeSingle();
  const question = (lastUser.data?.body as string | undefined) ?? (message.data.body as string);
  const user = await db.auth.admin.getUserById(message.data.user_id as string);
  const { sendSupportReplyEmail } = await import('./support-email.server');
  const email = user.data.user?.email ? await sendSupportReplyEmail(user.data.user.email, question, data.body, saved.data.id as string) : { status: 'failed' as const, id: null };
  await db.from('support_replies').update({ email_status: email.status, email_id: email.id }).eq('id', saved.data.id);
  return { saved: true as const, email: email.status };
});

/** «Мои обращения»: свои сообщения и переписка, через RLS самого пользователя. */
export const getMySupport = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = context.supabase as unknown as AnyDb;
  const messages = await db.from('support_messages').select('id,user_id,body,status,created_at').eq('user_id', context.userId).order('created_at', { ascending: false }).limit(100);
  if (messages.error) throw new Error('Не удалось загрузить обращения');
  const rows = (messages.data ?? []) as SupportMessageRow[];
  const replies = rows.length ? await db.from('support_replies').select('id,message_id,from_staff,body,created_at,read_at').in('message_id', rows.map((row) => row.id)) : { data: [], error: null };
  if (replies.error) throw new Error('Не удалось загрузить ответы');
  return { threads: groupSupportThreads(rows, (replies.data ?? []) as SupportReplyRow[]) };
});

/** Ответ пользователя на ответ поддержки: переписка в том же обращении, оно снова «новое». */
export const replyMySupport = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), body: z.string().trim().min(1).max(2000) }).parse(v)).handler(async ({ data, context }) => {
  const own = context.supabase as unknown as AnyDb;
  const messages = await own.from('support_messages').select('id,user_id,body,status,created_at').eq('user_id', context.userId).limit(200);
  if (messages.error) throw new Error('Не удалось найти обращение');
  const thread = groupSupportThreads((messages.data ?? []) as SupportMessageRow[]).find((item) => item.id === data.id);
  if (!thread) throw new Error('Обращение не найдено');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const db = supabaseAdmin as unknown as AnyDb;
  await checkSupportLimit(db, context.userId);
  const saved = await db.from('support_replies').insert({ message_id: thread.id, author_id: context.userId, from_staff: false, body: data.body });
  if (saved.error) throw new Error('Не удалось отправить ответ. Нужно обновление базы.');
  const status = await db.from('support_messages').update({ status: 'open' }).in('id', thread.ids);
  if (status.error) throw new Error('Ответ отправлен, но статус не обновился');
  return { saved: true as const };
});

/** Пользователь открыл «Мои обращения»: ответы поддержки прочитаны (колокольчик гаснет). */
export const markMySupportRead = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const own = context.supabase as unknown as AnyDb;
  const messages = await own.from('support_messages').select('id').eq('user_id', context.userId).limit(200);
  if (messages.error) throw new Error('Не удалось отметить прочитанным');
  const ids = ((messages.data ?? []) as { id: string }[]).map((row) => row.id);
  if (!ids.length) return { saved: true as const };
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const saved = await (supabaseAdmin as unknown as AnyDb).from('support_replies').update({ read_at: new Date().toISOString() }).in('message_id', ids).eq('from_staff', true).is('read_at', null);
  if (saved.error) throw new Error('Не удалось отметить прочитанным');
  return { saved: true as const };
});

/** Есть ли у человека доступ к поддержке в админке (admin или moderator). */
export const getSupportAccess = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => supportRoles(context as never));

export const decideSurnameReview = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ userId: z.string().uuid(), decision: z.enum(['accepted', 'rejected']) }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context as never);
  const review = await db.from('surname_reviews').select('surname,status').eq('user_id', data.userId).maybeSingle();
  if (!review.data || review.data.status !== 'pending') throw new Error('Заявка уже рассмотрена');
  if (data.decision === 'accepted') {
    const resolved = await db.rpc('resolve_family', { _name: review.data.surname });
    if (resolved.error || !resolved.data) throw new Error('Не удалось принять фамилию');
    const profile = await db.from('profiles').update({ family_name: review.data.surname }).eq('id', data.userId);
    if (profile.error) throw new Error('Не удалось сохранить фамилию');
  }
  const saved = await db.from('surname_reviews').update({ status: data.decision }).eq('user_id', data.userId);
  if (saved.error) throw new Error('Решение не сохранено');
  return { saved: true as const };
});

type BanDb = Awaited<ReturnType<typeof adminDb>>;

/** Блокировка стирает всё, что человек написал. Чужую рукописную отметку только отвязывает. */
export async function eraseAndBan(db: BanDb, userId: string, adminId: string) {
  if (userId === adminId) throw new Error('Нельзя заблокировать себя');
  const admin = await db.rpc('has_role', { _user_id: userId, _role: 'admin' });
  if (admin.data) throw new Error('Нельзя заблокировать администратора');
  const banned = await db.from('site_bans').upsert({ user_id: userId, admin_id: adminId });
  if (banned.error) throw new Error('Не удалось заблокировать');
  const files = await (await import('@/integrations/supabase/client.server')).supabaseAdmin.storage.from('participant-avatars').list(userId);
  if (files.data?.length) await (await import('@/integrations/supabase/client.server')).supabaseAdmin.storage.from('participant-avatars').remove(files.data.map((file) => `${userId}/${file.name}`));
  const steps: Array<PromiseLike<{ error: { message: string } | null }>> = [
    db.from('map_points').delete().eq('submitted_by', userId),
    db.from('map_points').update({ user_id: null }).eq('user_id', userId).is('submitted_by', null),
    db.from('map_points').delete().eq('user_id', userId),
    db.from('participant_marks').delete().eq('user_id', userId),
    db.from('story_submissions').delete().eq('user_id', userId),
    db.from('messages').delete().eq('sender_id', userId),
    db.from('user_lineage_people').delete().eq('owner_id', userId),
    db.from('surname_reviews').delete().eq('user_id', userId),
    db.from('support_messages').delete().eq('user_id', userId),
    db.from('profiles').update({ show_on_map: false, about: '', allow_messages: false, avatar_path: null }).eq('id', userId),
  ];
  for (const step of steps) {
    const result = await step;
    if (result.error) throw new Error('Не удалось стереть следы');
  }
  const { clearCatalogSnapshot } = await import('./catalog-snapshot');
  clearCatalogSnapshot();
}

export const banParticipant = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ userId: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context as never);
  await eraseAndBan(db, data.userId, context.userId);
  return { saved: true as const };
});

export const restoreParticipant = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ userId: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context as never);
  const restored = await db.from('site_bans').delete().eq('user_id', data.userId);
  if (restored.error) throw new Error('Не удалось вернуть право');
  const profile = await db.from('profiles').update({ allow_messages: true }).eq('id', data.userId);
  if (profile.error) throw new Error('Не удалось вернуть право');
  return { saved: true as const };
});
