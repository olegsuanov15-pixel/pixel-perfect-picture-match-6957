import dagomWide from "@/assets/villages/dagom-1920.webp";
import dagomNarrow from "@/assets/villages/dagom-780.webp";
import tsagatWide from "@/assets/villages/tsagat-lamardon-1920.webp";
import tsagatNarrow from "@/assets/villages/tsagat-lamardon-780.webp";
import arkhonWide from "@/assets/villages/arkhon-1920.webp";
import arkhonNarrow from "@/assets/villages/arkhon-780.webp";
import dzhimiWide from "@/assets/villages/dzhimi-1920.webp";
import dzhimiNarrow from "@/assets/villages/dzhimi-780.webp";
import galiatWide from "@/assets/villages/galiat-1920.webp";
import galiatNarrow from "@/assets/villages/galiat-780.webp";
import kalakWide from "@/assets/villages/kalak-mamison-1920.webp";
import kalakNarrow from "@/assets/villages/kalak-mamison-780.webp";
import tliWide from "@/assets/villages/tli-1920.webp";
import tliNarrow from "@/assets/villages/tli-780.webp";
import ursdonWide from "@/assets/villages/ursdon-1920.webp";
import ursdonNarrow from "@/assets/villages/ursdon-780.webp";
import andiatikauWide from "@/assets/villages/andiatikau-1920.webp";
import andiatikauNarrow from "@/assets/villages/andiatikau-780.webp";
import SHAPKI from "@/data/sela-shapki.json";
import type { HeroImage } from "@/components/ironkarta/landscape-hero";
import { villageCenter } from "@/data/village-places";
import { distanceKm, SAME_VILLAGE_KM } from "@/lib/map-villages";
import { placeKey, type VillageRecord } from "@/lib/villages";

/**
 * Свои заставки сёл (решение владельца 9.12.2026, docs/zadaniya/shapki/README.md): акварель 1920x640 для 1440,
 * обрезка 780x520 по главному месту картинки для 390, webp. Подписи про фото нет ни у одного села.
 *
 * Ключ: id села в таблице villages (решение владельца 16.12.2026), не название и не адрес страницы: адрес
 * собирается из названия и меняется, когда появляется тёзка или сёла склеивают. Названия, написания из
 * village_aliases и координаты этих id лежат в src/data/sela-shapki.json (scripts/sela/shapki.py).
 * Клиат (в villages «Кулиат») пропущен: нет страницы и нет акварели.
 */
const HEROES: Record<string, HeroImage> = {
  "36ae618e-1208-41e9-9abe-30f6d9c31a4e": { wide: arkhonWide, narrow: arkhonNarrow, alt: "Архон, башни и дома на склоне, акварель" },
  "9e76e118-9ef9-4796-b00e-54f0f39dfdbd": { wide: dagomWide, narrow: dagomNarrow, alt: "Дагом, акварель" },
  "24caf058-8499-4132-ac80-eafd43158592": { wide: tsagatWide, narrow: tsagatNarrow, alt: "Цагат Ламардон, акварель" },
  "b6356778-1533-4da0-a11c-cc52ee24f976": { wide: galiatWide, narrow: galiatNarrow, alt: "Галиат, башня и развалины на склоне, акварель" },
  "f7668952-5c87-4af8-9ac6-fbd1691ac9b0": { wide: dzhimiWide, narrow: dzhimiNarrow, alt: "Джими, башня у дороги в долине, акварель" },
  "2ac8c2d5-ebe2-4af4-b747-f3557fda03e2": { wide: kalakWide, narrow: kalakNarrow, alt: "Калак в Мамисонском ущелье, развалины у ручья, акварель" },
  "ce955db4-7293-4c01-95ec-166aa2c819bc": { wide: tliWide, narrow: tliNarrow, alt: "Тли, развалины селения на склоне, акварель" },
  "915c5954-8605-4c20-be65-d56d64d07db2": { wide: ursdonWide, narrow: ursdonNarrow, alt: "Урсдон, развалины на склоне, акварель" },
  "445a4d6a-3b30-4bb9-867f-c304bccb82d0": { wide: andiatikauWide, narrow: andiatikauNarrow, alt: "Андиатыкау, башня и каменные стены на лугу, акварель" },
};

type HeroVillage = { name: string; qualifier: string | null; names: string[]; lat: number | null; lon: number | null };
const VILLAGES = (SHAPKI as unknown as { villages: Record<string, HeroVillage> }).villages;

/** Название без пояснений: «Дагом (Алагирское общество)» → «дагом». */
const nameKey = (value: string) => placeKey(value.replace(/\([^)]*\)/g, " ").split(/\s[—–→-]\s|→/)[0]!).replace(/\s+/g, " ").trim();

/**
 * id села из villages, которому принадлежит страница. Совпадение по названию или любому написанию из
 * village_aliases, а у тёзок (несколько страниц с одним названием) ещё и по точке: не дальше 1 км (п. 6 правил).
 * Не ясно, какое село: null, чужую заставку не ставим.
 */
export function heroVillageId(page: VillageRecord, pages: readonly VillageRecord[] = [page]): string | null {
  const key = nameKey(page.name);
  const twins = pages.filter((other) => nameKey(other.name) === key).length > 1;
  const center = villageCenter(page.name, page.region);
  const found = Object.entries(VILLAGES).filter(([, village]) => {
    if (!village.names.some((name) => nameKey(name) === key)) return false;
    if (center && village.lat != null && village.lon != null)
      return distanceKm(center, { latitude: village.lat, longitude: village.lon }) <= SAME_VILLAGE_KM;
    return !twins;
  });
  return found.length === 1 ? found[0]![0] : null;
}

export function villageHero(page: VillageRecord, pages?: readonly VillageRecord[]): HeroImage | null {
  const id = heroVillageId(page, pages);
  return id ? (HEROES[id] ?? null) : null;
}

/** Все id с заставкой (для проверки п. 7: у каждого такого села заставка видна на живой странице). */
export const HERO_VILLAGE_IDS = Object.keys(HEROES);

/** Имя файла заставки по id села: основа картинки превью ссылки (src/assets/og, scripts/og/osnovy.py). */
export const HERO_FILES: Record<string, string> = {
  "36ae618e-1208-41e9-9abe-30f6d9c31a4e": "arkhon",
  "9e76e118-9ef9-4796-b00e-54f0f39dfdbd": "dagom",
  "24caf058-8499-4132-ac80-eafd43158592": "tsagat-lamardon",
  "b6356778-1533-4da0-a11c-cc52ee24f976": "galiat",
  "f7668952-5c87-4af8-9ac6-fbd1691ac9b0": "dzhimi",
  "2ac8c2d5-ebe2-4af4-b747-f3557fda03e2": "kalak-mamison",
  "ce955db4-7293-4c01-95ec-166aa2c819bc": "tli",
  "915c5954-8605-4c20-be65-d56d64d07db2": "ursdon",
  "445a4d6a-3b30-4bb9-867f-c304bccb82d0": "andiatikau",
};
