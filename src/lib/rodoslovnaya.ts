import { plural } from "./family-normalization";
import { fromFamily, type Evidence, type LineageNode } from "./lineage";
import { placeFromEvidence } from "./lineage-place";

/*
 * Вкладка «Родословная» по макету docs/design/rodoslovnaya-vkladka-maket.html.
 * Схема строится только из дерева одобренных связей (buildLineage) и полей family_details; координаты
 * считаются здесь: кольцо = поколение, углы ветвей по числу потомков, подписи по лучу без наложений.
 */

/** Роль узла задаёт цвет и размер, как в макете. */
export type RodoRole = "main" | "branch" | "brother" | "stub" | "unknown" | "person" | "you";

export type RodoNode = {
  key: string;
  role: RodoRole;
  name: string;
  sub?: string | undefined;
  /** Откуда взято место в подписи (подсказка при наведении). */
  hint?: string | undefined;
  /** Место ветви в именительном падеже — для карточек «Фамилии одного корня». */
  place?: string | undefined;
  slug?: string | undefined;
  current?: boolean | undefined;
  /** Узел на главной линии фамилии страницы (от корня к ней): тёмный, как главная ветвь. */
  onLine?: boolean | undefined;
  /** Фамилия узла, если он подписан именем предка («Суан» — Суановы). */
  family?: string | undefined;
  /** Хвост главной линии: неизвестные поколения до последнего кольца. */
  tail?: boolean | undefined;
  /** «ушёл в Тли» у фамилии главной ветви — для подписи личной линии. */
  moved?: string | undefined;
  children: RodoNode[];
};

/** Личная линия пользователя (пока только тестовые данные в превью: таблиц для неё нет). */
export type PersonalLine = {
  /** Имя предка-родоначальника в дереве, к которому привязан самый ранний известный предок. */
  anchor: string;
  /** Сколько поколений между ними неизвестно; null — неизвестно сколько («поколения неизвестны»). */
  unknownGenerations: number | null;
  /** От самого раннего к пользователю; последний — сам пользователь. */
  people: {
    name: string;
    short: string;
    note?: string;
    archive?: boolean;
    /** Ссылка на архивную запись (Память народа и т. п.); без неё — «по архиву». */
    archiveUrl?: string;
  }[];
};

export type RodoTree = {
  center: string;
  root: RodoNode[];
  /** Фамилия главной ветви (той, где эта фамилия) и её предок, для легенды и карточек. */
  mainFamily: string | null;
  mainAncestor: string | null;
  /** Кольцо 1 — братья-предки (есть общий корень-село) или фамилии от общей фамилии. */
  ringOneAncestors: boolean;
  /** Предок-отец братьев в центре («Сахаг»), если источник его называет. */
  father: string | null;
  /** Село корня: у братьев общее село, у отца его село («Сахагката»); иначе пусто. */
  place: string;
  rootFamily: string | null;
  /** Предки от центра к основателю фамилии страницы (Газай, Дзау, Сата, Хай), если поколений больше двух. */
  chain: string[];
  evidence: Evidence[];
};

/** «поколения неизвестны» или «3 поколения неизвестны». Заглушек вида «[N]» людям не показываем. */
export function unknownGenerations(count: number | null) {
  if (count === null || count < 1) return "поколения неизвестны";
  const last = count % 10;
  const teen = count % 100 >= 11 && count % 100 <= 14;
  const word =
    !teen && last === 1
      ? "поколение неизвестно"
      : !teen && last >= 2 && last <= 4
        ? "поколения неизвестны"
        : "поколений неизвестно";
  return `${numberWord(count, "n")} ${word}`;
}

export type FamilyPlace = { home_villages?: string[] | null; region?: string | null };

/** «Тли (Мамисонское ущелье) — где жили Суановы» → «Тли»; «Дагом, Камунта» → «Дагом». */
export function shortPlace(details: FamilyPlace | undefined): string {
  const clean = (value: string) =>
    value
      .replace(/\([^)]*\)/g, " ")
      .split(/\s+[—–-]\s+|[,;·]/)[0]!
      .replace(/\s+/g, " ")
      .trim();
  const village = (details?.home_villages ?? []).map(clean).find(Boolean);
  return village || clean(details?.region ?? "");
}

/** Родительный падеж имени предка: Суан → Суана, Мисик → Мисика. */
export function personGenitive(name: string) {
  if (/[бвгджзклмнпрстфхцчшщ]$/i.test(name)) return `${name}а`;
  if (/й$/i.test(name)) return `${name.slice(0, -1)}я`;
  return name;
}

/** «от Суановых» → «Суановых». */
export const familyGenitive = (name: string) => fromFamily(name).replace(/^от (фамилии )?/, "");

function contains(node: LineageNode, test: (node: LineageNode) => boolean): boolean {
  return test(node) || node.children.some((child) => contains(child, test));
}

/**
 * Дерево схемы: центр — общий корень (село братьев, предок или старшая фамилия), кольцо 1 — братья
 * или ветви. Предок с одной фамилией показывается одним узлом (Даур + Дауровы → «Дауровы»).
 */
