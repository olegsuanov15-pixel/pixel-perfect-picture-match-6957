import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { Evidence, Lineage, LineageNode } from "@/lib/lineage";
import {
  CENTER,
  familyGenitive,
  nodeRadius,
  personGenitive,
  radialLayout,
  radialViewBox,
  rodoTree,
  topDownLayout,
  type FamilyPlace,
  type Label,
  type Placed,
  type RodoNode,
  type RodoTree,
  type TreePlaced,
} from "@/lib/rodoslovnaya";
import { demoLine, LINEAGE_DEMO } from "@/lib/rodoslovnaya-demo";
import { sourceKind } from "@/lib/surname-rules";

/* Цвета макета docs/design/rodoslovnaya-vkladka-maket.html. */
const C = {
  ink: "#1F1D1A",
  muted: "#6B665D",
  main: "#8E2A25",
  branch: "#B9766F",
  brother: "#A79E8E",
  stub: "#C9C0AF",
  ring: "#E5DED0",
  card: "#FBF8F2",
  center: "#2B2A26",
  you: "#E3A93A",
};

/** Подпись центра (в макете 11 px) уменьшается, чтобы влезть в кружок r=26. */
const centerFont = (text: string) =>
  Math.min(11, Math.floor((46 / (text.length * 0.62)) * 10) / 10);

type RelatedLink = { name: string; slug: string; evidence: Evidence[] };

const nodeFill = (role: RodoNode["role"]) =>
  ({
    main: C.main,
    branch: C.branch,
    brother: C.brother,
    stub: "#FFFFFF",
    unknown: C.card,
    person: C.main,
    you: C.you,
  })[role];

/** Подпись узла по лучу; ссылка на фамилию, если у узла есть страница. */
function NodeText({ label, onOpen }: { label: Label; onOpen: (slug: string) => void }) {
  const size =
    label.role === "main" || label.role === "you"
      ? 15
      : label.role === "branch"
        ? 13
        : label.role === "unknown"
          ? 12
          : 14;
  const weight =
    label.role === "main" || label.role === "you" ? 800 : label.role === "unknown" ? 600 : 700;
  const fill = label.role === "main" ? C.main : label.role === "unknown" ? C.muted : C.ink;
  const nameStyle = { font: `${weight} ${size}px Manrope, sans-serif`, fill };
  const subStyle = { font: "500 12px Manrope, sans-serif", fill: C.muted };
  const sub = label.role === "you" ? "это вы" : label.sub;
  const text = label.stacked ? (
    <>
      <text x={label.x} y={label.y} textAnchor={label.anchor} style={nameStyle}>
        {label.name}
      </text>
      {sub && (
        <text x={label.x} y={label.y + 15} textAnchor={label.anchor} style={subStyle}>
          {sub}
        </text>
      )}
    </>
  ) : (
    <text x={label.x} y={label.y} textAnchor={label.anchor} style={nameStyle}>
      {label.name}
      {sub && <tspan style={{ fontWeight: 500, fontSize: 12, fill: C.muted }}> {sub}</tspan>}
    </text>
  );
  if (!label.slug) return text;
  const slug = label.slug;
  return (
    <a
      href={`/surname/${encodeURIComponent(slug)}`}
      className="rodo-svg-link"
      onClick={(event) => {
        event.preventDefault();
        onOpen(slug);
      }}
    >
      {text}
    </a>
  );
}

