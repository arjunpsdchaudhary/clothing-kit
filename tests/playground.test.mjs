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
  try {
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
      /** @param {number} x @param {number} y @param {number} dx @param {number} dy */
      const drag = async (x, y, dx, dy) => {
        if (spec.mobile) {
          const client = await context.newCDPSession(page);
          await client.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{ x, y }],
          });
          await client.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x: x + dx / 2, y: y + dy / 2 }],
          });
          await client.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x: x + dx, y: y + dy }],
          });
          await client.send("Input.dispatchTouchEvent", {
            type: "touchEnd",
            touchPoints: [],
          });
          await client.detach();
        } else {
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + dx / 2, y + dy / 2);
          await page.mouse.move(x + dx, y + dy);
          await page.mouse.up();
        }
      };
      /** @param {import("playwright-core").Locator} canvas @param {{x:number,y:number,width:number,height:number}} box @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2 */
      const dragCanvas = async (canvas, box, x1, y1, x2, y2) => {
        void canvas;
        await drag(box.x + x1, box.y + y1, x2 - x1, y2 - y1);
      };
      /** Physical X of the first object in the inspector or list. */
      const getX = async () =>
        Number(await page.getByLabel("X mm").inputValue());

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
      assert.ok(
        await page.getByRole("button", { name: /MAKE IT/ }).isVisible(),
      );
      await page.getByRole("button", { name: /Redo/ }).click();
      assert.ok(
        await page.getByRole("button", { name: /Hello studio/ }).isVisible(),
      );
      await surface.focus();
      await page.keyboard.press("ArrowRight");
      assert.equal(await page.getByLabel("X mm").inputValue(), "13");
      await surface.scrollIntoViewIfNeeded();
      const textCanvas = surface.locator("canvas").first();
      const textBox = await textCanvas.boundingBox();
      assert.ok(textBox);
      const ink = await textCanvas.evaluate((canvas) => {
        if (!(canvas instanceof HTMLCanvasElement))
          throw new Error("Expected a canvas");
        const context = canvas.getContext("2d");
        if (!context) throw new Error("No 2D context");
        const data = context.getImageData(0, 0, canvas.width, canvas.height);
        for (let y = 42; y < 100; y++)
          for (let x = 28; x < 170; x++) {
            if ((data.data[(y * data.width + x) * 4 + 3] ?? 0) > 80)
              return { x, y };
          }
        throw new Error("No visible text pixel");
      });
      await drag(textBox.x + ink.x, textBox.y + ink.y, 10, 0);
      assert.equal(await page.getByLabel("X mm").inputValue(), "18");
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await page.getByLabel("X mm").inputValue(), "13");
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      assert.equal(await page.getByLabel("X mm").inputValue(), "18");

      await page.getByRole("button", { name: "Back", exact: true }).click();
      assert.ok(await page.getByText("A blank canvas awaits.").isVisible());
      // The 100mm printable area renders at 2px/mm inside a 200x200 stage.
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
      // Inspect the rendered canvas while the pointer is still down, not the DOM outline.
      const pixels = async () => {
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        return canvas.evaluate((node) => {
          if (!(node instanceof HTMLCanvasElement))
            throw new Error("Expected canvas");
          const ctx = node.getContext("2d");
          if (!ctx) throw new Error("Missing context");
          const image = ctx.getImageData(0, 0, node.width, node.height);
          let left = node.width,
            top = node.height,
            right = -1,
            bottom = -1;
          for (let y = 0; y < node.height; y++)
            for (let x = 0; x < node.width; x++) {
              const i = (y * node.width + x) * 4;
              if ((image.data[i + 3] ?? 0) > 200) {
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
              }
            }
          return { left, top, right, bottom };
        });
      };
      const client = spec.mobile ? await context.newCDPSession(page) : null;
      /** @param {number} x @param {number} y */
      const start = async (x, y) => {
        if (client)
          await client.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{ x, y }],
          });
        else {
          await page.mouse.move(x, y);
          await page.mouse.down();
        }
      };
      /** @param {number} x @param {number} y */
      const move = async (x, y) => {
        if (client)
          await client.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x, y }],
          });
        else await page.mouse.move(x, y);
      };
      const end = async () => {
        if (client)
          await client.send("Input.dispatchTouchEvent", {
            type: "touchEnd",
            touchPoints: [],
          });
        else await page.mouse.up();
      };
      await surface.scrollIntoViewIfNeeded();
      const initialBox = await canvas.boundingBox();
      assert.ok(initialBox);
      const original = await pixels();
      await start(initialBox.x + 90, initialBox.y + 70);
      await move(initialBox.x + 100, initialBox.y + 70);
      const halfway = await pixels();
      assert.equal(halfway.left, original.left + 10);
      assert.equal(await page.getByLabel("X mm").inputValue(), "25");
      await move(initialBox.x + 110, initialBox.y + 70);
      const dragged = await pixels();
      assert.equal(dragged.left, original.left + 20);
      await end();
      assert.deepEqual(await pixels(), dragged);
      assert.equal(await page.getByLabel("X mm").inputValue(), "35");
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.deepEqual(await pixels(), original);
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      assert.deepEqual(await pixels(), dragged);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await surface.scrollIntoViewIfNeeded();
      const resizeControl = page.getByRole("button", {
        name: "Resize selected object",
      });
      const resizeBox = await resizeControl.boundingBox();
      assert.ok(resizeBox);
      const rx = resizeBox.x + resizeBox.width / 2,
        ry = resizeBox.y + resizeBox.height / 2;
      await start(rx, ry);
      await move(rx + 10, ry + 10);
      const resized = await pixels();
      assert.equal(resized.right, original.right + 10);
      assert.equal(resized.bottom, original.bottom + 10);
      assert.equal(await page.getByLabel("Width mm").inputValue(), "50");
      await end();
      assert.deepEqual(await pixels(), resized);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.deepEqual(await pixels(), original);
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      assert.deepEqual(await pixels(), resized);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await surface.scrollIntoViewIfNeeded();
      const cancelBox = await canvas.boundingBox();
      assert.ok(cancelBox);
      await start(cancelBox.x + 90, cancelBox.y + 70);
      await move(cancelBox.x + 100, cancelBox.y + 70);
      assert.notDeepEqual(await pixels(), original);
      await page.keyboard.press("Escape");
      assert.deepEqual(await pixels(), original);
      await end();
      await start(cancelBox.x + 90, cancelBox.y + 70);
      await move(cancelBox.x + 100, cancelBox.y + 70);
      assert.notDeepEqual(await pixels(), original);
      if (client)
        await client.send("Input.dispatchTouchEvent", {
          type: "touchCancel",
          touchPoints: [],
        });
      else {
        await surface.dispatchEvent("pointercancel", { pointerId: 1 });
        await end();
      }
      assert.deepEqual(await pixels(), original);
      await start(cancelBox.x + 90, cancelBox.y + 70);
      await move(cancelBox.x - 20, cancelBox.y + 70);
      assert.notDeepEqual(await pixels(), original);
      await end();
      assert.deepEqual(await pixels(), original);
      assert.ok(await page.getByRole("alert").isVisible());
      assert.equal(await page.getByLabel("X mm").inputValue(), "25");
      await surface.scrollIntoViewIfNeeded();
      const cancelResizeBox = await resizeControl.boundingBox();
      assert.ok(cancelResizeBox);
      const cx = cancelResizeBox.x + cancelResizeBox.width / 2,
        cy = cancelResizeBox.y + cancelResizeBox.height / 2;
      await start(cx, cy);
      await move(cx + 10, cy + 10);
      assert.notDeepEqual(await pixels(), original);
      await page.keyboard.press("Escape");
      assert.deepEqual(await pixels(), original);
      await end();
      await start(cx, cy);
      await move(cx + 10, cy + 10);
      assert.notDeepEqual(await pixels(), original);
      if (client)
        await client.send("Input.dispatchTouchEvent", {
          type: "touchCancel",
          touchPoints: [],
        });
      else {
        await resizeControl.dispatchEvent("pointercancel", { pointerId: 1 });
        await end();
      }
      assert.deepEqual(await pixels(), original);
      await start(cx, cy);
      await move(cx + 160, cy + 10);
      assert.notDeepEqual(await pixels(), original);
      await end();
      assert.deepEqual(await pixels(), original);
      assert.ok(await page.getByRole("alert").isVisible());
      if (!client) {
        await start(cx, cy);
        await move(cx + 10, cy + 10);
        assert.notDeepEqual(await pixels(), original);
        await resizeControl.dispatchEvent("lostpointercapture", {
          pointerId: 1,
        });
        await end();
        assert.deepEqual(await pixels(), original);
      }
      // Redo survives the cancelled and rejected gestures.
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      assert.deepEqual(await pixels(), resized);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.deepEqual(await pixels(), original);
      await client?.detach();
      // Gestures use one final command: multiple intermediate moves create one undo entry.
      await surface.scrollIntoViewIfNeeded();
      let box = await canvas.boundingBox();
      assert.ok(box);
      await drag(box.x + 90, box.y + 70, 10, 0);
      assert.equal(await page.getByLabel("X mm").inputValue(), "30");
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await page.getByLabel("X mm").inputValue(), "25");
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      assert.equal(await page.getByLabel("X mm").inputValue(), "30");
      await surface.scrollIntoViewIfNeeded();
      let handle = page.getByRole("button", { name: "Resize selected object" });
      let handleBox = await handle.boundingBox();
      assert.ok(handleBox);
      await drag(
        handleBox.x + handleBox.width / 2,
        handleBox.y + handleBox.height / 2,
        10,
        10,
      );
      assert.equal(await page.getByLabel("Width mm").inputValue(), "55");
      assert.equal(await page.getByLabel("Height mm").inputValue(), "35");
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await page.getByLabel("Width mm").inputValue(), "50");
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      assert.equal(await page.getByLabel("Width mm").inputValue(), "55");
      await handle.focus();
      await page.keyboard.press("ArrowRight");
      assert.equal(await page.getByLabel("Width mm").inputValue(), "56");
      assert.equal(await page.getByLabel("Height mm").inputValue(), "35");
      await page.getByLabel("Rotation degrees").fill("90");
      await page.getByRole("button", { name: "Apply changes" }).click();
      await surface.scrollIntoViewIfNeeded();
      handle = page.getByRole("button", { name: "Resize selected object" });
      handleBox = await handle.boundingBox();
      assert.ok(handleBox);
      await drag(
        handleBox.x + handleBox.width / 2,
        handleBox.y + handleBox.height / 2,
        0,
        10,
      );
      assert.equal(await page.getByLabel("Width mm").inputValue(), "61");
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await page.getByLabel("Width mm").inputValue(), "56");
      // A gesture beyond printable bounds is rejected and must not change the document.
      await surface.scrollIntoViewIfNeeded();
      box = await canvas.boundingBox();
      assert.ok(box);
      const oldX = await page.getByLabel("X mm").inputValue();
      await drag(box.x + 100, box.y + 75, -110, 0);
      assert.equal(await page.getByLabel("X mm").inputValue(), oldX);
      assert.ok(await page.getByRole("alert").isVisible());
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await page.getByLabel("Rotation degrees").inputValue(), "0");
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      assert.equal(
        await page.getByLabel("Rotation degrees").inputValue(),
        "90",
      );
      if (!spec.mobile) {
        await surface.scrollIntoViewIfNeeded();
        box = await canvas.boundingBox();
        assert.ok(box);
        await page.mouse.move(box.x + 100, box.y + 75);
        await page.mouse.down();
        await page.mouse.move(box.x + 110, box.y + 75);
        await page.keyboard.press("Escape");
        await page.mouse.up();
        assert.equal(await page.getByLabel("X mm").inputValue(), oldX);
      }
      await surface.scrollIntoViewIfNeeded();
      handleBox = await handle.boundingBox();
      assert.ok(handleBox);
      const oldHeight = await page.getByLabel("Height mm").inputValue();
      await drag(
        handleBox.x + handleBox.width / 2,
        handleBox.y + handleBox.height / 2,
        -100,
        0,
      );
      assert.equal(await page.getByLabel("Height mm").inputValue(), oldHeight);
      assert.ok(await page.getByRole("alert").isVisible());
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await page.getByLabel("Rotation degrees").inputValue(), "0");
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      assert.equal(
        await page.getByLabel("Rotation degrees").inputValue(),
        "90",
      );
      if (!spec.mobile) {
        await surface.scrollIntoViewIfNeeded();
        box = await canvas.boundingBox();
        assert.ok(box);
        await page.mouse.move(box.x + 100, box.y + 75);
        await page.mouse.down();
        await page.mouse.move(box.x + 110, box.y + 75);
        await surface.dispatchEvent("pointercancel", { pointerId: 1 });
        await page.mouse.up();
        assert.equal(await page.getByLabel("X mm").inputValue(), oldX);
      }
      // --- Issue #23: multi-object design, group selection and rotation. ---
      await page.getByRole("button", { name: /Reset sample/ }).click();
      await page.getByRole("button", { name: "Front", exact: true }).click();
      const objects = page.locator(".object-list .object");
      await objects.first().waitFor();
      // Select the circle and banner through the object list with modifier clicks.
      await page.getByRole("button", { name: "ellipse sun" }).click();
      await page.getByRole("button", { name: "rectangle banner" }).click({
        modifiers: ["Control"],
      });
      assert.equal(
        await page
          .getByRole("button", { name: "ellipse sun" })
          .getAttribute("aria-pressed"),
        "true",
      );
      assert.ok(await page.getByText("2 objects selected").isVisible());
      // Group move: drag the circle right by 15mm. At 2px/mm and the 1x
      // viewport that is 30px, and the next guide is 36mm away, so it is exact.
      await surface.scrollIntoViewIfNeeded();
      const groupCanvas = surface.locator("canvas").first();
      const sunBox = await groupCanvas.boundingBox();
      assert.ok(sunBox);
      const sunX = await getX();
      await dragCanvas(groupCanvas, sunBox, 100, 160, 130, 160);
      assert.equal(await getX(), sunX + 15);
      assert.equal(
        await page
          .getByRole("button", { name: "rectangle banner" })
          .getAttribute("aria-pressed"),
        "true",
      );
      // Rotate the group 15° clockwise from the group inspector, then undo the
      // rotation only: the group move must survive.
      await page
        .getByRole("button", { name: /Rotate selection 15 degrees clockwise/ })
        .click();
      await page.getByRole("button", { name: "ellipse sun" }).click();
      assert.equal(
        await page.getByLabel("Rotation degrees").inputValue(),
        "15",
      );
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await page.getByLabel("Rotation degrees").inputValue(), "0");
      assert.equal(await getX(), sunX + 15);
      // One more undo reverts the group move; redo restores it.
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await getX(), sunX);
      await page.getByRole("button", { name: "Redo", exact: true }).click();
      assert.equal(await getX(), sunX + 15);
      // Marquee selection from empty canvas (desktop pointer).
      if (!spec.mobile) {
        await groupCanvas.click({ position: { x: 5, y: 5 } });
        await dragCanvas(groupCanvas, sunBox, 8, 8, 192, 192);
        assert.ok(await page.getByText("3 objects selected").isVisible());
        await page.getByRole("button", { name: "ellipse sun" }).click();
      }
      // Viewport controls are transient and never mutate object geometry.
      const zoomValue = () => page.getByLabel("Zoom level").textContent();
      const zoomBefore = await zoomValue();
      await page.getByRole("button", { name: "Zoom in" }).click();
      assert.notEqual(await zoomValue(), zoomBefore);
      await page.getByRole("button", { name: "Fit printable area" }).click();
      assert.ok(await zoomValue());
      await page.getByRole("button", { name: "Reset zoom and pan" }).click();
      assert.equal(await zoomValue(), "100%");
      assert.equal(await getX(), sunX + 15);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      assert.equal(await getX(), sunX);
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
      // Capture the multi-object design with the manipulation controls visible.
      await page.getByRole("button", { name: /Reset sample/ }).click();
      await page.getByRole("button", { name: "ellipse sun" }).click();
      await page.getByRole("button", { name: "rectangle banner" }).click({
        modifiers: ["Control"],
      });
      await surface.scrollIntoViewIfNeeded();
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
      assert.ok(
        await page.getByRole("button", { name: /MAKE IT/ }).isVisible(),
      );
      await context.close();
    }
  } catch (error) {
    const detail = String(error instanceof Error ? error.stack : error)
      .replace(/\r?\n/g, " | ")
      .slice(0, 6000);
    console.log(`::error title=playground browser test::${detail}`);
    throw error;
  }
});