export function rodoTree(
  root: LineageNode,
  places: Map<string, FamilyPlace>,
  line: PersonalLine | null,
  known: Set<string> = new Set(),
): RodoTree {
  /**
   * Место ветви: из самой связи (цитаты), если оно там названо; иначе родовое село из family_details.
   * `phrase` — как в источнике («в Даргавском ущелье»), для подписи «ушёл в …».
   */
  const placeOf = (node: LineageNode): { text: string; phrase: string; hint?: string } => {
    const fromClaim = placeFromEvidence(node.name, node.evidence, known);
    if (fromClaim) {
      const { card, quote, page } = fromClaim.evidence;
      const pageText =
        page && !(card.source_title ?? "").includes(`с. ${page}`) ? `, с. ${page}` : "";
      return {
        text: fromClaim.name!,
        phrase: fromClaim.phrase,
        hint: `Место из источника связи: «${quote}», ${card.source_title || "источник"}${pageText}`,
      };
    }
    const home = node.slug ? shortPlace(places.get(node.slug)) : "";
    return home
      ? {
          text: home,
          phrase: `в ${home}`,
          hint: "Место взято из родового села в карточке фамилии: в источнике связи оно не названо",
        }
      : { text: "", phrase: "" };
  };
  const evidence: Evidence[] = [];
  const collect = (node: LineageNode) => {
    evidence.push(...node.evidence);
    node.children.forEach(collect);
  };
  collect(root);

  const ringOne = root.children;
  const center =
    root.kind === "group" && root.father
      ? root.name
      : root.kind === "group"
      ? (() => {
          const villages = new Set(root.children.map((child) => child.village ?? ""));
          return villages.size === 1 && [...villages][0] ? ([...villages][0] as string) : root.name;
        })()
      : root.name;
  const rootPlace =
    root.kind === "group" && root.father
      ? (root.village ?? "")
      : root.kind === "group" && center !== root.name
        ? center
        : "";
  const byCurrent = ringOne.findIndex((node) => contains(node, (item) => Boolean(item.current)));
  const mainIndex =
    byCurrent >= 0 || !line
      ? byCurrent
      : ringOne.findIndex((node) => node.kind === "ancestor" && node.name === line.anchor);

  /*
   * Место на схеме подписано только у первого узла цепочки, где оно появилось: если у Загоя
   * «Кемульта», то у Дзагоевых ниже ещё раз её не пишем. В карточках (`place`) место остаётся.
   */
  const familyNode = (node: LineageNode, role: RodoRole, above = ""): RodoNode => {
    const place = placeOf(node);
    return {
      key: node.key,
      role,
      name: node.name,
      sub: place.text && place.text !== above ? place.text : undefined,
      hint: place.hint,
      place: place.text || undefined,
      slug: node.slug,
      current: node.current,
      children: node.children
        .filter((child) => child.kind !== "group")
        .map((child) => familyNode(child, role === "main" ? "branch" : role, place.text || above)),
    };
  };

  let mainFamily: string | null = null;
  let mainAncestor: string | null = null;
  /*
   * Предок с сыновьями-предками (цепочка Газай → Дзау → Сата → Хай): каждое поколение на своём кольце.
   * Сын на пути к фамилии страницы — главная линия, остальные сыновья — братья.
   */
  const ancestorRodo = (node: LineageNode, role: RodoRole): RodoNode => {
    const sons = node.children.filter((child) => child.kind === "ancestor");
    const families = node.children.filter((child) => child.kind === "family");
    if (role === "main" && !sons.some((son) => contains(son, (item) => Boolean(item.current)))) {
      mainAncestor = node.name;
      // От предка несколько фамилий (Цахил → Кулаевы, Габуевы, …): главная — фамилия страницы.
      mainFamily = (families.find((family) => family.current) ?? (families.length === 1 ? families[0] : null))?.name ?? null;
    }
    return {
      key: node.key,
      role,
      name: node.name,
      sub: node.village && node.village !== (rootPlace || center) ? `с. ${node.village}` : undefined,
      children: [
        ...sons.map((son) =>
          ancestorRodo(
            son,
            role === "main" && contains(son, (item) => Boolean(item.current)) ? "main" : "brother",
          ),
        ),
        ...families.map((child) => {
          const family = familyNode(child, role, root.kind === "group" && root.father ? rootPlace : "");
          family.role = role;
          return family;
        }),
      ],
    };
  };
  const ringNodes = ringOne.map((node, index): RodoNode => {
    const role: RodoRole = mainIndex < 0 ? "branch" : index === mainIndex ? "main" : "brother";
    if (node.kind === "ancestor" && node.children.some((child) => child.kind === "ancestor"))
      return ancestorRodo(node, role);
    if (node.kind === "ancestor") {
      const families = node.children.filter((child) => child.kind === "family");
      const single = families.find((family) => family.current) ?? (families.length === 1 ? families[0]! : null);
      if (role === "main") {
        mainAncestor = node.name;
        mainFamily = single?.name ?? null;
      }
      /*
       * Если у фамилии есть одобренный предок-основатель, на схеме сначала предок, потом фамилия:
       * Ксурт → Суан → Суановы, Ксурт → Даур → Дауровы. Место (Тли, Даргавское ущелье) — у фамилии.
       */
      const children = families.map((child) => {
        // Село отца в центре (Сахагката) уже подписано: у фамилий сыновей его не повторяем.
        const family = familyNode(child, role, root.kind === "group" && root.father ? rootPlace : "");
        family.role = role;
        const place = placeOf(child);
        // «ушёл в Тли» — для подписи личной линии, только если название не склоняется.
        if (role === "main" && place.text && place.phrase === `в ${place.text}`)
          family.moved = `ушёл ${place.phrase}`;
        return family;
      });
      return {
        key: node.key,
        role,
        name: node.name,
        sub: node.village && node.village !== (rootPlace || center) ? `с. ${node.village}` : undefined,
        children,
      };
    }
    if (role === "main") mainFamily = node.name;
    return familyNode(node, role);
  });

  // Личная линия: от главного предка через неизвестные поколения к пользователю.
  if (line) {
    const anchor = ringNodes[mainIndex];
    // Линия идёт от фамилии главного предка (Суан → Суановы → …), иначе от самого предка.
    const main = anchor?.children.find((child) => child.role === "main" && child.slug) ?? anchor;
    if (anchor && main && anchor.name === line.anchor) {
      const people = [...line.people];
      let chain: RodoNode | null = null;
      for (let i = people.length - 1; i >= 0; i--) {
        const person = people[i]!;
        chain = {
          key: `person:${i}`,
          role: i === people.length - 1 ? "you" : "person",
          name: person.name,
          children: chain ? [chain] : [],
        };
      }
      const unknown: RodoNode = {
        key: "unknown",
        role: "unknown",
        name: unknownGenerations(line.unknownGenerations),
        children: chain ? [chain] : [],
      };
      main.children = [unknown, ...main.children];
    }
  }

  /*
   * Главная линия фамилии страницы идёт своим лучом наружу: от корня через предков к ней самой
   * (тёмная), дальше пунктир неизвестных поколений до последнего кольца. Потомки, основавшие другие
   * фамилии, — боковые ветви. Линия раскладывается первой (против часовой стрелки), ветви — в сторону.
   */
  const main = mainIndex >= 0 ? ringNodes[mainIndex] : undefined;
  const pathTo = (node: RodoNode): RodoNode[] | null => {
    if (node.current) return [node];
    for (const child of node.children) {
      const rest = pathTo(child);
      if (rest) return [node, ...rest];
    }
    return null;
  };
  const path = main ? pathTo(main) : null;
  if (path) {
    path.forEach((node, i) => {
      if (i > 0) node.onLine = true;
      const next = path[i + 1];
      if (next) node.children = [next, ...node.children.filter((child) => child !== next)];
    });
    const here = path[path.length - 1]!;
    const personal = here.children[0]?.role === "unknown";
    if (!personal)
      here.children = [
        {
          key: "tail",
          role: "unknown",
          name: `${here.family ?? here.name} · ${unknownGenerations(null)}`,
          tail: true,
          children: [],
        },
        ...here.children,
      ];
  }

  // Брат без известных потомков: пунктир к пустому кружку следующего кольца.
  for (const node of ringNodes)
    if (node.role !== "main" && !node.children.length && mainIndex >= 0)
      node.children = [{ key: `${node.key}:stub`, role: "stub", name: "", children: [] }];

  // Цепочка предков от центра к основателю фамилии страницы, если в ней больше одного поколения.
  const chainTo = (nodes: RodoNode[]): string[] => {
    for (const node of nodes)
      if (!node.slug && node.role === "main" && node.children.some((child) => child.role === "main"))
        return [node.name, ...chainTo(node.children)];
      else if (!node.slug && node.role === "main") return [node.name];
    return [];
  };
  const chain = root.kind === "group" && root.father ? chainTo(ringNodes) : [];

  return {
    center,
    chain: chain.length > 1 ? [center, ...chain] : [],
    root: ringNodes,
    mainFamily,
    mainAncestor,
    ringOneAncestors: root.kind === "group",
    father: root.kind === "group" && root.father ? root.name : null,
    place: rootPlace,
    rootFamily: root.kind === "family" ? root.name : null,
    evidence,
  };
}

