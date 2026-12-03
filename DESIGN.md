---
name: Иронкарта
description: Цифровая карта Осетии — фамилии, родовые корни и свои по всему миру.
colors:
  vishnyovaya-vyshivka: "oklch(0.405 0.139 25)"
  on-vishnya: "oklch(0.99 0.004 80)"
  hearth-paper: "oklch(0.957 0.014 76)"
  album-leaf: "oklch(0.98 0.011 76)"
  linen: "oklch(0.916 0.025 73)"
  rose-linen: "oklch(0.932 0.025 35)"
  muted-paper: "oklch(0.945 0.015 85)"
  stitch-line: "oklch(0.875 0.025 73)"
  field-edge: "oklch(0.83 0.02 85)"
  pine-ink: "oklch(0.27 0.024 150)"
  lichen-grey: "oklch(0.55 0.02 135)"
  gorge-shadow: "oklch(0.21 0.02 102)"
  snowline: "oklch(0.99 0.007 80)"
  map-land: "oklch(0.74 0.045 105)"
  map-land-deep: "oklch(0.43 0.055 119)"
  map-water: "oklch(0.81 0.019 220)"
  source-tradition: "oklch(0.947 0.027 130)"
  source-alternative: "oklch(0.954 0.024 48)"
  source-document: "oklch(0.962 0.012 85)"
  destructive: "oklch(0.577 0.245 27.325)"
typography:
  display:
    fontFamily: "Manrope, sans-serif"
    fontSize: "44px"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "0"
  headline:
    fontFamily: "Manrope, sans-serif"
    fontSize: "38px"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "0"
  title:
    fontFamily: "Manrope, sans-serif"
    fontSize: "23px"
    fontWeight: 800
    lineHeight: 1.3
    letterSpacing: "0"
  title-sm:
    fontFamily: "Manrope, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "0"
  body:
    fontFamily: "Manrope, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.8
    letterSpacing: "0"
  body-sm:
    fontFamily: "Manrope, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.7
    letterSpacing: "0"
  label:
    fontFamily: "Manrope, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.6
    letterSpacing: "0"
  eyebrow:
    fontFamily: "Manrope, sans-serif"
    fontSize: "10px"
    fontWeight: 800
    lineHeight: 1.4
    letterSpacing: "2px"
rounded:
  xs: "4px"
  sm: "12px"
  md: "14px"
  lg: "16px"
  card: "18px"
  cover: "20px"
  sheet: "22px"
  pill: "24px"
  full: "9999px"
spacing:
  xs: "5px"
  sm: "8px"
  md: "10px"
  lg: "14px"
  xl: "20px"
  2xl: "24px"
  page-mobile: "20px"
  page-desktop: "32px"
components:
  button-primary:
    backgroundColor: "{colors.vishnyovaya-vyshivka}"
    textColor: "{colors.on-vishnya}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "36px"
  button-primary-large:
    backgroundColor: "{colors.vishnyovaya-vyshivka}"
    textColor: "{colors.on-vishnya}"
    rounded: "{rounded.md}"
    height: "44px"
  button-outline:
    backgroundColor: "{colors.hearth-paper}"
    textColor: "{colors.pine-ink}"
    rounded: "{rounded.md}"
    height: "36px"
  button-link:
    textColor: "{colors.vishnyovaya-vyshivka}"
  pill-tab:
    backgroundColor: "{colors.album-leaf}"
    textColor: "{colors.pine-ink}"
    rounded: "{rounded.pill}"
    padding: "5px 14px"
    height: "32px"
  pill-tab-selected:
    backgroundColor: "{colors.vishnyovaya-vyshivka}"
    textColor: "{colors.on-vishnya}"
    rounded: "{rounded.pill}"
  search-field:
    backgroundColor: "{colors.album-leaf}"
    textColor: "{colors.pine-ink}"
    rounded: "{rounded.pill}"
    height: "46px"
    padding: "5px 12px"
  list-row:
    backgroundColor: "{colors.album-leaf}"
    textColor: "{colors.pine-ink}"
    rounded: "{rounded.card}"
    padding: "18px"
  list-emblem:
    backgroundColor: "{colors.linen}"
    textColor: "{colors.vishnyovaya-vyshivka}"
    rounded: "{rounded.md}"
    size: "48px"
  story-cover:
    backgroundColor: "{colors.album-leaf}"
    rounded: "{rounded.cover}"
  bottom-sheet:
    backgroundColor: "{colors.album-leaf}"
    rounded: "{rounded.sheet}"
    padding: "0 20px 20px"
  landscape-hero:
    backgroundColor: "{colors.gorge-shadow}"
    textColor: "{colors.snowline}"
  bottom-navigation:
    backgroundColor: "{colors.album-leaf}"
    textColor: "{colors.lichen-grey}"
    height: "72px"
