import { Link } from "@tanstack/react-router";
import type { Lineage, LineageNode } from "@/lib/lineage";

type Branch = { name: string; slug?: string | undefined };

function FamilyName({ name, slug }: Branch) {
  return slug ? (
    <Link className="lineage-node" to="/surname/$slug" params={{ slug }}>
      {name}
    </Link>
  ) : (
    <span className="lineage-node">{name}</span>
  );
}

function Descendants({ nodes }: { nodes: LineageNode[] }) {
  if (!nodes.length) return null;
  return (
    <ol>
      {nodes.map((node) => (
        <li key={node.id}>
          <FamilyName name={node.name} slug={node.slug} />
          <Descendants nodes={node.children} />
        </li>
      ))}
    </ol>
  );
}

/**
 * Sourced lineage as an outline: progenitor, sourced ancestors, the family itself,
 * sourced descendants. Related surnames without a sourced place stay outside the tree.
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
  const chain: Branch[] = lineage.ancestors.map((family) => ({ name: family.name, slug: family.slug }));
  const current = (
    <>
      <span className="lineage-node is-current" aria-current="page">
        {trunk}
        <small>эта фамилия</small>
      </span>
      <Descendants nodes={lineage.descendants} />
    </>
  );
  // Nest the chain from the top: progenitor, then each sourced ancestor, then this family.
  let body = current;
  for (const family of [...chain].reverse()) {
    body = (
      <>
        <FamilyName {...family} />
        <ol>
          <li>{body}</li>
        </ol>
      </>
    );
  }
  if (root && root !== trunk) {
    body = (
      <>
        <span className="lineage-node is-root">{root}</span>
        <ol>
          <li>{body}</li>
        </ol>
      </>
    );
  }
  return (
    <div className="family-lineage">
      <ol className="lineage-tree" aria-label="Родословная по источникам">
        <li>{body}</li>
      </ol>
      {related.length > 0 && (
        <div className="lineage-related">
          <p className="lineage-related-title">
            Родственные фамилии (æрвадæлтæ) <span>· место в родословной пока не уточнено</span>
          </p>
          <ul>
            {related.map((branch) => (
              <li key={branch.name}>
                <FamilyName {...branch} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="tree-disclaimer">
        По преданиям, не окончательный факт. В родословной только связи, подтверждённые опубликованным источником.
      </p>
    </div>
  );
}
