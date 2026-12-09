import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { safeReturnPath } from "@/lib/auth-flow";
import type { Evidence, Lineage, LineageNode } from "@/lib/lineage";
import {
  CENTER,
  familyGenitive,
  nodeRadius,
  radialBounds,
  radialLayout,
  radialViewBox,
  shortPlace,
  rodoTree,
  relatedTeaser,
  teaserSummary,
  versionsTeaser,
  unknownGenerations,
  topDownLayout,
  type FamilyPlace,
  type Label,
  type Placed,
  type RodoNode,
  type RodoTree,
  type TreePlaced,
} from "@/lib/rodoslovnaya";
import { useQuery } from "@tanstack/react-query";
import { useParticipant } from "@/hooks/use-participant";
import { LINE_SAVED_KEY, myLineQuery, personalLine } from "@/lib/my-line";
import { sourceKind } from "@/lib/surname-rules";
import { StorySubmission } from "./story-submission";
import { knownPlaceNames } from "@/data/village-places";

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
  // «вы здесь» — мелко после имени, как «это вы» в макете.
  const here = label.here ? (
    <tspan style={{ fontWeight: 500, fontSize: 12, fill: C.muted }}> вы здесь</tspan>
  ) : null;
  const text = label.stacked ? (
    <>
      <text x={label.x} y={label.y} textAnchor={label.anchor} style={nameStyle}>
        {label.name}
        {here}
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
  // Подсказка при наведении: откуда взято место (цитата связи или карточка фамилии).
  const titled =
    label.hint && sub ? (
      <g>
        <title>{label.hint}</title>
        {text}
      </g>
    ) : (
      text
    );
  if (!label.slug) return titled;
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
      {titled}
    </a>
  );
}

type RadialLayout = ReturnType<typeof radialLayout>;

/** Телефон: схема на всю ширину карточки, по умолчанию не мельче 12 px. */
const PHONE = "(max-width: 639px)";
const PAN_HEIGHT = 440;
const minLabelScale = (tree: RodoTree) => 12 / Math.min(12, centerFont(tree.center));

function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(PHONE);
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

type View = { s: number; x: number; y: number };

/**
 * Масштаб двумя пальцами и перетаскивание внутри карточки. Начальный масштаб `initial`
 * (подписи не мельче 12 px), в центре окна — точка `focus`; отдалить можно до схемы целиком.
 */
