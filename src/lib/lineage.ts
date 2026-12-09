/**
 * Public lineage built from approved lineage_claims (one claim = one statement of one source).
 * A claim cites either a published source card or a book from the library (source_document_id);
 * claims whose source is not public are dropped here; nothing is inferred beyond them.
 */
export type LineageClaim = {
  id: string;
  relation: string;
  subject_family_id: string | null;
  subject_ancestor_id: string | null;
  object_family_id: string | null;
  object_ancestor_id: string | null;
  source_card_id: string | null;
  source_document_id?: string | null;
  quote: string;
  page: string | null;
  /** Пометка редактора. «ветвь: дигорские Абаевы» — связь отдельной ветви рода (см. buildLineage). */
  reason?: string | null;
};
/** Связь «ветвь от фамилии», в том числе через предка (`via`): Суановы → Загой → Дзагоевы. */
type ChainEdge = LineageClaim & { via?: string; tie?: LineageClaim[] };
export type LineageAncestor = { id: string; name: string; village: string | null };
export type LineageFamily = { id: string; name: string; slug: string; is_stub?: boolean };
export type LineageCard = { id: string; type: string; source_title: string; source_url: string };

export type Evidence = { claimId: string; quote: string; page: string | null; card: LineageCard };
export type LineageNode = {
  key: string;
  kind: "group" | "ancestor" | "family";
  name: string;
  slug?: string;
  village?: string | null;
  stub?: boolean;
  current?: boolean;
  /** Группа сыновей одного предка-отца («Сахаг» и его сыновья): узел — сам отец. */
  father?: boolean;
  /** Other families this one went from, by another sourced version (it is shown here under one of them). */
  otherParents?: string[];
  /** Sources for the line that joins this node to its parent. */
  evidence: Evidence[];
  children: LineageNode[];
};
/** One reading of the line when the sources give this family several «пошла от» parents. */
/** `basis` — связь, на которой стоит версия родства (Кундух брат Тулата, Гутнов, с. 302): по ней подпись. */
export type LineageVersion = {
  label: string;
  root: LineageNode;
  basis?: { source: string; page: string | null };
  /** Версия по семейному преданию (самое низкое доверие): только на схеме, анонс собирается без неё. */
  tradition?: boolean;
  /** Отдельная ветвь рода («дигорские Абаевы»): своя версия с подписью, без утверждения родства, не в анонсе. */
  branch?: string;
};
/** `root` is the tree, or the first version; `versions` lists every version when there are two or more. */
export type Lineage = { root: LineageNode | null; versions: LineageVersion[] };

/** Набор узлов дерева: имя и вид каждого узла, без порядка. */
function nodeSet(root: LineageNode): string {
  const keys: string[] = [];
  const walk = (node: LineageNode) => {
    keys.push(`${node.kind}:${node.slug ?? node.name}`);
    node.children.forEach(walk);
  };
  walk(root);
  return keys.sort().join("|");
}
const sameNodes = (a: LineageNode, b: LineageNode) => nodeSet(a) === nodeSet(b);

const MAX_DEPTH = 8;
const TRUST_DOCUMENT = 0;
const TRUST_LINEAGE_BOOK = 0.5;
const TRUST_MONOGRAPH = 1;
/** Семейный архив, предание (решение владельца 9.12.2026): ниже любой книги и сайта, всегда следующей версией. */
const TRUST_TRADITION = 2;
/**
 * Документы XIX века (Марзоев «Фамилии Осетии» публикует прошения и родословные росписи) выше монографий.
 * Родословная одного рода по документам («Тагаурские князья» Марзоева) выше общей монографии
 * (решение владельца 8.12.2026: Кундух «сын Тулата» по «Тагаурским князьям» — основная версия, «брат» у Гутнова — вторая).
 */
export function sourceTrust(sourceTitle: string) {
  if (/семейн\S* (предани|архив)/i.test(sourceTitle)) return TRUST_TRADITION;
  if (/Фамилии Осетии/.test(sourceTitle)) return TRUST_DOCUMENT;
  if (/Тагаурские князья/.test(sourceTitle)) return TRUST_LINEAGE_BOOK;
  return TRUST_MONOGRAPH;
}
const MAX_VERSIONS = 6;

/** «от Кубатиевых»: genitive plural of a surname in the catalogue form «Кубатиевы». */
export function fromFamily(name: string) {
  return /ы$/.test(name) ? `от ${name.slice(0, -1)}ых` : `от фамилии ${name}`;
}

