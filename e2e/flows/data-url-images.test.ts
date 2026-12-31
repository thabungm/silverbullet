import { Buffer } from "node:buffer";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import {
  expect,
  gotoSilverBulletPage,
  type SBServer,
  test,
} from "../fixtures/core.ts";

const pixelBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const dataImage = `data:image/png;base64,${pixelBase64}`;
const alt = "SQLite (FTS5 + vec)";

test.use({
  spaceFiles: {
    "Pasted.md": `# Pasted\n\nPasted intro line\n\n![${alt}](${dataImage})\n\nDone.\n`,
    "Host.md": "# Host\n\n![[Pasted]]\n\nDone.\n",
    "Table.md": `# Table\n\n| Name | Picture |\n|---|---|\n| Pixel | ![${alt}](${dataImage}) |\n\nDone.\n`,
    "Html.md": `# Html\n\n<img alt="${alt}" src="${dataImage}">\n\nDone.\n`,
    "Unsafe.md":
      '# Unsafe\n\n<a href="data:text/html,%3Cb%3Ex%3C/b%3E">bad link</a>\n\n<img alt="bad" src="data:text/html,x">\n\n![doc](data:text/html;base64,PGI+eDwvYj4=)\n\nDone.\n',
    "Normal.md":
      "# Normal\n\n![[Assets/pixel.png]]\n\n![Local](Assets/pixel.png)\n\n![Remote](https://example.com/pic.png)\n\n| Kind | Picture |\n|---|---|\n| Wiki | ![[Assets/pixel.png]] |\n| Local | ![Local](Assets/pixel.png) |\n| Remote | ![Remote](https://example.com/pic.png) |\n\nDone.\n",
  },
});

async function showPage(
  page: Page,
  sbServer: SBServer,
  name: string,
): Promise<void> {
  await gotoSilverBulletPage(page, sbServer, name);
  // Move the cursor out of every embed so it renders instead of showing source.
  await page.evaluate(() => {
    const view = (globalThis as any).client.editorView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
  });
}

async function expectDecoded(image: Locator): Promise<void> {
  await expect
    .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
}

test("data URL image renders in the editor (embed-data-url-images AC1)", async ({
  page,
  sbServer,
}) => {
  await showPage(page, sbServer, "Pasted");
  const image = page.locator("#sb-editor .sb-inline-content img");
  await expect(image).toHaveCount(1);
  await expect(image).toHaveAttribute("src", /^data:image\/png;base64,/);
  await expect(image).toHaveAttribute("alt", alt);
  await expectDecoded(image);
  const editor = page.locator("#sb-editor");
  await expect(editor).not.toContainText("Unsupported content");
  await expect(editor).not.toContainText("Error");
});

test("data URL image renders inside a transcluded page (embed-data-url-images AC2)", async ({
  page,
  sbServer,
}) => {
  await showPage(page, sbServer, "Host");
  const transclusion = page
    .locator("#sb-editor .sb-inline-content")
    .filter({ hasText: "Pasted intro line" });
  await expect(transclusion).toHaveCount(1);
  const image = transclusion.locator('img[src^="data:image/png;base64,"]');
  await expect(image).toHaveCount(1);
  await expectDecoded(image);
  await expect(transclusion).not.toContainText("Failed to determine mime type");
});

test("data URL image renders inside a table cell (embed-data-url-images AC3)", async ({
  page,
  sbServer,
}) => {
  await showPage(page, sbServer, "Table");
  const image = page.locator(".sb-table-widget img");
  await expect(image).toHaveCount(1);
  await expect(image).toHaveAttribute("src", /^data:image\/png;base64,/);
  await expectDecoded(image);
  await expect(page.locator(".sb-table-widget")).not.toContainText("Error");
});

test("raw HTML img with a data URL keeps its src (embed-data-url-images AC4)", async ({
  page,
  sbServer,
}) => {
  await showPage(page, sbServer, "Html");
  const image = page.locator(`.sb-html-widget img[alt="${alt}"]`);
  await expect(image).toHaveCount(1);
  await expect(image).toHaveAttribute("src", /^data:image\/png;base64,/);
  await expectDecoded(image);
});

test("non-image data URLs stay blocked (embed-data-url-images AC5)", async ({
  page,
  sbServer,
}) => {
  await showPage(page, sbServer, "Unsafe");
  const link = page
    .locator(".sb-html-widget a")
    .filter({ hasText: "bad link" });
  await expect(link).toHaveCount(1);
  await expect(link).not.toHaveAttribute("href");
  const image = page.locator('.sb-html-widget img[alt="bad"]');
  await expect(image).toHaveCount(1);
  await expect(image).not.toHaveAttribute("src");
  await expect(page.locator("#sb-editor")).toContainText(
    "Unsupported content: data:text/html",
  );
  await expect(
    page.locator(
      '#sb-editor [src^="data:text/html"], #sb-editor [data^="data:text/html"], #sb-editor [href^="data:text/html"]',
    ),
  ).toHaveCount(0);
});

test("local and external images still render (embed-data-url-images AC6)", async ({
  page,
  sbServer,
}) => {
  await page.route("https://example.com/**", (route) => route.abort());
  await mkdir(join(sbServer.spaceDir, "Assets"), { recursive: true });
  await writeFile(
    join(sbServer.spaceDir, "Assets", "pixel.png"),
    Buffer.from(pixelBase64, "base64"),
  );
  await showPage(page, sbServer, "Normal");

  const editorLocal = page.locator(
    '#sb-editor .sb-inline-content img[src$=".fs/Assets/pixel.png"]',
  );
  await expect(editorLocal).toHaveCount(2);
  await expectDecoded(editorLocal.nth(0));
  await expectDecoded(editorLocal.nth(1));
  await expect(
    page.locator(
      '#sb-editor .sb-inline-content img[src="https://example.com/pic.png"]',
    ),
  ).toHaveCount(1);

  const table = page.locator(".sb-table-widget");
  const tableLocal = table.locator('img[src$=".fs/Assets/pixel.png"]');
  await expect(tableLocal).toHaveCount(2);
  await expectDecoded(tableLocal.nth(0));
  await expectDecoded(tableLocal.nth(1));
  await expect(
    table.locator('img[src="https://example.com/pic.png"]'),
  ).toHaveCount(1);
});
