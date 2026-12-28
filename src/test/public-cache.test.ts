import { describe, expect, it } from "vitest";
import { publicCacheHeaders, withPublicCache } from "@/lib/public-cache";

const ok = (status = 200) => new Response(status === 200 ? "page" : null, { status, headers: { "content-type": "text/html" } });

describe("public cache", () => {
  it("caches the shared public pages on the Vercel edge only", () => {
    for (const url of ["https://ossetia.live/", "https://ossetia.live/catalog", "https://ossetia.live/surname/suanovy?tab=tree", "https://ossetia.live/village/тли", "https://ossetia.live/sitemap.xml", "https://ossetia.live/og/surname/suanovy.jpg"]) {
      const h = publicCacheHeaders(new Request(url), ok());
      expect(h?.["vercel-cdn-cache-control"]).toContain("max-age=300");
      expect(h?.["cache-control"]).toContain("max-age=0");
    }
    expect(publicCacheHeaders(new Request("https://ossetia.live/surname/suanovy"), ok(307))).not.toBeNull();
    expect(withPublicCache(new Request("https://ossetia.live/"), ok()).headers.get("vercel-cdn-cache-control")).toContain("stale-while-revalidate");
  });

  it("does not cache private pages, writes, errors, signed-in requests, or a response that sets a cookie", () => {
    for (const path of ["/profile", "/messages", "/admin", "/moderation", "/my-line", "/_serverFn/abc"]) {
      expect(publicCacheHeaders(new Request(`https://ossetia.live${path}`), ok())).toBeNull();
    }
    expect(publicCacheHeaders(new Request("https://ossetia.live/", { method: "POST" }), ok())).toBeNull();
    expect(publicCacheHeaders(new Request("https://ossetia.live/", { headers: { authorization: "Bearer x" } }), ok())).toBeNull();
    const cookie = ok();
    cookie.headers.set("set-cookie", "session=1");
    expect(publicCacheHeaders(new Request("https://ossetia.live/"), cookie)).toBeNull();
    expect(publicCacheHeaders(new Request("https://ossetia.live/"), new Response("no", { status: 500 }))).toBeNull();
    expect(publicCacheHeaders(new Request("https://ossetia.live/surname/net"), ok(404))).toBeNull();
  });
});