function CircleView({ tree, onOpen }: { tree: RodoTree; onOpen: (slug: string) => void }) {
  const { placed, labels } = useMemo(() => radialLayout(tree), [tree]);
  const view = radialViewBox(placed, labels);
  const ring = placed.length
    ? Math.max(...placed.map((p) => Math.hypot(p.x - CENTER.x, p.y - CENTER.y) / p.depth))
    : 56;
  const from = (p: Placed) => (p.parent ? { x: p.parent.x, y: p.parent.y } : CENTER);
  const by = (roles: RodoNode["role"][]) => placed.filter((p) => roles.includes(p.node.role));
  const userLine = placed.filter(
    (p) => p.node.role === "unknown" || p.node.role === "person" || p.node.role === "you",
  );
  const labelOf = (key: string) => labels.find((label) => label.key === key);
  const draw = (roles: RodoNode["role"][]) =>
    labels
      .filter((label) => roles.includes(label.role))
      .map((label) => <NodeText key={label.key} label={label} onOpen={onOpen} />);
  return (
    <svg
      viewBox={`0 ${view.top} 760 ${view.height}`}
      className="rodo-svg"
      role="img"
      aria-label={`Круг рода: ${tree.center}, ${placed
        .filter((p) => p.node.role !== "stub")
        .map((p) => p.node.name)
        .join(", ")}`}
    >
      <g fill="none" stroke={C.ring} strokeWidth="1">
        {[1, 2, 3, 4, 5, 6].map((k) => (
          <circle key={k} cx={CENTER.x} cy={CENTER.y} r={ring * k} />
        ))}
      </g>
      <g stroke={C.brother} strokeWidth="2" fill="none">
        {by(["brother"]).map((p) => (
          <path key={p.node.key} d={`M${from(p).x} ${from(p).y}L${p.x} ${p.y}`} />
        ))}
      </g>
      <g stroke={C.stub} strokeWidth="1.5" strokeDasharray="4 4" fill="none">
        {by(["stub"]).map((p) => (
          <path key={p.node.key} d={`M${from(p).x} ${from(p).y}L${p.x} ${p.y}`} />
        ))}
      </g>
      <g fill="#FFFFFF" stroke={C.stub} strokeWidth="1.5">
        {by(["stub"]).map((p) => (
          <circle key={p.node.key} cx={p.x} cy={p.y} r="6" />
        ))}
      </g>
      <g fill={C.brother}>
        {by(["brother"]).map((p) => (
          <circle key={p.node.key} cx={p.x} cy={p.y} r={nodeRadius("brother")} />
        ))}
      </g>
      {draw(["brother"])}
      {by(["main"]).map((p) => (
        <path
          key={`line:${p.node.key}`}
          d={`M${CENTER.x} ${CENTER.y}L${p.x} ${p.y}`}
          stroke={C.main}
          strokeWidth="3"
          fill="none"
        />
      ))}
      <g stroke={C.branch} strokeWidth="2.5" fill="none">
        {by(["branch"]).map((p) => (
          <path
            key={p.node.key}
            d={`M${from(p).x} ${from(p).y}L${p.x} ${p.y}`}
            stroke={p.parent ? C.branch : C.branch}
          />
        ))}
      </g>
      <g fill={C.branch}>
        {by(["branch"]).map((p) => (
          <circle key={p.node.key} cx={p.x} cy={p.y} r="8" />
        ))}
      </g>
      {draw(["branch"])}
      {userLine.map((p) => {
        const dashed = p.node.role === "unknown" || p.parent?.node.role === "unknown";
        return (
          <path
            key={`line:${p.node.key}`}
            d={`M${from(p).x} ${from(p).y}L${p.x} ${p.y}`}
            stroke={C.main}
            strokeWidth="3"
            strokeDasharray={dashed ? "4 5" : undefined}
            fill="none"
          />
        );
      })}
      {by(["unknown"]).map((p) => (
        <circle
          key={p.node.key}
          cx={p.x}
          cy={p.y}
          r="8"
          fill={C.card}
          stroke={C.main}
          strokeWidth="2"
          strokeDasharray="3 3"
        />
      ))}
      {draw(["unknown"])}
      <g fill={C.main}>
        {by(["person"]).map((p) => (
          <circle key={p.node.key} cx={p.x} cy={p.y} r="8" />
        ))}
      </g>
      {draw(["person"])}
      {by(["you"]).map((p) => (
        <circle
          key={p.node.key}
          cx={p.x}
          cy={p.y}
          r="12"
          fill={C.you}
          stroke={C.main}
          strokeWidth="3"
        />
      ))}
      {draw(["you"])}
      {by(["main"]).map((p) => (
        <circle key={p.node.key} cx={p.x} cy={p.y} r="13" fill={C.main} />
      ))}
      {by(["main"]).map((p) => {
        const label = labelOf(p.node.key);
        return label ? <NodeText key={label.key} label={label} onOpen={onOpen} /> : null;
      })}
      <circle cx={CENTER.x} cy={CENTER.y} r="26" fill={C.center} />
      <text
        x={CENTER.x}
        y={CENTER.y + 4}
        textAnchor="middle"
        style={{ font: `700 ${centerFont(tree.center)}px Manrope, sans-serif`, fill: "#FFFFFF" }}
      >
        {tree.center}
      </text>
    </svg>
  );
}

