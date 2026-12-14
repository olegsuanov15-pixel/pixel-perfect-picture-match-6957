import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SPELLING_LABEL, type SpellingGroup } from "@/lib/spellings";

/** Написания фамилии: у каждой группы форм свой источник со страницей. */
export function FamilySpellings({ groups }: { groups: SpellingGroup[] }) {
  if (!groups.length) return null;
  return (
    <section className="surname-section family-spellings">
      <h2 className="section-title">Написания</h2>
      <ul className="spelling-list">
        {groups.map((group) => (
          <li key={`${group.kind}|${group.source}`}>
            <span className="spelling-kind">{SPELLING_LABEL[group.kind]}:</span> <strong>{group.forms.join(", ")}</strong>
            <small className="spelling-source">{group.source}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Mentions = { m: string[]; census_only: boolean };

/** Где упоминается фамилия (public/data/upominaniya, scripts/familii/upominaniya.py): книга и страница, без имён. */
export function FamilyMentions({ familyId, described }: { familyId: string; described: boolean }) {
  const [all, setAll] = useState(false);
  const { data } = useQuery({
    queryKey: ["upominaniya", familyId[0]],
    queryFn: async () => (await (await fetch(`/data/upominaniya/${familyId[0]}.json`)).json()) as Record<string, Mentions>,
    staleTime: Infinity,
  });
  const entry = data?.[familyId];
  if (!entry?.m.length) return null;
  const shown = all ? entry.m : entry.m.slice(0, 8);
  return (
    <section className="surname-section family-mentions">
      <h2 className="section-title">Где упоминается фамилия</h2>
      {entry.census_only && !described && (
        <p className="surname-note">В изданных книгах эта фамилия пока не описана. Она встречается в переписях 1863 и 1886 годов; имён людей из переписей на сайте нет.</p>
      )}
      <ul className="mention-list">
        {shown.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {entry.m.length > shown.length && (
        <button type="button" className="overview-sources-link" onClick={() => setAll(true)}>
          Показать все ({entry.m.length})
        </button>
      )}
    </section>
  );
}