---

# Design System: Иронкарта

## Overview

**Creative North Star: "Альбом рода у очага"**

Иронкарта feels like a family album taken down from the shelf by the hearth. The ground is warm paper, never clinical white. The cover of every section is the same watercolour panorama of the Caucasus with a watch tower, sunk into a dark gorge-green shade. There is one thread of colour, a cherry-embroidery burgundy, and it stitches through every action: the active tab, the main button, the pin on the map. Everything else stays in quiet linens, lichen greys and pine ink, so that surnames, villages and places carry the page.

The system is mobile-first and dense in the way a well-kept album is dense. Rows are compact and soft-cornered. The map fills the home screen edge to edge, with controls floating above it. A bottom sheet rises from below, like a page turned up from the album. On desktop the same pieces sit in a 1200px column with the navigation moved up into the dark header. Expression lives in a few precise details: the four-diamond ornament mark, the darkened mountain header, the burgundy thread. It does not live in decoration.

There is a dark theme block in the stylesheet (deep pine background, lighter burgundy `oklch(0.62 0.16 25)`), but nothing applies the `.dark` class today. Treat the light paper world as the shipped system.

**Key Characteristics:**
- Warm paper grounds (`hearth-paper`, `album-leaf`); no pure white or pure black surfaces.
- One accent, the cherry-embroidery burgundy, reserved for action, selection and location.
- Dark mountain headers: the panorama photograph under a gorge-green gradient, with snowline-white type.
- Soft, finger-sized forms: 14px buttons, 18–22px cards and sheets, 24px pills.
- A MapLibre world map on free OpenFreeMap tiles, with city-level pins only.
- One typeface, Manrope, carrying hierarchy through weight (800 for names, 400 for prose).

## Colors

A warm album palette: paper and linen neutrals, gorge-green ink and shade, and a single cherry-burgundy thread.

### Primary
- **Вишнёвая вышивка / Cherry Embroidery** (`vishnyovaya-vyshivka`): the only accent. Used for the primary and large action buttons («Добавить свою точку», «Поделиться историей»), selected pill tabs and surname tabs, map pins, the active bottom-navigation item, list-row icons and participant counts, the eyebrow rule and the focus ring. Text on it is `on-vishnya`.

### Neutral
- **Hearth Paper** (`hearth-paper`): the page background behind everything.
- **Album Leaf** (`album-leaf`): raised surfaces such as cards, list rows, the search field, the bottom sheet, unselected pills and the bottom navigation. It is a touch lighter than Hearth Paper, so surfaces read as leaves laid on the page.
- **Linen** (`linen`): the secondary fill. Used for emblem tiles behind the ornament, count badges, family-tree branches and own chat bubbles.
- **Rose Linen** (`rose-linen`): hover and accent wash on ghost and outline buttons.
- **Muted Paper** (`muted-paper`): other people's chat bubbles and quiet fills.
- **Stitch Line** (`stitch-line`): borders and dividers on cards, rows, sheets and tabs.
- **Field Edge** (`field-edge`): input borders, the sheet handle and family-tree connector lines.
- **Pine Ink** (`pine-ink`): all body text and headings on paper. It is a dark green-grey, not black.
- **Lichen Grey** (`lichen-grey`): secondary text such as village lists, captions, empty states and inactive navigation.
- **Gorge Shadow** (`gorge-shadow`): the dark base of headers and landscape heroes, the story-cover badge and pin tooltips.
- **Snowline** (`snowline`): text and icons placed on Gorge Shadow, the photograph or the map (headers, hero titles, pin centres, country strokes on the home map).