/** «Дауровых, Мисиковых и Цаллаговых». */
const listRu = (items: string[]) =>
  items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} и ${items[items.length - 1]}`;

const UNITS_M = ["", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];
const UNITS_F = ["", "одна", "две", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];
const TEENS = [
  "десять",
  "одиннадцать",
  "двенадцать",
  "тринадцать",
  "четырнадцать",
  "пятнадцать",
  "шестнадцать",
  "семнадцать",
  "восемнадцать",
  "девятнадцать",
];
const TENS = [
  "",
  "",
  "двадцать",
  "тридцать",
  "сорок",
  "пятьдесят",
  "шестьдесят",
  "семьдесят",
  "восемьдесят",
  "девяносто",
];

/** Число словом до 99 в нужном роде: «один брат», «две фамилии», «одно поколение»; дальше цифрами. */
export function numberWord(n: number, gender: "m" | "f" | "n" = "m") {
  if (n < 1 || n > 99) return String(n);
  const units =
    gender === "f" ? UNITS_F : gender === "n" ? ["", "одно", ...UNITS_M.slice(2)] : UNITS_M;
  if (n < 10) return units[n]!;
  if (n < 20) return TEENS[n - 10]!;
  return [TENS[Math.floor(n / 10)], units[n % 10]].filter(Boolean).join(" ");
}

/**
 * Фраза о братьях главного предка. Главный предок и его фамилия всегда в счёте и называются первыми;
 * брат без своей фамилии называется по имени, но в число фамилий не входит.
 * «Суан и три его брата, Даур, Цаллаг и Мисик, основали четыре фамилии: Суановых, Дауровых, …»
 */
export function brothersPhrase(
  founder: string,
  founderFamily: string | null,
  brothers: { name: string; families: string[] }[],
) {
  const n = brothers.length;
  if (!n) return "";
  const names = brothers.map((brother) => brother.name);
  const families = [
    ...new Set([...(founderFamily ? [founderFamily] : []), ...brothers.flatMap((brother) => brother.families)]),
  ];
  const who =
    n === 1
      ? `${founder} и его брат ${names[0]}`
      : `${founder} и ${numberWord(n)} его ${plural(n, "брат", "брата", "братьев")}, ${listRu(names)},`;
  const m = families.length;
  // Своя фамилия только у одного из них или ни у кого: число фамилий не называем, только братьев.
  // Имя предка не склоняем (pravila-ironkarta.md, п. 3): «Буда и два его брата: Батар и Темур».
  if (m < 2)
    return n === 1
      ? `${founder} и его брат ${names[0]}`
      : `${founder} и ${numberWord(n)} его ${plural(n, "брат", "брата", "братьев")}: ${listRu(names)}`;
  return `${who} основали ${numberWord(m, "f")} ${plural(m, "фамилию", "фамилии", "фамилий")}: ${listRu(families.map(familyGenitive))}`;
}

/**
 * Сводка для анонса на «Обзоре» из одобренных связей: основатель и откуда, братья и их фамилии,
 * фамилии-потомки. Части без данных пропускаются; пустая строка — сказать нечего.
 */
/** «Кемульта» → «Кемульте», «Нижний Унал» → «Нижнем Унале», «Даргавское ущелье» → «Даргавском ущелье». */
export function placeLocative(place: string) {
  const word = (w: string) => {
    if (/ый$/.test(w)) return w.replace(/ый$/, "ом");
    if (/[кгхжшчщ]ий$/.test(w)) return w.replace(/ий$/, "ом");
    if (/ий$/.test(w)) return w.replace(/ий$/, "ем");
    if (/ая$/.test(w)) return w.replace(/ая$/, "ой");
    if (/ое$/.test(w)) return w.replace(/ое$/, "ом");
    if (/ия$/.test(w)) return w.replace(/ия$/, "ии");
    if (/[ая]$/.test(w)) return w.replace(/[ая]$/, "е");
    if (/ь$/.test(w)) return w.replace(/ь$/, "и");
    if (/[бвгджзклмнпрстфхцчшщ]$/.test(w)) return `${w}е`;
    return w;
  };
  return place.split(" ").map(word).join(" ");
}

/**
 * Анонс фамилии, которая пошла от другой фамилии (Дзагоевы от Суановых): начинается с неё самой,
 * братьев главного предка не перечисляет. «Дзагоевы пошли от Суановых: их предок Загой поселился
 * в Кемульте.» «Парастаевы пошли от Дзагоевых, а те от Суановых.» Null — фамилия страницы не такая.
 */
function descendantSummary(
  tree: RodoTree,
  families: (node: RodoNode) => RodoNode[],
): string | null {
  const pathTo = (node: RodoNode): RodoNode[] | null => {
    if (node.current) return [node];
    for (const child of node.children) {
      const rest = pathTo(child);
      if (rest) return [node, ...rest];
    }
    return null;
  };
  const path = tree.root.map(pathTo).find(Boolean);
  if (!path) return null;
  const current = path[path.length - 1]!;
  const above = path.slice(0, -1);
  const elders = above.filter((node) => node.slug).reverse();
  if (!elders.length || !current.slug) return null;
  // Предок между ближайшей старшей фамилией и этой (Загой между Суановыми и Дзагоевыми).
  const between = above.slice(above.indexOf(elders[0]!) + 1).filter((node) => !node.slug);
  const forefather = between[between.length - 1];
  const chain = elders.map((node, i) =>
    i === 0 ? `от ${familyGenitive(node.name)}` : `а те от ${familyGenitive(node.name)}`,
  );
  const settled = forefather
    ? `их предок ${forefather.name}${forefather.place ? ` поселился в ${placeLocative(forefather.place)}` : ""}`
    : "";
  const parts = [
    elders.length === 1 && settled
      ? `${current.name} пошли ${chain[0]}: ${settled}`
      : `${current.name} пошли ${chain.join(", ")}`,
  ];
  if (elders.length > 1 && settled) parts.push(settled);
  const younger = families(current).map((node) => node.name);
  if (younger.length) parts.push(`от ${familyGenitive(current.name)} пошли ${listRu(younger)}`);
  return parts.map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}.`).join(" ");
}

