export const RELATIVE_MARKS_PER_DAY = 5;
export const STORIES_PER_DAY = 5;
export const SUPPORT_PER_DAY = 10;

export function dayAgo(now = Date.now()) {
  return new Date(now - 24 * 60 * 60 * 1000).toISOString();
}

export function overDailyLimit(count: number, limit: number) {
  return count >= limit;
}

type EmailClient = {
  auth: {
    getUser: (jwt?: string) => PromiseLike<{ data: { user: { email_confirmed_at?: string | null } | null }; error: { message: string } | null }>;
  };
};

export async function requireConfirmedEmail(supabase: EmailClient) {
  const { getRequestHeader } = await import('@tanstack/react-start/server');
  const token = getRequestHeader('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const result = await supabase.auth.getUser(token);
  if (result.error || !result.data.user?.email_confirmed_at) {
    throw new Error('Подтвердите почту. Письмо пришло на ваш адрес.');
  }
}

export async function requireCaptcha(token: string | undefined) {
  const secret = process.env['TURNSTILE_SECRET_KEY'];
  if (!secret) return;
  if (!token) throw new Error('Подтвердите, что вы не робот.');
  const body = new URLSearchParams({ secret, response: token });
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const result = (await response.json()) as { success?: boolean };
  if (!result.success) throw new Error('Подтвердите, что вы не робот.');
}