/** Те же данные деревом: поколения строками, горизонтальная прокрутка внутри карточки. */
function TreeView({ tree, onOpen }: { tree: RodoTree; onOpen: (slug: string) => void }) {
  const { root, placed, width, height } = useMemo(() => topDownLayout(tree), [tree]);
  const scroller = useRef<HTMLDivElement>(null);
  // Широкое дерево открывается на главной ветви (там и личная линия).
  const focusX = placed.find((p) => p.node?.role === "main")?.x ?? root.x;
  useEffect(() => {
    const box = scroller.current;
    if (box && box.scrollWidth > box.clientWidth)
      box.scrollLeft = Math.max(0, focusX - box.clientWidth / 2);
  }, [focusX]);
  const at = (p: TreePlaced) => (p.parent ? p.parent : root);
  const edge = (p: TreePlaced) => {
    const parent = at(p);
    // Развилка сразу над поколением детей, ниже подписи родителя.
    const midY = p.y - 24;
    // Ствол начинается под подписью родителя, чтобы не перечёркивать её.
    const under = parent.node
      ? parent.y + nodeRadius(parent.node.role) + (parent.node.sub ? 38 : 24)
      : parent.y;
    const start =
      parent.node && under < midY ? `M${parent.x} ${under}` : `M${parent.x} ${parent.y}`;
    return `${start}L${parent.x} ${midY}L${p.x} ${midY}L${p.x} ${p.y}`;
  };
  const role = (p: TreePlaced) => p.node?.role ?? "main";
  const stroke = (p: TreePlaced) => {
    const r = role(p);
    if (r === "stub") return { stroke: C.stub, strokeWidth: 1.5, strokeDasharray: "4 4" };
    if (r === "brother") return { stroke: C.brother, strokeWidth: 2 };
    if (r === "branch") return { stroke: C.branch, strokeWidth: 2.5 };
    const dashed = r === "unknown" || p.parent?.node?.role === "unknown";
    return { stroke: C.main, strokeWidth: 3, ...(dashed ? { strokeDasharray: "4 5" } : {}) };
  };
  return (
    <div className="rodo-tree-scroll" ref={scroller}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="rodo-tree-svg"
        role="img"
        aria-label={`Родословная сверху вниз: ${tree.center}`}
      >
        <g fill="none">
          {placed.map((p) => (
            <path key={`e:${p.node?.key}`} d={edge(p)} {...stroke(p)} />
          ))}
        </g>
        {placed.map((p) => {
          const node = p.node as RodoNode;
          const r = nodeRadius(node.role);
          const circle =
            node.role === "stub" ? (
              <circle cx={p.x} cy={p.y} r={r} fill="#FFFFFF" stroke={C.stub} strokeWidth="1.5" />
            ) : node.role === "unknown" ? (
              <circle
                cx={p.x}
                cy={p.y}
                r={r}
                fill={C.card}
                stroke={C.main}
                strokeWidth="2"
                strokeDasharray="3 3"
              />
            ) : node.role === "you" ? (
              <circle cx={p.x} cy={p.y} r={r} fill={C.you} stroke={C.main} strokeWidth="3" />
            ) : (
              <circle cx={p.x} cy={p.y} r={r} fill={nodeFill(node.role)} />
            );
          if (node.role === "stub") return <g key={node.key}>{circle}</g>;
          const label: Label = {
            key: node.key,
            x: p.x,
            y: p.y + r + 17,
            anchor: "middle",
            name: node.name,
            sub: node.sub,
            stacked: true,
            role: node.role,
            slug: node.slug,
            box: { x0: 0, y0: 0, x1: 0, y1: 0 },
          };
          return (
            <g key={node.key}>
              {circle}
              <NodeText label={label} onOpen={onOpen} />
            </g>
          );
        })}
        <circle cx={root.x} cy={root.y} r="26" fill={C.center} />
        <text
          x={root.x}
          y={root.y + 4}
          textAnchor="middle"
          style={{ font: `700 ${centerFont(tree.center)}px Manrope, sans-serif`, fill: "#FFFFFF" }}
        >
          {tree.center}
        </text>
      </svg>
    </div>
  );
}

