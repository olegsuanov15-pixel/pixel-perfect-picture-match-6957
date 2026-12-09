// Скорость на телефоне (задание 9.12, п. 5): 390x844, процессор в 4 раза медленнее, сеть «быстрый 3G/медленный 4G»
// (1,6 Мбит/с вниз, 750 кбит/с вверх, задержка 150 мс), кэш пустой. Три замера, медиана.
// node e2e/skorost.mjs <сайт> путь1 путь2 ...
import { chromium } from "playwright";
const [H = "https://www.ossetia.live", ...paths] = process.argv.slice(2);
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const median = (xs) => [...xs].sort((a, c) => a - c)[Math.floor(xs.length / 2)];
for (const path of paths) {
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => {
      localStorage.setItem("ironkarta:intro-seen", "1");
      window.__lcp = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    });
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    let bytes = 0, requests = 0;
    cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; requests += 1; });
    const t0 = Date.now();
    await p.goto(`${H}${path}`, { waitUntil: "load", timeout: 120000 });
    const load = Date.now() - t0;
    await p.waitForLoadState("networkidle", { timeout: 120000 }).catch(() => {});
    const idle = Date.now() - t0;
    const m = await p.evaluate(() => ({
      fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0,
      lcp: window.__lcp,
      ttfb: performance.getEntriesByType("navigation")[0]?.responseStart ?? 0,
    }));
    runs.push({ ...m, load, idle, kb: Math.round(bytes / 1024), requests });
    await ctx.close();
  }
  const r = (k) => Math.round(median(runs.map((x) => x[k])));
  console.log(`${path}\tTTFB ${r("ttfb")} мс\tFCP ${r("fcp")} мс\tLCP ${r("lcp")} мс\tload ${r("load")} мс\tсеть стихла ${r("idle")} мс\t${r("kb")} КБ\t${r("requests")} запросов`);
}
await b.close();
