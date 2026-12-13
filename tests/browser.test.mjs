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
const PIXELS_PER_MM = 2;
test("real Chromium: responsive editor, keyboard, touch and accessibility", async (t) => {
  try {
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
      page.on("console", (message) => {
        if (message.type() === "error") failures.push(message.text());
      });
      await page.goto(`http://127.0.0.1:${address.port}/`);
      const surface = page.getByRole("application", {
        name: "Printable design surface",
      });
      const shape = page.getByRole("button", { name: "shape", exact: true });
      const text = page.getByRole("button", { name: "text", exact: true });
      const selection = page.getByLabel("Selection");
      const x = page.getByLabel("Object x position");
      const y = page.getByLabel("Object y position");
      const rotation = page.getByLabel("Object rotation");
      const zoom = page.getByLabel("Viewport zoom");
      await shape.waitFor();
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
          const el = document.querySelector(
            '[aria-label="Printable design surface"]',
          );
          const stage = el?.querySelector(".konvajs-content");
          return (
            !!el &&
            !!stage &&
            Math.abs(
              el.getBoundingClientRect().width -
                stage.getBoundingClientRect().width,
            ) < 1
          );
        });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.waitForFunction(() => {
          const el = document.querySelector(
            '[aria-label="Printable design surface"]',
          );
          const stage = el?.querySelector(".konvajs-content");
          return (
            !!el &&
            !!stage &&
            Math.abs(
              el.getBoundingClientRect().width -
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
      const canvas = surface.locator("canvas").first();
      const box = await canvas.boundingBox();
      assert.ok(box);
      /** @param {string} name */
      const step = (name) => console.log(`[browser] ${size.name}: ${name}`);
      /**
       * @param {{x:number,y:number}} from
       * @param {{x:number,y:number}} to
       * @param {{hold?: boolean}} [options]
       * @returns {Promise<import("playwright-core").CDPSession | null>}
       */
      const drag = async (from, to, options = {}) => {
        const x1 = box.x + from.x,
          y1 = box.y + from.y,
          x2 = box.x + to.x,
          y2 = box.y + to.y;
        if (size.mobile) {
          const client = await context.newCDPSession(page);
          await client.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{ x: x1, y: y1 }],
          });
          for (let i = 1; i <= 4; i++) {
            const progress = i / 4;
            await client.send("Input.dispatchTouchEvent", {
              type: "touchMove",
              touchPoints: [
                { x: x1 + (x2 - x1) * progress, y: y1 + (y2 - y1) * progress },
              ],
            });
          }
          if (!options.hold) {
            await client.send("Input.dispatchTouchEvent", {
              type: "touchEnd",
              touchPoints: [],
            });
            await client.detach();
            return null;
          }
          return client;
        } else {
          await page.mouse.move(x1, y1);
          await page.mouse.down();
          for (let i = 1; i <= 4; i++) {
            const progress = i / 4;
            await page.mouse.move(
              x1 + (x2 - x1) * progress,
              y1 + (y2 - y1) * progress,
            );
          }
          if (!options.hold) await page.mouse.up();
        }
        return null;
      };
      /** @param {import("playwright-core").CDPSession | null} client */
      const finish = async (client) => {
        if (client) {
          await client.send("Input.dispatchTouchEvent", {
            type: "touchEnd",
            touchPoints: [],
          });
          await client.detach();
        } else if (!size.mobile) await page.mouse.up();
      };
      // The shape frame starts at 20..50 mm x, 40..70 mm y on a 100 mm surface
      // rendered at 2 px/mm with the initial 1× viewport: ink near (35, 55) mm.
      const shapePoint = {
        x: (20 + 15) * PIXELS_PER_MM,
        y: (40 + 15) * PIXELS_PER_MM,
      };
      const textPoint = {
        x: (60 + 10) * PIXELS_PER_MM,
        y: (20 + 10) * PIXELS_PER_MM,
      };
      const inkBounds = async () =>
        canvas.evaluate((node) => {
          if (!(node instanceof HTMLCanvasElement))
            throw new Error("Expected canvas");
          const ctx = node.getContext("2d");
          if (!ctx) throw new Error("Missing context");
          const image = ctx.getImageData(0, 0, node.width, node.height);
          let left = node.width,
            top = node.height,
            right = -1,
            bottom = -1;
          for (let py = 0; py < node.height; py++)
            for (let px = 0; px < node.width; px++) {
              const i = (py * node.width + px) * 4;
              if ((image.data[i + 3] ?? 0) > 200) {
                left = Math.min(left, px);
                right = Math.max(right, px);
                top = Math.min(top, py);
                bottom = Math.max(bottom, py);
              }
            }
          return { left, top, right, bottom };
        });
      // --- Selection: tap one object, modifier-tap a second. ---
      step("selection-tap");
      await canvas.click({ position: shapePoint });
      assert.equal(await selection.textContent(), "shape");
      if (!size.mobile) {
        await shape.click();
        await text.click({ modifiers: ["Control"] });
        assert.equal(await selection.textContent(), "shape,text");
        // Marquee from empty space over both objects.
        step("marquee");
        await shape.click();
        await text.click({ modifiers: ["Control"] });
        await drag(
          { x: 2, y: 2 },
          { x: 95 * PIXELS_PER_MM - 4, y: 60 * PIXELS_PER_MM },
        );
        assert.equal(await selection.textContent(), "shape,text");
        // A plain tap on empty canvas clears the selection.
        await canvas.click({ position: { x: 5, y: 95 * PIXELS_PER_MM - 5 } });
        assert.equal(await selection.textContent(), "");
      }
      const original = await inkBounds();
      // --- Multi-selection group move, with live artwork tracking. ---
      step("group-select");
      if (!size.mobile) {
        await shape.click();
        await text.click({ modifiers: ["Control"] });
      } else {
        await canvas.tap({ position: shapePoint });
        await canvas.tap({ position: textPoint });
      }
      assert.equal(await selection.textContent(), "shape,text");
      const beforeX = await x.textContent();
      const beforeY = await y.textContent();
      const moveClient = await drag(
        shapePoint,
        {
          x: shapePoint.x + 20,
          y: shapePoint.y + 0,
        },
        { hold: true },
      );
      // Artwork (not only the outline) moves while the pointer is still down.
      const moving = await inkBounds();
      assert.equal(Math.round(moving.left - original.left), 20);
      assert.equal(await x.textContent(), beforeX);
      await finish(moveClient);
      assert.equal(Number(await x.textContent()), Number(beforeX) + 10);
      assert.equal(await y.textContent(), beforeY);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await x.textContent(), beforeX);
      assert.deepEqual(await inkBounds(), original);
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      assert.equal(Number(await x.textContent()), Number(beforeX) + 10);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      // --- Rotation: the round handle drags the group to a snapped angle. ---
      step("rotate");
      const rotate = page.getByRole("button", {
        name: "Rotate selected objects",
      });
      await rotate.scrollIntoViewIfNeeded();
      const rotateBox = await rotate.boundingBox();
      assert.ok(rotateBox);
      const rotateClient = await drag(
        {
          x: rotateBox.x - box.x + rotateBox.width / 2,
          y: rotateBox.y - box.y + rotateBox.height / 2,
        },
        {
          x: rotateBox.x - box.x + rotateBox.width / 2 + 26,
          y: rotateBox.y - box.y + rotateBox.height / 2 + 26,
        },
        { hold: true },
      );
      const rotatedInk = await inkBounds();
      assert.notDeepEqual(rotatedInk, original, "live rotation preview");
      await finish(rotateClient);
      assert.ok(
        [15, 30, 45].includes(Number(await rotation.textContent())),
        `rotation snapped: ${await rotation.textContent()}`,
      );
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await rotation.textContent(), "0");
      // --- Snapping guide appears while dragging and the release aligns. ---
      step("snap");
      await shape.click();
      const snapX = await x.textContent();
      const snapClient = await drag(
        shapePoint,
        {
          x: shapePoint.x + 20 * PIXELS_PER_MM - 10,
          y: shapePoint.y,
        },
        { hold: true },
      );
      assert.ok(
        (await page.locator("[data-guide]").count()) > 0,
        `${size.name}: snap guide visible`,
      );
      await finish(snapClient);
      assert.notEqual(await x.textContent(), snapX);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await x.textContent(), snapX);
      // --- Viewport: zoom never enters the document or history. ---
      step("viewport");
      const zoomBefore = Number(await zoom.textContent());
      await page.getByRole("button", { name: "Zoom out" }).click();
      assert.ok(Number(await zoom.textContent()) < zoomBefore);
      assert.equal(await x.textContent(), snapX);
      await page.getByRole("button", { name: "Fit printable area" }).click();
      assert.ok(Number(await zoom.textContent()) > 0);
      assert.equal(await x.textContent(), snapX);
      await page.getByRole("button", { name: "Zoom in" }).click();
      assert.equal(await x.textContent(), snapX);
      await page.getByRole("button", { name: "Reset zoom and pan" }).click();
      assert.equal(Number(await zoom.textContent()), 1);
      assert.deepEqual(await inkBounds(), original);
      // --- Pan does not move artwork. ---
      step("pan");
      await page.getByRole("button", { name: "Pan tool" }).click();
      const panClient = await drag(
        { x: 10, y: 10 },
        { x: 40, y: 40 },
        {
          hold: true,
        },
      );
      const panned = await inkBounds();
      assert.notDeepEqual(panned, original);
      await finish(panClient);
      assert.equal(await x.textContent(), snapX);
      await page.getByRole("button", { name: "Pan tool" }).click();
      await page.getByRole("button", { name: "Reset zoom and pan" }).click();
      assert.deepEqual(await inkBounds(), original);
      // --- Cancellation: Escape and pointer cancel leave history untouched. ---
      step("cancel");
      await shape.click();
      const cancelClient = await drag(
        shapePoint,
        {
          x: shapePoint.x + 30,
          y: shapePoint.y + 30,
        },
        { hold: true },
      );
      assert.notDeepEqual(await inkBounds(), original);
      if (size.mobile) {
        await cancelClient?.send("Input.dispatchTouchEvent", {
          type: "touchCancel",
          touchPoints: [],
        });
        await cancelClient?.detach();
      } else {
        await page.keyboard.press("Escape");
        await page.mouse.down();
        await page.mouse.up();
      }
      assert.deepEqual(await inkBounds(), original);
      assert.equal(await x.textContent(), snapX);
      // --- Keyboard alternatives and focus visibility on desktop. ---
      step("keyboard");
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
        await page.getByRole("button", { name: "shape", exact: true }).click();
        await surface.focus();
        await page.keyboard.press("ArrowRight");
        assert.equal(Number(await x.textContent()), Number(snapX) + 1);
        await page.keyboard.press("Control+a");
        assert.equal(await selection.textContent(), "shape,text");
        await page.keyboard.press("ArrowDown");
        assert.equal(Number(await y.textContent()), 41);
        await page.getByRole("button", { name: "Undo", exact: true }).click();
        await page.getByRole("button", { name: "Undo", exact: true }).click();
        assert.equal(await x.textContent(), snapX);
        assert.equal(await y.textContent(), "40");
      }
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
  } catch (error) {
    const detail = String(error instanceof Error ? error.stack : error)
      .replace(/\r?\n/g, " | ")
      .slice(0, 6000);
    console.log(`::error title=editor browser test::${detail}`);
    throw error;
  }
});
