import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { familyKey } from './family-normalization';
import { dayAgo, overDailyLimit, requireConfirmedEmail, SUPPORT_PER_DAY } from './write-guard';

const reviewInput = z.object({
  surname: z.string().trim().min(1).max(100),
  relation: z.enum(['self', 'parent', 'roots']),
  relativeSurname: z.string().trim().max(100).default(''),
  explanation: z.string().trim().min(1).max(1000),
  name: z.string().trim().max(80).default(''),
});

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
  const recent = await (db as unknown as { from: (table: string) => any }).from('support_messages').select('id', { count: 'exact', head: true }).eq('user_id', context.userId).gte('created_at', dayAgo());
  if (recent.error) throw new Error('Не удалось проверить сообщения');
  if (overDailyLimit(recent.count ?? 0, SUPPORT_PER_DAY)) throw new Error('За сутки можно отправить не больше десяти сообщений в поддержку.');
  const saved = await (db as unknown as { from: (table: string) => any }).from('support_messages').insert({ user_id: context.userId, body: data.body });
  if (saved.error) throw new Error('Не удалось отправить сообщение. Нужно обновление базы.');
  return { saved: true as const };
});

export const getSupportInbox = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await adminDb(context as never);
  const [reviews, messages, bans] = await Promise.all([
    db.from('surname_reviews').select('user_id,surname,relation,relative_surname,explanation,status,created_at').eq('status', 'pending').order('created_at', { ascending: false }),
    db.from('support_messages').select('id,user_id,body,status,created_at').eq('status', 'open').order('created_at', { ascending: false }),
    db.from('site_bans').select('user_id,created_at').order('created_at', { ascending: false }),
  ]);
  if (reviews.error || messages.error || bans.error) throw new Error('Не удалось загрузить поддержку');
  return { reviews: reviews.data ?? [], messages: messages.data ?? [], bans: bans.data ?? [] };
});

export const closeSupportMessage = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context as never);
  const saved = await db.from('support_messages').update({ status: 'closed' }).eq('id', data.id);
  if (saved.error) throw new Error('Не удалось закрыть сообщение');
  return { saved: true as const };
});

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