/**
 * Предок в центре схемы и фамилии от него («Цахил» → Кулаевы, Габуевы, …): анонс начинается с предка.
 * «предок Цахил, от него пошли четыре фамилии: Кулаевых, Габуевых, Караевых и Себетовых». Фамилия
 * страницы называется первой. Пустая строка — в центре не предок.
 */
export function ancestorHead(tree: RodoTree): string {
  if (tree.ringOneAncestors || tree.rootFamily || !tree.center) return "";
  const ring = tree.root.filter((node) => node.slug && node.role !== "unknown" && node.role !== "stub");
  // Фамилия страницы ниже кольца (Синдировы от Кулаевых): анонс начинается с неё самой.
  if (!ring.some((node) => node.current)) return "";
  const names = [...ring].sort((a, b) => Number(Boolean(b.current)) - Number(Boolean(a.current))).map((node) => node.name);
  const m = names.length;
  return m === 1
    ? `предок ${tree.center}`
    : `предок ${tree.center}, от него пошли ${numberWord(m, "f")} ${plural(m, "фамилия", "фамилии", "фамилий")}: ${listRu(names.map(familyGenitive))}`;
}

/**
 * Анонс при нескольких версиях с разными предками: каждый предок назван первым в своей версии.
 * «По одной версии, предок Кула. По другой версии, предок Цахил, от него пошли … От Кулаевых пошли Синдировы.»
 */
/** Две версии: «По одной версии, … По другой версии, …»; три и больше: «Версия 1: …», как на переключателе. */
function versionLabel(i: number, total: number) {
  if (total > 2) return `Версия ${i + 1}: `;
  return i === 0 ? "По одной версии, " : "По другой версии, ";
}

