import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { loginRedirect } from '@/lib/auth-flow';
import { CHECK_FAILED, refreshToken, sessionInStorage, takeSessionExpired } from '@/lib/session';

// Закрытые страницы (ssr: false: сессия есть только в браузере). Вход проверяется сервисом входа (getUser).
// Токен не принят: один раз обновить и проверить снова; refresh не принят — выйти и вести на вход
// с «Сессия истекла, войдите снова» и возвратом сюда; сбой сети — понятная ошибка, сессию не трогаем.
export const Route = createFileRoute('/_authenticated')({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const target = loginRedirect(location.href);
    // Сессия лежала в браузере, но getSession её не смог обновить: это «сессия истекла», а не «не входил».
    const hadSession = sessionInStorage();
    const { data: stored } = await supabase.auth.getSession();
    if (!stored.session) throw redirect(hadSession || takeSessionExpired() ? { ...target, search: { ...target.search, expired: true } } : target);
    let { data, error } = await supabase.auth.getUser();
    if (!error && data.user) return;
    const renewed = await refreshToken();
    if ('token' in renewed) {
      ({ data, error } = await supabase.auth.getUser());
      if (!error && data.user) return;
    } else if (renewed.failed === 'network') {
      throw new Error(CHECK_FAILED);
    }
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    throw redirect({ ...target, search: { ...target.search, expired: true } });
  },
  component: Outlet,
});
