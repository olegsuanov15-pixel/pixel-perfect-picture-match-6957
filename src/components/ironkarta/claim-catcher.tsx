import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { claimMark } from "@/lib/marks.functions";
import { CLAIM_KEY, readPendingClaim } from "@/lib/mark-claim";
import { useParticipant } from "@/hooks/use-participant";
import { userMessage } from "@/lib/session";

/** После входа сохраняет за человеком отметку, на которую он ответил «да». */
export function ClaimCatcher() {
  const { user } = useParticipant();
  const claim = useServerFn(claimMark);
  const qc = useQueryClient();
  const started = useRef(false);

  useEffect(() => {
    if (!user || started.current) return;
    const pending = readPendingClaim(sessionStorage.getItem(CLAIM_KEY));
    if (!pending) return;
    started.current = true;
    void claim({ data: pending })
      .then(() => {
        sessionStorage.removeItem(CLAIM_KEY);
        toast.success("Отметка сохранена за вами");
        void qc.invalidateQueries({ queryKey: ["participant"] });
      })
      .catch((error: unknown) => {
        started.current = false;
        toast.error(userMessage(error));
      });
  }, [user, claim, qc]);

  return null;
}