function buildOne(
  familyId: string,
  claims: LineageClaim[],
  ancestors: LineageAncestor[],
  families: LineageFamily[],
  cards: LineageCard[],
): Lineage {
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const familyById = new Map(families.map((family) => [family.id, family]));
  const ancestorById = new Map(ancestors.map((ancestor) => [ancestor.id, ancestor]));
  const sourceId = (claim: LineageClaim) => claim.source_card_id ?? claim.source_document_id ?? "";
  const sourced = claims.filter((claim) => cardById.has(sourceId(claim)));
  const evidence = (list: LineageClaim[]): Evidence[] =>
    list.map((claim) => ({
      claimId: claim.id,
      quote: claim.quote,
      page: claim.page,
      card: cardById.get(sourceId(claim)) as LineageCard,
    }));

  const branchedFromDirect = sourced.filter(
    (claim) =>
      claim.relation === "branched_from" &&
      claim.subject_family_id &&
      claim.object_family_id &&
      claim.subject_family_id !== claim.object_family_id &&
      familyById.has(claim.subject_family_id) &&
      familyById.has(claim.object_family_id),
  );
  const descends = sourced.filter(
    (claim) =>
      claim.relation === "descends_from" &&
      claim.subject_family_id &&
      claim.object_ancestor_id &&
      familyById.has(claim.subject_family_id) &&
      ancestorById.has(claim.object_ancestor_id),
  );
  /*
   * Предок от фамилии («Загой от Суановых», после миграции «предок от фамилии») и фамилия от этого
   * предка («Дзагоевы от Загоя») дают цепочку Суановы → Загой → Дзагоевы. Она идёт в дереве как
   * ветвь через предка. Прямая связь «Дзагоевы от Суановых» при такой цепочке — её сокращение:
   * отдельной версией не показывается, её цитата остаётся в источниках ветви.
   */
  const ancestorFrom = sourced.filter(
    (claim) =>
      claim.relation === "descends_from" &&
      claim.subject_ancestor_id &&
      claim.object_family_id &&
      ancestorById.has(claim.subject_ancestor_id) &&
      familyById.has(claim.object_family_id),
  );
  const ancestorParents = new Map<string, LineageClaim[]>();
  for (const claim of ancestorFrom)
    ancestorParents.set(claim.subject_ancestor_id as string, [
      ...(ancestorParents.get(claim.subject_ancestor_id as string) ?? []),
      claim,
    ]);
  const chainEdges: ChainEdge[] = descends
    .filter((claim) => ancestorParents.has(claim.object_ancestor_id as string))
    .flatMap((claim) => {
      const via = claim.object_ancestor_id as string;
      const parents = [
        ...new Set((ancestorParents.get(via) ?? []).map((up) => up.object_family_id as string)),
      ];
      return parents
        .filter((parent) => parent !== claim.subject_family_id)
        .map((parent) => ({
          ...claim,
          relation: "branched_from",
          object_family_id: parent,
          object_ancestor_id: null,
          via,
        }));
    });
  const chainKey = (child: string, parent: string) => `${child}|${parent}`;
  const chained = new Set(
    chainEdges.map((edge) =>
      chainKey(edge.subject_family_id as string, edge.object_family_id as string),
    ),
  );
  const shortcuts = new Map<string, LineageClaim[]>();
  for (const claim of branchedFromDirect) {
    const key = chainKey(claim.subject_family_id as string, claim.object_family_id as string);
    if (chained.has(key)) shortcuts.set(key, [...(shortcuts.get(key) ?? []), claim]);
  }
  const branchedFrom: ChainEdge[] = [
    ...branchedFromDirect.filter(
      (claim) =>
        !chained.has(chainKey(claim.subject_family_id as string, claim.object_family_id as string)),
    ),
    ...chainEdges,
  ];
  // Родоначальники — только предки без фамилии-родителя: предок цепочки (Загой) стоит внутри ветви.
  const founderDescendsAll = descends.filter(
    (claim) => !ancestorParents.has(claim.object_ancestor_id as string),
  );
  const siblings = sourced.filter(
    (claim) =>
      claim.relation === "sibling_of" &&
      claim.subject_ancestor_id &&
      claim.object_ancestor_id &&
      ancestorById.has(claim.subject_ancestor_id) &&
      ancestorById.has(claim.object_ancestor_id),
  );

  // Предок от предка: «Золо — сын Сахага». Отец становится общим корнем братьев.
  const fatherClaims = sourced.filter(
    (claim) =>
      claim.relation === "descends_from" &&
      claim.subject_ancestor_id &&
      claim.object_ancestor_id &&
      claim.subject_ancestor_id !== claim.object_ancestor_id &&
      ancestorById.has(claim.subject_ancestor_id) &&
      ancestorById.has(claim.object_ancestor_id),
  );
  const fathersOf = (id: string) => [
    ...new Set(
      fatherClaims
        .filter((claim) => claim.subject_ancestor_id === id)
        .map((claim) => claim.object_ancestor_id as string),
    ),
  ];

  /*
   * Прямая связь «фамилия от предка» с предком, который и так стоит выше другого её предка
   * (Бесоловы от Габа и Бесоловы от Бесола, а Бесол потомок Габа), — сокращение цепочки (pravila, п. 3):
   * своей версии не даёт, цитата остаётся в «Все версии и источники».
   */
  const elders = (id: string, seen = new Set<string>()): Set<string> => {
    for (const up of fathersOf(id)) if (!seen.has(up)) { seen.add(up); elders(up, seen); }
    return seen;
  };
  /*
   * Сокращается и предок, по которому названа фамилия: «Бесоловы от Бесола» и «Бесоловы от Дежи, сына
   * Бесола» (Гутнов, с. 82) — одна линия Бесол → Дежи → Бесоловы, а не две одинаковые версии.
   */
  const founderDescends = founderDescendsAll.filter(
    (claim) =>
      !founderDescendsAll.some(
        (other) =>
          other !== claim &&
          other.subject_family_id === claim.subject_family_id &&
          other.object_ancestor_id !== claim.object_ancestor_id &&
          elders(other.object_ancestor_id as string).has(claim.object_ancestor_id as string),
      ),
  );

  // Сыновья предка в цепочке выше отца братьев; заполняется только для такой цепочки.
  const descent = new Map<string, string[]>();
  const sonEvidence = (son: string, father: string) => {
    const direct = fatherClaims.filter(
      (claim) => claim.subject_ancestor_id === son && claim.object_ancestor_id === father,
    );
    return direct.length
      ? direct
      : siblings.filter(
          (claim) => claim.subject_ancestor_id === son || claim.object_ancestor_id === son,
        );
  };

  const grouped = <T extends LineageClaim>(list: T[], key: (claim: T) => string) => {
    const map = new Map<string, T[]>();
    for (const claim of list) map.set(key(claim), [...(map.get(key(claim)) ?? []), claim]);
    return map;
  };
  const familiesOfAncestor = grouped(
    founderDescends,
    (claim) => claim.object_ancestor_id as string,
  );
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "ru");
  const nameOf = (id: string) => (familyById.get(id) as LineageFamily).name;
  const parentsOf = (id: string, list: LineageClaim[]) => [
    ...new Set(
      list
        .filter((claim) => claim.subject_family_id === id)
        .map((claim) => claim.object_family_id as string),
    ),
  ];

  /**
   * One tree for one reading of the sources. A family with several parents keeps only the edge that this
   * reading follows (`edges`); its other parents are named on the node instead of nesting one parent in another.
   */
  const tree = (
    top: string,
    edges: ChainEdge[],
    founder: string | undefined,
  ): LineageNode | null => {
    descent.clear();
    const branchChildren = grouped(edges, (claim) => claim.object_family_id as string);
    const familyNode = (
      id: string,
      edge: LineageClaim[],
      depth: number,
      path: Set<string>,
      parent: string | null,
    ): LineageNode => {
      const family = familyById.get(id) as LineageFamily;
      const below = (branchChildren.get(id) ?? []) as ChainEdge[];
      const familyChildren = (list: ChainEdge[]) =>
        [...grouped(list, (claim) => claim.subject_family_id as string)]
          .filter(([child]) => !path.has(child))
          .map(([child, claims]) =>
            familyNode(
              child,
              [...claims, ...(shortcuts.get(chainKey(child, id)) ?? [])],
              depth + 1,
              new Set([...path, child]),
              id,
            ),
          )
          .sort(byName);
      // Ветви через предка: Суановы → Загой → Дзагоевы.
      const viaAncestor = [
        ...grouped(
          below.filter((claim) => claim.via),
          (claim) => claim.via as string,
        ),
      ].map(([ancestorId, list]): LineageNode => {
        const ancestor = ancestorById.get(ancestorId) as LineageAncestor;
        return {
          key: `ancestor:${ancestorId}`,
          kind: "ancestor",
          name: ancestor.name,
          village: ancestor.village,
          evidence: evidence([
            ...(ancestorParents.get(ancestorId) ?? []).filter(
              (claim) => claim.object_family_id === id,
            ),
            ...list.flatMap((claim) => claim.tie ?? []),
          ]),
          children: familyChildren(list),
        };
      });
      const children =
        depth >= MAX_DEPTH
          ? []
          : [...familyChildren(below.filter((claim) => !claim.via)), ...viaAncestor].sort(byName);
      // The current family's other parents are shown as separate versions instead.
      const others =
        parent && id !== familyId
          ? parentsOf(id, branchedFrom)
              .filter((other) => other !== parent)
              .map(nameOf)
              .sort((a, b) => a.localeCompare(b, "ru"))
          : [];
      return {
        key: `family:${id}`,
        kind: "family",
        name: family.name,
        slug: family.slug,
        stub: Boolean(family.is_stub),
        current: id === familyId,
        ...(others.length ? { otherParents: others } : {}),
        evidence: evidence(edge),
        children,
      };
    };

    const ancestorNode = (
      id: string,
      edge: LineageClaim[],
      path: Set<string>,
      seen: Set<string> = new Set([id]),
    ): LineageNode => {
      const ancestor = ancestorById.get(id) as LineageAncestor;
      // Сыновья предка, если он стоит в цепочке выше отца (Газай → Дзау → Сата и Бузар → Хай).
      const sonIds = descent.get(id) ?? [];
      const sons = sonIds
        .filter((son) => !seen.has(son))
        .map((son) =>
          ancestorNode(son, sonEvidence(son, id), path, new Set([...seen, ...sonIds])),
        )
        .sort(byName);
      const children = [
        ...sons,
        ...[
          ...grouped(familiesOfAncestor.get(id) ?? [], (claim) => claim.subject_family_id as string),
        ]
          .filter(([child]) => !path.has(child))
          .map(([child, list]) => familyNode(child, list, 1, new Set([...path, child]), null))
          .sort(byName),
      ];
      return {
        key: `ancestor:${id}`,
        kind: "ancestor",
        name: ancestor.name,
        village: ancestor.village,
        evidence: evidence(edge),
        children,
      };
    };

    if (!founder) {
      const node = familyNode(top, [], 0, new Set([top]), null);
      return node.children.length || top !== familyId ? node : null;
    }

    // Brothers of the founder: every ancestor reachable through "sibling of" claims.
    const brothers = new Set([founder]);
    const queue = [founder];
    while (queue.length) {
      const current = queue.shift() as string;
      for (const claim of siblings) {
        const other =
          claim.subject_ancestor_id === current
            ? claim.object_ancestor_id
            : claim.object_ancestor_id === current
              ? claim.subject_ancestor_id
              : null;
        if (other && !brothers.has(other)) {
          brothers.add(other);
          queue.push(other);
        }
      }
    }
    // A brother's line shows the claims that tie him to the founder; if he is linked only through
    // another brother, it shows the claims that tie him into the group.
    const links = (a: string, b: string) =>
      siblings.filter(
        (claim) =>
          (claim.subject_ancestor_id === a && claim.object_ancestor_id === b) ||
          (claim.subject_ancestor_id === b && claim.object_ancestor_id === a),
      );
    const siblingEvidence = (id: string) => {
      const direct = links(id, founder);
      return direct.length
        ? direct
        : [...brothers].filter((other) => other !== id).flatMap((other) => links(id, other));
    };
    const path = new Set<string>();
    // Один названный отец у основателя: братья — его сыновья, в центре сам отец.
    const fathers = fathersOf(founder);
    const father = fathers.length === 1 ? (fathers[0] as string) : null;
    if (father) {
      /*
       * Брат по цитате, у которого в источнике назван другой отец, к отцу основателя не переносится
       * (Гайто — сын Найфона, Гутнов, с. 297; Сидамон — сын Ос-Багатара, не Габы).
       */
      for (const id of [...brothers])
        if (id !== founder && fathersOf(id).length && !fathersOf(id).includes(father)) brothers.delete(id);
      for (const claim of fatherClaims)
        if (claim.object_ancestor_id === father) brothers.add(claim.subject_ancestor_id as string);
      brothers.delete(father);
      /*
       * У отца свой названный отец (Хай ← Сата ← Дзау ← Газай): в центре самый ранний предок, ниже
       * каждое поколение на своём кольце. Братья отца (Бузар) — его сыновья, как и сам отец.
       */
      const line = [father];
      for (let up = fathersOf(father); up.length === 1 && !line.includes(up[0]!); up = fathersOf(line[line.length - 1]!))
        line.push(up[0]!);
      if (line.length > 1) {
        descent.clear();
        for (let i = line.length - 1; i > 0; i--) {
          const above = line[i]!;
          const below = line[i - 1]!;
          const kin = new Set([below]);
          for (const claim of fatherClaims)
            if (claim.object_ancestor_id === above) kin.add(claim.subject_ancestor_id as string);
          for (const claim of siblings) {
            if (claim.subject_ancestor_id === below) kin.add(claim.object_ancestor_id as string);
            if (claim.object_ancestor_id === below) kin.add(claim.subject_ancestor_id as string);
          }
          kin.delete(above);
          descent.set(above, [...kin]);
        }
        descent.set(father, [...brothers]);
        const top = line[line.length - 1]!;
        const ancestor = ancestorById.get(top) as LineageAncestor;
        return {
          key: `group:${top}`,
          kind: "group",
          name: ancestor.name,
          village: ancestor.village,
          father: true,
          evidence: [],
          children: (descent.get(top) ?? [])
            .map((id) => ancestorNode(id, sonEvidence(id, top), path, new Set(descent.get(top))))
            .sort(byName),
        };
      }
      const sonClaims = (id: string) =>
        fatherClaims.filter(
          (claim) => claim.subject_ancestor_id === id && claim.object_ancestor_id === father,
        );
      const sons = [...brothers]
        .map((id) =>
          ancestorNode(id, sonClaims(id).length ? sonClaims(id) : siblingEvidence(id), path),
        )
        .sort((a, b) =>
          a.key === `ancestor:${founder}` ? -1 : b.key === `ancestor:${founder}` ? 1 : byName(a, b),
        );
      const ancestor = ancestorById.get(father) as LineageAncestor;
      return {
        key: `group:${father}`,
        kind: "group",
        name: ancestor.name,
        village: ancestor.village,
        father: true,
        evidence: [],
        children: sons,
      };
    }
    const founderNode = ancestorNode(founder, [], path);
    if (brothers.size === 1) return founderNode;

    const others = [...brothers]
      .filter((id) => id !== founder)
      .map((id) => ancestorNode(id, siblingEvidence(id), path))
      .sort(byName);
    const villages = new Set([...brothers].map((id) => ancestorById.get(id)?.village ?? ""));
    const village = villages.size === 1 ? [...villages][0] : "";
    return {
      key: `group:${founder}`,
      kind: "group",
      // Без отца и общего села в центре подписи нет (pravila-ironkarta.md, п. 3).
      name: village ? `Братья из с. ${village}` : "",
      evidence: [],
      children: [founderNode, ...others],
    };
  };

  if (!familyById.has(familyId)) return { root: null, versions: [] };

  // Every way up through "branched from" links, from this family to the oldest sourced family of the line.
  const climbs: string[][] = [];
  const climb = (path: string[]) => {
    if (climbs.length >= MAX_VERSIONS) return;
    const last = path[path.length - 1] as string;
    const parents =
      path.length > MAX_DEPTH
        ? []
        : parentsOf(last, branchedFrom)
            .filter((parent) => !path.includes(parent))
            .sort((a, b) => nameOf(a).localeCompare(nameOf(b), "ru"));
    if (!parents.length) climbs.push(path);
    for (const parent of parents) climb([...path, parent]);
  };
  climb([familyId]);

  // Along one way up, each family keeps only the parent this way goes through.
  const edgesFor = (path: string[]) =>
    branchedFrom.filter((claim) => {
      const at = path.indexOf(claim.subject_family_id as string);
      return at < 0 || at === path.length - 1 || claim.object_family_id === path[at + 1];
    });
  // The oldest family of a way up may be said to come from several forefathers: one version for each.
  const foundersOf = (top: string) =>
    [
      ...new Set(
        founderDescends
          .filter((claim) => claim.subject_family_id === top)
          .map((claim) => claim.object_ancestor_id as string),
      ),
    ].sort((a, b) =>
      (ancestorById.get(a)?.name ?? "").localeCompare(ancestorById.get(b)?.name ?? "", "ru"),
    );
  /*
   * Свой предок у фамилии с фамилией-родителем (Газзаевы от Кочиевых, их предок Газа): предок-человек
   * стоит между ними, Кочиевы → Газа → Газзаевы. Под родителем он стоит, если источник связывает их одной
   * цитатой или говорит о них на той же странице (Богиевы от Тасоевых и Тасоев Боги, с. 101); иначе это
   * отдельная версия с предком в центре (Хурум → Газзаевы, другая страница).
   */
  const ownParents = parentsOf(familyId, branchedFrom);
  const own = ownParents.length
    ? founderDescends.filter((claim) => claim.subject_family_id === familyId)
    : [];
  const tieOf = (claim: LineageClaim) =>
    branchedFromDirect.filter(
      (edge) =>
        edge.subject_family_id === familyId &&
        sourceId(edge) === sourceId(claim) &&
        (edge.quote === claim.quote || Boolean(edge.page && edge.page === claim.page)),
    );
  const tied = own.filter((claim) => tieOf(claim).length);
  const alone = [...new Set(own.filter((claim) => !tieOf(claim).length).map((claim) => claim.object_ancestor_id as string))];
  const viaOwn = (path: string[], claim: LineageClaim): ChainEdge[] | null => {
    const tie = tieOf(claim).filter((edge) => edge.object_family_id === path[1]);
    if (!tie.length) return null;
    return [
      ...edgesFor(path).filter(
        (edge) => !(edge.subject_family_id === familyId && edge.object_family_id === path[1]),
      ),
      {
        ...claim,
        relation: "branched_from",
        object_family_id: path[1] as string,
        object_ancestor_id: null,
        via: claim.object_ancestor_id as string,
        tie,
      },
    ];
  };
  const built = [
    ...climbs.flatMap((path) => {
      const top = path[path.length - 1] as string;
      const founders = foundersOf(top);
      const mine = tied.map((claim) => viaOwn(path, claim)).filter((edges): edges is ChainEdge[] => Boolean(edges));
      if (mine.length)
        return [...new Map(mine.map((edges) => [edges[edges.length - 1]!.via, edges])).values()].flatMap((edges) =>
          (founders.length ? founders : [undefined]).map((founder) => ({
            path,
            founder,
            own: undefined as string | undefined,
            root: tree(top, edges, founder),
          })),
        );
      return (founders.length ? founders : [undefined]).map((founder) => ({
        path,
        founder,
        own: undefined as string | undefined,
        root: tree(top, edgesFor(path), founder),
      }));
    }),
    ...alone.map((founder) => ({
      path: [familyId],
      founder,
      own: founder as string | undefined,
      root: tree(familyId, edgesFor([familyId]), founder),
    })),
  ];
  if (built.length < 2) return { root: built[0]?.root ?? null, versions: [] };

  // A version is named after the first family where it parts from the others («от Кубатиевых», «от Алборовых»),
  // or after its forefather when the ways up are the same («предок — Калок»).
  /*
   * Порядок версий по доверию (решение владельца 8.12.2026): прошения и документы XIX века
   * (Марзоев «Фамилии Осетии») выше монографий. Доверие версии — лучшее из её собственных связей:
   * своей «ветви от» и связи вершины с её предком. Равные по доверию остаются в прежнем порядке.
   */
  const trustOf = (claim: LineageClaim) => sourceTrust(cardById.get(sourceId(claim))?.source_title ?? "");
  const versionTrust = (item: { path: string[]; founder: string | undefined; own: string | undefined }) => {
    const top = item.path[item.path.length - 1] as string;
    const mine = [
      ...branchedFrom.filter((claim) => claim.subject_family_id === familyId && claim.object_family_id === item.path[1]),
      ...founderDescends.filter(
        (claim) =>
          (claim.subject_family_id === top && claim.object_ancestor_id === item.founder) ||
          (item.own !== undefined && claim.subject_family_id === familyId && claim.object_ancestor_id === item.own),
      ),
    ];
    return mine.length ? Math.min(...mine.map(trustOf)) : TRUST_MONOGRAPH;
  };
  const versions = built
    .filter(
      (item): item is { path: string[]; founder: string | undefined; own: string | undefined; root: LineageNode } =>
        item.root !== null,
    )
    .map((item, index) => ({ item, index, trust: versionTrust(item) }))
    .sort((a, b) => a.trust - b.trust || a.index - b.index)
    .map(({ item }) => item)
    .map(({ path, founder, own: alone, root }) => {
      if (alone) return { label: `предок ${ancestorById.get(alone)?.name}`, root };
      const at = path.findIndex((id, i) => i > 0 && !built.every((other) => other.path[i] === id));
      if (at < 0 && founder) return { label: `предок ${ancestorById.get(founder)?.name}`, root };
      const parent = path[at > 0 ? at : 1] as string;
      return { label: fromFamily(nameOf(parent)), root };
    })
    // Те же люди и фамилии, только корнем выбран другой брат (Парнауаз и Реваз у Тулоевых): одна версия.
    .filter((version, index, all) => all.findIndex((other) => sameNodes(other.root, version.root)) === index);
  return { root: versions[0]?.root ?? null, versions: versions.length > 1 ? versions : [] };
}