export function versionsTeaser(trees: RodoTree[]): string {
  const heads = trees.map(ancestorHead);
  if (trees.length < 2) return trees[0] ? teaserSummary(trees[0]) : "";
  // Один родоначальник, разные сыновья-предки (Цимити → Дзити или Калаог): версии называются по месту
  // расхождения, без повторения общего перечня. Имена не склоняем.
  const own = currentFamily(trees[0]!.root);
  const fathers = new Set(trees.map((tree) => tree.father));
  const founders = trees.map((tree) => tree.mainAncestor);
  if (
    own &&
    fathers.size === 1 &&
    trees[0]!.father &&
    founders.every(Boolean) &&
    new Set(founders).size === trees.length &&
    trees.every((tree) => tree.chain.length <= 2)
  ) {
    return founders
      .map((name, i) => `${versionLabel(i, trees.length)}предок ${familyGenitive(own)} ${name}, его отец ${trees[0]!.father}.`)
      .join(" ");
  }
  if (heads.some((head) => !head)) {
    // Версии разной формы (Буда с братьями и Туаз; Газзаевы от Кочиевых и Хурум): каждая своей сводкой.
    const leads = [
      ...new Set(
        trees.map((tree, i) => {
          const text = heads[i] || teaserSummary(tree);
          return /^(Предок|Родоначальник) /.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
        }),
      ),
    ].filter(Boolean);
    if (leads.length < 2) return teaserSummary(trees[0]!);
    return leads.map((lead, i) => `${versionLabel(i, leads.length)}${lead.replace(/\.$/, "")}.`).join(" ");
  }
  const lead = heads.map((head, i) => `${versionLabel(i, heads.length)}${head}.`);
  const rest = teaserSummary(trees[0]!).split(". ").slice(1).join(". ");
  return [...lead, rest].filter(Boolean).join(" ");
}

/** Фамилия страницы на схеме (узел «вы здесь»). */
function currentFamily(nodes: RodoNode[]): string | null {
  for (const node of nodes) {
    if (node.current && node.slug) return node.name;
    const below = currentFamily(node.children);
    if (below) return below;
  }
  return null;
}

export function teaserSummary(tree: RodoTree): string {
  const parts: string[] = [];
  const families = (node: RodoNode): RodoNode[] =>
    node.children.flatMap((child) => [
      ...(child.slug && child.role !== "unknown" ? [child] : []),
      ...families(child),
    ]);
  const descendant = descendantSummary(tree, families);
  if (descendant) return descendant;
  const head = ancestorHead(tree);
  if (head) {
    const rest = tree.root
      .filter((node) => node.current && node.slug)
      .flatMap((node) => {
        const names = families(node).map((child) => child.name);
        return names.length ? [`от ${familyGenitive(node.name)} пошли ${listRu(names)}`] : [];
      });
    return [head, ...rest].map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}.`).join(" ");
  }
  const main = tree.root.find((node) => node.role === "main");
  const mainFamily = main
    ? main.slug
      ? main
      : main.children.find((child) => child.role === "main" && child.slug)
    : undefined;
  if (tree.chain.length > 2) {
    // Цепочка от самого раннего названного предка: «Родоначальник Газай. Предки Хаевых по линии: …»
    parts.push(`Родоначальник ${tree.chain[0]}${tree.place ? ` из с. ${tree.place}` : ""}`);
    // Линия ведёт к фамилии страницы: её и называем (не Козаевых на странице Бесоловых).
    const own = currentFamily(tree.root) ?? mainFamily?.name ?? tree.mainFamily;
    parts.push(`${own ? `предки ${familyGenitive(own)}` : "предки"} по линии: ${tree.chain.join(", ")}`);
    // От последнего предка линии несколько фамилий: перечислить все, фамилия страницы первой.
    // Имя предка не склоняем: «От предка Цахил пошли четыре фамилии: …».
    const last = (nodes: RodoNode[]): RodoNode | undefined => {
      const next = nodes.find((node) => node.role === "main" && !node.slug);
      return next ? (last(next.children) ?? next) : undefined;
    };
    const anchor = last(tree.root);
    const kin = (anchor?.children ?? []).filter((child) => child.slug && child.role !== "unknown");
    if (anchor && kin.length > 1) {
      const names = [...kin].sort((a, b) => Number(Boolean(b.current)) - Number(Boolean(a.current))).map((node) => node.name);
      parts.push(`от предка ${anchor.name} пошли ${numberWord(names.length, "f")} ${plural(names.length, "фамилия", "фамилии", "фамилий")}: ${listRu(names.map(familyGenitive))}`);
    }
  } else if (tree.father && tree.mainAncestor) {
    // Родоначальник первым, имя без склонения: «Сахаг из с. Сахагката и его четыре сына: …»
    const from = tree.place ? ` из с. ${tree.place}` : "";
    const sons = [main, ...tree.root.filter((node) => node.role === "brother")].filter(
      (node): node is RodoNode => Boolean(node),
    );
    const n = sons.length;
    // Фамилия от двух сыновей сразу (по разным книгам) называется один раз.
    const sonFamilies = [
      ...new Set(
        sons.flatMap((node) => node.children.filter((child) => child.slug).map((child) => child.name)),
      ),
    ];
    const m = sonFamilies.length;
    // Фамилия только у одного из сыновей: она стоит при его имени, «Ада (от него Адаевы) и Кульчи».
    const son = (node: RodoNode) => {
      const own = node.children.find((child) => child.slug)?.name;
      return m === 1 && n > 1 && own ? `${node.name} (от него ${own})` : node.name;
    };
    parts.push(
      n === 1 && m > 1
        ? // Один сын и несколько фамилий от него: «и его сын Калока (от него Брциевы и Бугаевы)».
          `родоначальник ${tree.father}${from} и его сын ${sons[0]!.name} (от него ${listRu(sonFamilies)})`
        : n === 1
        ? `родоначальник ${tree.father}${from} и его сын ${sons[0]!.name}`
        : `родоначальник ${tree.father}${from} и его ${numberWord(n)} ${plural(n, "сын", "сына", "сыновей")}: ${listRu(sons.map(son))}`,
    );
    if (m > 1 && n > 1)
      parts.push(
        `${n === m ? "они" : "сыновья"} основали ${numberWord(m, "f")} ${plural(m, "фамилию", "фамилии", "фамилий")}: ${listRu(sonFamilies.map(familyGenitive))}`,
      );
    else if (m === 1 && n === 1) parts.push(`он основал фамилию ${familyGenitive(sonFamilies[0]!)}`);
  } else if (tree.mainAncestor && tree.rootFamily && !tree.ringOneAncestors && (tree.mainFamily ?? mainFamily?.name))
    // Фамилия-родитель в центре, свой предок ниже: «Баразговы пошли от Цопановых: их предок Баразг.»
    parts.push(
      `${tree.mainFamily ?? mainFamily!.name} пошли от ${familyGenitive(tree.rootFamily)}: их предок ${tree.mainAncestor}`,
    );
  else if (tree.mainAncestor)
    parts.push(
      `Предок ${tree.mainAncestor}${tree.ringOneAncestors && tree.place ? ` из с. ${tree.place}` : ""}`,
    );
  else if (tree.rootFamily && tree.mainFamily)
    parts.push(`${tree.mainFamily} пошли от ${familyGenitive(tree.rootFamily)}`);
  const brothers = tree.root.filter((node) => node.role === "brother");
  if (tree.ringOneAncestors && tree.mainAncestor && !tree.father) {
    const founderFamily =
      main?.children.find((child) => child.role === "main" && child.slug)?.name ?? null;
    const phrase = brothersPhrase(
      tree.mainAncestor,
      founderFamily,
      brothers.map((node) => ({
        name: node.name,
        families: node.children.filter((child) => child.slug).map((child) => child.name),
      })),
    );
    // Без села и без фамилий братьев: одна фраза «Предок Буда и два его брата: Батар и Темур».
    if (phrase && !tree.place && phrase.startsWith(`${tree.mainAncestor} и `))
      parts[parts.length - 1] = `Предок ${phrase}`;
    else if (phrase) parts.push(phrase);
  } else if (!tree.mainFamily && tree.rootFamily) {
    const names = tree.root
      .flatMap((node) => [...(node.slug ? [node] : []), ...families(node)])
      .map((node) => node.name);
    if (names.length) parts.push(`от ${familyGenitive(tree.rootFamily)} пошли ${listRu(names)}`);
  }
  if (mainFamily) {
    const names = families(mainFamily).map((node) => node.name);
    if (names.length) parts.push(`от ${familyGenitive(mainFamily.name)} пошли ${listRu(names)}`);
  }
  return parts.map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}.`).join(" ");
}

