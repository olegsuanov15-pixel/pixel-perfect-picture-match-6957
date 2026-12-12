import { plural } from "@/lib/family-normalization";
import { Fragment, useMemo, useState } from "react";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { editLineage, getLineageQueue } from "@/lib/lineage.functions";
import { userMessage } from "@/lib/session";

export const lineageQueueQuery = () => queryOptions({ queryKey: ["lineage-queue"], queryFn: () => getLineageQueue() });

type Queue = Awaited<ReturnType<typeof getLineageQueue>>;
type Claim = Queue["claims"][number];
type Checks = Partial<Record<"quote_on_page" | "source_allowed" | "subject_exists" | "object_exists" | "page_known" | "not_rejected_before", boolean>>;

const RELATION: Record<string, string> = {
  branched_from: "пошла от",
  related_unspecified: "родственные с",
  descends_from: "пошла от предка",
  sibling_of: "братья с",
};
const CHECK_LABEL: Record<string, string> = {
  quote_on_page: "цитаты нет на странице",
  source_allowed: "источник не из списка",
  page_known: "нет номера страницы",
  not_rejected_before: "такую связь уже отклоняли",
};
const STATUS: Record<string, string> = { draft: "Черновик", approved: "Одобрено", rejected: "Отклонено" };

/** «Потомки предка» whose forefather is not yet in the ancestors table. */
const missingAncestor = (claim: Claim) => (claim.relation === "descends_from" && !claim.object_ancestor_id ? claim.object_name : null);
const missingName = (claim: Claim) =>
  [claim.subject_family_id ? null : claim.subject_name, claim.object_family_id || claim.relation === "descends_from" ? null : claim.object_name].filter((name): name is string => Boolean(name));

/** Surnames in a quote, highlighted by stem so declined forms (Елоевых) are found too. */
function Quote({ text, names }: { text: string; names: string[] }) {
  const stems = names.map((name) => name.replace(/(ы|и)$/u, "")).filter((stem) => stem.length >= 3);
  if (!stems.length) return <blockquote className="lineage-queue-quote">«{text}»</blockquote>;
  const pattern = new RegExp(`(${stems.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\p{L}*`, "giu");
  const parts: (string | { mark: string })[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    parts.push(text.slice(last, match.index), { mark: match[0] });
    last = (match.index ?? 0) + match[0].length;
  }
  parts.push(text.slice(last));
  return (
    <blockquote className="lineage-queue-quote">
      «{parts.map((part, i) => (typeof part === "string" ? <Fragment key={i}>{part}</Fragment> : <mark key={i}>{part.mark}</mark>))}»
    </blockquote>
  );
}

