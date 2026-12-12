import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { PersonalLine } from "./rodoslovnaya";
import { withSession } from "@/lib/session";

/** Строка личной линии: 0 — сам пользователь, 1 — отец, 2 — дед, … Видит только владелец (RLS). */
export type LinePerson = Omit<
  Database["public"]["Tables"]["user_lineage_people"]["Row"],
  "lineage_person_is_living"
>;
export type LineDraft = Pick<
  LinePerson,
  | "generation"
  | "given_name"
  | "patronymic"
  | "birth_year"
  | "death_year"
  | "is_living"
  | "place"
  | "note"
  | "evidence_kind"
  | "evidence_url"
>;

export const MAX_GENERATION = 40;

/** После «Сохранить линию»: slug рода, на вкладке которого линию нужно ненадолго подсветить. */
export const LINE_SAVED_KEY = "ironkarta-line-saved";
/** Текст, если в профиле нет фамилии: линию сохранили, но показать её в роду негде. */
export const SAVED_WITHOUT_FAMILY = "Линия сохранена. Укажите фамилию в профиле, чтобы увидеть её в роду";

/** Кем человек приходится пользователю: «Вы», «Отец», «Дед», «Прадед», «Прапрадед», дальше по номеру колена. */
export function generationLabel(generation: number) {
  if (generation === 0) return "Вы";
  if (generation === 1) return "Отец";
  if (generation === 2) return "Дед";
  if (generation === 3) return "Прадед";
  if (generation === 4) return "Прапрадед";
  return `Предок, ${generation}-е колено`;
}

/** В форме «Жив» по умолчанию включено у самого пользователя, отца и деда (решение владельца). */
export const defaultLiving = (generation: number) => generation <= 2;

/**
 * Правило «жив» (pravila-ironkarta.md, п. 4): отмечено «жив» ИЛИ нет года смерти и (нет года рождения
 * или человеку меньше 100 лет). То же правило в базе: public.lineage_person_is_living.
 */
export function isLiving(
  person: Pick<LinePerson, "is_living" | "birth_year" | "death_year">,
  year = new Date().getFullYear(),
) {
  return (
    person.is_living ||
    (person.death_year == null && (person.birth_year == null || year - person.birth_year < 100))
  );
}

/** Годы жизни для подписи: «1921–1985», «р. 1950», «ум. 1943»; без годов пусто. */
export function lifeYears(person: Pick<LinePerson, "birth_year" | "death_year">) {
  const { birth_year: born, death_year: died } = person;
  if (born && died) return `${born}–${died}`;
  if (born) return `р. ${born}`;
  if (died) return `ум. ${died}`;
  return "";
}

/** Проверка строки перед записью (те же ограничения, что в базе), текст ошибки для человека. */
export function lineError(row: LineDraft, year = new Date().getFullYear()): string | null {
  const who = generationLabel(row.generation);
  if (!row.given_name.trim()) return `${who}: укажите имя`;
  if (row.given_name.trim().length > 60) return `${who}: имя длиннее 60 букв`;
  if ((row.patronymic ?? "").length > 60) return `${who}: отчество длиннее 60 букв`;
  for (const value of [row.birth_year, row.death_year])
    if (value != null && (value < 1500 || value > year)) return `${who}: год от 1500 до ${year}`;
  if (row.birth_year && row.death_year && row.death_year < row.birth_year)
    return `${who}: год смерти раньше года рождения`;
  if (row.is_living && row.death_year) return `${who}: у живого не бывает года смерти`;
  if ((row.place ?? "").length > 120) return `${who}: место длиннее 120 букв`;
  if ((row.note ?? "").length > 300) return `${who}: заметка длиннее 300 букв`;
  if (row.evidence_url && !/^https:\/\/\S+$/.test(row.evidence_url))
    return `${who}: ссылка должна начинаться с https://`;
  return null;
}

/** Линия для схемы и карточки: от самого раннего предка к пользователю. */
export function personalLine(rows: LinePerson[], anchor: string): PersonalLine & { place: string } {
  const sorted = [...rows].sort((a, b) => b.generation - a.generation);
  return {
    anchor,
    unknownGenerations: null,
    people: sorted.map((row) => {
      const note = [lifeYears(row), row.note].filter(Boolean).join(" · ");
      return {
        name: row.given_name,
        short: [row.given_name, row.patronymic].filter(Boolean).join(" "),
        ...(note ? { note } : {}),
        archive: row.evidence_kind === "archive",
        ...(row.evidence_kind === "archive" && row.evidence_url
          ? { archiveUrl: row.evidence_url }
          : {}),
      };
    }),
    place: sorted.find((row) => row.generation === 0)?.place ?? "",
  };
}

/** Своя линия и фамилия из профиля; запрос только в браузере вошедшего пользователя. */
export const myLineQuery = (userId: string) =>
  queryOptions({
    queryKey: ["my-line", userId],
    queryFn: async () => {
      const [people, profile] = await Promise.all([
        withSession(() => supabase.from("user_lineage_people").select("*").eq("owner_id", userId).order("generation")),
        withSession(() =>
          supabase
            .from("profiles")
            .select("family_id, family_name, families(slug, name)")
            .eq("id", userId)
            .maybeSingle(),
        ),
      ]);
      if (people.error) throw new Error("Не удалось загрузить линию");
      return {
        people: people.data,
        familyId: profile.data?.family_id ?? null,
        familyName: profile.data?.families?.name ?? profile.data?.family_name ?? "",
        familySlug: profile.data?.families?.slug ?? null,
      };
    },
  });