/** Every family that already stands in the sourced tree. */
/** Путь от корня до фамилии страницы: версия родства нужна, только если он другой (боковые ветви не в счёт). */
function mainLine(root: LineageNode): LineageNode[] {
  const walk = (node: LineageNode): LineageNode[] | null => {
    if (node.current) return [node];
    for (const child of node.children) {
      const rest = walk(child);
      if (rest) return [node, ...rest];
    }
    return null;
  };
  return walk(root) ?? [root];
}
function shape(root: LineageNode): string {
  const walk = (node: LineageNode): string[] | null => {
    const here = `${node.kind}:${node.slug ?? node.name}`;
    if (node.current) return [here];
    for (const child of node.children) {
      const rest = walk(child);
      if (rest) return [here, ...rest];
    }
    return null;
  };
  return (walk(root) ?? [`${root.kind}:${root.slug ?? root.name}`]).join(">");
}

/**
 * Расходящееся родство предков (решение владельца 8.12.2026): у предка два отца по разным источникам
 * (Тазарет — сын Мизура, Марзоев, с. 220, или Рувасона, с. 233) или один источник называет его сыном,
 * другой братом того же человека (Кундух — сын Тулата или брат). Каждое прочтение — версия схемы;
 * основная по порядку доверия источников, при равенстве — первая по странице.
 * Возвращает для каждого расхождения прочтения: какие связи в этом прочтении не учитываются.
 */