### Map
- **Map Land** (`map-land`) and **Map Water** (`map-water`): the full-screen home map, in pale olive land on misty blue-grey water. Country borders are drawn in Snowline.
- **Map Land Deep** (`map-land-deep`): the smaller embedded map on surname pages, where darker olive land holds up inside a card.

### Source tints
Surname source cards are tinted by kind, so a reader can tell evidence from legend at a glance:
- **Tradition** (`source-tradition`): a pale moss tint, for legends and oral tradition.
- **Alternative** (`source-alternative`): a pale apricot tint, for competing versions.
- **Document** (`source-document`): a pale parchment tint, for archival and documentary sources.

### Named Rules
**The One Thread Rule.** Cherry Embroidery is the only saturated colour in the interface. It marks something you can do, something selected, or a place on the map. Never use it for decoration, large fills or body text. Never add a second accent hue.

**The Warm Paper Rule.** Surfaces are Hearth Paper or Album Leaf, and text is Pine Ink. Pure `#fff` and `#000` appear only in the third-party Google sign-in button, which follows Google's own colours.

## Typography

**Display Font:** Manrope (with sans-serif), loaded from Google Fonts at weights 400–800.
**Body Font:** Manrope.

**Character:** A single humanist-geometric sans that is warm at weight 800 for surnames and headings, and calm and open at 400 for long reading. Hierarchy comes from weight and size, never from a second family. Letter-spacing is reset to 0 everywhere except the eyebrow.

### Hierarchy
- **Display** (800, 44px → 34px on mobile, 1.25): the surname on its own page.
- **Headline** (800, 38px → 31px on mobile; page h1 40px): landscape-hero titles such as «История фамилий» and «Каталог фамилий».
- **Title** (800, 22–23px): bottom-sheet headings, story-cover surnames, section headings like «О фамилии». Source-card titles use 18px at 800.
- **Title-sm** (700, 15px, 1.4): list-row names (surnames in the catalogue, link rows).
- **Body** (400, 14px, 1.8): surname summaries and overview prose. Source-card text uses 13px at 1.9. Keep prose columns at or under about 70ch.
- **Body-sm** (400–600, 12–13px): navigation links (13px, 600), search input text, sheet metadata.
- **Label** (500, 11px, 1.6): village lists, participant counts, citations, captions. The bottom-navigation labels are 10px.
- **Eyebrow** (800, 10px, uppercase, 2px tracking, Cherry Embroidery, preceded by a 24px rule): small kicker lines such as «Из Осетии. С любовью.».

### Named Rules
**The Weight Carries It Rule.** Names of families, places and pages are set in 800. Everything someone reads at length is set in 400. Don't fill the space between them with a ladder of 500/600 headings.

## Layout

- **Mobile first (390×844).** Page gutters are 20px. A fixed bottom navigation (72px plus the safe area) holds Карта · Каталог · История · Профиль. The header is 86px, dark, with the brand on the left and the bell/account on the right.
- **Desktop.** Content sits in a 1200px column with 32px gutters. Header content aligns to an inner width of 1136px. The four navigation links move into the header, and the bottom navigation is hidden.
- **Breakpoints:** 700px (the main mobile/desktop switch), plus legacy steps at 760px, 1100px and 1500px.
- **Map home.** The map is full-bleed and full-height (`100dvh`, minus the bottom navigation on mobile). The header turns into a transparent 205–210px overlay that fades the panorama into the map. The search field and filter pills float over the map at the top left (380px wide on desktop, full width minus 14px gutters on mobile). The bottom sheet sits at the bottom left on desktop and full-width at the bottom on mobile, up to 65% of the height.
- **Landscape hero.** Content pages open with a 260px hero (220px on mobile). It bleeds past the gutters, with the title bottom-left and round glass controls top-left and top-right.
- **Rhythm.** Lists use 10px gaps between rows. Sections are separated by 26–38px. Rows have 14–18px inner padding, and cards 20–24px.

