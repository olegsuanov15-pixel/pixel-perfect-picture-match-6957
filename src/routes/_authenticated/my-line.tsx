import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Plus, Trash2, Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useParticipant } from "@/hooks/use-participant";
import { participantQuery } from "@/lib/participant-query";
import { pageHead } from "@/data/demo";
import { LandscapeHero } from "@/components/ironkarta/landscape-hero";
import {
  defaultLiving,
  generationLabel,
  lineError,
  LINE_SAVED_KEY,
  MAX_GENERATION,
  myLineQuery,
  SAVED_WITHOUT_FAMILY,
  type LineDraft,
} from "@/lib/my-line";
import { userMessage } from "@/lib/session";
import { withSession } from "@/lib/session";

export const Route = createFileRoute("/_authenticated/my-line")({
  head: () => pageHead("Моя линия", "Личная линия по отцу: от вас к предкам. Видите её только вы."),
  component: MyLinePage,
});

const blank = (generation: number): LineDraft => ({
  generation,
  given_name: "",
  patronymic: null,
  birth_year: null,
  death_year: null,
  is_living: defaultLiving(generation),
  place: null,
  note: null,
  evidence_kind: null,
  evidence_url: null,
});

const text = (value: string) => (value.trim() ? value.trim() : null);
const year = (value: string) => {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? number : null;
};

