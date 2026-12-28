import { describe, expect, it } from "vitest";
import { publicCacheControl } from "@/lib/public-cache";

const ok = () => new Response("page", { status: 200, headers: { "content-type": "text/html" } });

describe("public cache", () => {
  it("caches the shared public pages", () => {
    for (const url of ["https://ossetia.live/", "https://ossetia.live/catalog", "https://ossetia.live/surname/suanovy", "https://ossetia.live/village/dargavs"]) {
      expect(publicCacheControl(new Request(url), ok())).toContain("s-maxage=600,");
    }
  });

  it("does not cache private pages, writes, or a response that sets a cookie", () => {
    expect(publicCacheControl(new Request("https://ossetia.live/profile"), ok())).toBeNull();
    expect(publicCacheControl(new Request("https://ossetia.live/messages"), ok())).toBeNull();
    expect(publicCacheControl(new Request("https://ossetia.live/admin"), ok())).toBeNull();
    expect(publicCacheControl(new Request("https://ossetia.live/", { method: "POST" }), ok())).toBeNull();
    const cookie = ok();
    cookie.headers.set("set-cookie", "session=1");
    expect(publicCacheControl(new Request("https://ossetia.live/"), cookie)).toBeNull();
    expect(publicCacheControl(new Request("https://ossetia.live/"), new Response("no", { status: 500 }))).toBeNull();
  });
});
