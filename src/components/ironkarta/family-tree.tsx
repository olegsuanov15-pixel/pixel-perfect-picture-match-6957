import { Link } from "@tanstack/react-router";

type Branch = { name: string; slug?: string | undefined };

export function FamilyTree({
  ancestor,
  trunk,
  branches,
}: {
  ancestor?: string | null | undefined;
  trunk: string;
  branches: Branch[];
}) {
  const root = ancestor?.trim() ?? "";
  const showRoot = Boolean(root && root !== trunk);
  return (
    <div className="lineage" aria-label="Упрощённая родословная">
      {showRoot && <div className="lineage-node is-ancestor">{root}</div>}
      {showRoot && <span className="lineage-stem" aria-hidden="true" />}
      <div className="lineage-node is-trunk">{trunk}</div>
      {branches.length > 0 && <span className="lineage-stem" aria-hidden="true" />}
      {branches.length > 0 && (
        <ul className="lineage-branches">
          {branches.map((branch) => (
            <li key={branch.name}>
              {branch.slug ? (
                <Link className="lineage-branch" to="/surname/$slug" params={{ slug: branch.slug }}>
                  {branch.name}
                </Link>
              ) : (
                <span className="lineage-branch">{branch.name}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="tree-disclaimer">По преданиям, не окончательный факт. Родственные фамилии стоят на одном уровне.</p>
    </div>
  );
}