## Elevation & Depth

The system is mostly tonal. Album Leaf surfaces sit on Hearth Paper, separated by a 1px Stitch Line border. Two very soft, warm shadows add a sense of lift where things are meant to feel picked up.

### Shadow Vocabulary
- **Soft** (`box-shadow: 0 3px 14px oklch(0.25 0.03 70 / 6%)`): list rows, the search field, story covers, source cards, grouped link panels, the profile card and the round map-reset button.
- **Sheet** (`box-shadow: 0 -8px 30px oklch(0.25 0.035 40 / 12%)`): upward-facing surfaces, namely the map bottom sheet and the fixed bottom navigation.

Depth on headers comes from the photograph and its gradient, not from shadow: the panorama sits under `linear-gradient(to bottom, gorge-shadow / 32%, oklch(0.18 0.026 105 / 88%))`.

### Named Rules
**The Warm Haze Rule.** Shadows are warm (hue 40–70), low-opacity (6–12%) and wide. No crisp grey drop shadows, and no stacked elevations. A surface either rests on the page or is lifted once.

## Shapes

Soft, pebble-like corners, sized to be easy under a thumb.
- 12px (`sm`): inputs, selects, the country filter, small floating tools.
- 14px (`md`): buttons, emblem tiles, sheet list-action rows.
- 16px (`lg`): the map-controls cluster.
- 18px (`card`): list rows, source cards, grouped link panels, the messaging panel.
- 20px (`cover`): story covers and dialogs.
- 22px (`sheet`): the bottom sheet (top corners only on mobile).
- 24px (`pill`): tabs, the search field, chips, the family-tree root.
- Full circles: avatars, glass hero controls, the map-reset button, unread badges.
- 4px (`xs`): only small source-type tags.

The brand mark is a four-diamond ornament with crossed chevrons, drawn in `currentColor`. It appears in the header, in list emblems, and faintly (14% opacity) as a vertical motif on heroes.

## Components

### Buttons
Soft and dependable, sized for a thumb.
- **Shape:** 14px corners (`rounded.md`). Default height is 36px. Large actions in sheets and on surname pages run full width at 44px.
- **Primary:** Cherry Embroidery fill, Snowline text, weight 500–600. Hover darkens to 90%.
- **Outline:** Hearth Paper with a Field Edge border. Hover fills Rose Linen.
- **Ghost / Link:** ghost buttons get a Rose Linen wash on hover. Text links are Cherry Embroidery, underlined on hover («Дополнить или уточнить историю»).
- **Focus:** a 1px ring in Cherry Embroidery (`focus-visible:ring-1 ring-ring`).
- **Glass hero control:** a 36px circle with a translucent Snowline fill (23%) and border (32%) and Snowline icons. Used for back, share and more over photographs. The bookmark sits as an opaque Album Leaf tile at the bottom right of the hero.

### Pill tabs / filters
- **Style:** 24px pills, 30–32px tall, 12px text, with a 14px icon before the label. Unselected: Album Leaf with a Stitch Line border and Pine Ink text.
- **Selected:** Cherry Embroidery fill and border, with Snowline text.
- **Behaviour:** they scroll horizontally without a scrollbar. Used for map modes (Фамилии · Участники · История) and surname sections (Обзор · Родословная · Селения · Источники).

