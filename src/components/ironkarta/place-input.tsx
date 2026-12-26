import { useEffect, useId, useRef, useState } from "react";

type Suggest = typeof import("@/lib/place-suggest");
type Match = typeof import("@/lib/place-match");

/**
 * Поле страны или города с подсказками из справочника (place-catalog.json: страны, города мира GeoNames,
 * места Осетии). Страна выбирается только из списка: опечатку с одним уверенным вариантом поле исправляет само,
 * иначе просит выбрать. Что участник напечатал сам, уходит отдельным полем «<name>_typed»: исходный текст не теряется.
 */
export function PlaceInput({
  name,
  label,
  kind,
  country = "",
  initial = "",
  placeholder,
  required = false,
  maxLength,
  onValue,
}: {
  name: string;
  label: string;
  kind: "country" | "city";
  country?: string;
  initial?: string;
  placeholder?: string;
  required?: boolean;
  maxLength: number;
  onValue?: (value: string) => void;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initial);
  const [typed, setTyped] = useState(initial);
  const [open, setOpen] = useState(false);
  const [lib, setLib] = useState<{ suggest: Suggest; match: Match } | null>(null);
  useEffect(() => {
    void Promise.all([import("@/lib/place-suggest"), import("@/lib/place-match")]).then(
      ([suggest, match]) => setLib({ suggest, match }),
    );
  }, []);

  // Страна не из списка: форма не отправится, пока не выбрана страна из подсказок.
  useEffect(() => {
    if (kind !== "country" || !lib || !input.current) return;
    const match = value.trim() ? lib.match.matchCountry(value) : null;
    const listed = !match || match.kind === "exact" || match.kind === "confident";
    input.current.setCustomValidity(listed ? "" : "Выберите страну из списка");
  }, [kind, lib, value]);

  let hits: string[] = [];
  let fuzzy = false;
  if (lib && open) {
    hits =
      kind === "country"
        ? lib.suggest.suggestCountries(value)
        : country.trim()
          ? lib.suggest.suggestCities(country, value)
          : [];
    if (hits.length === 0 && value.trim().length >= 4) {
      fuzzy = true;
      if (kind === "country") {
        const match = lib.match.matchCountry(value);
        hits =
          match.kind === "confident"
            ? [match.name]
            : match.kind === "unsure"
              ? match.candidates
              : [];
      } else if (country.trim()) {
        const fix = lib.match.suggestCityFix(country, value);
        hits = fix && !fix.country ? [fix.city] : [];
      }
    }
  }

  // Выбор из подсказок: это и есть ответ участника. Автоисправление при уходе из поля: исходный текст остаётся.
  const choose = (next: string, picked = false) => {
    setValue(next);
    if (picked) setTyped(next);
    onValue?.(next);
    setOpen(false);
  };
  return (
    <>
      <div className="place-field">
        <label className="field">
          <span>{label}</span>
          <input
            ref={input}
            name={name}
            value={value}
            placeholder={placeholder}
            required={required}
            maxLength={maxLength}
            autoComplete="off"
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              setValue(event.target.value);
              setTyped(event.target.value);
              onValue?.(event.target.value);
              setOpen(true);
            }}
            onBlur={() => {
              window.setTimeout(() => setOpen(false), 120);
              if (!lib) return;
              if (kind === "country") {
                const match = lib.match.matchCountry(value);
                if ((match.kind === "exact" || match.kind === "confident") && match.name !== value)
                  choose(match.name);
                return;
              }
              const next = lib.suggest.canonicalCity(country, value);
              if (next && next !== value) choose(next);
            }}
          />
        </label>
        <input type="hidden" name={`${name}_typed`} value={typed} />
        {hits.length > 0 && (
          <ul
            id={listId}
            className="place-suggest"
            role="listbox"
            aria-label={fuzzy ? "Возможно, вы имели в виду" : undefined}
          >
            {fuzzy && <li className="place-suggest-note">Возможно, вы имели в виду</li>}
            {hits.map((hit) => (
              <li key={hit}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(hit, true)}
                >
                  {hit}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {kind === "city" && (
        <p className="place-credit">Подсказки мест: OpenStreetMap (ODbL), GeoNames (CC BY 4.0)</p>
      )}
    </>
  );
}
