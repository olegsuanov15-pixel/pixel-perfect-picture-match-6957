/**
 * Картинка превью ссылки (og:image) 1200x630 для WhatsApp, Telegram и Instagram (проверка перед анонсом 28.12.2026).
 * Основа: общая панорама или своя заставка села (src/assets/og, scripts/og/osnovy.py), слева затемнение,
 * поверх белым: «Иронкарта», название страницы, одна строка о ней и адрес сайта. Шрифт Manrope (OFL).
 * Текст берётся только из базы по адресу страницы, не из адреса картинки: чужую надпись не нарисовать.
 */
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import jpeg from "jpeg-js";
import wasmData from "@/assets/og/resvg.wasm?base64";
import fontBold from "@/assets/og/manrope-800.ttf?inline";
import fontSemi from "@/assets/og/manrope-600.ttf?inline";
import obshchaya from "@/assets/og/obshchaya.jpg?inline";
import andiatikau from "@/assets/og/andiatikau.jpg?inline";
import arkhon from "@/assets/og/arkhon.jpg?inline";
import dagom from "@/assets/og/dagom.jpg?inline";
import dzhimi from "@/assets/og/dzhimi.jpg?inline";
import galiat from "@/assets/og/galiat.jpg?inline";
import kalakMamison from "@/assets/og/kalak-mamison.jpg?inline";
import tli from "@/assets/og/tli.jpg?inline";
import tsagatLamardon from "@/assets/og/tsagat-lamardon.jpg?inline";
import ursdon from "@/assets/og/ursdon.jpg?inline";
import { ogLayout, type OgCard } from "./og-text";

/** Основа картинки по имени файла заставки села (как в src/assets/villages). */
const BACKGROUNDS: Record<string, string> = {
  obshchaya,
  andiatikau,
  arkhon,
  dagom,
  dzhimi,
  galiat,
  "kalak-mamison": kalakMamison,
  tli,
  "tsagat-lamardon": tsagatLamardon,
  ursdon,
};

function bytes(dataUrl: string) {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

let ready: Promise<{ fonts: Uint8Array[] }> | null = null;
function prepare() {
  ready ??= initWasm(bytes(wasmData)).then(() => ({ fonts: [bytes(fontBold), bytes(fontSemi)] }));
  return ready;
}

const escape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** SVG картинки: отдельно, чтобы проверять разметку без отрисовки. */
export function ogSvg(card: OgCard) {
  const background = BACKGROUNDS[card.background ?? "obshchaya"] ?? BACKGROUNDS["obshchaya"]!;
  const layout = ogLayout(card);
  const title = layout.titleLines
    .map((line, i) => `<text x="72" y="${layout.titleY + i * layout.titleLineHeight}" font-size="${layout.titleSize}" font-weight="800">${escape(line)}</text>`)
    .join("");
  const subtitle = layout.subtitleLines
    .map((line, i) => `<text x="72" y="${layout.subtitleY + i * 42}" font-size="32" font-weight="600" fill-opacity="0.92">${escape(line)}</text>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" viewBox="0 0 1200 630">
<image href="${background}" x="0" y="0" width="1200" height="630" preserveAspectRatio="xMidYMid slice"/>
<g font-family="Manrope" fill="#ffffff">
<text x="72" y="104" font-size="34" font-weight="800" letter-spacing="0.5">Иронкарта</text>
<rect x="72" y="124" width="64" height="5" rx="2.5" fill="#B9766F"/>
${title}${subtitle}
<text x="72" y="566" font-size="28" font-weight="600" fill-opacity="0.85">ossetia.live</text>
</g></svg>`;
}

/** JPEG, не PNG: акварель в PNG весит около мегабайта, а WhatsApp берёт картинки до 300 КБ. */
export async function renderOgJpeg(card: OgCard): Promise<Uint8Array> {
  const { fonts } = await prepare();
  const resvg = new Resvg(ogSvg(card), {
    fitTo: { mode: "width", value: 1200 },
    font: { fontBuffers: fonts, defaultFontFamily: "Manrope", loadSystemFonts: false },
  });
  const image = resvg.render();
  const encoded = (jpeg as { encode: (img: { data: Uint8Array; width: number; height: number }, quality: number) => { data: Uint8Array } }).encode(
    { data: image.pixels, width: image.width, height: image.height },
    84,
  );
  image.free();
  resvg.free();
  return encoded.data;
}