export function LineageQueue() {
  const { data } = useSuspenseQuery(lineageQueueQuery());
  const qc = useQueryClient();
  const fn = useServerFn(editLineage);
  const mutation = useMutation({
    mutationFn: fn,
    onSuccess: async (result) => {
      await Promise.all([qc.invalidateQueries({ queryKey: ["lineage-queue"] }), qc.invalidateQueries({ queryKey: ["family"] })]);
      if (result.failed.length) toast.error(`Сохранено ${result.done}, не прошло ${result.failed.length}: ${userMessage(result.failed[0])}`);
      else toast.success(`Сохранено: ${result.done}`);
      setSelected(new Set());
    },
    onError: (error) => toast.error(userMessage(error)),
  });

  const [status, setStatus] = useState("draft");
  const [documentId, setDocumentId] = useState("all");
  const [query, setQuery] = useState("");
  const [onlyFailed, setOnlyFailed] = useState(false);
  const [view, setView] = useState<"ready" | "missing" | "ancestors">("ready");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");

  const familyName = useMemo(() => new Map(data.families.map((f) => [f.id, f.name])), [data.families]);
  const nameOf = (id: string | null, fallback: string | null) => (id ? (familyName.get(id) ?? fallback ?? "?") : (fallback ?? "?"));
  const documents = useMemo(() => new Map(data.documents.map((d) => [d.id, d])), [data.documents]);
  const cards = useMemo(() => new Map(data.cards.map((c) => [c.id, c])), [data.cards]);
  // Same link already approved from any source: the draft only adds another source.
  const approvedPairs = useMemo(() => {
    const set = new Set<string>();
    for (const c of data.claims)
      if (c.status === "approved" && c.subject_family_id && c.object_family_id) {
        set.add(`${c.subject_family_id}|${c.relation}|${c.object_family_id}`);
        if (c.relation === "related_unspecified") set.add(`${c.object_family_id}|${c.relation}|${c.subject_family_id}`);
      }
    return set;
  }, [data.claims]);

  const needle = query.trim().toLowerCase();
  const filtered = data.claims.filter((claim) => {
    const checks = claim.checks as Checks;
    if (status !== "all" && claim.status !== status) return false;
    if (documentId !== "all" && claim.source_document_id !== documentId && claim.source_card_id !== documentId) return false;
    if (onlyFailed && Object.values(checks).every(Boolean)) return false;
    if (needle && ![nameOf(claim.subject_family_id, claim.subject_name), nameOf(claim.object_family_id, claim.object_name)].some((n) => n.toLowerCase().includes(needle))) return false;
    return true;
  });
  const ready = filtered.filter((claim) => !missingName(claim).length && !missingAncestor(claim));
  const missing = filtered.filter((claim) => missingName(claim).length);
  const ancestorGroups = useMemo(() => {
    const map = new Map<string, Claim[]>();
    for (const claim of filtered) {
      const name = missingAncestor(claim);
      if (name && !missingName(claim).length) map.set(name, [...(map.get(name) ?? []), claim]);
    }
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "ru"));
  }, [filtered]);

  // Ready links grouped by the sentence they come from, so one statement is reviewed once.
  const groups = useMemo(() => {
    const map = new Map<string, Claim[]>();
    for (const claim of ready) {
      const key = `${claim.source_document_id ?? claim.source_card_id}|${claim.source_page_index ?? ""}|${claim.quote}`;
      map.set(key, [...(map.get(key) ?? []), claim]);
    }
    return [...map.entries()];
  }, [ready]);

  // Surnames missing from the catalogue: one entry per spelling, with how often the sources name it.
  const missingGroups = useMemo(() => {
    const map = new Map<string, Claim[]>();
    for (const claim of missing) for (const name of missingName(claim)) map.set(name, [...(map.get(name) ?? []), claim]);
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "ru"));
  }, [missing]);

  const toggle = (ids: string[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) on ? next.add(id) : next.delete(id);
      return next;
    });
  const drafts = (list: Claim[]) => list.filter((c) => c.status === "draft").map((c) => c.id);
  const sourceLine = (claim: Claim) => {
    if (claim.source_document_id) {
      const doc = documents.get(claim.source_document_id);
      const inferred = claim.reason?.includes("страница вычислена по соседним");
      const link = !claim.page && claim.source_page_index !== null ? data.pageLinks[`${claim.source_document_id}|${claim.source_page_index}`] : undefined;
      if (link)
        return (
          <>
            {doc?.citation ?? "Источник из библиотеки"},{" "}
            <a href={link} target="_blank" rel="noreferrer">
              {link.replace(/^https:\/\/(www\.)?/, "")}
            </a>
          </>
        );
      return `${doc?.citation ?? "Книга из библиотеки"}, с. ${claim.page ?? "?"}${inferred ? " (вычислено по соседним)" : ""}`;
    }
    const card = claim.source_card_id ? cards.get(claim.source_card_id) : undefined;
    return `${card?.source_title || card?.title || "Карточка источника"}${claim.page ? `, с. ${claim.page}` : ""}`;
  };

  return (
    <div className="lineage-queue">
      <p className="lineage-queue-lede">
        Черновики связей из источников. На сайте видны только одобренные. Цитату, разрешённость источника и наличие фамилий проверяет база; что не прошло, помечено.
      </p>
      <div className="lineage-queue-filters">
        <label className="field">
          <span>Статус</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="draft">Черновики</option>
            <option value="approved">Одобрено</option>
            <option value="rejected">Отклонено</option>
            <option value="all">Все</option>
          </select>
        </label>
        <label className="field">
          <span>Источник</span>
          <select value={documentId} onChange={(e) => setDocumentId(e.target.value)}>
            <option value="all">Все источники</option>
            {data.documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}, {d.publication_year}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Фамилия</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Например, Елоевы" />
        </label>
        <label className="lineage-queue-check">
          <input type="checkbox" checked={onlyFailed} onChange={(e) => setOnlyFailed(e.target.checked)} />
          Не прошли автопроверку
        </label>
      </div>

      <div className="lineage-queue-tabs" role="tablist" aria-label="Связи фамилий">
        <Button role="tab" aria-selected={view === "ready"} variant={view === "ready" ? "default" : "outline"} onClick={() => setView("ready")}>
          Обе фамилии в базе · {ready.length}
        </Button>
        <Button role="tab" aria-selected={view === "missing"} variant={view === "missing" ? "default" : "outline"} onClick={() => setView("missing")}>
          Фамилии нет в базе · {missingGroups.length}
        </Button>
        <Button role="tab" aria-selected={view === "ancestors"} variant={view === "ancestors" ? "default" : "outline"} onClick={() => setView("ancestors")}>
          Предка нет в базе · {ancestorGroups.length}
        </Button>
      </div>

      {view === "ancestors" ? (
        <>
          <p className="lineage-queue-lede">
            Фамилии, которые по источнику пошли от предка, которого ещё нет в базе. Имя предка сканер восстановил из косвенного падежа («от Калока»): проверьте его по цитате, прежде чем создавать. Если предок с таким именем уже есть, черновики свяжутся с ним.
          </p>
          {!ancestorGroups.length && <p className="empty-copy">Таких предков по выбранным условиям нет</p>}
          {ancestorGroups.map(([name, claims]) => (
            <details key={name} className="lineage-queue-item lineage-queue-missing">
              <summary>
                <strong>{name}</strong>
                <span>
                  {claims.length} {claims.length === 1 ? "фамилия" : claims.length < 5 ? "фамилии" : "фамилий"}: {[...new Set(claims.map((c) => nameOf(c.subject_family_id, c.subject_name)))].slice(0, 6).join(", ")}
                  {claims.length > 6 ? " …" : ""}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={mutation.isPending || !claims.some((c) => c.status === "draft")}
                  onClick={(event) => {
                    event.preventDefault();
                    if (window.confirm(`Создать предка «${name}» и связать с ним ${claims.length} ${plural(claims.length, "черновик", "черновика", "черновиков")}?`)) mutation.mutate({ data: { action: "ancestor", name } });
                  }}
                >
                  Создать предка
                </Button>
              </summary>
              <ul className="lineage-queue-links">
                {claims.map((claim) => (
                  <li key={claim.id}>
                    <span className="lineage-queue-pair">
                      {nameOf(claim.subject_family_id, claim.subject_name)} <em>{RELATION[claim.relation] ?? claim.relation}</em> {name}
                    </span>
                    <span className="lineage-queue-source">{sourceLine(claim)}</span>
                    <Quote text={claim.quote} names={[nameOf(claim.subject_family_id, claim.subject_name)]} />
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </>
      ) : view === "ready" ? (
        <>
          <div className="lineage-queue-batch" aria-live="polite">
            <span>Отмечено: {selected.size}</span>
            <Button size="sm" disabled={!selected.size || mutation.isPending} onClick={() => mutation.mutate({ data: { action: "approve", ids: [...selected] } })}>
              Одобрить отмеченные
            </Button>
            <input className="lineage-queue-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Причина отклонения" maxLength={500} aria-label="Причина отклонения" />
            <Button size="sm" variant="outline" disabled={!selected.size || reason.trim().length < 3 || mutation.isPending} onClick={() => mutation.mutate({ data: { action: "reject", ids: [...selected], reason } })}>
              Отклонить отмеченные
            </Button>
          </div>
          {!groups.length && <p className="empty-copy">Связей по выбранным условиям нет</p>}
          {groups.map(([key, claims]) => {
            const first = claims[0] as Claim;
            const ids = drafts(claims);
            const all = ids.length > 0 && ids.every((id) => selected.has(id));
            const names = [...new Set(claims.flatMap((c) => [nameOf(c.subject_family_id, c.subject_name), nameOf(c.object_family_id, c.object_name)]))];
            return (
              <article key={key} className="lineage-queue-item">
                <header>
                  {ids.length > 0 && (
                    <label className="lineage-queue-check">
                      <input type="checkbox" checked={all} onChange={(e) => toggle(ids, e.target.checked)} />
                      Все связи фразы ({ids.length})
                    </label>
                  )}
                  <span className="lineage-queue-source">{sourceLine(first)}</span>
                  <span className="lineage-queue-origin">{first.origin === "ai" ? "Сканер" : first.origin === "participant" ? "Участник" : "Админ"}</span>
                </header>
                <Quote text={first.quote} names={names} />
                <ul className="lineage-queue-links">
                  {claims.map((claim) => (
                    <ClaimRow
                      key={claim.id}
                      claim={claim}
                      subject={nameOf(claim.subject_family_id, claim.subject_name)}
                      object={nameOf(claim.object_family_id, claim.object_name)}
                      checked={selected.has(claim.id)}
                      onCheck={(on) => toggle([claim.id], on)}
                      inTree={Boolean(claim.status === "draft" && approvedPairs.has(`${claim.subject_family_id}|${claim.relation}|${claim.object_family_id}`))}
                      busy={mutation.isPending}
                      onFix={(fix) => mutation.mutate({ data: { action: "fix", id: claim.id, ...fix } })}
                    />
                  ))}
                </ul>
              </article>
            );
          })}
        </>
      ) : (
        <>
          <p className="lineage-queue-lede">
            Эти фамилии названы в источниках, но их нет в базе. Заготовка создаётся только по кнопке, с написанием из источника; варианты написания сами не объединяются.
          </p>
          {!missingGroups.length && <p className="empty-copy">Таких фамилий по выбранным условиям нет</p>}
          {missingGroups.map(([name, claims]) => (
            <details key={name} className="lineage-queue-item lineage-queue-missing">
              <summary>
                <strong>{name}</strong>
                <span>
                  упомянута {claims.length} {claims.length === 1 ? "раз" : claims.length < 5 ? "раза" : "раз"} · с {[...new Set(claims.flatMap((c) => [nameOf(c.subject_family_id, c.subject_name), nameOf(c.object_family_id, c.object_name)]).filter((n) => n !== name))].slice(0, 4).join(", ")}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={mutation.isPending || !claims.some((c) => c.status === "draft")}
                  onClick={(event) => {
                    event.preventDefault();
                    if (window.confirm(`Создать фамилию-заготовку «${name}» и связать с ней ${claims.length} ${plural(claims.length, "черновик", "черновика", "черновиков")}?`)) mutation.mutate({ data: { action: "stub", name } });
                  }}
                >
                  Создать заготовку
                </Button>
              </summary>
              <ul className="lineage-queue-links">
                {claims.map((claim) => (
                  <li key={claim.id}>
                    <span className="lineage-queue-pair">
                      {nameOf(claim.subject_family_id, claim.subject_name)} <em>{RELATION[claim.relation] ?? claim.relation}</em> {nameOf(claim.object_family_id, claim.object_name)}
                    </span>
                    <span className="lineage-queue-source">{sourceLine(claim)}</span>
                    <Quote text={claim.quote} names={[name]} />
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </>
      )}
    </div>
  );
}

function ClaimRow({
  claim,
  subject,
  object,
  checked,
  onCheck,
  inTree,
  busy,
  onFix,
}: {
  claim: Claim;
  subject: string;
  object: string;
  checked: boolean;
  onCheck: (on: boolean) => void;
  inTree: boolean;
  busy: boolean;
  onFix: (fix: { relation: "branched_from" | "related_unspecified"; swap: boolean; page: string | null }) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [relation, setRelation] = useState<"branched_from" | "related_unspecified">(claim.relation === "branched_from" ? "branched_from" : "related_unspecified");
  const [swap, setSwap] = useState(false);
  const [page, setPage] = useState(claim.page ?? "");
  const checks = claim.checks as Checks;
  const problems = Object.entries(CHECK_LABEL).filter(([key]) => checks[key as keyof Checks] === false);
  const rule = claim.reason?.replace(/^Правило: /, "").replace(/; страница вычислена по соседним/, "");
  return (
    <li>
      <div className="lineage-queue-row">
        {claim.status === "draft" ? (
          <input type="checkbox" checked={checked} onChange={(e) => onCheck(e.target.checked)} aria-label={`Отметить: ${subject} ${RELATION[claim.relation]} ${object}`} />
        ) : (
          <span className="lineage-queue-status">{STATUS[claim.status]}</span>
        )}
        <span className="lineage-queue-pair">
          {subject} <em>{RELATION[claim.relation] ?? claim.relation}</em> {object}
        </span>
        {inTree && <span className="lineage-queue-flag">уже в древе по другому источнику</span>}
        {problems.map(([key, label]) => (
          <span key={key} className="lineage-queue-flag is-problem">
            {label}
          </span>
        ))}
        {claim.status === "draft" && (
          <Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
            Поправить
          </Button>
        )}
      </div>
      {rule && <p className="lineage-queue-rule">Почему предложено: {rule}</p>}
      {claim.status === "rejected" && claim.reason && <p className="lineage-queue-rule">Причина: {claim.reason}</p>}
      {editing && (
        <div className="lineage-queue-fix">
          <label className="field">
            <span>Связь</span>
            <select value={relation} onChange={(e) => setRelation(e.target.value as typeof relation)}>
              <option value="branched_from">пошла от (ветвь)</option>
              <option value="related_unspecified">родственные, без уточнения</option>
            </select>
          </label>
          <label className="lineage-queue-check">
            <input type="checkbox" checked={swap} onChange={(e) => setSwap(e.target.checked)} />
            Поменять стороны ({object} → {subject})
          </label>
          <label className="field">
            <span>Напечатанная страница</span>
            <input value={page} inputMode="numeric" onChange={(e) => setPage(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="по оригиналу книги" />
          </label>
          <Button size="sm" disabled={busy} onClick={() => onFix({ relation, swap, page: page || null })}>
            Сохранить
          </Button>
        </div>
      )}
    </li>
  );
}
