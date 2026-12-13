import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve, extname } from "node:path";
import sparticuz from "@sparticuz/chromium";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";

const root = process.cwd();
test("playground browser workflows on desktop and mobile", async (t) => {
  execFileSync(
    "npm",
    ["run", "build", "--workspace", "@clothing-kit/playground"],
    { cwd: root, stdio: "pipe" },
  );
  const dir = resolve(root, "apps/playground/dist");
  const server = createServer((req, res) => {
    const path =
      req.url === "/" ? "/index.html" : (req.url ?? "").split("?")[0];
    const file = resolve(dir, `.${path}`);
    if (!file.startsWith(`${dir}/`)) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      const types = {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
      };
      res.writeHead(200, {
        "content-type":
          types[/** @type {keyof typeof types} */ (extname(file))] ??
          "application/octet-stream",
      });
      res.end(readFileSync(file));
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await /** @type {Promise<void>} */ (
    new Promise((done) => {
      server.listen(0, "127.0.0.1", () => done());
    })
  );
  t.after(
    () =>
      /** @type {Promise<void>} */ (
        new Promise((done, reject) => {
          server.close((err) => (err ? reject(err) : done()));
        })
      ),
  );
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const evidence = process.env.PLAYGROUND_SCREENSHOTS_DIR;
  if (evidence) mkdirSync(evidence, { recursive: true });
  for (const spec of [
    { name: "desktop", width: 1280, height: 850, mobile: false },
    { name: "mobile", width: 320, height: 800, mobile: true },
  ]) {
    const browser = await chromium.launch({
      executablePath: await sparticuz.executablePath(),
      args: sparticuz.args,
      headless: true,
    });
    t.after(() => browser.close());
    const context = await browser.newContext({
      viewport: { width: spec.width, height: spec.height },
      isMobile: spec.mobile,
      hasTouch: spec.mobile,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    /** @type {string[]} */ const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto(`http://127.0.0.1:${address.port}/`);
    await page.getByRole("heading", { name: "Make your mark." }).waitFor();
    const surface = page.getByRole("application", {
      name: "Printable design surface",
    });
    await surface.locator("canvas").first().waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      `${spec.name}: page overflow`,
    );
    const widths = await surface.evaluate((el) => ({
      container: el.clientWidth,
      stage: el.querySelector(".konvajs-content")?.getBoundingClientRect()
        .width,
    }));
    assert.ok(Math.abs(widths.container - (widths.stage ?? 0)) <= 1);
    await page.getByRole("button", { name: /MAKE IT/ }).click();
    const text = page.locator("textarea[name=text]");
    await text.fill("Hello studio");
    await page.getByRole("button", { name: "Apply changes" }).click();
    assert.ok(
      await page.getByRole("button", { name: /Hello studio/ }).isVisible(),
    );
    await page.getByRole("button", { name: /Undo/ }).click();
    assert.ok(await page.getByRole("button", { name: /MAKE IT/ }).isVisible());
    await page.getByRole("button", { name: /Redo/ }).click();
    assert.ok(
      await page.getByRole("button", { name: /Hello studio/ }).isVisible(),
    );
    await surface.focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.getByLabel("X mm").inputValue(), "13");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    assert.ok(await page.getByText("A blank canvas awaits.").isVisible());
    await page.getByRole("button", { name: /Rectangle/ }).click();
    assert.ok(
      await page
        .getByRole("button", { name: /rectangle object-1/i })
        .isVisible(),
    );
    const canvas = surface.locator("canvas").first();
    if (spec.mobile) {
      await canvas.tap({ position: { x: 180, y: 180 } });
      await canvas.tap({ position: { x: 60, y: 60 } });
    } else {
      await canvas.click({ position: { x: 180, y: 180 } });
      await canvas.click({ position: { x: 60, y: 60 } });
    }
    assert.equal(
      await page
        .getByRole("button", { name: /rectangle object-1/i })
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.getByLabel("X mm").fill("99");
    await page.getByRole("button", { name: "Apply changes" }).click();
    assert.ok(await page.getByRole("alert").isVisible());
    await page.getByLabel("X mm").fill("25");
    await page.getByLabel("Fill color").fill("#375f3d");
    await page.getByRole("button", { name: "Apply changes" }).click();
    assert.equal(await page.getByLabel("X mm").inputValue(), "25");
    const violations = (await new AxeBuilder({ page }).analyze()).violations;
    assert.deepEqual(
      violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
      [],
      `${spec.name} accessibility`,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.deepEqual(errors, []);
    if (evidence)
      await page.screenshot({
        path: resolve(evidence, `playground-${spec.name}.png`),
        fullPage: true,
      });
    await page.getByRole("button", { name: "Delete object" }).click();
    assert.ok(await page.getByText("A blank canvas awaits.").isVisible());
    await page.getByRole("button", { name: "Front", exact: true }).click();
    assert.ok(
      await page.getByRole("button", { name: /Hello studio/ }).isVisible(),
    );
    await page.getByRole("button", { name: /Reset sample/ }).click();
    assert.ok(await page.getByRole("button", { name: /MAKE IT/ }).isVisible());
    await context.close();
  }
});
