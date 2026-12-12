import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { GitBranch, Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useParticipant } from "@/hooks/use-participant";
import { myLineQuery } from "@/lib/my-line";
import { userMessage } from "@/lib/session";
import { withSession } from "@/lib/session";

/** Строка в профиле: сколько поколений записано и ссылка на редактор «Моя линия». */
export function MyLineSummary() {
  const { user } = useParticipant();
  const query = useQuery({ ...myLineQuery(user?.id ?? ""), enabled: Boolean(user) });
  const count = query.data?.people.length ?? 0;
  return (
    <section
      aria-label="Моя линия"
      className="mt-8 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <h2 className="!mt-0">Моя линия</h2>
        <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
          <Lock className="size-3.5 shrink-0" />
          {count
            ? `Записано поколений: ${count}. Видите только вы.`
            : "Линия по отцу. Видите только вы."}
        </p>
      </div>
      <Button asChild variant="outline">
        <Link to="/my-line">
          <GitBranch className="size-4" />
          {count ? "Открыть линию" : "Записать линию"}
        </Link>
      </Button>
    </section>
  );
}

/** «Удалить мою линию» в настройках профиля: все записанные поколения, с подтверждением. */
export function DeleteMyLine() {
  const { user } = useParticipant();
  const qc = useQueryClient();
  const query = useQuery({ ...myLineQuery(user?.id ?? ""), enabled: Boolean(user) });
  const [confirm, setConfirm] = useState(false);
  const deletion = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Войдите повторно");
      const { error } = await withSession(() => supabase.from("user_lineage_people").delete().eq("owner_id", user.id));
      if (error) throw new Error("Не удалось удалить линию");
      await qc.invalidateQueries({ queryKey: ["my-line", user.id] });
    },
    onSuccess: () => {
      setConfirm(false);
      toast.success("Линия удалена");
    },
  });
  if (!query.data?.people.length) return null;
  return (
    <div className="mb-8">
      <p className="mb-4 mt-2">
        Удаление линии сотрёт всех записанных предков ({query.data.people.length}). Аккаунт и точки
        останутся.
      </p>
      {confirm ? (
        <div>
          <p className="mb-4">Удалить линию без возможности восстановления?</p>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="destructive"
              disabled={deletion.isPending}
              onClick={() => deletion.mutate()}
            >
              Да, удалить линию
            </Button>
            <Button
              variant="outline"
              disabled={deletion.isPending}
              onClick={() => setConfirm(false)}
            >
              Отмена
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="destructive" onClick={() => setConfirm(true)}>
          Удалить мою линию
        </Button>
      )}
      {deletion.error && (
        <p role="alert" className="mt-3 text-destructive">
          {userMessage(deletion.error)}
        </p>
      )}
    </div>
  );
}
