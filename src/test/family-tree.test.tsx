import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FamilyTree } from "@/components/ironkarta/family-tree";
import { buildLineage, type LineageClaim } from "@/lib/lineage";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, className, params }: { children: React.ReactNode; className?: string; params: { slug: string } }) => (
    <a className={className} href={`/surname/${params.slug}`}>
      {children}
    </a>
  ),
}));

const families = [
  { id: "gabu", name: "Габуевы", slug: "gabuevy" },
  { id: "kuba", name: "Кубатиевы", slug: "kubatievy" },
  { id: "albo", name: "Алборовы", slug: "alborovy" },
];
const cards = [{ id: "book", type: "book", source_title: "Гутнов Ф. Х. Осетинские фамилии, 2012", source_url: "" }];
const quote = "По одной из версий, Габуевы произошли от Кубатиевых, по другой — от Алборовых.";
const branch = (id: string, subject: string, object: string): LineageClaim => ({
  id,
  relation: "branched_from",
  subject_family_id: subject,
  subject_ancestor_id: null,
  object_family_id: object,
  object_ancestor_id: null,
  source_card_id: null,
  source_document_id: "book",
  quote,
  page: "124",
});
const claims = [branch("c1", "gabu", "kuba"), branch("c2", "gabu", "albo")];

describe("FamilyTree with alternative versions", () => {
  it("renders one titled tree per version, without nesting Алборовы under Кубатиевы", () => {
    render(<FamilyTree trunk="Габуевы" lineage={buildLineage("gabu", claims, [], families, cards)} related={[]} />);
    const versions = screen.getAllByRole("region");
    expect(versions.map((section) => section.querySelector("h4")?.textContent)).toEqual(["Версия 1: от Алборовых", "Версия 2: от Кубатиевых"]);
    const kubatievy = versions[1]!;
    const nodes = [...kubatievy.querySelectorAll(".lineage-node")].map((node) => node.firstChild?.textContent);
    expect(nodes).toEqual(["Кубатиевы", "Габуевы"]);
  });

  it("marks the other version on a parent's page", () => {
    render(<FamilyTree trunk="Кубатиевы" lineage={buildLineage("kuba", claims, [], families, cards)} related={[]} />);
    expect(screen.getByText("По другой версии — от Алборовых")).toBeTruthy();
  });
});
