import { useEffect } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { claimMark, declinePlace } from "@/lib/marks.functions";
import { placeQuestionQuery } from "@/lib/participant-query";
import { useParticipant } from "@/hooks/use-participant";
import { userMessage } from "@/lib/session";

/** После регистрации показывает точку на карте и спрашивает, если эту фамилию уже добавил другой человек. */
export function PlaceQuestion() {
  const { user } = useParticipant();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const qc = useQueryClient();
  const question = useQuery({ ...placeQuestionQuery(), enabled: Boolean(user) });
  const claim = useServerFn(claimMark);
  const decline = useServerFn(declinePlace);
  const ask = question.data?.ask === true;

  useEffect(() => {
    if (!ask || pathname === "/") return;
    void navigate({ to: "/", search: { q: "", mode: "families" } });
  }, [ask, pathname, navigate]);

  const done = async (message: string) => {
    await qc.invalidateQueries({ queryKey: ["place-question"] });
    await qc.invalidateQueries({ queryKey: ["participant"] });
    void qc.invalidateQueries({ predicate: (query) => query.queryKey[0] === "catalog" });
    toast.success(message);
  };

  const yes = useMutation({
    mutationFn: () => claim({ data: { familyName: question.data!.familyName, country: question.data!.country, city: question.data!.city } }),
    onSuccess: () => done("Отметка сохранена за вами"),
  });
  const no = useMutation({
    mutationFn: () => decline(),
    onSuccess: () => done("Ваша точка создана и появилась на карте"),
  });

  if (!ask || !question.data) return null;
  const place = [question.data.city, question.data.country].filter(Boolean).join(", ");
  return (
    <div className="fixed inset-x-0 bottom-20 z-50 mx-auto w-[min(32rem,calc(100%-1.5rem))] rounded-lg border border-border bg-background p-4 shadow-lg" role="dialog" aria-labelledby="place-question-title">
      <p id="place-question-title" className="font-medium">
        На карте уже есть {question.data.familyName}
        {place ? ` · ${place}` : ""}.
      </p>
      <p className="mt-2">
        Возможно, вас добавил друг, брат или другой человек. Или вы писали в личные сообщения либо в комментарии. Это вы?
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        <Button variant="terra" disabled={yes.isPending || no.isPending} onClick={() => yes.mutate()}>
          Да
        </Button>
        <Button variant="outline" disabled={yes.isPending || no.isPending} onClick={() => no.mutate()}>
          Нет
        </Button>
      </div>
      {(yes.error || no.error) && (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {userMessage(yes.error ?? no.error)}
        </p>
      )}
    </div>
  );
}