/** Анонс, когда в источниках только родственные фамилии (ӕрвадӕлтӕ): «Родственные фамилии: Наниевы и Нартикоевы.» */
export function relatedTeaser(names: string[]) {
  return names.length ? `Родственные фамилии: ${listRu(names)}.` : "";
}

/* ---------- Круговая раскладка ---------- */

export const RING = 56;
export const CENTER = { x: 380, y: 380 };
/** Отступ подписи от края кружка (в макете 5–6 px). */
const LABEL_GAP = 5;

export type Placed = {
  node: RodoNode;
  depth: number;
  x: number;
  y: number;
  angle: number;
  parent: Placed | null;
};
export type Label = {
  key: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  name: string;
  sub?: string | undefined;
  /** Подпись в две строки (место под именем) или в одну строку (место после имени). */
  stacked: boolean;
  /** Узел текущей фамилии: обводка и мелкая пометка «вы здесь» после имени. */
  here?: boolean | undefined;
  role: RodoRole;
  slug?: string | undefined;
  hint?: string | undefined;
  box: Box;
};
type Box = { x0: number; y0: number; x1: number; y1: number };

const weight = (node: RodoNode): number =>
  node.children.length ? node.children.reduce((sum, child) => sum + weight(child), 0) : 1;
const depthOf = (node: RodoNode): number => 1 + Math.max(0, ...node.children.map(depthOf));
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Радиус узла по роли, как в макете. */
export function nodeRadius(role: RodoRole, depth = 1) {
  // Предок главной ветви — самый крупный узел; его фамилия на следующем кольце чуть меньше.
  if (role === "main" && depth > 1) return 10;
  return { main: 13, branch: 8, brother: 9, stub: 6, unknown: 8, person: 8, you: 12 }[role];
}

/**
 * Глубокие ветви (с потомками) — в верхней дуге: в карточке макета ниже центра видно только два кольца.
 * Ветви кольца 1 без потомков — в нижней дуге. Внутри ветви угол делится по числу листьев.
 */
