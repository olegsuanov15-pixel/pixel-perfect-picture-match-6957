import { useEffect } from 'react';
import { touchActivity } from '@/lib/messaging.functions';

export function useParticipantActivity(userId?: string) {
  useEffect(() => {
    if (!userId) return;
    const touch = () => {
      if (document.visibilityState === 'visible') void touchActivity().catch(() => {});
    };
    touch();
    const timer = setInterval(touch, 60000);
    document.addEventListener('visibilitychange', touch);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', touch);
    };
  }, [userId]);
}
