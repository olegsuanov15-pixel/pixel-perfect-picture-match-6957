import type { ImgHTMLAttributes } from "react";
import wide from "@/assets/obshchaya-panorama-1920.webp";
import narrow from "@/assets/obshchaya-panorama-780.webp";

/**
 * Общая панорама Иронкарты (акварель: горы, река, башня справа; решение владельца 28.12.2026).
 * Исходник: docs/zadaniya/shapki/obshchaya/ossetia-panorama.png. Нарезка как у заставок сёл:
 * 1920x640 для компьютера, 780x520 для телефона, обрезка прижата вправо, чтобы башня была в кадре.
 * Один файл для всех мест с общей панорамой; свои заставки сёл (src/data/village-heroes.ts) отдельно.
 * Подписи «по фото …» нет.
 */
export const OBSHCHAYA_PANORAMA = { wide, narrow, alt: "Горы, река и осетинская башня, акварель" };

/** <picture> с display: contents: классы и селекторы ложатся на <img>, как раньше. */
export function Panorama({ alt = "", ...img }: ImgHTMLAttributes<HTMLImageElement>) {
  return (
    <picture className="panorama-picture">
      <source media="(max-width: 600px)" srcSet={narrow} />
      <img src={wide} alt={alt} data-panorama="obshchaya" {...img} />
    </picture>
  );
}