export function radialLayout(tree: RodoTree) {
  const maxDepth = Math.max(1, ...tree.root.map(depthOf));
  const step = maxDepth > 6 ? (RING * 6) / maxDepth : RING;
  const placed: Placed[] = [];
  // Хвост главной линии доходит до последнего кольца схемы.
  const lastRing = Math.max(1, ...tree.root.map(depthOf));
  const place = (
    node: RodoNode,
    depth: number,
    from: number,
    to: number,
    parent: Placed | null,
  ) => {
    const angle = (from + to) / 2;
    if (node.tail) depth = Math.max(depth, lastRing);
    const r = step * depth;
    const item: Placed = {
      node,
      depth,
      angle,
      x: CENTER.x + r * Math.cos(rad(angle)),
      y: CENTER.y + r * Math.sin(rad(angle)),
      parent,
    };
    placed.push(item);
    const total = weight(node);
    let at = from;
    for (const child of node.children) {
      const span = ((to - from) * weight(child)) / total;
      place(child, depth + 1, at, at + span, item);
      at += span;
    }
  };

  // Глубокие — главная ветвь и ветви с потомками дальше своей фамилии (предок → фамилия — ещё не глубокая).
  const deep = tree.root.filter(
    (node) =>
      node.role === "main" ||
      node.children.some(
        (child) => child.role !== "stub" && (child.slug ? child.children.length > 0 : true),
      ),
  );
  const shallow = tree.root.filter((node) => !deep.includes(node));
  if (!deep.length) {
    // Только одно кольцо: ровно по кругу, первый узел сверху.
    const n = shallow.length;
    shallow.forEach((node, i) => {
      const angle = -90 + (360 * i) / n;
      place(node, 1, angle, angle, null);
    });
  } else {
    // Верхняя дуга шириной до 180°, по центру — вверх-вправо, как главная ветвь в макете.
    const total = deep.reduce((sum, node) => sum + weight(node), 0);
    // Как в макете: дуга заканчивается чуть ниже горизонта справа (+10°) и растёт против часовой стрелки.
    const arc = Math.min(200, Math.max(90, 55 * total));
    let at = 10 - arc;
    for (const node of deep) {
      const span = (arc * weight(node)) / total;
      place(node, 1, at, at + span, null);
      at += span;
    }
    const n = shallow.length;
    // Остальные ветви — снизу и слева (в макете 70°…220°, шаг 75°), по часовой стрелке от главной.
    const span = n > 1 ? Math.min(200, 75 * (n - 1)) : 0;
    shallow.forEach((node, i) => {
      const angle = 145 - span / 2 + (n > 1 ? (span * i) / (n - 1) : 0);
      place(node, 1, angle, angle, null);
    });
  }
  return { placed, step, labels: radialLabels(placed) };
}

const textWidth = (text: string, size: number, weightBold: boolean) =>
  text.length * size * (weightBold ? 0.6 : 0.55);
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

function radialLabels(placed: Placed[]): Label[] {
  const taken: Box[] = placed.map((p) => {
    const r = nodeRadius(p.node.role, p.depth) + (p.node.current ? 6 : 2);
    return { x0: p.x - r, y0: p.y - r, x1: p.x + r, y1: p.y + r };
  });
  taken.push({ x0: CENTER.x - 28, y0: CENTER.y - 28, x1: CENTER.x + 28, y1: CENTER.y + 28 });
  // Линии схемы тоже заняты: подпись не должна ложиться на луч или пунктир.
  for (const p of placed) {
    const from = p.parent ?? CENTER;
    const length = Math.hypot(p.x - from.x, p.y - from.y);
    for (let t = 0; t <= length; t += 5) {
      const x = from.x + ((p.x - from.x) * t) / length;
      const y = from.y + ((p.y - from.y) * t) / length;
      taken.push({ x0: x - 1.5, y0: y - 1.5, x1: x + 1.5, y1: y + 1.5 });
    }
  }
  const labels: Label[] = [];
  // Сначала главные узлы, затем по кольцам изнутри наружу.
  const order = [...placed].filter((p) => p.node.role !== "stub").sort((a, b) => a.depth - b.depth);
  for (const p of order) {
    const { node } = p;
    const size =
      node.role === "main" || node.role === "you"
        ? 15
        : node.role === "branch"
          ? 13
          : node.role === "unknown"
            ? 12
            : 14;
    const here = Boolean(node.current);
    const nameW =
      textWidth(node.name, size, node.role !== "unknown") +
      (here ? textWidth(" вы здесь", 12, false) : 0);
    const subW = node.sub ? textWidth(node.sub, 12, false) : 0;
    const r = nodeRadius(node.role, p.depth);
    const right = Math.cos(rad(p.angle)) >= 0;
    const candidates: Omit<Label, "box" | "key" | "name" | "sub" | "role" | "slug">[] = [];
    // Пометка «вы здесь» стоит после имени, поэтому место у текущей фамилии — второй строкой.
    const side = (toRight: boolean, stacked: boolean) =>
      candidates.push({
        x: toRight ? p.x + r + LABEL_GAP + (here ? 3 : 0) : p.x - r - LABEL_GAP - (here ? 3 : 0),
        y: p.y + 5,
        anchor: toRight ? "start" : "end",
        stacked: stacked || here,
      });
    if (node.role === "branch") {
      // Ветви фамилий — подпись по центру под и над узлом, как Загой / Дзагоевы / Парастаевы в макете.
      candidates.push({ x: p.x, y: p.y + 24, anchor: "middle", stacked: true });
      candidates.push({
        x: p.x,
        y: p.y - 13 - (node.sub ? 15 : 0),
        anchor: "middle",
        stacked: true,
      });
      side(right, true);
      side(!right, true);
    } else if (node.role === "main") {
      // Главный предок: подпись над узлом, к центру; у текущей фамилии — за обводкой.
      const lift = 17 + (here ? 5 : 0);
      candidates.push({
        x: right ? p.x - lift : p.x + lift,
        y: p.y - 20,
        anchor: right ? "end" : "start",
        stacked: true,
      });
      // Чуть выше, если рядом подпись брата.
      candidates.push({
        x: right ? p.x - lift : p.x + lift,
        y: p.y - 32,
        anchor: right ? "end" : "start",
        stacked: true,
      });
      candidates.push({
        x: right ? p.x + lift : p.x - lift,
        y: p.y - 20,
        anchor: right ? "start" : "end",
        stacked: true,
      });
      side(!right, true);
      side(right, true);
      candidates.push({ x: p.x, y: p.y + 30, anchor: "middle", stacked: true });
      candidates.push({
        x: right ? p.x - lift : p.x + lift,
        y: p.y + 26,
        anchor: right ? "end" : "start",
        stacked: true,
      });
    } else {
      side(right, right);
      side(!right, !right);
      candidates.push({ x: p.x, y: p.y + 24, anchor: "middle", stacked: true });
      candidates.push({
        x: p.x,
        y: p.y - 13 - (node.sub ? 15 : 0),
        anchor: "middle",
        stacked: true,
      });
    }
    const boxOf = (c: (typeof candidates)[number]): Box => {
      const width = c.stacked ? Math.max(nameW, subW) : nameW + (node.sub ? subW + 4 : 0);
      const height = c.stacked && node.sub ? 31 : 16;
      const x0 = c.anchor === "start" ? c.x : c.anchor === "end" ? c.x - width : c.x - width / 2;
      return { x0, y0: c.y - 12, x1: x0 + width, y1: c.y - 12 + height };
    };
    const fits = (box: Box) =>
      box.x0 >= 4 && box.x1 <= 756 && !taken.some((other) => overlaps(box, other));
    // Первое место без наложений; если такого нет — с наименьшим числом пересечений.
    const cost = (c: (typeof candidates)[number]) => {
      const box = boxOf(c);
      return (
        (box.x0 < 4 || box.x1 > 756 ? 1000 : 0) +
        taken.filter((other) => overlaps(box, other)).length
      );
    };
    const choice =
      candidates.find((c) => fits(boxOf(c))) ??
      [...candidates].sort((a, b) => cost(a) - cost(b))[0]!;
    const box = boxOf(choice);
    taken.push(box);
    labels.push({
      ...choice,
      key: node.key,
      name: node.name,
      sub: node.sub,
      role: node.role,
      slug: node.slug,
      hint: node.hint,
      here,
      box,
    });
  }
  return labels;
}