function kinshipConflicts(
  claims: LineageClaim[],
  trustOf: (claim: LineageClaim) => number,
): { kid: string; readings: Set<string>[] }[] {
  const between = (a: string, b: string) => (c: LineageClaim) =>
    (c.subject_ancestor_id === a && c.object_ancestor_id === b) || (c.subject_ancestor_id === b && c.object_ancestor_id === a);
  const fatherLinks = claims.filter((c) => c.relation === "descends_from" && c.subject_ancestor_id && c.object_ancestor_id);
  const siblingLinks = claims.filter((c) => c.relation === "sibling_of" && c.subject_ancestor_id && c.object_ancestor_id);
  const order = (groups: LineageClaim[][]) =>
    groups
      .map((group, index) => ({ group, index, trust: Math.min(...group.map(trustOf)) }))
      .sort((a, b) => a.trust - b.trust || a.index - b.index)
      .map(({ group }) => group);
  const conflicts: { kid: string; readings: Set<string>[] }[] = [];
  const kids = [...new Set(fatherLinks.map((c) => c.subject_ancestor_id as string))];
  for (const kid of kids) {
    const byFather = new Map<string, LineageClaim[]>();
    for (const c of fatherLinks.filter((c) => c.subject_ancestor_id === kid))
      byFather.set(c.object_ancestor_id as string, [...(byFather.get(c.object_ancestor_id as string) ?? []), c]);
    // Два отца: в каждом прочтении остаётся связь с одним из них.
    if (byFather.size > 1) {
      const groups = order([...byFather.values()]);
      conflicts.push({ kid, readings: groups.map((keep) => new Set(groups.filter((g) => g !== keep).flat().map((c) => c.id))) });
    }
    // Сын и брат одного человека: прочтение «сын» и прочтение «брат».
    for (const [father, sonOf] of byFather) {
      const brotherOf = siblingLinks.filter(between(kid, father));
      if (!brotherOf.length) continue;
      const groups = order([sonOf, brotherOf]);
      conflicts.push({ kid, readings: groups.map((keep) => new Set((keep === sonOf ? brotherOf : sonOf).map((c) => c.id))) });
    }
  }
  return conflicts;
}