function Legend({ tree, demo }: { tree: RodoTree; demo: boolean }) {
  const roles = new Set<string>();
  const walk = (node: RodoNode) => {
    roles.add(node.role);
    node.children.forEach(walk);
  };
  tree.root.forEach(walk);
  const items: { key: string; label: string; dot: React.CSSProperties }[] = [];
  const main = tree.mainFamily ?? tree.mainAncestor;
  if (roles.has("main") && main)
    items.push({
      key: "main",
      label: demo && roles.has("you") ? `${main} и ваша линия` : main,
      dot: { background: C.main },
    });
  const branchOf = main && roles.has("main") ? main : tree.rootFamily;
  if (roles.has("branch") && branchOf)
    items.push({
      key: "branch",
      label: `Фамилии от ${familyGenitive(branchOf)}`,
      dot: { background: C.branch },
    });
  if (roles.has("brother"))
    items.push({
      key: "brother",
      label:
        tree.ringOneAncestors && tree.mainAncestor
          ? `Фамилии братьев ${personGenitive(tree.mainAncestor)}`
          : `Другие ветви от ${tree.center}`,
      dot: { background: C.brother },
    });
  if (roles.has("stub") || roles.has("unknown"))
    items.push({
      key: "unknown",
      label: "Пока неизвестно",
      dot: { border: `1.5px dashed ${C.main}` },
    });
  return (
    <div className="rodo-legend">
      {items.map((item) => (
        <span key={item.key}>
          <span className="rodo-dot" style={item.dot} />
          {item.label}
        </span>
      ))}
    </div>
  );
}

/** «Моя линия»: тестовые данные из макета, только в превью. */
function MyLine({ anchorNote }: { anchorNote: string }) {
  const people = [...demoLine.people].reverse();
  return (
    <div className="rodo-card rodo-myline">
      <h3>Моя линия</h3>
      <p className="rodo-card-lede">
        От вас к {personGenitive(demoLine.anchor).replace(/а$/, "у")}
      </p>
      {people.map((person, index) => {
        const you = index === 0;
        const dashed = index === people.length - 1;
        return (
          <div key={person.short} className="rodo-step">
            <div className="rodo-step-rail">
              <span
                className="rodo-step-dot"
                style={
                  you
                    ? { background: C.you, border: `2px solid ${C.main}` }
                    : { background: C.main }
                }
              />
              <span className={dashed ? "rodo-step-line is-dashed" : "rodo-step-line"} />
            </div>
            <div className="rodo-step-body">
              <div className="rodo-step-name">{person.short}</div>
              <div className="rodo-step-note">
                {you ? demoLine.place : (person.note ?? "[годы жизни]")}
              </div>
              {person.archive && <span className="rodo-archive">Архивная запись</span>}
            </div>
          </div>
        );
      })}
      <div className="rodo-step">
        <div className="rodo-step-rail">
          <span className="rodo-step-dot" style={{ border: `2px dashed ${C.main}` }} />
          <span className="rodo-step-line is-dashed" />
        </div>
        <div className="rodo-step-body">
          <div className="rodo-step-name is-muted">
            {demoLine.unknownGenerations ?? "[N]"} поколений
          </div>
        </div>
      </div>
      <div className="rodo-step">
        <div>
          <span className="rodo-step-dot is-block" style={{ background: C.main }} />
        </div>
        <div>
          <div className="rodo-step-name is-root">{demoLine.anchor}</div>
          <div className="rodo-step-note">{anchorNote}</div>
        </div>
      </div>
      <a href="#" className="rodo-primary" onClick={(event) => event.preventDefault()}>
        Добавить предка
      </a>
    </div>
  );
}

function Kinship() {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <div className="rodo-card rodo-kinship">
      <div className="rodo-kinship-head">
        <span className="rodo-dot is-small" style={{ background: C.main }} />
        <h3>Возможное родство</h3>
      </div>
      <p>
        {demoLine.kinship.family} из {demoLine.kinship.city} может быть вашим дальним родственником
        по линии {personGenitive(demoLine.anchor)}.
      </p>
      <div className="rodo-kinship-actions">
        <a href="#" className="rodo-dark" onClick={(event) => event.preventDefault()}>
          Посмотреть
        </a>
        <button type="button" onClick={() => setHidden(true)}>
          Скрыть
        </button>
      </div>
    </div>
  );
}

type RootCard = { key: string; name: string; slug: string; sub: string; color: string };