/** Видимая область схемы: всё содержимое плюс поля; ширина как в макете (760). */
export function radialViewBox(placed: Placed[], labels: Label[]) {
  const ys = [
    CENTER.y - 30,
    CENTER.y + 30,
    ...placed.map((p) => p.y - 14),
    ...placed.map((p) => p.y + 14),
    ...labels.flatMap((l) => [l.box.y0, l.box.y1]),
  ];
  const top = Math.min(...ys) - 16;
  const bottom = Math.max(...ys) + 16;
  return { top, height: Math.max(300, bottom - top) };
}

/* ---------- Сверху вниз ---------- */

export const TREE_COL = 170;
export const TREE_ROW = 96;

export type TreePlaced = {
  node: RodoNode | null;
  depth: number;
  x: number;
  y: number;
  parent: TreePlaced | null;
};

/** Поколения по строкам, листья по столбцам; родитель над серединой своих детей. */
export function topDownLayout(tree: RodoTree) {
  const placed: TreePlaced[] = [];
  // Правый край занятой части; длинная подпись (хвост «… поколений неизвестно») получает колонку шире.
  let edge = 0;
  const top = 50;
  const rootItem: TreePlaced = { node: null, depth: 0, x: 0, y: top, parent: null };
  const place = (node: RodoNode, depth: number, parent: TreePlaced): TreePlaced => {
    const item: TreePlaced = { node, depth, x: 0, y: top + depth * TREE_ROW, parent };
    placed.push(item);
    if (!node.children.length) {
      const half = Math.max(TREE_COL / 2, (textWidth(node.name, 12, true) + 24) / 2);
      item.x = edge === 0 ? Math.max(100, half) : edge + half;
      edge = item.x + half;
    } else {
      const kids = node.children.map((child) => place(child, depth + 1, item));
      // Главная линия идёт прямо вниз: узел стоит над своим потомком на линии, а не над серединой
      // всех детей; иначе у длинной цепочки верх уезжает вбок от фамилии страницы (Бесоловы, 8.12).
      const line = kids.find((kid) => kid.node?.onLine || kid.node?.current);
      item.x = line ? line.x : (kids[0]!.x + kids[kids.length - 1]!.x) / 2;
    }
    return item;
  };
  const first = tree.root.map((node) => place(node, 1, rootItem));
  const mainFirst = first.find((item) => item.node?.role === "main");
  rootItem.x = mainFirst ? mainFirst.x : first.length ? (first[0]!.x + first[first.length - 1]!.x) / 2 : 70;
  const used = edge + 30;
  const width = Math.max(760, used);
  // Если схема уже карточки, она стоит по центру.
  const shift = (width - used) / 2;
  for (const item of [rootItem, ...placed]) item.x += shift;
  const depth = Math.max(1, ...placed.map((p) => p.depth));
  return { root: rootItem, placed, width, height: top + depth * TREE_ROW + 60 };
}

/** Границы содержимого круга (узлы, подписи, центр) — для телефона, где схема масштабируется пальцами. */
export function radialBounds(placed: Placed[], labels: Label[], margin = 12) {
  const xs = [
    CENTER.x - 28,
    CENTER.x + 28,
    ...placed.flatMap((p) => [p.x - 14, p.x + 14]),
    ...labels.flatMap((l) => [l.box.x0, l.box.x1]),
  ];
  const ys = [
    CENTER.y - 28,
    CENTER.y + 28,
    ...placed.flatMap((p) => [p.y - 14, p.y + 14]),
    ...labels.flatMap((l) => [l.box.y0, l.box.y1]),
  ];
  const x0 = Math.min(...xs) - margin;
  const y0 = Math.min(...ys) - margin;
  return { x0, y0, width: Math.max(...xs) + margin - x0, height: Math.max(...ys) + margin - y0 };
}