/**
 * Прямая связь с предком, который уже стоит в цепочке другой версии (Бесоловы «от Габа», с. 81, и цепочка
 * Габа → Кусагон → … → Бесол, с. 82), — сокращение цепочки, своей версии не даёт (pravila, п. 3).
 */
function withoutShortcuts(lineage: Lineage): Lineage {
  if (lineage.versions.length < 2) return lineage;
  // Предок в центре группы («group:id») и тот же предок узлом («ancestor:id») — один человек.
  const lines = lineage.versions.map((version) =>
    mainLine(version.root).map((node) => node.key.replace(/^(ancestor|group):/, "ancestor:")),
  );
  const kept = lineage.versions.filter((_, i) => {
    const mine = lines[i]!;
    // Только прямая связь «фамилия от предка» (линия из двух узлов): разные фамилии-родители — настоящие версии.
    return !lines.some(
      (other, j) =>
        j !== i && mine.length === 2 && mine[0]!.startsWith("ancestor:") && other.length > mine.length && other[0] === mine[0] && mine.every((key) => other.includes(key)),
    );
  });
  if (kept.length === lineage.versions.length) return lineage;
  if (kept.length < 2) return { root: kept[0]!.root, versions: [] };
  return { root: kept[0]!.root, versions: kept };
}