/** «Фамилии одного корня»: все фамилии схемы, кроме этой; сначала братья, затем ветви. */
function rootCards(
  tree: RodoTree,
  ownSlug: string,
  places: Map<string, FamilyPlace>,
  place: (slug: string) => string,
): RootCard[] {
  const cards: RootCard[] = [];
  const main = tree.mainFamily;
  const visit = (node: RodoNode, parent: RodoNode | null, ring: RodoNode) => {
    if (node.slug && node.slug !== ownSlug && node.role !== "stub") {
      const village = place(node.slug);
      const parts = [village];
      if (node.role === "brother")
        parts.push(
          tree.ringOneAncestors && tree.mainAncestor
            ? `братья ${personGenitive(tree.mainAncestor)}`
            : `от ${familyGenitive(tree.center)}`,
        );
      else if (node.role === "branch") {
        const parentFamily = parent?.slug ? (parent.role === "main" ? main : parent.name) : null;
        if (parentFamily && parentFamily !== main) parts.push(`от ${familyGenitive(parentFamily)}`);
        if (main) parts.push(`от ${familyGenitive(main)}`);
        else if (tree.rootFamily) parts.push(`от ${familyGenitive(tree.rootFamily)}`);
      }
      const color =
        node.role === "brother" ? C.brother : node.role === "branch" ? C.branch : C.main;
      cards.push({
        key: node.key,
        name: node.role === "main" && main ? main : node.name,
        slug: node.slug,
        sub: parts.filter(Boolean).join(" · "),
        color,
      });
    }
    node.children.forEach((child) => visit(child, node, ring));
  };
  for (const node of tree.root) if (node.role === "brother") visit(node, null, node);
  for (const node of tree.root) if (node.role !== "brother") visit(node, null, node);
  void places;
  return cards;
}

