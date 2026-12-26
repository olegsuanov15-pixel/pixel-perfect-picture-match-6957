import { useEffect, useId, useState } from "react";

type Suggest = {
  suggestCountries: (query: string, limit?: number) => string[];
  suggestCities: (country: string, query: string, limit?: number) => string[];
  canonicalCountry: (value: string) => string;
  canonicalCity: (country: string, city: string) => string;
};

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
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(false);
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  useEffect(() => {
    void import("@/lib/place-suggest").then(setSuggest);
  }, []);
  const hits =
    !suggest || !open
      ? []
      : kind === "country"
        ? suggest.suggestCountries(value)
        : country.trim()
          ? suggest.suggestCities(country, value)
          : [];
  const choose = (next: string) => {
    setValue(next);
    onValue?.(next);
    setOpen(false);
  };
  return (
    <div className="place-field">
      <label className="field">
        <span>{label}</span>
        <input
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
            onValue?.(event.target.value);
            setOpen(true);
          }}
          onBlur={() => {
            window.setTimeout(() => setOpen(false), 120);
            if (!suggest) return;
            const next = kind === "country" ? suggest.canonicalCountry(value) : suggest.canonicalCity(country, value);
            if (next && next !== value) choose(next);
          }}
        />
      </label>
      {hits.length > 0 && (
        <ul id={listId} className="place-suggest" role="listbox">
          {hits.map((hit) => (
            <li key={hit}>
              <button type="button" role="option" onMouseDown={(event) => event.preventDefault()} onClick={() => choose(hit)}>
                {hit}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
