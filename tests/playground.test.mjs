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
    assert.equal(await page.getByLabel("Rotation degrees").inputValue(), "90");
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
    assert.equal(await page.getByLabel("Rotation degrees").inputValue(), "90");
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
