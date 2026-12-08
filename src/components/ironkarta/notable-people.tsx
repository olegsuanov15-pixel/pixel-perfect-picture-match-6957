import { useState } from "react";
import { ChevronDown, UserRound } from "lucide-react";
import type { NotableRow } from "@/lib/notable";

const SHOWN = 5;

/**
 * «Известные представители»: исторические и публичные лица по книгам (Челехсаты, Гутнов), только то,
 * за что человек известен. Пустой блок не показывается: на странице без людей ничего не добавляется.
 */
export function NotablePeople({ rows }: { rows: NotableRow[] }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <section className="surname-section notable-people" aria-labelledby="notable-title">
      <h2 className="section-title" id="notable-title">
        Известные представители
      </h2>
      <ul className="notable-list">
        {shown.map((row) => (
          <li key={row.key} className="notable-row">
            <UserRound aria-hidden="true" />
            <div className="notable-copy">
              <strong>
                {row.person}
                {row.years && <span className="notable-years"> · {row.years}</span>}
              </strong>
              <span className="notable-about">{row.about}</span>
              <small className="notable-source">По книге: {row.sources.join("; ")}</small>
            </div>
          </li>
        ))}
      </ul>
      {rows.length > SHOWN && (
        <button type="button" className="notable-more" aria-expanded={all} onClick={() => setAll((value) => !value)}>
          {all ? "Свернуть" : `Показать всех (${rows.length})`}
          <ChevronDown aria-hidden="true" className={all ? "notable-more-open" : undefined} />
        </button>
      )}
      <p className="notable-note">Только то, за что человек известен, по книге.</p>
    </section>
  );
}
