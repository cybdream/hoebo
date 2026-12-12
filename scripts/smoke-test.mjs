#!/usr/bin/env node
// [KO] 실제 브라우저(Chromium)로 뷰어를 띄워 첫 화면, 기사 선택, 검색, 코너 화면, 공유 링크가 동작하는지 확인합니다.
//      외부 요청(이미지, 웹폰트)은 차단해 네트워크 상태와 상관없이 같은 결과가 나오게 합니다.
// [EN] Loads the viewer in Chromium and checks the first screen, article selection, search,
//      corner view and shared links. External requests are blocked so results do not depend on the network.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const root = path.resolve(process.argv[2] || ".");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json"
};

const failures = [];

// [KO] 조건이 거짓이면 실패 목록에 추가합니다.
// [EN] Records a failure when the condition is false.
function check(condition, message) {
  if (condition) {
    console.log(`  ok   ${message}`);
  } else {
    console.log(`  FAIL ${message}`);
    failures.push(message);
  }
}

// [KO] 저장소 폴더를 그대로 내보내는 작은 정적 서버입니다.
// [EN] Minimal static server for the repository folder.
function startServer() {
  const server = http.createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      const filePath = path.join(root, urlPath.endsWith("/") ? `${urlPath}index.html` : urlPath);
      if (!filePath.startsWith(root)) {
        res.writeHead(403).end();
        return;
      }
      const body = await fs.readFile(filePath);
      res.writeHead(200, { "content-type": MIME[path.extname(filePath)] || "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function run() {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();

  try {
    for (const viewport of [{ name: "desktop", width: 1400, height: 900 }, { name: "mobile", width: 390, height: 844 }]) {
      console.log(`[smoke] ${viewport.name}`);
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
      await context.route("**/*", (route) => {
        const url = route.request().url();
        return url.startsWith(base) ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));

      await page.goto(base, { waitUntil: "networkidle" });
      await page.waitForSelector(".article-card", { state: "attached", timeout: 15000 }).catch(() => {});

      check(await page.evaluate(() => document.compatMode) === "CSS1Compat", "page renders in standards mode");
      check(await page.$$eval("#issueSelect option", (options) => options.length) > 0, "issue selector has issues");
      check(await page.$$eval(".article-card", (cards) => cards.length) > 0, "article list is not empty");
      const title = (await page.textContent("#articleTitle"))?.trim();
      check(Boolean(title), "an article is shown");
      check(/[#&]a=w\d+-/.test(await page.evaluate(() => location.hash)), "article id is in the URL");

      if (viewport.name === "mobile") {
        check(await page.evaluate(() => window.scrollY) === 0, "mobile first load stays at the top");
      }

      if (viewport.name === "desktop") {
        await page.click(".article-card >> nth=1");
        const secondHash = await page.evaluate(() => location.hash);
        const secondTitle = (await page.textContent("#articleTitle"))?.trim();
        check(secondTitle && secondTitle !== title, "clicking another article shows it");

        await page.fill("#searchInput", "zzzz-없는-검색어");
        check((await page.textContent("#articleList")).includes("없습니다"), "search with no match shows an empty message");
        await page.fill("#searchInput", "");

        await page.selectOption("#searchScopeSelect", "all");
        await page.fill("#searchInput", "치성");
        await page.waitForFunction(() => /전체/.test(document.querySelector("#resultMeta")?.textContent || ""), null, { timeout: 15000 }).catch(() => {});
        check(/전체/.test(await page.textContent("#resultMeta")), "search across all issues returns results");
        await page.fill("#searchInput", "");
        await page.selectOption("#searchScopeSelect", "issue");

        await page.click("#tabCorner");
        await page.waitForSelector(".corner-card", { timeout: 15000 }).catch(() => {});
        check(await page.$$eval(".corner-card", (cards) => cards.length) > 0, "corner view lists corners");
        check(await page.getAttribute("#tabCorner", "aria-selected") === "true", "corner tab is marked selected");

        const shared = await context.newPage();
        shared.on("pageerror", (error) => pageErrors.push(error.message));
        await shared.goto(`${base}${secondHash}`, { waitUntil: "networkidle" });
        await shared.waitForFunction((expected) => document.querySelector("#articleTitle")?.textContent.trim() === expected, secondTitle, { timeout: 15000 }).catch(() => {});
        check((await shared.textContent("#articleTitle"))?.trim() === secondTitle, "a shared link opens the same article");
      }

      check(pageErrors.length === 0, `no page errors${pageErrors.length ? `: ${pageErrors.join(" | ")}` : ""}`);
      await context.close();
    }
    console.log("[smoke] installable app (PWA)");
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await context.route("**/*", (route) => {
        const url = route.request().url();
        return url.startsWith(base) ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await page.goto(base, { waitUntil: "networkidle" });

      const manifestHref = await page.getAttribute('link[rel="manifest"]', "href");
      const manifestResponse = manifestHref ? await page.request.get(new URL(manifestHref, base).href) : null;
      const manifest = manifestResponse?.ok() ? await manifestResponse.json().catch(() => null) : null;
      check(Boolean(manifest), "web app manifest is linked and valid JSON");
      check(manifest?.display === "standalone" && manifest?.start_url === "./" && manifest?.scope === "./", "manifest opens standalone with relative start_url/scope");
      const iconSizes = (manifest?.icons || []).map((icon) => icon.sizes);
      check(iconSizes.includes("192x192") && iconSizes.includes("512x512"), "manifest has 192px and 512px icons");
      for (const icon of manifest?.icons || []) {
        const response = await page.request.get(new URL(icon.src, base).href);
        check(response.ok(), `icon ${icon.src} exists`);
      }

      const swReady = await page.evaluate(async () => {
        const registration = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((resolve) => setTimeout(() => resolve(null), 10000))
        ]);
        return Boolean(registration?.active);
      });
      check(swReady, "service worker is registered and active");

      await page.reload({ waitUntil: "networkidle" });
      check(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), "service worker controls the page");
      const onlineTitle = (await page.textContent("#articleTitle"))?.trim();

      await context.setOffline(true);
      await page.reload({ waitUntil: "load" }).catch(() => {});
      await page.waitForFunction(() => document.querySelector("#articleTitle")?.textContent.trim(), null, { timeout: 15000 }).catch(() => {});
      check((await page.textContent("#articleTitle"))?.trim() === onlineTitle, "an article already seen opens offline");
      await context.setOffline(false);

      check(pageErrors.length === 0, `no page errors${pageErrors.length ? `: ${pageErrors.join(" | ")}` : ""}`);
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length > 0) {
    console.error(`[smoke] ${failures.length} check(s) failed`);
    process.exit(1);
  }
  console.log("[smoke] all checks passed");
}

run().catch((error) => {
  console.error(`[smoke] failed: ${error.stack || error.message}`);
  process.exit(1);
});