function PanZoom({
  width,
  height,
  initial,
  focus,
  label,
  children,
}: {
  width: number;
  height: number;
  initial: number;
  focus: { x: number; y: number };
  label: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [vw, setVw] = useState(0);
  const viewH = Math.min(PAN_HEIGHT, Math.ceil(height * initial));
  const [view, setView] = useState<View | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; mid: { x: number; y: number }; start: View } | null>(null);
  const moved = useRef(false);

  const minS = vw ? Math.min(initial, vw / width, viewH / height) : initial;
  const clamp = (s: number, x: number, y: number): View => {
    const scale = Math.max(minS, Math.min(3, s));
    const cw = width * scale;
    const ch = height * scale;
    return {
      s: scale,
      x: cw <= vw ? (vw - cw) / 2 : Math.min(0, Math.max(vw - cw, x)),
      y: ch <= viewH ? (viewH - ch) / 2 : Math.min(0, Math.max(viewH - ch, y)),
    };
  };

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setVw(element.clientWidth));
    observer.observe(element);
    setVw(element.clientWidth);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!vw) return;
    setView((current) =>
      current
        ? clamp(current.s, current.x, current.y)
        : clamp(initial, vw / 2 - focus.x * initial, viewH / 2 - focus.y * initial),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vw, width, height, initial]);

  const point = (event: React.PointerEvent) => {
    const rect = box.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const startPinch = () => {
    const [a, b] = [...pointers.current.values()];
    if (!a || !b || !view) return;
    gesture.current = {
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      start: view,
    };
  };

  return (
    <div
      ref={box}
      className="rodo-pan"
      style={{ height: viewH }}
      role="group"
      aria-label={`${label}. Масштаб двумя пальцами, схему можно двигать`}
      onPointerDown={(event) => {
        if (pointers.current.size === 0) moved.current = false;
        pointers.current.set(event.pointerId, point(event));
        if (pointers.current.size === 2) startPinch();
      }}
      onPointerMove={(event) => {
        const last = pointers.current.get(event.pointerId);
        if (!last || !view) return;
        const now = point(event);
        pointers.current.set(event.pointerId, now);
        if (pointers.current.size >= 2 && gesture.current) {
          const [a, b] = [...pointers.current.values()];
          const { dist, mid, start } = gesture.current;
          const s = Math.max(
            minS,
            Math.min(3, (start.s * Math.hypot(a!.x - b!.x, a!.y - b!.y)) / dist),
          );
          const center = { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
          // Точка схемы под пальцами остаётся под пальцами.
          const px = (mid.x - start.x) / start.s;
          const py = (mid.y - start.y) / start.s;
          moved.current = true;
          setView(clamp(s, center.x - px * s, center.y - py * s));
        } else if (pointers.current.size === 1) {
          const dx = now.x - last.x;
          const dy = now.y - last.y;
          if (Math.abs(dx) + Math.abs(dy) > 0) {
            if (!moved.current && Math.hypot(dx, dy) < 3) return;
            moved.current = true;
            setView(clamp(view.s, view.x + dx, view.y + dy));
          }
        }
      }}
      onPointerUp={(event) => {
        pointers.current.delete(event.pointerId);
        gesture.current = null;
        if (pointers.current.size === 2) startPinch();
      }}
      onPointerCancel={(event) => {
        pointers.current.delete(event.pointerId);
        gesture.current = null;
      }}
      onClickCapture={(event) => {
        // После перетаскивания отпускание пальца на подписи не открывает фамилию.
        if (moved.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <div
        className="rodo-pan-content"
        style={{
          width,
          height,
          transform: view ? `translate(${view.x}px, ${view.y}px) scale(${view.s})` : undefined,
          visibility: view ? "visible" : "hidden",
        }}
      >
        {children}
      </div>
    </div>
  );
}

function CircleView({
  tree,
  layout,
  phone,
  mini = false,
  youLabel = false,
  fit = false,
  focusYou = false,
  onOpen,
}: {
  tree: RodoTree;
  layout: RadialLayout;
  phone: boolean;
  /** Миниатюра для анонса: без подписей и без взаимодействия. */
  mini?: boolean;
  /** В миниатюре оставить одну подпись: своё имя и «это вы» (кабинет «Мой род»). */
  youLabel?: boolean;
  /** Круг с подписями, вписанный в ширину карточки (кабинет «Мой род»): окно по содержимому, а не 760. */
  fit?: boolean;
  /** На телефоне в центре окна — середина между общим корнем и «это вы» (кабинет). */
  focusYou?: boolean;
  onOpen: (slug: string) => void;
}) {
  const { placed } = layout;
  const labels = mini ? (youLabel ? layout.labels.filter((label) => label.role === "you") : []) : layout.labels;
  const view = radialViewBox(placed, labels);
  const fitted = radialBounds(placed, labels);
  // Миниатюра маленького рода не раздувается: окно не меньше трёх колец вокруг содержимого.
  const bounds = mini
    ? (() => {
        const size = Math.max(fitted.width, fitted.height, 340);
        const cx = fitted.x0 + fitted.width / 2;
        const cy = fitted.y0 + fitted.height / 2;
        return { x0: cx - size / 2, y0: cy - size / 2, width: size, height: size };
      })()
    : fitted;
  const ring = placed.length
    ? Math.max(...placed.map((p) => Math.hypot(p.x - CENTER.x, p.y - CENTER.y) / p.depth))
    : 56;
  const from = (p: Placed) => (p.parent ? { x: p.parent.x, y: p.parent.y } : CENTER);
  const by = (roles: RodoNode["role"][]) => placed.filter((p) => roles.includes(p.node.role));
  const userLine = placed.filter(
    (p) => p.node.role === "unknown" || p.node.role === "person" || p.node.role === "you",
  );
  const labelOf = (key: string) => labels.find((label) => label.key === key);
  const sideBranches = by(["branch"]).filter((p) => !p.node.onLine);
  const mainLine = by(["branch"]).filter((p) => p.node.onLine);
  const draw = (roles: RodoNode["role"][]) =>
    labels
      .filter((label) => roles.includes(label.role))
      .map((label) => <NodeText key={label.key} label={label} onOpen={onOpen} />);
  const aria = `Круг рода: ${tree.center}, ${placed
    .filter((p) => p.node.role !== "stub")
    .map((p) => p.node.name)
    .join(", ")}`;
  const svg = (
    <svg
      viewBox={
        phone || mini || fit
          ? `${bounds.x0} ${bounds.y0} ${bounds.width} ${bounds.height}`
          : `0 ${view.top} 760 ${view.height}`
      }
      className={mini ? "rodo-svg-mini" : phone ? "rodo-svg-phone" : fit ? "rodo-svg rodo-svg-fit" : "rodo-svg"}
      {...(phone && !mini ? { width: bounds.width, height: bounds.height } : {})}
      {...(mini ? { "aria-hidden": true } : { role: "img", "aria-label": aria })}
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
          d={`M${from(p).x} ${from(p).y}L${p.x} ${p.y}`}
          stroke={C.main}
          strokeWidth="3"
          fill="none"
        />
      ))}
      <g stroke={C.branch} strokeWidth="2.5" fill="none">
        {sideBranches.map((p) => (
          <path key={p.node.key} d={`M${from(p).x} ${from(p).y}L${p.x} ${p.y}`} />
        ))}
      </g>
      <g fill={C.branch}>
        {sideBranches.map((p) => (
          <circle key={p.node.key} cx={p.x} cy={p.y} r="8" />
        ))}
      </g>
      {/* Главная линия фамилии страницы через предков (Загой → Дзагоевы) — тёмная. */}
      <g stroke={C.main} strokeWidth="3" fill="none">
        {mainLine.map((p) => (
          <path key={p.node.key} d={`M${from(p).x} ${from(p).y}L${p.x} ${p.y}`} />
        ))}
      </g>
      <g fill={C.main}>
        {mainLine.map((p) => (
          <circle key={p.node.key} cx={p.x} cy={p.y} r="9" />
        ))}
      </g>
      {draw(["branch"])}
      {userLine.map((p) => {
        const dashed = p.node.role === "unknown" || p.parent?.node.role === "unknown";
        return (
          <path
            key={`line:${p.node.key}`}
            className="rodo-user-line"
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
      <g fill={C.main} className="rodo-user-line">
        {by(["person"]).map((p) => (
          <circle key={p.node.key} cx={p.x} cy={p.y} r="8" />
        ))}
      </g>
      {draw(["person"])}
      {by(["you"]).map((p) => (
        <circle
          className="rodo-user-line"
          data-you=""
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
        <circle key={p.node.key} cx={p.x} cy={p.y} r={nodeRadius("main", p.depth)} fill={C.main} />
      ))}
      {by(["main"]).map((p) => {
        const label = labelOf(p.node.key);
        return label ? <NodeText key={label.key} label={label} onOpen={onOpen} /> : null;
      })}
      {/* Текущая фамилия: обводка узла. */}
      {placed
        .filter((p) => p.node.current)
        .map((p) => (
          <circle
            key={`here:${p.node.key}`}
            cx={p.x}
            cy={p.y}
            r={nodeRadius(p.node.role, p.depth) + 4}
            fill="none"
            stroke={C.main}
            strokeWidth="2"
          />
        ))}
      <circle cx={CENTER.x} cy={CENTER.y} r="26" fill={C.center} />
      {!mini && (
        <text
          x={CENTER.x}
          y={CENTER.y + 4}
          textAnchor="middle"
          style={{ font: `700 ${centerFont(tree.center)}px Manrope, sans-serif`, fill: "#FFFFFF" }}
        >
          {tree.center}
        </text>
      )}
      {!mini && tree.father && tree.place && (
        <text x={CENTER.x} y={CENTER.y + 42} textAnchor="middle" style={{ font: "500 12px Manrope, sans-serif", fill: C.muted, paintOrder: "stroke", stroke: C.card, strokeWidth: 4, strokeLinejoin: "round" }}>
          с. {tree.place}
        </text>
      )}
    </svg>
  );
  if (mini || !phone) return svg;
  const main = placed.find((p) => p.node.role === "main");
  const youNode = focusYou ? placed.find((p) => p.node.role === "you") : undefined;
  // В центре окна — середина между общим корнем и главной ветвью (в кабинете — и своей точкой «это вы»).
  const focus = youNode
    ? { x: (CENTER.x + youNode.x) / 2 - bounds.x0, y: (CENTER.y + youNode.y) / 2 - bounds.y0 }
    : main
    ? { x: (CENTER.x + main.x) / 2 - bounds.x0, y: (CENTER.y + main.y) / 2 - bounds.y0 }
    : { x: CENTER.x - bounds.x0, y: CENTER.y - bounds.y0 };
  return (
    <PanZoom
      width={bounds.width}
      height={bounds.height}
      initial={minLabelScale(tree)}
      focus={focus}
      label="Круг рода"
    >
      {svg}
    </PanZoom>
  );
}

/** Те же данные деревом: поколения строками, горизонтальная прокрутка внутри карточки. */
function TreeView({ tree, onOpen }: { tree: RodoTree; onOpen: (slug: string) => void }) {
  const { root, placed, width, height } = useMemo(() => topDownLayout(tree), [tree]);
  const scroller = useRef<HTMLDivElement>(null);
  /*
   * Широкое дерево открывается на фамилии страницы («вы здесь»), а не на первом узле главной ветви:
   * у длинной цепочки (Бесоловы: Габа → … → Дежи) первый узел ветви стоит далеко от неё (8.12).
   */
  const focusX =
    placed.find((p) => p.node?.current)?.x ??
    placed.find((p) => p.node?.role === "main")?.x ??
    root.x;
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
    if (r === "branch" && !p.node?.onLine) return { stroke: C.branch, strokeWidth: 2.5 };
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
            <path
              key={`e:${p.node?.key}`}
              className={
                p.node && ["person", "you", "unknown"].includes(p.node.role)
                  ? "rodo-user-line"
                  : undefined
              }
              d={edge(p)}
              {...stroke(p)}
            />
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
              <circle
                className="rodo-user-line"
                data-you=""
                cx={p.x}
                cy={p.y}
                r={r}
                fill={C.you}
                stroke={C.main}
                strokeWidth="3"
              />
            ) : (
              <circle
                className={node.role === "person" ? "rodo-user-line" : undefined}
                cx={p.x}
                cy={p.y}
                r={r}
                fill={node.onLine ? C.main : nodeFill(node.role)}
              />
            );
          if (node.role === "stub") return <g key={node.key}>{circle}</g>;
          const label: Label = {
            key: node.key,
            x: p.x,
            y: p.y + r + (node.current ? 21 : 17),
            anchor: "middle",
            name: node.name,
            sub: node.sub,
            stacked: true,
            role: node.role,
            slug: node.slug,
            hint: node.hint,
            here: node.current,
            box: { x0: 0, y0: 0, x1: 0, y1: 0 },
          };
          return (
            <g key={node.key}>
              {circle}
              {node.current && (
                <circle cx={p.x} cy={p.y} r={r + 4} fill="none" stroke={C.main} strokeWidth="2" />
              )}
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
        {tree.father && tree.place && (
          <text x={root.x} y={root.y + 42} textAnchor="middle" style={{ font: "500 12px Manrope, sans-serif", fill: C.muted, paintOrder: "stroke", stroke: C.card, strokeWidth: 4, strokeLinejoin: "round" }}>
            с. {tree.place}
          </text>
        )}
      </svg>
    </div>
  );
}

function Legend({ tree, withLine }: { tree: RodoTree; withLine: boolean }) {
  const roles = new Set<string>();
  const walk = (node: RodoNode) => {
    roles.add(node.role);
    node.children.forEach(walk);
  };
  tree.root.forEach(walk);
  const items: { key: string; label: string; dot: React.CSSProperties }[] = [];
  const main = tree.mainFamily ?? tree.mainAncestor;
  // Фамилия страницы дальше по цепочке (Дзагоевы): тёмная линия — её, а не главной ветви.
  let deeper: string | null = null;
  const find = (node: RodoNode) => {
    if (node.onLine && node.current && node.role !== "main") deeper = node.name;
    node.children.forEach(find);
  };
  tree.root.forEach(find);
  if (roles.has("main") && main)
    items.push({
      key: "main",
      label: deeper
        ? `Линия ${familyGenitive(deeper)}`
        : withLine && roles.has("you")
          ? `${main} и ваша линия`
          : main,
      dot: { background: C.main },
    });
  const branchOf = main && roles.has("main") ? main : tree.rootFamily;
  // Ветви не только ниже фамилии страницы (Синдировы от Кулаевых на странице Бесоловых): общее название.
  let stray = false;
  const under = (node: RodoNode, below: boolean) => {
    if (node.role === "branch" && !below && roles.has("main")) stray = true;
    node.children.forEach((child) => under(child, below || Boolean(node.current)));
  };
  tree.root.forEach((node) => under(node, false));
  if (roles.has("branch") && branchOf)
    items.push({
      key: "branch",
      label: stray ? "Боковые ветви" : `Фамилии от ${familyGenitive(branchOf)}`,
      dot: { background: C.branch },
    });
  if (roles.has("brother"))
    items.push({
      key: "brother",
      label:
        tree.father
          ? "Фамилии других сыновей"
          : tree.ringOneAncestors && tree.mainAncestor
          ? "Фамилии братьев"
          : tree.center
          ? `Другие ветви: ${tree.center}`
          : "Другие ветви",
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
type MyLineData = ReturnType<typeof personalLine>;

function MyLine({
  anchorNote,
  line,
  flash,
}: {
  anchorNote: string;
  line: MyLineData;
  flash: boolean;
}) {
  const people = [...line.people].reverse();
  return (
    <div className={flash ? "rodo-card rodo-myline is-flash" : "rodo-card rodo-myline"}>
      <div className="rodo-myline-head">
        <h3>Моя линия</h3>
        <Link to="/my-line" className="rodo-myline-edit">
          Изменить
        </Link>
      </div>
      <p className="rodo-card-lede">
        От вас до предка {line.anchor} · видите только вы
      </p>
      {people.map((person, index) => {
        const you = index === 0;
        const dashed = index === people.length - 1;
        return (
          <div key={`${index}-${person.short}`} className="rodo-step">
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
              {(you ? line.place : person.note) && (
                <div className="rodo-step-note">{you ? line.place : person.note}</div>
              )}
              {person.archive &&
                (person.archiveUrl ? (
                  <a
                    className="rodo-archive"
                    href={person.archiveUrl}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                  >
                    Архивная запись
                  </a>
                ) : (
                  <span className="rodo-archive-text">по архиву</span>
                ))}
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
            {unknownGenerations(line.unknownGenerations)}
          </div>
        </div>
      </div>
      <div className="rodo-step">
        <div>
          <span className="rodo-step-dot is-block" style={{ background: C.main }} />
        </div>
        <div>
          <div className="rodo-step-name is-root">{line.anchor}</div>
          <div className="rodo-step-note">{anchorNote}</div>
        </div>
      </div>
      <Link to="/my-line" className="rodo-primary">
        Добавить предка
      </Link>
    </div>
  );
}

/**
 * Карточка-приглашение «Найди родню»: гостю — войти и записать линию, вошедшему без линии — открыть
 * редактор «Моя линия». Поиск совпадений (kinship_matches) появится на следующем этапе, поэтому
 * у кого линия уже есть, карточка не показывается: обещать уведомления пока нечем.
 */
function Kinship({
  signedIn,
  founder,
  family,
}: {
  signedIn: boolean;
  /** Родоначальник в родительном падеже («Суана») или null. */
  founder: string | null;
  /** Фамилия в родительном падеже («Суановых»). */
  family: string;
}) {
  const location = useLocation();
  // Без родоначальника: «Найди родню среди Каллаговых».
  const title = founder ? `Найди родню по линии ${founder}` : `Найди родню среди ${family}`;
  return (
    <div className="rodo-card rodo-kinship">
      <div className="rodo-kinship-head">
        <span className="rodo-dot is-small" style={{ background: C.main }} />
        <h3>{title}</h3>
      </div>
      <p>
        Запиши свою линию, хотя бы отца и деда. Если кто-то из {family} или родственных фамилий
        окажется твоей роднёй, мы подскажем.
      </p>
      <div className="rodo-kinship-actions">
        {signedIn ? (
          <Link to="/my-line" className="rodo-dark">
            Записать свою линию
          </Link>
        ) : (
          <Link
            to="/auth"
            search={{ returnTo: safeReturnPath(location.href) }}
            className="rodo-dark"
          >
            Записать свою линию
          </Link>
        )}
      </div>
    </div>
  );
}

type RootCard = { key: string; name: string; slug: string; sub: string; color: string };

/** Короткая ссылка на источник: «Гутнов Ф. Х., «Осетинские фамилии», 2012» → «Гутнов». */
function shortSource(title: string) {
  // «Генеалогия народов Кавказа. Традиции и современность. Вып. VII» (СОИГСИ, 2015) → «Генеалогия народов Кавказа»
  const quoted = title.trim().match(/^«([^.»]+)/);
  if (quoted) return `«${quoted[1]!.trim()}»`;
  const head = title.split(",")[0]!.trim();
  const words = head.split(/\s+/);
  if (words.length > 1 && /^[А-ЯЁ]\.$/.test(words[1]!)) return words[0]!;
  return head.split(/[:«]/)[0]!.trim() || head;
}

/** Путь от корня версии до текущей фамилии. */
function pathToCurrent(root: LineageNode): LineageNode[] {
  if (root.current) return [root];
  for (const child of root.children) {
    const rest = pathToCurrent(child);
    if (rest.length) return [root, ...rest];
  }
  return [];
}

const evidenceKey = (node: LineageNode | undefined) => {
  const ev = node?.evidence[0];
  return ev ? `${node!.name}|${ev.card.source_title ?? ""}|${ev.page ?? ""}` : `${node?.name ?? ""}|`;
};

/**
 * «Версия 1 · Гутнов, с. 124»: источник связи, на которой эта версия расходится с другими.
 * Идём от текущей фамилии вверх; первая связь, которой нет в остальных версиях, даёт подпись
 * (у Карацевых своя связь одна на обе версии, расходятся они выше, у Елоевых).
 */
function versionLabel(
  index: number,
  root: LineageNode,
  all: LineageNode[] = [root],
  basis?: { source: string; page: string | null },
  branch?: string,
) {
  // Отдельная ветвь рода: «Дигорские Абаевы · Гутнов, с. 10», без номера версии.
  if (branch) {
    const page = basis?.page ? `, с. ${basis.page}` : "";
    return `${branch[0]!.toLocaleUpperCase("ru")}${branch.slice(1)}${basis?.source ? ` · ${shortSource(basis.source)}${page}` : ""}`;
  }
  if (basis?.source) return `Версия ${index + 1} · ${shortSource(basis.source)}${basis.page ? `, с. ${basis.page}` : ""}`;
  const parts = (node: LineageNode) => {
    const up = (item: LineageNode) => pathToCurrent(item).reverse();
    const mine = up(node);
    const others = all.filter((other) => other !== node).map(up);
    const depth = mine.findIndex(
      (item, k) => item.evidence.length > 0 && others.every((other) => evidenceKey(other[k]) !== evidenceKey(item)),
    );
    const at = depth >= 0 ? depth : 0;
    const evidence = (mine[at] ?? mine[0])?.evidence[0];
    if (!evidence) return { source: "", via: "" };
    const page = evidence.page ? `, с. ${evidence.page}` : "";
    // Узел выше расходящейся связи: им различаются версии с одной страницы («· через Зангиевых» не склоняем: имя как есть).
    const via = mine[at + 1]?.name ?? mine[at]?.name ?? "";
    return { source: `${shortSource(evidence.card.source_title ?? "") || "источник"}${page}`, via };
  };
  const mine = parts(root);
  if (!mine.source) return `Версия ${index + 1}`;
  const clash = all.some((other) => other !== root && parts(other).source === mine.source);
  return `Версия ${index + 1} · ${mine.source}${clash && mine.via ? ` · ${mine.via}` : ""}`;
}

/** «Фамилии одного корня»: все фамилии схемы, кроме этой; сначала братья, затем ветви. */
function rootCards(
  tree: RodoTree,
  ownSlug: string,
  places: Map<string, FamilyPlace>,
  place: (slug: string) => string,
): RootCard[] {
  const cards: RootCard[] = [];
  const main = tree.mainFamily;
  // below: узел ниже фамилии страницы (Дзагоевы и Парастаевы ниже Суановых).
  const visit = (node: RodoNode, parent: RodoNode | null, ring: RodoNode, below = false) => {
    if (node.slug && node.slug !== ownSlug && node.role !== "stub") {
      // Место как на круге: из связи (именительный падеж), иначе родовое село.
      const village = node.place ?? place(node.slug);
      const parts = [village];
      if (node.role === "main")
        // Другая фамилия того же предка (Цахил → Кулаевы, Караевы) — не главная ветвь страницы.
        parts.push(!node.onLine && parent && !parent.slug ? `от предка ${parent.name}` : "главная ветвь");
      else if (node.role === "brother")
        parts.push(
          tree.father
            ? `ветвь сына, отец ${tree.father}`
            : tree.ringOneAncestors && tree.mainAncestor
            ? "ветвь брата"
            : `от ${familyGenitive(tree.center)}`,
        );
      else if (node.role === "branch") {
        const parentFamily = parent?.slug ? parent.name : null;
        if (parentFamily && parentFamily !== main) parts.push(`от ${familyGenitive(parentFamily)}`);
        if (main && (below || !parentFamily)) parts.push(`от ${familyGenitive(main)}`);
        else if (!main && tree.rootFamily) parts.push(`от ${familyGenitive(tree.rootFamily)}`);
      }
      const color =
        node.role === "brother" ? C.brother : node.role === "branch" ? C.branch : C.main;
      cards.push({
        key: node.key,
        name: node.name,
        slug: node.slug,
        sub: parts.filter(Boolean).join(" · "),
        color,
      });
    }
    node.children.forEach((child) => visit(child, node, ring, below || Boolean(node.current)));
  };
  for (const node of tree.root) if (node.role === "brother") visit(node, null, node);
  for (const node of tree.root) if (node.role !== "brother") visit(node, null, node);
  void places;
  return cards;
}

function SourcePlate({ evidence, familySlug }: { evidence: Evidence[]; familySlug: string }) {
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
          <li className="rodo-sources-all">
            <Link
              to="/surname/$slug"
              params={{ slug: familySlug }}
              search={{ tab: "sources" } as never}
            >
              Все источники фамилии
            </Link>
          </li>
        </ul>
      )}
    </>
  );
}

/** Известные селения: для именительного падежа мест из цитат («в Нижнем Унале» → «Нижний Унал»). */
function useKnownPlaces(places: Map<string, FamilyPlace>) {
  return useMemo(
    () =>
      new Set(
        [...knownPlaceNames(), ...[...places.values()].map((value) => shortPlace(value))]
          .filter(Boolean)
          .map((name) => name.toLowerCase().replace(/ё/g, "е")),
      ),
    [places],
  );
}

/**
 * Анонс родословной на «Обзоре». Полная схема рода — только во вкладке «Родословная»;
 * здесь миниатюра круга без подписей, сводка из одобренных связей и переход во вкладку.
 */
export function RodoslovnayaTeaser({
  familyId,
  familyName,
  lineage,
  places,
  related = [],
  onOpen,
  storyLabel,
}: {
  familyId: string;
  familyName: string;
  /** Подпись кнопки пустого анонса; на скромной странице «Рассказать историю рода» (она там одна). */
  storyLabel?: string | undefined;
  /** Родственные фамилии (ӕрвадӕлтӕ): если других связей нет, анонс называет их. */
  related?: string[];
  lineage: Lineage;
  places: Map<string, FamilyPlace>;
  onOpen: () => void;
}) {
  const known = useKnownPlaces(places);
  // Анонс без отдельных ветвей рода (дигорские Абаевы): их родство с фамилией не утверждается.
  const mainVersions = lineage.versions.filter((item) => !item.branch);
  const root = lineage.versions.length ? (mainVersions[0]?.root ?? null) : lineage.root;
  const tree = useMemo(
    () => (root ? rodoTree(root, places, null, known) : null),
    [root, places, known],
  );
  const layout = useMemo(() => (tree && tree.root.length ? radialLayout(tree) : null), [tree]);
  const title = `Родословная ${familyGenitive(familyName)}`;
  if ((!tree || !layout) && related.length)
    return (
      <button type="button" className="rodo rodo-teaser" onClick={onOpen}>
        <span className="rodo-teaser-text">
          <span className="rodo-teaser-title">{title}</span>
          <span className="rodo-teaser-summary">{relatedTeaser(related)}</span>
          <span className="rodo-dark rodo-teaser-cta">Открыть родословную</span>
        </span>
      </button>
    );
  if (!tree || !layout)
    return (
      <section className="rodo rodo-teaser is-empty" aria-label={title}>
        <h2 className="rodo-teaser-title">{title}</h2>
        <p>Родословная пока не найдена в источниках. Знаешь историю фамилии? Расскажи</p>
        <StorySubmission
          familyId={familyId}
          kind="share"
          label={storyLabel ?? "Рассказать историю"}
          className="rodo-dark rodo-story-btn"
        />
      </section>
    );
  // Несколько версий с разными предками: в анонсе каждый предок назван первым.
  // Версия по семейному преданию только на схеме: анонс собирается по книгам (решение владельца 9.12.2026).
  const bookVersions = mainVersions.filter((item) => !item.tradition);
  const summary = bookVersions.length > 1
    ? versionsTeaser(bookVersions.map((item) => rodoTree(item.root, places, null, known)))
    : teaserSummary(tree);
  return (
    <button type="button" className="rodo rodo-teaser" onClick={onOpen}>
      <span className="rodo-teaser-mini">
        <CircleView tree={tree} layout={layout} phone={false} mini onOpen={() => {}} />
      </span>
      <span className="rodo-teaser-text">
        <span className="rodo-teaser-title">{title}</span>
        {summary && <span className="rodo-teaser-summary">{summary}</span>}
        <span className="rodo-dark rodo-teaser-cta">Открыть родословную</span>
      </span>
    </button>
  );
}

export function RodoslovnayaTab({
  familyId,
  familySlug,
  familyName,
  progenitor,
  lineage,
  places,
  related,
}: {
  familyId: string;
  familySlug: string;
  familyName: string;
  progenitor?: string | null | undefined;
  lineage: Lineage;
  places: Map<string, FamilyPlace>;
  related: RelatedLink[];
}) {
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<"circle" | "tree" | null>(null);
  const phone = usePhone();
  const figure = useRef<HTMLDivElement>(null);
  const [figureWidth, setFigureWidth] = useState(0);
  const [version, setVersion] = useState(0);
  const roots: LineageNode[] = lineage.versions.length
    ? lineage.versions.map((item) => item.root)
    : lineage.root
      ? [lineage.root]
      : [];
  const root = roots[Math.min(version, roots.length - 1)] ?? null;
  const known = useKnownPlaces(places);
  const { user } = useParticipant();
  // Своя линия: только у вошедшего владельца, только на странице фамилии из его профиля.
  const mine = useQuery({ ...myLineQuery(user?.id ?? ""), enabled: Boolean(user) });
  // У отдельной ветви рода (дигорские Абаевы) родовое село фамилии не подставляется: оно относится к основной линии.
  const isBranch = Boolean(lineage.versions[Math.min(version, roots.length - 1)]?.branch);
  const treePlaces = useMemo(() => {
    if (!isBranch || !root) return places;
    const slugs: string[] = [];
    const walk = (node: LineageNode) => {
      if (node.current && node.slug) slugs.push(node.slug);
      node.children.forEach(walk);
    };
    walk(root);
    const rest = new Map(places);
    slugs.forEach((slug) => rest.delete(slug));
    return rest;
  }, [isBranch, places, root]);
  const baseTree = useMemo(
    () => (root ? rodoTree(root, treePlaces, null, known) : null),
    [root, treePlaces, known],
  );
  // Родоначальник: предок главной ветви, иначе progenitor из карточки фамилии, если это одно имя.
  const founderName =
    baseTree?.mainAncestor ??
    (progenitor && /^[А-ЯЁ][а-яё]+$/.test(progenitor.trim()) ? progenitor.trim() : null);
  const own = useMemo(
    () =>
      mine.data && mine.data.familyId === familyId && mine.data.people.length
        ? personalLine(mine.data.people, founderName ?? familyName)
        : null,
    [mine.data, familyId, founderName, familyName],
  );
  const hasLine = Boolean(mine.data?.people.length);
  // Только что сохранили линию в редакторе: подсветить её на схеме и в карточке на пару секунд.
  const [flash, setFlash] = useState(false);
  const hasOwn = Boolean(own);
  useEffect(() => {
    if (!hasOwn || sessionStorage.getItem(LINE_SAVED_KEY) !== familySlug) return;
    sessionStorage.removeItem(LINE_SAVED_KEY);
    setFlash(true);
  }, [hasOwn, familySlug]);
  useEffect(() => {
    if (!flash) return;
    // Свой узел может быть ниже экрана (на телефоне «Сверху вниз»): показать его.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // После перехода роутер сам ставит прокрутку наверх, поэтому чуть ждём.
    const scroll = window.setTimeout(
      () =>
        figure.current?.querySelector("[data-you]")?.scrollIntoView({
          behavior: reduce ? "auto" : "smooth",
          block: "center",
          inline: "center",
        }),
      300,
    );
    const timer = window.setTimeout(() => setFlash(false), 2900);
    return () => {
      window.clearTimeout(scroll);
      window.clearTimeout(timer);
    };
  }, [flash]);
  const tree = useMemo(
    // Своя линия не пристраивается к отдельной ветви рода: родство с ней не утверждается.
    () => (root && own && !isBranch ? rodoTree(root, treePlaces, own, known) : baseTree),
    [root, treePlaces, own, known, baseTree, isBranch],
  );
  const layout = useMemo(() => (tree ? radialLayout(tree) : null), [tree]);
  useEffect(() => {
    const element = figure.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setFigureWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // На телефоне круг, который не помещается в ширину карточки с подписями от 12 px, открывается «Сверху вниз».
  const circleFits = (() => {
    if (!tree || !layout || !figureWidth) return true;
    const { width } = radialBounds(layout.placed, layout.labels);
    return width * minLabelScale(tree) <= figureWidth;
  })();
  const view = chosen ?? (phone && !circleFits ? "tree" : "circle");
  const setView = setChosen;
  // Имя предка не склоняем (pravila-ironkarta.md, п. 3).
  const founder = founderName ? `предка ${founderName}` : null;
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
    const family = node?.children.find((child) => child.role === "main" && child.slug);
    const from = tree.place ? `из с. ${tree.place}` : "";
    return [from, family?.moved ?? family?.sub ?? node?.sub].filter(Boolean).join(", ");
  })();
  const cards = tree ? rootCards(tree, familySlug, places, place) : [];
  // Из кабинета «Фамилии одного корня»: вкладка открывается сразу на этом разделе.
  const hasCards = cards.length > 0;
  useEffect(() => {
    if (!hasCards || window.location.hash !== "#odnogo-kornya") return;
    const timer = window.setTimeout(() => document.getElementById("odnogo-kornya")?.scrollIntoView({ block: "start" }), 300);
    return () => window.clearTimeout(timer);
  }, [hasCards]);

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
              {versionLabel(index, item.root, lineage.versions.map((v) => v.root), item.basis, item.branch)}
            </button>
          ))}
        </div>
      )}
      {lineage.versions[version]?.branch && (
        <p className="rodo-branch-note">
          {versionLabel(version, lineage.versions[version]!.root, undefined, lineage.versions[version]!.basis, lineage.versions[version]!.branch)}.
          Это отдельная линия: родство с другими линиями фамилии источник не утверждает.
        </p>
      )}

      <section className="rodo-main">
        <div className={flash ? "rodo-figure is-line-flash" : "rodo-figure"} ref={figure}>
          {tree && layout ? (
            <>
              {view === "circle" ? (
                <CircleView tree={tree} layout={layout} phone={phone} onOpen={open} />
              ) : (
                <TreeView tree={tree} onOpen={open} />
              )}
              <Legend tree={tree} withLine={Boolean(own)} />
            </>
          ) : (
            <div className="rodo-empty">
              <p>Связи этого рода пока не найдены в источниках. Знаешь историю фамилии? Расскажи</p>
              <StorySubmission
                familyId={familyId}
                kind="share"
                label="Рассказать историю"
                className="rodo-dark rodo-story-btn"
              />
            </div>
          )}
        </div>
        <aside className="rodo-aside">
          {own && (
            <MyLine
              anchorNote={own.anchor === founderName ? anchorNote : ""}
              line={own}
              flash={flash}
            />
          )}
          {!hasLine && (
            <Kinship
              signedIn={Boolean(user)}
              founder={founder}
              family={familyGenitive(familyName)}
            />
          )}
        </aside>
      </section>

      {cards.length > 0 && (
        <section id="odnogo-kornya">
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
          <h3 className="rodo-section-title">Родственные фамилии (ӕрвадӕлтӕ)</h3>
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
          familySlug={familySlug}
          evidence={[...(tree?.evidence ?? []), ...related.flatMap((item) => item.evidence)]}
        />
      ) : null}
    </div>
  );
}

/* ---------- Кабинет «Мой род» ---------- */

/** Родословная фамилии участника с его линией: те же одобренные связи, что во вкладке «Родословная». */
export function useKabinetRodo({
  familyName,
  progenitor,
  lineage,
  places,
  people,
}: {
  familyName: string;
  progenitor?: string | null | undefined;
  lineage: Lineage;
  places: Map<string, FamilyPlace>;
  people: Parameters<typeof personalLine>[0];
}) {
  const known = useKnownPlaces(places);
  const roots: LineageNode[] = lineage.versions.length
    ? lineage.versions.map((item) => item.root)
    : lineage.root
      ? [lineage.root]
      : [];
  // Отдельная ветвь рода (дигорские Абаевы) не основа своей линии: берём первую версию без неё.
  const root = (lineage.versions.length ? lineage.versions.find((item) => !item.branch)?.root : roots[0]) ?? null;
  // Анонс и подпись версии по книгам: версия предания только на схеме.
  const bookRoots = lineage.versions.length ? lineage.versions.filter((item) => !item.tradition && !item.branch).map((item) => item.root) : roots;
  const baseTree = useMemo(() => (root ? rodoTree(root, places, null, known) : null), [root, places, known]);
  const founderName =
    baseTree?.mainAncestor ??
    (progenitor && /^[А-ЯЁ][а-яё]+$/.test(progenitor.trim()) ? progenitor.trim() : null);
  const own = useMemo(
    () => (people.length ? personalLine(people, founderName ?? familyName) : null),
    [people, founderName, familyName],
  );
  const tree = useMemo(
    () => (root && own ? rodoTree(root, places, own, known) : baseTree),
    [root, places, own, known, baseTree],
  );
  const layout = useMemo(() => (tree && tree.root.length ? radialLayout(tree) : null), [tree]);
  const anchorNote = (() => {
    if (!tree) return "";
    const node = tree.root.find((item) => item.role === "main");
    const family = node?.children.find((child) => child.role === "main" && child.slug);
    const from = tree.place ? `из с. ${tree.place}` : "";
    return [from, family?.moved ?? family?.sub ?? node?.sub].filter(Boolean).join(", ");
  })();
  return {
    tree,
    layout,
    own,
    founderName,
    anchorNote: own && own.anchor === founderName ? anchorNote : "",
    summary: !baseTree
      ? ""
      : bookRoots.length > 1
        ? versionsTeaser(bookRoots.map((item) => rodoTree(item, places, null, known)))
        : teaserSummary(baseTree),
    version: bookRoots.length > 1 && root ? versionLabel(0, root, bookRoots, lineage.versions[0]?.basis) : "",
  };
}

/**
 * Круг рода для кабинета с подписями (Ксурт, Суан, братья и их фамилии, «это вы»): тот же компонент, что на
 * вкладке «Родословная». На компьютере целиком вписан в карточку. На телефоне целиком он дал бы подписи
 * в 4–5 px, поэтому, как на вкладке, — окно с подписями от 12 px, перетаскиванием и масштабом двумя пальцами,
 * в центре — путь от корня к «это вы».
 */
export function KabinetCircle({
  tree,
  layout,
  onOpen,
}: {
  tree: RodoTree;
  layout: ReturnType<typeof radialLayout>;
  onOpen: (slug: string) => void;
}) {
  const phone = usePhone();
  return (
    <span className="rodo kabinet-circle">
      <CircleView tree={tree} layout={layout} phone={phone} fit focusYou onOpen={onOpen} />
    </span>
  );
}

/**
 * Карточка «Моя линия» в кабинете: от пользователя через «не записан» и «поколения неизвестны» к главному
 * предку рода. Те же точки и линии, что в карточке на вкладке «Родословная». Видит только владелец.
 */
export function KabinetLine({
  line,
  anchorNote,
  next,
}: {
  line: MyLineData;
  anchorNote: string;
  /** Следующее поколение, которое ещё не записано: «прадед», и имя, если оно однозначно из отчества. */
  next: { label: string; name: string | null } | null;
}) {
  const people = [...line.people].reverse();
  return (
    <div className="rodo kabinet-line">
      {people.map((person, index) => {
        const you = index === 0;
        return (
          <div key={`${index}-${person.short}`} className="rodo-step">
            <div className="rodo-step-rail">
              <span
                className="rodo-step-dot"
                style={you ? { background: C.you, border: `2px solid ${C.main}` } : { background: C.main }}
              />
              <span className="rodo-step-line" />
            </div>
            <div className="rodo-step-body">
              <div className="rodo-step-name">{person.short}</div>
              <div className="rodo-step-note">
                {[you ? "вы" : "", you ? line.place : person.note].filter(Boolean).join(" · ")}
              </div>
            </div>
          </div>
        );
      })}
      {next && (
        <div className="rodo-step">
          <div className="rodo-step-rail">
            <span className="rodo-step-dot" style={{ border: `2px dashed ${C.main}` }} />
            <span className="rodo-step-line is-dashed" />
          </div>
          <div className="rodo-step-body">
            {next.name && <div className="rodo-step-name is-muted">{next.name}</div>}
            <div className="rodo-step-note">{next.label} · не записан</div>
          </div>
        </div>
      )}
      <div className="rodo-step">
        <div className="rodo-step-rail">
          <span className="rodo-step-dot" style={{ border: `2px dashed ${C.main}` }} />
          <span className="rodo-step-line is-dashed" />
        </div>
        <div className="rodo-step-body">
          <div className="rodo-step-name is-muted">{unknownGenerations(line.unknownGenerations)}</div>
        </div>
      </div>
      <div className="rodo-step">
        <div>
          <span className="rodo-step-dot is-block" style={{ background: C.main }} />
        </div>
        <div>
          <div className="rodo-step-name is-root">{line.anchor}</div>
          {anchorNote && <div className="rodo-step-note">{anchorNote}</div>}
        </div>
      </div>
    </div>
  );
}