/** «Воспоминания С. С. Суанова, семейный архив · по семейному преданию Суановых» → «по семейному преданию Суановых». */
export function traditionCaption(sourceTitle: string) {
  return sourceTitle.match(/по семейному преданию [^,·;]+/i)?.[0]?.trim() ?? "по семейному преданию";
}

/**
 * Семейное предание (решение владельца 9.12.2026) — всегда следующая версия после книг, никогда основная.
 * Схема по книгам строится без связей предания. Версия предания добавляется только фамилии, которая сама
 * идёт от предка, названного в предании (Суановы от Суана, Дауровы от Даура, Цаллаговы от Цаллага).
 * В ней не учитываются связи «брат» из книг с предками, которых предание не называет (Мисик у Гутнова,
 * в предании на его месте Мальсаг): книга и предание — два прочтения, не одно смешанное.
 */
export function buildLineage(
  familyId: string,
  claims: LineageClaim[],
  ancestors: LineageAncestor[],
  families: LineageFamily[],
  cards: LineageCard[],
): Lineage {
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const titleOf = (claim: LineageClaim) => cardById.get(claim.source_card_id ?? claim.source_document_id ?? "")?.source_title ?? "";
  // Отдельная ветвь рода (решение владельца 9.12.2026: дигорские Абаевы от Баслука): связь с пометкой
  // «ветвь: …» идёт своей версией с подписью, родство с остальной фамилией не утверждается, в анонс не попадает.
  const branchOf = (claim: LineageClaim) => claim.reason?.match(/^ветвь:\s*(.+)$/i)?.[1]?.trim() ?? null;
  const branchClaims = claims.filter((claim) => claim.subject_family_id === familyId && branchOf(claim));
  if (branchClaims.length) {
    const rest = buildLineage(familyId, claims.filter((claim) => !branchClaims.includes(claim)), ancestors, families, cards);
    const branches = [...new Set(branchClaims.map((claim) => branchOf(claim)!))].flatMap((name) => {
      const own = branchClaims.filter((claim) => branchOf(claim) === name);
      const built = buildBooks(familyId, own, ancestors, families, cards);
      const root = built.versions[0]?.root ?? built.root;
      if (!root) return [];
      const source = titleOf(own[0]!);
      const page = own[0]!.page;
      return [{ label: name, root, branch: name, basis: { source, page } } as LineageVersion];
    });
    const restVersions: LineageVersion[] = rest.versions.length ? rest.versions : rest.root ? [{ label: "", root: rest.root }] : [];
    if (!branches.length) return rest;
    return { root: rest.root, versions: [...restVersions, ...branches] };
  }
  const tradition = claims.filter((claim) => sourceTrust(titleOf(claim)) === TRUST_TRADITION);
  if (!tradition.length) return buildBooks(familyId, claims, ancestors, families, cards);
  const books = claims.filter((claim) => !tradition.includes(claim));
  const base = buildBooks(familyId, books, ancestors, families, cards);
  const told = new Set(tradition.flatMap((claim) => [claim.subject_ancestor_id, claim.object_ancestor_id]).filter((id): id is string => !!id));
  const fromTold = claims.some(
    (claim) => claim.relation === "descends_from" && claim.subject_family_id === familyId && told.has(claim.object_ancestor_id ?? ""),
  );
  const baseVersions: LineageVersion[] = base.versions.length ? base.versions : base.root ? [{ label: "", root: base.root }] : [];
  if (!fromTold || !baseVersions.length) return base;
  const notTold = (id: string | null) => !!id && !told.has(id);
  const kept = books.filter(
    (claim) =>
      !(claim.relation === "sibling_of" && claim.subject_ancestor_id && claim.object_ancestor_id &&
        (notTold(claim.subject_ancestor_id) !== notTold(claim.object_ancestor_id))),
  );
  const told_ = buildBooks(familyId, [...kept, ...tradition], ancestors, families, cards);
  const root = told_.versions[0]?.root ?? told_.root;
  if (!root || baseVersions.some((version) => shape(version.root) === shape(root))) return base;
  const caption = traditionCaption(titleOf(tradition[0]!));
  const versions: LineageVersion[] = [
    ...baseVersions.map((version, index) => ({ ...version, label: version.label || `по книгам ${index + 1}` })),
    { label: caption, root, basis: { source: caption, page: null }, tradition: true },
  ];
  return { root: versions[0]!.root, versions };
}

