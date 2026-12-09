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
import type { HeroImage } from "@/components/ironkarta/landscape-hero";

/**
 * Свои шапки сёл (решение владельца 9.12.2026, docs/zadaniya/shapki/README.md): акварель 1920x640 для 1440,
 * обрезка 780x520 по главному месту картинки для 390, webp. Подписи про фото нет ни у одного села.
 * Ключ — адрес страницы села, а не название, чтобы тёзки не получили чужую шапку. Дагом: страница
 * «Дагом (Алагирское общество)», единственная тёзка с обществом в скобках (решение владельца 9.12, вечер).
 * Клиат и Андиатикау пропущены (нет страниц).
 */
const HEROES: Record<string, HeroImage> = {
  архон: { wide: arkhonWide, narrow: arkhonNarrow, alt: "Архон, башни и дома на склоне, акварель" },
  "дагом-алагирское-общество": { wide: dagomWide, narrow: dagomNarrow, alt: "Дагом, акварель" },
  "цагат-ламардон": { wide: tsagatWide, narrow: tsagatNarrow, alt: "Цагат Ламардон, акварель" },
  галиат: { wide: galiatWide, narrow: galiatNarrow, alt: "Галиат, башня и развалины на склоне, акварель" },
  джими: { wide: dzhimiWide, narrow: dzhimiNarrow, alt: "Джими, башня у дороги в долине, акварель" },
  калак: { wide: kalakWide, narrow: kalakNarrow, alt: "Калак в Мамисонском ущелье, развалины у ручья, акварель" },
  тли: { wide: tliWide, narrow: tliNarrow, alt: "Тли, развалины селения на склоне, акварель" },
  урсдон: { wide: ursdonWide, narrow: ursdonNarrow, alt: "Урсдон, развалины на склоне, акварель" },
};

export function villageHero(slug: string): HeroImage | null {
  return HEROES[slug] ?? null;
}
