import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const results: Record<string, "approved" | "manual"> = { a: "approved", b: "manual", c: "approved" };
const approve = vi.fn(async ({ data }: { data: { id: string } }) => ({ result: results[data.id], network: false }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/marks.functions", () => ({
  approveCensusPoint: (input: { data: { id: string } }) => approve(input),
  getCensusStatus: async () => ({ geocoder: "openstreetmap", googleFallback: false, approved: 5, queue: ["a", "b", "c"], manual: [{ id: "m", country: "Южная Осетия", city: "Цхинвал", family: "Габуевы" }] }),
}));
const { CensusBulk } = await import("@/components/ironkarta/census-bulk");

describe("CensusBulk", () => {
  it("approves one by one, shows progress and the manual list", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CensusBulk />
      </QueryClientProvider>,
    );
    const button = await screen.findByRole("button", { name: "Одобрить все из переписи (3)" });
    expect(screen.getByText(/Нужны координаты вручную \(1\)/)).toBeTruthy();
    expect(screen.getByText("Координаты: OpenStreetMap")).toBeTruthy();
    expect(screen.queryByText(/Ключ Google/)).toBeNull();
    expect(screen.getByText(/Габуевы · Южная Осетия · Цхинвал/)).toBeTruthy();
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Одобрено 2 · в ручной список 1 · осталось 0 из 3 · готово/));
    expect(approve.mock.calls.map(([input]) => input.data.id)).toEqual(["a", "b", "c"]);
  });
});
