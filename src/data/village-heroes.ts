import tliWide from "@/assets/villages/tli-1920.webp";
import tliNarrow from "@/assets/villages/tli-780.webp";
import type { HeroImage } from "@/components/ironkarta/landscape-hero";
import { placeKey } from "@/lib/villages";

/**
 * Свои шапки сёл (решение владельца 9.12.2026): акварель 1920x640, обрезка 780x520 для телефона, webp.
 * Подпись только с подтверждением владельца, чьё фото: у Тли пока без подписи.
 * Клиат («по фото Олега Суанова») ждёт файл 1920x640, см. docs/voprosy-olegu.md.
 */
const HEROES: Record<string, HeroImage> = {
  тли: { wide: tliWide, narrow: tliNarrow, alt: "Тли, развалины селения на склоне, акварель" },
};

export function villageHero(name: string): HeroImage | null {
  return HEROES[placeKey(name)] ?? null;
}
