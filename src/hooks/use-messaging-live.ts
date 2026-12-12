import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { touchActivity } from '@/lib/messaging.functions';
export function useMessagingLive(userId?: string) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    let refreshTimer = 0;
    const refresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => { void qc.invalidateQueries({ queryKey: ['messages'] }); }, 1000);
    };
    const channel = supabase.channel(`messages-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversation_reads' }, refresh)
      .subscribe();
    const touch = () => { if (document.visibilityState === 'visible') void touchActivity().catch(() => {}); };
    touch();
    const timer = window.setInterval(touch, 300_000);
    document.addEventListener('visibilitychange', touch);
    return () => {
      window.clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', touch);
    };
  }, [userId, qc]);
}
