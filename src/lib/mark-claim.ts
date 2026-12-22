export const CLAIM_KEY = "ironkarta-claim";

export type PendingClaim = { familyName: string; country: string; city: string };

import placeAliases from "@/data/place-aliases.json";

const ALIASES = placeAliases as Record<string, string>;

function placeToken(value: string | null | undefined) {
  const folded = (value ?? "")
    .trim()
    .toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/[æӕ]/g, "а")
    .replace(/ъ/g, "")
    .replace(/\s+/g, " ");
  return ALIASES[folded] ?? folded;
}

/** Одно место: регистр, ё и другое написание той же деревни не мешают сравнению. */
export function samePlace(left: string | null | undefined, right: string | null | undefined) {
  return placeToken(left) === placeToken(right);
}

/** Ручная отметка одна — сохранить сразу. Чужая или несколько одинаковых — сначала спросить. */
export function placeDecision(matches: readonly { submittedBy: string | null }[]) {
  if (matches.some((match) => match.submittedBy) || matches.length > 1) return "ask" as const;
  if (matches.length === 1) return "bind" as const;
  return "create" as const;
}

export function readPendingClaim(raw: string | null): PendingClaim | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PendingClaim>;
    if (!value.familyName?.trim() || !value.country?.trim()) return null;
    return { familyName: value.familyName.trim(), country: value.country.trim(), city: (value.city ?? "").trim() };
  } catch {
    return null;
  }
}