function buildBooks(
  familyId: string,
  claims: LineageClaim[],
  ancestors: LineageAncestor[],
  families: LineageFamily[],
  cards: LineageCard[],
): Lineage {
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const trustOf = (claim: LineageClaim) =>
    sourceTrust(cardById.get(claim.source_card_id ?? claim.source_document_id ?? "")?.source_title ?? "");
  const conflicts = kinshipConflicts(claims, trustOf);
  if (!conflicts.length) return withoutShortcuts(buildOne(familyId, claims, ancestors, families, cards));
  const without = (drop: Set<string>) => claims.filter((claim) => !drop.has(claim.id));
  // Основное прочтение: в каждом расхождении — первое по доверию.
  const mainDrop = new Set(conflicts.flatMap(({ readings }) => [...readings[0]!]));
  const main = withoutShortcuts(buildOne(familyId, without(mainDrop), ancestors, families, cards));
  const versions: LineageVersion[] = main.versions.length
    ? [...main.versions]
    : main.root
      ? [{ label: "", root: main.root }]
      : [];
  const seen = new Set(versions.map((version) => shape(version.root)));
  // Основное прочтение подписывается спорной связью, если версия родства одна (Кундух сын Тулата, «Тагаурские князья»).
  if (versions.length === 1 && conflicts.length === 1) {
    const { readings } = conflicts[0]!;
    const keptMain = claims.find((claim) => readings.slice(1).some((r) => r.has(claim.id)) && !readings[0]!.has(claim.id));
    const card = keptMain && cardById.get(keptMain.source_card_id ?? keptMain.source_document_id ?? "");
    if (card) versions[0] = { ...versions[0]!, basis: { source: card.source_title ?? "", page: keptMain!.page } };
  }
  conflicts.forEach(({ kid, readings }, at) => {
    for (const reading of readings.slice(1)) {
      // Остальные расхождения в основном прочтении, это — в другом.
      const drop = new Set([
        ...conflicts.flatMap((other, i) => (i === at ? [] : [...other.readings[0]!])),
        ...reading,
      ]);
      const other = buildOne(familyId, without(drop), ancestors, families, cards);
      const roots = other.versions.length ? other.versions : other.root ? [{ label: "", root: other.root }] : [];
      const kept = claims.find((claim) => !drop.has(claim.id) && readings.some((r) => r.has(claim.id)));
      const card = kept && cardById.get(kept.source_card_id ?? kept.source_document_id ?? "");
      for (const version of roots) {
        const key = shape(version.root);
        // Версия родства показывает сам спорный предок на линии фамилии; иначе это побочный след прочтения.
        const onLine = mainLine(version.root).some((node) => node.key === `ancestor:${kid}` || node.key === `group:${kid}`);
        if (!onLine || seen.has(key) || versions.length >= MAX_VERSIONS) continue;
        seen.add(key);
        versions.push(card ? { ...version, basis: { source: card.source_title ?? "", page: kept!.page } } : version);
      }
    }
  });
  if (versions.length < 2) return { root: versions[0]?.root ?? main.root, versions: [] };
  const pruned = withoutShortcuts({ root: versions[0]!.root, versions });
  if (pruned.versions.length < 2) return pruned;
  // Подпись версии — ключ кнопки: у версий родства она своя («другое родство 2»).
  const used = new Set<string>();
  const labelled = pruned.versions.map((version, index) => {
    let label = version.label || `другое родство ${index + 1}`;
    if (used.has(label)) label = `${label} (${index + 1})`;
    used.add(label);
    return { ...version, label };
  });
  return { root: labelled[0]!.root, versions: labelled };
}

