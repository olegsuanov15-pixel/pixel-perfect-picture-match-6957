import { Link } from "@tanstack/react-router";
import { fromFamily, type Evidence, type Lineage, type LineageNode } from "@/lib/lineage";
import { sourceKind } from "@/lib/surname-rules";

type Branch = { name: string; slug?: string | undefined; stub?: boolean; evidence?: Evidence[] };

function FamilyName({ name, slug }: Branch) {
  return slug ? (
    <Link className="lineage-node" to="/surname/$slug" params={{ slug }}>
      {name}
    </Link>
  ) : (
    <span className="lineage-node">{name}</span>
  );
}

/** Sources for one line of the tree: collapsed to a count, opened to quote, edition and page. */
function EvidenceList({ items, open }: { items: Evidence[]; open?: boolean | undefined }) {
  if (!items.length) return null;
  return (
    <details className="lineage-evidence" open={open}>
      <summary>{items.length === 1 ? "Источник" : `Источники (${items.length})`}</summary>
      <ul>
        {items.map((item) => {
          const kind = sourceKind(item.card);
          const title = item.card.source_title || "Источник";
          const page = item.page && !title.includes(`с. ${item.page}`) ? `, с. ${item.page}` : "";
          return (
            <li key={item.claimId}>
              <span className="lineage-evidence-kind">
                {kind.label}
                {kind.uncertain && " · не окончательный факт"}
              </span>
              <blockquote>«{item.quote}»</blockquote>
              <p>
                {item.card.source_url ? (
                  <a href={item.card.source_url} target="_blank" rel="noreferrer">
                    {title}
                    {page}
                  </a>
                ) : (
                  `${title}${page}`
                )}
              </p>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function NodeLabel({ node }: { node: LineageNode }) {
  if (node.kind === "family") {
    if (node.current)
      return (
        <span className="lineage-node is-current" aria-current="page">
          {node.name}
          <small>эта фамилия</small>
        </span>
      );
    return (
      <Link className={`lineage-node${node.stub ? " is-stub" : ""}`} to="/surname/$slug" params={{ slug: node.slug as string }}>
        {node.name}
        {node.stub && <small>пока без данных</small>}
      </Link>
    );
  }
  if (node.kind === "group") return <span className="lineage-node is-root">{node.name}</span>;
  return (
    <span className="lineage-node is-ancestor">
      {node.name}
      {node.village && <small>с. {node.village}</small>}
    </span>
  );
}

function Branches({ nodes }: { nodes: LineageNode[] }) {
  if (!nodes.length) return null;
  return (
    <ol>
      {nodes.map((node) => (
        <li key={node.key}>
          <NodeLabel node={node} />
          {node.otherParents && <p className="lineage-other">По другой версии — {node.otherParents.map(fromFamily).join(", ")}</p>}
          <EvidenceList items={node.evidence} open={node.current} />
          <Branches nodes={node.children} />
        </li>
      ))}
    </ol>
  );
}

/**
 * Sourced lineage as an outline: brothers or founder on top, the families they founded,
 * the branches below. Related surnames without a sourced place stay outside the tree.
 */
export function FamilyTree({
  ancestor,
  trunk,
  lineage,
  related,
}: {
  ancestor?: string | null | undefined;
  trunk: string;
  lineage: Lineage;
  related: Branch[];
}) {
  const root = ancestor?.trim() ?? "";
  return (
    <div className="family-lineage">
      {lineage.versions.length > 1 ? (
        <div className="lineage-versions">
          <p className="lineage-versions-lede">Источники называют {lineage.versions.length === 2 ? "две версии" : `${lineage.versions.length} версии`} происхождения фамилии.</p>
          {lineage.versions.map((version, index) => (
            <section key={index} className="lineage-version" aria-label={`Версия ${index + 1}: ${version.label}`}>
              <h4 className="lineage-version-title">
                Версия {index + 1}: {version.label}
              </h4>
              <ol className="lineage-tree">
                <li>
                  <NodeLabel node={version.root} />
                  <EvidenceList items={version.root.evidence} open={version.root.current} />
                  <Branches nodes={version.root.children} />
                </li>
              </ol>
            </section>
          ))}
        </div>
      ) : lineage.root ? (
        <ol className="lineage-tree" aria-label="Родословная по источникам">
          <li>
            <NodeLabel node={lineage.root} />
            <EvidenceList items={lineage.root.evidence} open={lineage.root.current} />
            <Branches nodes={lineage.root.children} />
          </li>
        </ol>
      ) : (
        <ol className="lineage-tree" aria-label="Родословная">
          <li>
            {root && root !== trunk ? (
              <>
                <span className="lineage-node is-root">{root}</span>
                <ol>
                  <li>
                    <span className="lineage-node is-current" aria-current="page">
                      {trunk}
                      <small>эта фамилия</small>
                    </span>
                  </li>
                </ol>
              </>
            ) : (
              <span className="lineage-node is-current" aria-current="page">
                {trunk}
                <small>эта фамилия</small>
              </span>
            )}
          </li>
        </ol>
      )}
      {related.length > 0 && (
        <div className="lineage-related">
          <p className="lineage-related-title">
            Родственные фамилии (æрвадæлтæ) <span>· по источникам, место в родословной пока не уточнено</span>
          </p>
          <ul>
            {related.map((branch) => (
              <li key={branch.name}>
                <FamilyName {...branch} />
                {branch.evidence && <EvidenceList items={branch.evidence} />}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="tree-disclaimer">
        Связи взяты из источников и проверены редакцией, но остаются версиями, а не окончательным фактом. Источник каждой связи открывается по нажатию.
      </p>
    </div>
  );
}