function MyLinePage() {
  const { user } = useParticipant();
  const qc = useQueryClient();
  const query = useQuery({ ...myLineQuery(user?.id ?? ""), enabled: Boolean(user) });
  const participant = useQuery({ ...participantQuery(), enabled: Boolean(user) });
  const [rows, setRows] = useState<LineDraft[] | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  const navigate = useNavigate();

  // Черновик формы заполняется один раз из сохранённой линии; без линии — вы, отец и дед.
  useEffect(() => {
    if (!query.data || rows) return;
    const saved = query.data.people.map(
      ({ owner_id: _owner, id: _id, created_at: _c, updated_at: _u, ...row }) => row,
    );
    setRows(saved.length ? saved : [blank(0), blank(1), blank(2)]);
  }, [query.data, rows]);

  const save = useMutation({
    mutationFn: async (draft: LineDraft[]) => {
      if (!user) throw new Error("Войдите повторно");
      if (participant.data?.banned) throw new Error("Аккаунт заблокирован. Напишите в поддержку, если хотите обжаловать.");
      const filled = draft.filter((row, index) => index === 0 || row.given_name.trim());
      // Пропуски не допускаются: колена идут подряд от вас вверх.
      const gap = filled.findIndex((row, index) => row.generation !== index);
      if (gap >= 0)
        throw new Error(`${generationLabel(gap)}: укажите имя или уберите тех, кто выше`);
      for (const row of filled) {
        const error = lineError(row);
        if (error) throw new Error(error);
      }
      const upsert = await withSession(() =>
        supabase.from("user_lineage_people").upsert(
          filled.map((row) => ({ ...row, given_name: row.given_name.trim(), owner_id: user.id })),
          { onConflict: "owner_id,generation" },
        ),
      );
      if (upsert.error) throw new Error("Не удалось сохранить линию");
      const removed = await withSession(() => supabase
        .from("user_lineage_people")
        .delete()
        .eq("owner_id", user.id)
        .gte("generation", filled.length));
      if (removed.error) throw new Error("Не удалось убрать удалённых предков");
      await qc.invalidateQueries({ queryKey: ["my-line", user.id] }, { throwOnError: true });
      return qc.getQueryData(myLineQuery(user.id).queryKey)?.familySlug ?? null;
    },
    onSuccess: (slug) => {
      setRows(null);
      if (!slug) {
        // Фамилии в профиле нет: остаёмся в редакторе и объясняем, где её указать.
        setSavedNote(true);
        toast.success(SAVED_WITHOUT_FAMILY);
        return;
      }
      toast.success("Линия сохранена");
      sessionStorage.setItem(LINE_SAVED_KEY, slug);
      void navigate({ to: "/surname/$slug", params: { slug }, search: { tab: "tree" } as never });
    },
  });

  const update = (index: number, patch: Partial<LineDraft>) =>
    setRows((current) =>
      current ? current.map((row, i) => (i === index ? { ...row, ...patch } : row)) : current,
    );
  const family = query.data?.familyName;
  const top = rows ? rows.length - 1 : 0;
  if (participant.data?.banned) {
    return (
      <main className="page-main app-content profile-page">
        <LandscapeHero title="Моя линия" />
        <section className="prose-page">
          <p>Аккаунт заблокирован. Линию смотреть и менять нельзя. Если хотите обжаловать, напишите в поддержку.</p>
          <Button asChild><Link to="/support">Написать в поддержку</Link></Button>
        </section>
      </main>
    );
  }

  return (
    <main className="page-main app-content profile-page">
      <LandscapeHero title="Моя линия" />
      <section className="prose-page">
        <p className="my-line-lede">
          Ваша линия по отцу: от вас к предкам. Начните с себя, отца и деда, потом добавляйте
          предков выше. <Lock className="inline size-4 align-[-2px]" /> Линию видите только вы.
        </p>
        <p className="my-line-family">
          {query.data?.familySlug ? (
            <>
              Линия появится во вкладке «Родословная» рода{" "}
              <Link
                to="/surname/$slug"
                params={{ slug: query.data.familySlug }}
                search={{ tab: "tree" } as never}
                className="underline"
              >
                {family}
              </Link>
              .
            </>
          ) : (
            <>
              Чтобы линия появилась на странице рода, укажите фамилию в{" "}
              <Link to="/profile" className="underline">
                профиле
              </Link>
              .
            </>
          )}
        </p>

        {query.isError && <p role="alert">Не удалось загрузить линию. Обновите страницу.</p>}
        {!rows && !query.isError && <p>Загружаем…</p>}
        {rows && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setSavedNote(false);
              save.mutate(rows);
            }}
          >
            <fieldset disabled={save.isPending} className="my-line-list">
              {rows.map((row) => {
                const index = row.generation;
                const label = generationLabel(index);
                const id = `gen-${index}`;
                return (
                  <article key={index} className="my-line-person" aria-labelledby={`${id}-title`}>
                    <header>
                      <h2 id={`${id}-title`}>{label}</h2>
                      {index === top && index > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setRows(rows.slice(0, -1))}
                        >
                          <Trash2 className="size-4" />
                          Убрать
                        </Button>
                      )}
                    </header>
                    <div className="my-line-grid">
                      <label className="field">
                        <span>Имя{index > 0 ? "" : " *"}</span>
                        <input
                          value={row.given_name}
                          maxLength={60}
                          required={index === 0}
                          onChange={(event) => update(index, { given_name: event.target.value })}
                        />
                      </label>
                      <label className="field">
                        <span>Отчество</span>
                        <input
                          value={row.patronymic ?? ""}
                          maxLength={60}
                          onChange={(event) =>
                            update(index, { patronymic: text(event.target.value) })
                          }
                        />
                      </label>
                    </div>
                    <div className="my-line-grid is-pair">
                      <label className="field">
                        <span>Год рождения</span>
                        <input
                          inputMode="numeric"
                          value={row.birth_year ?? ""}
                          maxLength={4}
                          onChange={(event) =>
                            update(index, { birth_year: year(event.target.value) })
                          }
                        />
                      </label>
                      <label className="field">
                        <span>Год смерти</span>
                        <input
                          inputMode="numeric"
                          value={row.death_year ?? ""}
                          maxLength={4}
                          disabled={row.is_living}
                          onChange={(event) =>
                            update(index, { death_year: year(event.target.value) })
                          }
                        />
                      </label>
                    </div>
                    <label className="my-line-living">
                      <Switch
                        checked={row.is_living}
                        onCheckedChange={(checked) =>
                          update(index, {
                            is_living: checked,
                            death_year: checked ? null : row.death_year,
                          })
                        }
                        aria-label={`${label}: жив`}
                      />
                      <span>Жив</span>
                    </label>
                    <label className="field">
                      <span>Город или село</span>
                      <input
                        value={row.place ?? ""}
                        maxLength={120}
                        placeholder="Без адреса"
                        onChange={(event) => update(index, { place: text(event.target.value) })}
                      />
                    </label>
                    <label className="field">
                      <span>Заметка · до 300 символов</span>
                      <textarea
                        value={row.note ?? ""}
                        maxLength={300}
                        rows={2}
                        className="w-full rounded-md border border-input bg-background p-3"
                        onChange={(event) => update(index, { note: text(event.target.value) })}
                      />
                    </label>
                    <div className="my-line-grid">
                      <label className="field">
                        <span>Откуда известно</span>
                        <select
                          value={row.evidence_kind ?? ""}
                          onChange={(event) =>
                            update(index, {
                              evidence_kind: (event.target.value ||
                                null) as LineDraft["evidence_kind"],
                            })
                          }
                        >
                          <option value="">Не указано</option>
                          <option value="family_memory">Семейная память</option>
                          <option value="document">Документ</option>
                          <option value="archive">Архивная запись</option>
                        </select>
                      </label>
                      <label className="field">
                        <span>Ссылка на архив</span>
                        <input
                          type="url"
                          value={row.evidence_url ?? ""}
                          maxLength={500}
                          placeholder="https://"
                          onChange={(event) =>
                            update(index, { evidence_url: text(event.target.value) })
                          }
                        />
                      </label>
                    </div>
                  </article>
                );
              })}
            </fieldset>
            <div className="my-line-actions">
              {rows.length <= MAX_GENERATION && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={save.isPending}
                  onClick={() => setRows([...rows, blank(rows.length)])}
                >
                  <Plus className="size-4" />
                  Добавить предка
                </Button>
              )}
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? "Сохраняем…" : "Сохранить линию"}
              </Button>
            </div>
            {savedNote && (
              <p role="status" className="my-line-saved">
                Линия сохранена. Укажите фамилию в{" "}
                <Link to="/profile" className="underline">
                  профиле
                </Link>
                , чтобы увидеть её в роду.
              </p>
            )}
            {save.error && (
              <p role="alert" className="mt-3 text-destructive">
                {userMessage(save.error)}
              </p>
            )}
          </form>
        )}
        <p className="my-line-foot">
          Удалить линию целиком можно в{" "}
          <Link to="/profile" className="underline">
            профиле
          </Link>
          , в разделе «Опасная зона».
        </p>
      </section>
    </main>
  );
}