### List rows (signature)
- **Style:** an Album Leaf card with 18px corners, a Stitch Line border and a Soft shadow, at least 74px tall (70px on mobile). Three columns: a 48px Linen emblem tile holding the burgundy ornament, then the copy, then a chevron.
- **Copy:** the surname in Title-sm, villages joined with « · » in Label/Lichen Grey, and the participant count in Label/Cherry Embroidery.
- **Grouped variant:** link panels on surname pages merge rows into one bordered card with dividers. Their trailing count is a Linen badge.

### Cards / Containers
- **Story cover:** a 20px card with a 180px panorama on top, a Gorge Shadow badge («История фамилии»), and a 23px surname title with a chevron.
- **Source card:** 18px corners, tinted by source kind (see Colors), with a bordered 4px type tag, an 18px/800 title, 13px/1.9 text, and a citation pinned to the bottom.

### Inputs / Fields
- **Search:** a 46px pill (44px on the map) in Album Leaf, with a Stitch Line border, a Soft shadow, a Lichen Grey leading icon and 12–14px text.
- **Form fields:** 12px corners, Field Edge border and a Hearth Paper fill. Labels sit above the field.
- **Consent line:** the checkbox aligns with the first line of 12px/1.6 text. Consent is always explicit and never pre-ticked.

### Navigation
- **Header:** dark (Gorge Shadow under the panorama at 35% opacity and the gradient). Brand: the ornament plus «Иронкарта» in 800 (24px desktop, 20–21px mobile) with a «Цифровая карта Осетии» subline. On desktop, the nav links are 13px/600 Snowline pills, and the active one is Cherry Embroidery.
- **Bottom navigation (mobile):** an Album Leaf bar with a top border and the Sheet shadow. Four icon-over-label items. The active item is Cherry Embroidery at weight 800; inactive items are Lichen Grey.
- **Notification bell:** the unread count sits in a 16px Cherry Embroidery badge.

### Map and bottom sheet (signature)
- **Map:** Natural Earth countries in Map Land, Snowline borders at 0.45 stroke, Map Water behind, and faint Snowline country labels. The base map is MapLibre with OpenFreeMap tiles (no keys), and its attribution stays visible.
- **Pin:** a 25×31px Cherry Embroidery teardrop with a Snowline outline and centre dot. Its tooltip is a 6px-cornered Gorge Shadow label.
- **Bottom sheet:** an Album Leaf panel with 22px corners and the Sheet shadow. A 35×4px Field Edge handle sits at the top, then a centred statistics line (icon + count · …) in 11–12px Lichen Grey with burgundy icons, then the full-width 44px primary action.

### Family tree
A Cherry Embroidery pill for the founder, with Linen 12px tiles for branches joined by 1px Field Edge connectors. A 10px Lichen Grey disclaimer marks the tree as simplified.

## Do's and Don'ts

### Do:
- **Do** keep every surface on warm paper (`hearth-paper`, `album-leaf`) and set text in Pine Ink.
- **Do** reserve Cherry Embroidery for actions, selected states, map pins and counts (The One Thread Rule).
- **Do** open content pages with the dark landscape hero and the shared panorama, under the Gorge Shadow gradient.
- **Do** use the four-diamond ornament as the family emblem in list tiles and the header.
- **Do** tint source cards by kind, so legend, alternative version and document are visibly different.
- **Do** design at 390×844 first, then check 1280. Keep touch targets at 44px or more for primary actions.
- **Do** show honest empty states in Lichen Grey 13px («Пока нет данных — дополните историю»).

### Don't:
- **Don't** introduce a second accent colour or saturated fills. Green, blue and olive belong to the map and the photograph only.
- **Don't** use pure white or black surfaces, or cold grey shadows.
- **Don't** add a second typeface or tracking to headings. Hierarchy comes from Manrope's weight.
- **Don't** add new photographs or generated imagery as if they were family material. The Caucasus panorama is the only image asset.
- **Don't** add satellite imagery, keyed map providers or anything that places a mark more precisely than a city centre. The map shows city-level pins only.
- **Don't** use sharp corners (under 12px) on interactive surfaces. The 4px corner is for small source tags only.
