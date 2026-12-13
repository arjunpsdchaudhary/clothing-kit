import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import sparticuz from "@sparticuz/chromium";
import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";

const root = process.cwd();
const evidence = process.env.BROWSER_SCREENSHOTS_DIR;
test("real Chromium: responsive editor, keyboard, touch and accessibility", async (t) => {
  execFileSync("npm", ["run", "build"], { cwd: root, stdio: "pipe" });
  const bundle = await build({
    entryPoints: [resolve(root, "tests/browser/editor-harness.tsx")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    jsx: "automatic",
  });
  const html = readFileSync(resolve(root, "tests/browser/editor.html"));
  const server = createServer((req, res) => {
    if (req.url === "/bundle.js") {
      res.writeHead(200, { "content-type": "text/javascript" });
      res.end(bundle.outputFiles[0]?.contents);
    } else {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(html);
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
  if (evidence) mkdirSync(evidence, { recursive: true });
  for (const size of [
    { name: "desktop", width: 1280, height: 800, mobile: false },
    { name: "mobile", width: 320, height: 720, mobile: true },
  ]) {
    const browser = await chromium.launch({
      executablePath: await sparticuz.executablePath(),
      args: sparticuz.args,
      headless: true,
    });
    t.after(() => browser.close());
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      isMobile: size.mobile,
      hasTouch: size.mobile,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    /** @type {string[]} */
    const failures = [];
    page.on("pageerror", (error) => failures.push(error.message));
    await page.goto(`http://127.0.0.1:${address.port}/`);
    const surface = page.getByRole("application", {
      name: "Printable design surface",
    });
    const object = page.getByRole("button", { name: "shape" });
    await object.waitFor();
    await page.waitForFunction(() =>
      document.querySelector(".konvajs-content canvas"),
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      `${size.name}: horizontal overflow`,
    );
    const dimensions = await surface.evaluate((element) => {
      const content = element.querySelector(".konvajs-content");
      const canvas = element.querySelector("canvas");
      return {
        surface: element.clientWidth,
        stage: content?.getBoundingClientRect().width,
        canvas: canvas?.getBoundingClientRect().width,
        height: canvas?.getBoundingClientRect().height,
      };
    });
    assert.ok(
      Math.abs(dimensions.surface - (dimensions.stage ?? 0)) < 1,
      `${size.name}: stage width`,
    );
    assert.ok(
      Math.abs(dimensions.surface - (dimensions.canvas ?? 0)) < 1,
      `${size.name}: canvas width`,
    );
    assert.equal(dimensions.height, 240);
    assert.ok(dimensions.surface >= 200);
    if (!size.mobile) {
      await page.setViewportSize({ width: 600, height: size.height });
      await page.waitForFunction(() => {
        const surface = document.querySelector(
          '[aria-label="Printable design surface"]',
        );
        const stage = surface?.querySelector(".konvajs-content");
        return (
          !!surface &&
          !!stage &&
          Math.abs(
            surface.getBoundingClientRect().width -
              stage.getBoundingClientRect().width,
          ) < 1
        );
      });
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.waitForFunction(() => {
        const surface = document.querySelector(
          '[aria-label="Printable design surface"]',
        );
        const stage = surface?.querySelector(".konvajs-content");
        return (
          !!surface &&
          !!stage &&
          Math.abs(
            surface.getBoundingClientRect().width -
              stage.getBoundingClientRect().width,
          ) < 1
        );
      });
    }
    const axe = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(
      axe.violations.map(({ id }) => id),
      [],
      `${size.name}: axe violations`,
    );
    if (!size.mobile) {
      await page.keyboard.press("Tab");
      assert.equal(
        await surface.evaluate((el) => el === document.activeElement),
        true,
      );
      const focus = await surface.evaluate((el) => {
        const style = getComputedStyle(el);
        return {
          style: style.outlineStyle,
          width: parseFloat(style.outlineWidth),
        };
      });
      assert.notEqual(focus.style, "none");
      assert.ok(focus.width > 0);
      await page.keyboard.press("Tab");
      assert.equal(
        await object.evaluate((el) => el === document.activeElement),
        true,
      );
      await page.keyboard.press("Enter");
      assert.equal(await object.getAttribute("aria-pressed"), "true");
      await page.keyboard.press("Shift+Tab");
      assert.equal(
        await page
          .getByRole("button", { name: "Resize selected object" })
          .evaluate((el) => el === document.activeElement),
        true,
      );
      await page.keyboard.press("Shift+Tab");
      assert.equal(
        await surface.evaluate((el) => el === document.activeElement),
        true,
      );
      await page.keyboard.press("ArrowRight");
      assert.equal(
        await page.getByLabel("Object x position").textContent(),
        "31",
      );
      // Reach enabled toolbar buttons by keyboard rather than invoking click directly.
      /** @param {string} name */
      const focusButton = async (name) => {
        for (let i = 0; i < 12; i++) {
          if (
            await page
              .getByRole("button", { name })
              .evaluate((el) => el === document.activeElement)
          )
            return;
          await page.keyboard.press("Tab");
        }
        assert.fail(`Unable to tab to ${name}`);
      };
      await focusButton("Undo");
      await page.keyboard.press("Enter");
      assert.equal(
        await page.getByLabel("Object x position").textContent(),
        "30",
      );
      await focusButton("Redo");
      await page.keyboard.press("Enter");
      assert.equal(
        await page.getByLabel("Object x position").textContent(),
        "31",
      );
    } else {
      const canvas = surface.locator("canvas").first();
      await canvas.tap({ position: { x: 90, y: 90 } });
      assert.equal(await object.getAttribute("aria-pressed"), "true");
      await canvas.tap({ position: { x: 10, y: 10 } });
      assert.equal(await object.getAttribute("aria-pressed"), "false");
      await canvas.tap({ position: { x: 90, y: 90 } });
      assert.equal(await object.getAttribute("aria-pressed"), "true");
    }
    assert.equal(await object.getAttribute("aria-pressed"), "true");
    assert.equal(
      await object.evaluate((el) => getComputedStyle(el).backgroundColor),
      "rgb(23, 79, 156)",
    );
    const selectedAxe = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(
      selectedAxe.violations.map(({ id }) => id),
      [],
      `${size.name}: selected-state axe violations`,
    );
    assert.deepEqual(failures, []);
    if (evidence)
      await page.screenshot({
        path: resolve(evidence, `editor-${size.name}.png`),
        fullPage: true,
      });
    await context.close();
  }
});