export function lineageNames(lineage: Lineage): Set<string> {
  const names = new Set<string>();
  const walk = (node: LineageNode) => {
    if (node.kind === "family") names.add(node.name);
    node.children.forEach(walk);
  };
  if (lineage.versions.length) lineage.versions.forEach((version) => walk(version.root));
  else if (lineage.root) walk(lineage.root);
  return names;
}

export type RelatedFamily = { name: string; slug: string; stub: boolean; evidence: Evidence[] };

/**
 * «Родственные фамилии» of one family: only approved related_unspecified claims whose source is public,
 * one entry per related family with every source that names the pair. Old free-text related names
 * in family_details are not used here; they stay in the database as hints for the scanner.
 */
export function relatedFamilies(
  familyId: string,
  claims: LineageClaim[],
  families: LineageFamily[],
  cards: LineageCard[],
): RelatedFamily[] {
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const familyById = new Map(families.map((family) => [family.id, family]));
  const byFamily = new Map<string, Evidence[]>();
  for (const claim of claims) {
    if (
      claim.relation !== "related_unspecified" ||
      !claim.subject_family_id ||
      !claim.object_family_id
    )
      continue;
    const card = cardById.get(claim.source_card_id ?? claim.source_document_id ?? "");
    if (!card) continue;
    const other =
      claim.subject_family_id === familyId
        ? claim.object_family_id
        : claim.object_family_id === familyId
          ? claim.subject_family_id
          : null;
    if (!other || other === familyId || !familyById.has(other)) continue;
    byFamily.set(other, [
      ...(byFamily.get(other) ?? []),
      { claimId: claim.id, quote: claim.quote, page: claim.page, card },
    ]);
  }
  return [...byFamily]
    .map(([id, evidence]) => {
      const family = familyById.get(id) as LineageFamily;
      return { name: family.name, slug: family.slug, stub: Boolean(family.is_stub), evidence };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));
}
