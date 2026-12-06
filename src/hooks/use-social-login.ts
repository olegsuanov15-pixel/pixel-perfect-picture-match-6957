import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useParticipant } from '@/hooks/use-participant';
import { participantQuery } from '@/lib/participant-query';
import { AUTH_RETURN_KEY, OAUTH_PENDING_KEY, destinationAfterLogin, safeReturnPath } from '@/lib/auth-flow';

export function useSocialLogin(returnTo: string) {
  const { user } = useParticipant();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user || sessionStorage.getItem(OAUTH_PENDING_KEY) !== 'google') return;
    let active = true;
    setBusy(true);
    const saved = sessionStorage.getItem(AUTH_RETURN_KEY) ?? returnTo;
    // Профиль не загрузился: всё равно возвращаем туда, откуда пришёл.
    void qc.fetchQuery({ ...participantQuery(), retry: false }).then(
      data => destinationAfterLogin(data.profile, saved),
      () => safeReturnPath(saved),
    ).then(destination => {
      if (!active) return;
      sessionStorage.removeItem(OAUTH_PENDING_KEY);
      sessionStorage.removeItem(AUTH_RETURN_KEY);
      void navigate({ href: destination, replace: true });
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [user?.id, qc, navigate, returnTo]);
  async function signIn() {
    setBusy(true); setError('');
    sessionStorage.setItem(AUTH_RETURN_KEY, safeReturnPath(returnTo));
    sessionStorage.setItem(OAUTH_PENDING_KEY, 'google');
    try {
      // Штатный вход Google через Supabase: браузер уходит на Google и возвращается на /auth,
      // где supabase-js сам забирает сессию из адреса, а эффект выше завершает вход.
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth` },
      });
      if (error) throw error;
      return;
    } catch {
      sessionStorage.removeItem(OAUTH_PENDING_KEY);
      setError('Не удалось войти. Попробуйте ещё раз.');
    } finally { setBusy(false); }
  }
  return { busy, error, signIn };
}