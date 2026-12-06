import type { PersonalLine } from "./rodoslovnaya";

/**
 * Тестовые данные для карточек «Моя линия» и «Возможное родство» (тексты из макета
 * docs/design/rodoslovnaya-vkladka-maket.html). Таблиц для них нет; показываются только локально
 * и в превью-сборке Vercel, в рабочей сборке выключены (VITE_LINEAGE_DEMO пустой).
 */
export const LINEAGE_DEMO = import.meta.env.VITE_LINEAGE_DEMO === "1";

export type DemoLine = PersonalLine & {
  place: string;
  kinship: { family: string; city: string };
  /** Сколько линий этой фамилии записано на сайте (состояние 3 карточки «Возможное родство»). */
  linesCount: number;
};

/** В рабочей сборке null: объект с тестовыми данными туда не попадает. */
export const demoLine: DemoLine | null = !LINEAGE_DEMO
  ? null
  : {
      anchor: "Суан",
      unknownGenerations: null,
      people: [
        { name: "Давид", short: "Давид" },
        {
          name: "Харитон",
          short: "Харитон Давидович",
          note: "87-й гв. отдельный авиаполк, 36 боевых вылетов",
          archive: true,
        },
        { name: "Валерий", short: "Валерий Харитонович" },
        { name: "Олег", short: "Олег Валерьевич" },
      ],
      place: "Барселона",
      kinship: { family: "Дзагоев", city: "[город]" },
      linesCount: 1,
    };
