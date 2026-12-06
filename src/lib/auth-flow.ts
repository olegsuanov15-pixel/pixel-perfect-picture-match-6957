import { initialProfileMode } from './profile-view';

export const AUTH_RETURN_KEY = 'ironkarta-auth-return';
export const OAUTH_PENDING_KEY = 'ironkarta-oauth-pending';

/** Свои адреса, которые можно принять полной ссылкой: https://ossetia.live/my-line → /my-line. */
const OWN_ORIGINS = ['https://ossetia.live', 'https://www.ossetia.live'];

/**
 * Куда вернуть после входа: только путь нашего сайта (/my-line, /surname/…, /profile).
 * Внешние и подозрительные адреса, а также сами страницы входа дают «/».
 */
export function safeReturnPath(value: unknown): string {
  if (typeof value === 'string') {
    const text = value;
    const own = OWN_ORIGINS.find(origin => text === origin || /^[/?#]/.test(text.slice(origin.length)) && text.startsWith(origin));
    if (own) value = `/${text.slice(own.length).replace(/^\//, '')}`;
  }
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u0020]/.test(value)) return '/';
  try {
    const url = new URL(value, 'https://ironkarta.local');
    if (url.origin !== 'https://ironkarta.local' || ['/auth', '/register', '/forgot-password', '/reset-password'].includes(url.pathname)) return '/';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch { return '/'; }
}

/** Переход на вход из закрытой страницы: запомнить, откуда пришёл. */
export function loginRedirect(href: string) {
  return { to: '/auth' as const, search: { returnTo: safeReturnPath(href) } };
}

export function destinationAfterLogin(profile: Parameters<typeof initialProfileMode>[0], returnTo: unknown) {
  return initialProfileMode(profile) === 'edit' ? '/profile' : safeReturnPath(returnTo);
}

export function googleDisplayName(metadata: Record<string, unknown> | undefined) {
  const value = metadata?.['full_name'] ?? metadata?.['name'];
  return typeof value === 'string' ? value.trim().slice(0, 80) : '';
}