function SourcePlate({ evidence }: { evidence: Evidence[] }) {
  const [open, setOpen] = useState(false);
  const bySource = new Map<string, Evidence[]>();
  for (const item of evidence)
    bySource.set(item.card.id, [...(bySource.get(item.card.id) ?? []), item]);
  const sources = [...bySource.values()].sort((a, b) => b.length - a.length);
  const lead = sources[0]?.[0];
  if (!lead) return null;
  const title = lead.card.source_title || "Источник";
  const pageText = lead.page && !title.includes(`с. ${lead.page}`) ? `, с. ${lead.page}` : "";
  return (
    <>
      <section className="rodo-plate">
        <span className="rodo-plate-badge">Версия · не окончательный факт</span>
        <span className="rodo-plate-text">
          Связи между фамилиями по источнику: {title}
          {pageText}
        </span>
        <a
          href="#rodo-sources"
          className="rodo-plate-link"
          aria-expanded={open}
          onClick={(event) => {
            event.preventDefault();
            setOpen((value) => !value);
          }}
        >
          Все версии и источники ({sources.length})
        </a>
      </section>
      {open && (
        <ul id="rodo-sources" className="rodo-sources">
          {sources.map((list) => {
            const card = list[0]!.card;
            const kind = sourceKind(card);
            return (
              <li key={card.id}>
                <span className="lineage-evidence-kind">
                  {kind.label}
                  {kind.uncertain && " · не окончательный факт"}
                </span>
                <p>
                  {card.source_url ? (
                    <a href={card.source_url} target="_blank" rel="noreferrer">
                      {card.source_title || "Источник"}
                    </a>
                  ) : (
                    card.source_title || "Источник"
                  )}
                </p>
                {[...new Map(list.map((item) => [item.quote, item])).values()].map((item) => (
                  <blockquote key={item.claimId}>
                    «{item.quote}»
                    {item.page && !(card.source_title ?? "").includes(`с. ${item.page}`)
                      ? ` (с. ${item.page})`
                      : ""}
                  </blockquote>
                ))}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export function RodoslovnayaTab({
  familySlug,
  lineage,
  places,
  related,
}: {
  familySlug: string;
  lineage: Lineage;
  places: Map<string, FamilyPlace>;
  related: RelatedLink[];
}) {
  const navigate = useNavigate();
  const [view, setView] = useState<"circle" | "tree">("circle");
  const [version, setVersion] = useState(0);
  const roots: LineageNode[] = lineage.versions.length
    ? lineage.versions.map((item) => item.root)
    : lineage.root
      ? [lineage.root]
      : [];
  const root = roots[Math.min(version, roots.length - 1)] ?? null;
  const tree = useMemo(
    () => (root ? rodoTree(root, places, LINEAGE_DEMO ? demoLine : null) : null),
    [root, places],
  );
  const demo =
    LINEAGE_DEMO &&
    Boolean(tree?.root.some((node) => node.role === "main" && node.name === demoLine.anchor));
  const open = (slug: string) =>
    void navigate({ to: "/surname/$slug", params: { slug }, search: { tab: "tree" } as never });
  const place = (slug: string) => {
    const value = places.get(slug);
    if (!value) return "";
    const villages = value.home_villages ?? [];
    return (villages[0] ?? value.region ?? "")
      .replace(/\([^)]*\)/g, "")
      .split(/\s+[—–-]\s+|[,;·]/)[0]!
      .trim();
  };
  const anchorNote = (() => {
    if (!tree) return "";
    const node = tree.root.find((item) => item.role === "main");
    const from = tree.center && tree.ringOneAncestors ? `из с. ${tree.center}` : "";
    return [from, node?.sub].filter(Boolean).join(", ");
  })();
  const cards = tree ? rootCards(tree, familySlug, places, place) : [];

  return (
    <div className="rodo">
      <div className="rodo-head">
        <div className="rodo-head-text">
          <h2>Родословная</h2>
          <p>
            Только по мужской линии. В центре общий корень, каждое кольцо это следующее поколение.
          </p>
        </div>
        <div className="rodo-switch" role="group" aria-label="Вид схемы">
          <button type="button" aria-pressed={view === "circle"} onClick={() => setView("circle")}>
            Круг рода
          </button>
          <button type="button" aria-pressed={view === "tree"} onClick={() => setView("tree")}>
            Сверху вниз
          </button>
        </div>
      </div>

      {roots.length > 1 && (
        <div className="rodo-switch rodo-versions" role="group" aria-label="Версии происхождения">
          {lineage.versions.map((item, index) => (
            <button
              key={item.label}
              type="button"
              aria-pressed={index === version}
              onClick={() => setVersion(index)}
            >
              Версия {index + 1}: {item.label}
            </button>
          ))}
        </div>
      )}

      <section className="rodo-main">
        <div className="rodo-figure">
          {tree ? (
            <>
              {view === "circle" ? (
                <CircleView tree={tree} onOpen={open} />
              ) : (
                <TreeView tree={tree} onOpen={open} />
              )}
              <Legend tree={tree} demo={demo} />
            </>
          ) : (
            <p className="rodo-empty">Пока нет данных — дополните историю</p>
          )}
        </div>
        {demo && (
          <aside className="rodo-aside">
            <MyLine anchorNote={anchorNote} />
            <Kinship />
          </aside>
        )}
      </section>

      {cards.length > 0 && (
        <section>
          <h3 className="rodo-section-title">Фамилии одного корня</h3>
          <div className="rodo-grid">
            {cards.map((card) => (
              <Link
                key={card.key}
                to="/surname/$slug"
                params={{ slug: card.slug }}
                search={{ tab: "tree" } as never}
                className="rodo-family"
              >
                <span className="rodo-dot" style={{ background: card.color }} />
                <span className="rodo-family-text">
                  <span className="rodo-family-name">{card.name}</span>
                  {card.sub && <span className="rodo-family-sub">{card.sub}</span>}
                </span>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={C.main}
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </Link>
            ))}
          </div>
        </section>
      )}

      {related.length > 0 && (
        <section>
          <h3 className="rodo-section-title">Родственные фамилии</h3>
          <div className="rodo-grid">
            {related.map((item) => (
              <Link
                key={item.slug}
                to="/surname/$slug"
                params={{ slug: item.slug }}
                search={{ tab: "tree" } as never}
                className="rodo-family"
              >
                <span className="rodo-dot" style={{ background: C.brother }} />
                <span className="rodo-family-text">
                  <span className="rodo-family-name">{item.name}</span>
                  <span className="rodo-family-sub">
                    {[place(item.slug), "место в родословной не уточнено"]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={C.main}
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </Link>
            ))}
          </div>
        </section>
      )}

      {tree?.evidence.length || related.length ? (
        <SourcePlate
          evidence={[...(tree?.evidence ?? []), ...related.flatMap((item) => item.evidence)]}
        />
      ) : null}
    </div>
  );
}
