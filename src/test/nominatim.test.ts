import { describe, expect, it, vi } from "vitest";
import { nominatimLookup, NOMINATIM_USER_AGENT } from "@/lib/nominatim";

const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("nominatimLookup", () => {
  it("asks by city and ISO country in Russian, with the User-Agent", async () => {
    const fetcher = reply([{ lat: "52.51", lon: "13.39", name: "Берлин", addresstype: "city" }]);
    expect(await nominatimLookup("Германия", "Берлин", fetcher)).toEqual({ latitude: 52.51, longitude: 13.39 });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    const params = new URL(url).searchParams;
    expect(new URL(url).origin + new URL(url).pathname).toBe("https://nominatim.openstreetmap.org/search");
    expect(Object.fromEntries(params)).toEqual({ format: "json", limit: "1", "accept-language": "ru", country: "DE", city: "Берлин" });
    expect((init.headers as Record<string, string>)["User-Agent"]).toBe(NOMINATIM_USER_AGENT);
  });

  it("searches by country only when there is no city", async () => {
    const fetcher = reply([{ lat: "40.4", lon: "-3.7", name: "Испания", addresstype: "country" }]);
    expect(await nominatimLookup("Испания", null, fetcher)).toEqual({ latitude: 40.4, longitude: -3.7 });
    expect(new URL((fetcher.mock.calls[0] as unknown as [string])[0]).searchParams.has("city")).toBe(false);
  });

  it("accepts a city-county with the same name but not an unrelated locality", async () => {
    expect(await nominatimLookup("Норвегия", "Осло", reply([{ lat: "59.9", lon: "10.7", name: "Осло", addresstype: "county" }]))).not.toBeNull();
    expect(await nominatimLookup("Испания", "Терраса", reply([{ lat: "39.7", lon: "2.7", name: "Son Terrasa", addresstype: "locality" }]))).toBeNull();
    expect(await nominatimLookup("Южная Осетия", "Цхинвал", reply([]))).toBeNull();
  });

  it("throws on a service failure instead of reporting «not found»", async () => {
    await expect(nominatimLookup("Германия", "Бонн", reply({ error: "busy" }, 429))).rejects.toThrow("Сервис координат недоступен");
  });
});
