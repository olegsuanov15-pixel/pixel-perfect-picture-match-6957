import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { surnameSuggestions, type FamilyRecord } from "@/lib/catalog-rules";
import { typoMatches } from "@/lib/fuzzy-search";

/**
 * Search box with surname suggestions from the catalogue. Typing still filters the map (`onChange`);
 * Enter or a tap on a suggestion opens the surname page, and Enter without a match opens the search page.
 */
export function SurnameSuggest({
  value,
  onChange,
  families,
  label,
  children,
  trailing,
  onPick,
  pickHint = "страница фамилии",
  places = [],
  onPlace,
}: {
  value: string;
  onChange: (value: string) => void;
  families: FamilyRecord[];
  label: string;
  children?: ReactNode;
  /** Buttons after the input, such as the map filters. */
  trailing?: ReactNode;
  /** Вместо перехода на страницу фамилии (на главной — путь фамилии на карте). */
  onPick?: (family: FamilyRecord) => void;
  /** Подпись справа у подсказки. */
  pickHint?: string;
  /** Селения для подсказок (на главной): найденные по названию, идут перед фамилиями. */
  places?: { id: string; name: string; hint: string }[];
  onPlace?: (id: string) => void;
}) {
  const navigate = useNavigate();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  type Item = { kind: "place"; id: string; name: string; hint: string } | { kind: "family"; id: string; name: string; hint: string; family: FamilyRecord };
  const query = value.trim().toLocaleLowerCase("ru");
  const placeItems: Item[] = query && onPlace ? places.filter((place) => place.name.toLocaleLowerCase("ru").includes(query)).slice(0, 5).map((place) => ({ kind: "place", ...place })) : [];
  const exact: Item[] = [...placeItems, ...surnameSuggestions(families, value).map((family): Item => ({ kind: "family", id: family.id, name: family.name, hint: pickHint, family }))];
  // Точного совпадения нет: похожие по написанию («Суаноы» → Суановы). Только подсказка, фамилии не склеиваются.
  const typos: Item[] =
    exact.length || !query
      ? []
      : [
          ...(onPlace ? typoMatches(query, places, (place) => [place.name], 3).map((place): Item => ({ kind: "place", ...place })) : []),
          ...typoMatches(query, families, (family) => [family.name, ...(family.aliases ?? [])], 5).map(
            (family): Item => ({ kind: "family", id: family.id, name: family.name, hint: pickHint, family }),
          ),
        ];
  const items: Item[] = exact.length ? exact : typos;
  const shown = open && items.length > 0;

  const go = (item: Item) => {
    setOpen(false);
    if (item.kind === "place") return onPlace?.(item.id);
    const family = item.family;
    if (onPick) return onPick(family);
    void navigate({ to: "/surname/$slug", params: { slug: family.name.toLocaleLowerCase("ru") } });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && items.length) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index + 1) % items.length);
    } else if (event.key === "ArrowUp" && items.length) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index <= 0 ? items.length - 1 : index - 1));
    } else if (event.key === "Escape") {
      setOpen(false);
      setActive(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const chosen = items[active] ?? items[0];
      if (chosen) go(chosen);
      else if (value.trim()) void navigate({ to: "/search", search: { q: value.trim().slice(0, 150) } });
    }
  };

  return (
    <div className="surname-suggest">
      <div className="app-search">
        {children}
        <input
          role="combobox"
          aria-label={label}
          placeholder={label}
          aria-autocomplete="list"
          aria-expanded={shown}
          aria-controls={listId}
          aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
          enterKeyHint="search"
          autoComplete="off"
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        {trailing}
      </div>
      {shown && (
        <ul className="surname-suggest-list" id={listId} role="listbox" aria-label={typos.length ? "Возможно, вы искали" : placeItems.length ? "Селения и фамилии" : "Фамилии из каталога"}>
          {typos.length > 0 && (
            <li role="presentation" className="surname-suggest-note">
              Точно так не нашлось. Возможно, вы искали:
            </li>
          )}
          {items.map((item, index) => (
            <li
              key={`${item.kind}:${item.id}`}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              // mousedown keeps focus in the input, so the list is still there when the tap lands.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => go(item)}
            >
              <span>{item.name}</span>
              <small>{item.hint}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
