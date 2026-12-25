import type { Page } from "@playwright/test";
import {
  activeOption,
  currentPage,
  expectNavInputFocused,
  navFrame,
  navInput,
  navRows,
  openPagePicker,
  openPicker,
  runCommandViaPalette,
} from "../fixtures/actions.ts";
import {
  expect,
  gotoSilverBulletPage,
  mod,
  test,
  waitForPersistedContent,
} from "../fixtures/core.ts";

test.describe("page and command navigation", () => {
  test.use({
    spaceFiles: {
      "index.md": "Welcome",
      "Fruit Apple.md": "Apple notes",
      "Fruit Banana.md": "Banana notes",
      "Fruit Cherry.md": "Cherry notes",
    },
  });

  test("command and document pickers keep their headers visible on a phone", async ({
    sbPage,
  }) => {
    await sbPage.setViewportSize({ width: 602, height: 961 });

    const commandFrame = await openPicker(sbPage, `${mod}+/`, "Command");
    await sbPage.setViewportSize({ width: 596, height: 961 });
    const commandTop = await commandFrame
      .locator(".sb-nav-header")
      .evaluate((element) => element.getBoundingClientRect().top);
    const topBarBottom = await sbPage
      .locator("#sb-top")
      .evaluate((element) => element.getBoundingClientRect().bottom);
    expect(commandTop).toBeGreaterThanOrEqual(topBarBottom);
    await sbPage.keyboard.press("Escape");

    await sbPage.setViewportSize({ width: 602, height: 961 });
    await runCommandViaPalette(sbPage, "Navigate: Document Picker");
    await sbPage.setViewportSize({ width: 596, height: 961 });
    const documentFrame = navFrame(sbPage);
    await expect(navInput(sbPage)).toHaveAttribute("placeholder", "Document");
    const documentTop = await documentFrame
      .locator(".sb-nav-header")
      .evaluate((element) => element.getBoundingClientRect().top);
    expect(documentTop).toBeGreaterThanOrEqual(topBarBottom);
  });

  test("keyboard selection opens a page and returns focus to the editor", async ({
    sbPage,
  }) => {
    const frame = await openPagePicker(sbPage);
    const input = navInput(sbPage);
    const selected = frame.locator(
      ".sb-nav-row.sb-nav-selected .sb-nav-primary",
    );

    await input.fill("Fruit B");
    await expect(selected).toHaveText("Fruit Banana", { timeout: 20_000 });
    await input.press("ArrowDown");
    await expect(frame.locator(".sb-nav-create.sb-nav-selected")).toBeVisible();
    await input.press("Control+p");
    await expect(selected).toHaveText("Fruit Banana");
    await input.press("Control+n");
    await expect(frame.locator(".sb-nav-create.sb-nav-selected")).toBeVisible();
    await input.press("Control+p");
    await expect(selected).toHaveText("Fruit Banana");
    await input.press("Enter");

    await expect(currentPage(sbPage)).toHaveValue("Fruit Banana");
    await expect(sbPage.locator(".sb-modal")).toBeHidden();
    await expect(sbPage.locator("#sb-editor .cm-content")).toBeFocused();

    // A page picker opened by a command gets the focus the palette had
    await runCommandViaPalette(sbPage, "Navigate: Page Picker");
    await expectNavInputFocused(sbPage);
    await navInput(sbPage).fill("Fruit Cherry");
    await expect(navRows(navFrame(sbPage)).first()).toHaveText("Fruit Cherry", {
      timeout: 20_000,
    });
    await sbPage.keyboard.press("Enter");
    await expect(currentPage(sbPage)).toHaveValue("Fruit Cherry");
    await expect(sbPage.locator("#sb-editor .cm-content")).toBeFocused();
  });
});

test.describe("space tree", () => {
  test.use({
    spaceFiles: {
      "index.md": "Before\n\nAfter",
      "Projects/Alpha.md": "# Alpha",
      "Projects/Beta.md": "# Beta",
      "Journal/Today.md": "# Today\n\nPlanning notes.",
      ...Object.fromEntries(
        Array.from({ length: 80 }, (_, index) => [
          `Archive ${index}/Note.md`,
          "Archived notes",
        ]),
      ),
    },
  });

  test("expanding and selecting a tree row navigates while the dock stays open", async ({
    sbPage,
  }) => {
    await runCommandViaPalette(sbPage, "Navigate: Tree");
    const tree = sbPage.locator(".sb-nav-root-lhs");
    await expect(tree.locator("[data-path='Projects']")).toBeVisible({
      timeout: 20_000,
    });
    await expect(tree.locator("[data-path='Projects/Alpha']")).toHaveCount(0);

    // Folding lives in the tree's header menu, a portal on <body>
    const treeMenu = tree.getByRole("button", { name: "Space tree actions" });
    const expandAll = sbPage.getByRole("menuitem", {
      name: "Expand all folders",
    });
    const collapseAll = sbPage.getByRole("menuitem", {
      name: "Collapse all folders",
    });
    const expectFolding = async (expand: boolean, collapse: boolean) => {
      await treeMenu.click();
      await expect(expandAll).toBeEnabled({ enabled: expand });
      await expect(collapseAll).toBeEnabled({ enabled: collapse });
      await sbPage.keyboard.press("Escape");
    };
    await expectFolding(true, false);
    await treeMenu.click();
    await expandAll.click();
    await expect(tree.locator("[data-path='Projects/Alpha']")).toBeVisible();
    await expectFolding(false, true);
    // Folding follows the segment: Content leaves Library/ out, so its
    // folder is still collapsed in Library
    await tree.getByRole("radio", { name: "Library" }).click();
    await expectFolding(true, false);
    await tree.getByRole("radio", { name: "Content" }).click();
    await treeMenu.click();
    await collapseAll.click();
    await expect(tree.locator("[data-path='Projects/Alpha']")).toHaveCount(0);

    await tree.locator("[data-path='Projects'] .sb-nav-chevron").click();
    await expect(tree.locator("[data-path='Projects/Alpha']")).toBeVisible();
    await tree.locator("[data-path='Projects/Alpha'] .sb-nav-primary").click();

    await expect(currentPage(sbPage)).toHaveValue("Projects/Alpha");
    await expect(tree).toBeVisible();
    await expect(
      tree.locator("[data-path='Projects/Alpha'].sb-nav-selected"),
    ).toBeVisible();

    await sbPage.evaluate(async () => {
      await (globalThis as any).client.clientSystem.ds.set(
        ["navigator", "std.spaceTree", "expanded"],
        Array.from({ length: 80 }, (_, i) => `Archive ${i}`),
      );
    });
    await sbPage.reload();
    await expect(tree.locator("[data-path='Archive 0/Note']")).toBeAttached();

    await expect(
      tree.locator("[data-path='Projects/Alpha'].sb-nav-selected"),
    ).toBeInViewport();
    await expect(sbPage.locator("#sb-editor .cm-content")).toBeFocused();
  });

  test("dragging a page onto a folder moves the real file", async ({
    sbPage,
    sbServer,
  }) => {
    await runCommandViaPalette(sbPage, "Navigate: Tree");
    const tree = sbPage.locator(".sb-nav-root-lhs");
    await expect(tree.locator("[data-path='Journal']")).toBeVisible({
      timeout: 20_000,
    });
    await tree.locator("[data-path='Journal'] .sb-nav-chevron").click();
    await expect(tree.locator("[data-path='Journal/Today']")).toBeVisible();

    await tree
      .locator("[data-path='Journal/Today']")
      .dragTo(tree.locator("[data-path='Projects']"));

    await expect(tree.locator("[data-path='Projects/Today']")).toBeVisible({
      timeout: 20_000,
    });
    await waitForPersistedContent(
      sbServer,
      "Projects/Today.md",
      "# Today\n\nPlanning notes.",
    );
    await expect
      .poll(
        async () =>
          (await fetch(`${sbServer.url}/.fs/Journal/Today.md`)).status,
      )
      .toBe(404);
  });

  test("dropping multiple files on a folder confirms the destination and saves them", async ({
    sbPage,
    sbServer,
  }) => {
    await runCommandViaPalette(sbPage, "Navigate: Tree");
    const tree = sbPage.locator(".sb-nav-root-lhs");
    await expect(tree.locator("[data-path='Projects']")).toBeVisible({
      timeout: 20_000,
    });
    const rowTop = (await tree.locator("[data-path='Projects']").boundingBox())!
      .y;
    const rowOffset = await tree
      .locator("[data-path='Projects']")
      .evaluate((element) => (element as HTMLElement).offsetTop);
    await sbPage.evaluate(() => {
      const folder = document.querySelector(
        ".sb-nav-root-lhs [data-path='Projects']",
      )!;
      const transfer = new DataTransfer();
      transfer.items.add(
        new File(["# Draft"], "Draft.md", { type: "text/markdown" }),
      );
      transfer.items.add(
        new File(["details"], "Details.txt", { type: "text/plain" }),
      );
      folder.dispatchEvent(
        new DragEvent("dragover", {
          bubbles: true,
          cancelable: true,
          dataTransfer: transfer,
        }),
      );
    });
    await expect(tree.locator("[data-path='Projects']")).toHaveClass(
      /sb-nav-droptarget/,
    );
    await expect(tree.locator(".sb-nav-upload-target")).toHaveText(
      "Upload to Projects",
    );
    await expect(tree.locator(".sb-nav-upload-target span")).toBeInViewport();
    expect(
      (await tree.locator("[data-path='Projects']").boundingBox())!.y,
    ).toBe(rowTop);
    expect(
      await tree
        .locator("[data-path='Projects']")
        .evaluate((element) => (element as HTMLElement).offsetTop),
    ).toBe(rowOffset);
    await sbPage.evaluate(() => {
      const folder = document.querySelector(
        ".sb-nav-root-lhs [data-path='Projects']",
      )!;
      const transfer = new DataTransfer();
      transfer.items.add(
        new File(["# Draft"], "Draft.md", { type: "text/markdown" }),
      );
      transfer.items.add(
        new File(["details"], "Details.txt", { type: "text/plain" }),
      );
      folder.dispatchEvent(
        new DragEvent("drop", {
          bubbles: true,
          cancelable: true,
          dataTransfer: transfer,
        }),
      );
    });
    const prompt = sbPage.locator(".sb-prompt");
    await expect(prompt).toContainText("Upload 2 files to folder");
    await expect(prompt.locator(".sb-prompt-input")).toHaveValue("Projects");
    await prompt.getByRole("button", { name: /Ok/ }).click();
    await expect(prompt).toBeHidden();
    await waitForPersistedContent(sbServer, "Projects/Draft.md", "# Draft");
    await waitForPersistedContent(sbServer, "Projects/Details.txt", "details");
  });
});

test.describe("space tree order", () => {
  test.use({
    spaceFiles: {
      "index.md": "Welcome",
      "Order/A.md": "# A",
      "Order/B.md": "# B",
    },
  });

  const orderPage = "Library/Space Tree Outline.md";

  async function readOrderPage(url: string): Promise<string | null> {
    const response = await fetch(
      `${url}/.fs/${orderPage.split("/").map(encodeURIComponent).join("/")}`,
    );
    return response.ok ? response.text() : null;
  }

  async function openOrderFolder(page: Page) {
    const tree = page.locator(".sb-nav-root-lhs");
    await expect(tree.locator("[data-path='Order']")).toBeVisible({
      timeout: 20_000,
    });
    const children = tree.locator("[data-path^='Order/']");
    if ((await children.count()) === 0) {
      await tree.locator("[data-path='Order'] .sb-nav-chevron").click();
    }
    await expect(children.first()).toBeVisible();
    return tree;
  }

  function orderRows(page: Page) {
    return page
      .locator(".sb-nav-root-lhs [data-path^='Order/']")
      .evaluateAll((rows) =>
        rows.map((row) => (row as HTMLElement).dataset.path),
      );
  }

  /** Drags `Order/B` onto the top edge of `Order/A`. */
  async function dragBAboveA(page: Page) {
    await runCommandViaPalette(page, "Navigate: Tree");
    const tree = await openOrderFolder(page);
    await tree
      .locator("[data-path='Order/B']")
      .dragTo(tree.locator("[data-path='Order/A']"), {
        targetPosition: { x: 20, y: 3 },
      });
    await expect.poll(() => orderRows(page)).toEqual(["Order/B", "Order/A"]);
    return tree;
  }

  test("dragging a page above its sibling reorders the tree and survives reload", async ({
    sbPage,
    sbServer,
  }) => {
    await dragBAboveA(sbPage);
    await expect
      .poll(() => readOrderPage(sbServer.url))
      .toMatch(/\* Order \[order: auto\]\n {2}\* B\n {2}\* A\n/);

    await sbPage.reload();
    await openOrderFolder(sbPage);
    await expect.poll(() => orderRows(sbPage)).toEqual(["Order/B", "Order/A"]);
  });

  test("Shift-F10 opens the row menu", async ({ sbPage, sbServer }) => {
    await runCommandViaPalette(sbPage, "Navigate: Tree");
    const tree = await openOrderFolder(sbPage);
    await expect.poll(() => orderRows(sbPage)).toEqual(["Order/A", "Order/B"]);
    await tree.locator("[data-path='Order/B']").click();
    await expect(currentPage(sbPage)).toHaveValue("Order/B");
    // The menu is drawn on <body>, outside the dock.
    const menu = sbPage.getByRole("menu", { name: "Actions" });

    // A right-click keeps the browser's own context menu.
    await tree.locator("[data-path='Order/B']").click({ button: "right" });
    await sbPage.waitForTimeout(200);
    await expect(menu).toHaveCount(0);

    // The menu key opens the selected row's menu, from the filter input.
    const input = tree.locator("input.sb-nav-input");
    await input.focus();
    await input.press("Shift+F10");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Rename" })).toBeVisible();
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await sbPage.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(input).toBeFocused();

    await input.press("Shift+F10");
    await menu.getByRole("menuitem", { name: "Move up" }).click();
    await expect(menu).toBeHidden();
    await expect.poll(() => orderRows(sbPage)).toEqual(["Order/B", "Order/A"]);
    await expect
      .poll(() => readOrderPage(sbServer.url))
      .toMatch(/\* Order \[order: auto\]\n {2}\* B\n {2}\* A\n/);

    await tree.locator("[data-path='Order/A']").click();
    await expect(currentPage(sbPage)).toHaveValue("Order/A");
    await input.focus();
    await input.press("Shift+F10");
    // A's, now last: it can only move up.
    await expect(menu.getByRole("menuitem", { name: "Move up" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Move down" })).toHaveCount(
      0,
    );
    await sbPage.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  });
});

const historyPage =
  "# History\n\nOpen [[Destination]]\n\n" +
  Array.from({ length: 12 }, (_, index) => `History line ${index + 1}`).join(
    "\n",
  );

async function selectionLine(page: Page): Promise<number> {
  return page.evaluate(() => {
    const view = (globalThis as any).client.editorView;
    return view.state.doc.lineAt(view.state.selection.main.head).number;
  });
}

test.describe("browser history", () => {
  test.use({
    spaceFiles: {
      "History.md": historyPage,
      "Destination.md": "# Destination\n\nArrived.",
    },
  });

  test("a link opens fresh and Back restores the prior cursor position", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "History");
    await page.evaluate(() => {
      const view = (globalThis as any).client.editorView;
      view.dispatch({ selection: { anchor: view.state.doc.line(8).from } });
      view.focus();
    });

    await page.locator(".sb-wiki-link", { hasText: "Destination" }).click();
    await expect(currentPage(page)).toHaveValue("Destination");
    await expect.poll(() => selectionLine(page)).toBe(1);

    await page.goBack();
    await expect(currentPage(page)).toHaveValue("History");
    await expect.poll(() => selectionLine(page)).toBe(8);
  });
});

test.describe("read-only navigation", () => {
  test.use({
    spaceAccess: "read",
    spaceFiles: {
      "index.md": "# Welcome\n\nIntro text.\n\nSee [[Destination]] here.\n",
      "Destination.md": "# Destination\n\nFirst line.\n\nBack to [[index]].\n",
      "Long.md": Array.from(
        { length: 200 },
        (_, i) => `Line ${i + 1} of the long page.`,
      ).join("\n\n"),
    },
  });

  test("navigation keys scroll the page like a website", async ({
    sbPage: page,
    sbServer,
  }) => {
    // Tab reaches a link, and Enter follows it
    const link = page.locator(".sb-wiki-link", { hasText: "Destination" });
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      if (await link.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(currentPage(page)).toHaveValue("Destination");

    await gotoSilverBulletPage(page, sbServer, "Long");
    const scrollTop = () =>
      page.evaluate(
        () => (globalThis as any).client.editorView.scrollDOM.scrollTop,
      );
    await page.getByText("Line 1 of the long page.").click();

    await page.keyboard.press("ArrowDown");
    await expect.poll(scrollTop).toBeGreaterThan(0);
    const afterArrow = await scrollTop();
    await page.keyboard.press("PageDown");
    await expect.poll(scrollTop).toBeGreaterThan(afterArrow + 100);
    const afterPage = await scrollTop();
    await page.keyboard.press("Space");
    await expect.poll(scrollTop).toBeGreaterThan(afterPage + 100);
    await page.keyboard.press("Home");
    await expect.poll(scrollTop).toBe(0);
    await page.keyboard.press("End");
    await expect.poll(scrollTop).toBeGreaterThan(afterPage + 100);
    await page.keyboard.press("ArrowUp");
    const afterUp = await scrollTop();
    await page.keyboard.press("PageUp");
    await expect.poll(scrollTop).toBeLessThan(afterUp);
    // The page is unchanged, and no cursor was moved into it
    await expect.poll(() => selectionLine(page)).toBe(1);
  });
});

/**
 * What Chromium's accessibility tree says the focused element's active
 * descendant is -- the role and name a screen reader would announce.
 */
async function axActiveDescendant(page: Page) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Accessibility.enable");
    const { nodes } = await session.send("Accessibility.getFullAXTree");
    const prop = (node: (typeof nodes)[number], name: string) =>
      node.properties?.find((p) => p.name === name)?.value;
    // The document's root reports focus too; the input is the focused node
    // that names an active descendant.
    const focusedNodes = nodes.filter((n) => prop(n, "focused")?.value);
    const focused =
      focusedNodes.find((n) => prop(n, "activedescendant")) ??
      focusedNodes.at(-1);
    const target = focused
      ? prop(focused, "activedescendant")?.relatedNodes?.[0]?.backendDOMNodeId
      : undefined;
    const active =
      target === undefined
        ? undefined
        : nodes.find((n) => n.backendDOMNodeId === target);
    return {
      focusedRole: (focused?.role?.value as string | undefined) ?? null,
      role: (active?.role?.value as string | undefined) ?? null,
      name: (active?.name?.value as string | undefined) ?? null,
    };
  } finally {
    await session.detach();
  }
}

const fruitSpace = {
  "index.md": "Welcome",
  "Fruit Apple.md": "---\ntags: fruit\n---\nApple notes",
  "Fruit Banana.md": "---\ntags: banana\n---\nBanana notes",
  "Fruit Cherry.md": "Cherry notes",
  "Projects/Alpha.md": "# Alpha",
  "Projects/Beta.md": "# Beta",
};

test.describe("screen reader announcements", () => {
  test.use({ spaceFiles: fruitSpace });

  test("page picker announces the highlighted page (announce-picker-selection AC1)", async ({
    sbPage,
  }) => {
    const frame = await openPagePicker(sbPage);
    const input = navInput(sbPage);
    await expect(input).toHaveRole("combobox");
    await expect(input).toHaveAccessibleName("Page");
    await input.fill("Fruit");
    const pages = frame.locator(
      '.sb-nav-row[role="option"]:not(.sb-nav-create)',
    );
    await expect(pages).toHaveCount(3, { timeout: 20_000 });
    const pageOptions = await pages.count();
    // The create row ("Fruit") sits second, so the list has four options.
    const moves: [string, number][] = [
      ["ArrowDown", 1],
      ["ArrowUp", 0],
      ["End", 3],
      ["Home", 0],
      ["Control+n", 1],
      ["Control+p", 0],
    ];
    for (const [key, position] of moves) {
      await sbPage.keyboard.press(key);
      await expect
        .poll(() => activeOption(sbPage))
        .toMatchObject({ position, options: 4, problems: [] });
      await expectNavInputFocused(sbPage);
      const { primary } = await activeOption(sbPage);
      expect(primary).toBeTruthy();
      await expect
        .poll(() => axActiveDescendant(sbPage))
        .toMatchObject({
          focusedRole: "combobox",
          role: "option",
          name: expect.stringContaining(primary!),
        });
    }
    const { primary } = await activeOption(sbPage);
    await sbPage.keyboard.press("Enter");
    await expect(currentPage(sbPage)).toHaveValue(primary!);
    console.log(`AC1 EVIDENCE moves=${moves.length} options=${pageOptions}`);
  });

  test("command palette and tag picker announce the highlighted row (announce-picker-selection AC3)", async ({
    sbPage,
  }) => {
    const frame = await openPicker(sbPage, `${mod}+/`, "Command");
    const input = navInput(sbPage);
    await expect(input).toHaveAccessibleName("Command");
    await input.fill("Navigate");
    await expect
      .poll(() => frame.locator('[role="option"]').count(), { timeout: 20_000 })
      .toBeGreaterThan(1);
    await sbPage.keyboard.press("ArrowDown");
    await expect
      .poll(() => activeOption(sbPage))
      .toMatchObject({ position: 1, problems: [] });
    expect((await activeOption(sbPage)).primary).toBe(
      await frame.locator(".sb-nav-selected .sb-nav-primary").textContent(),
    );

    await input.fill("zzzz-no-such-command");
    await expect(frame.locator(".sb-nav-empty")).toHaveText("No results");
    await expect(input).not.toHaveAttribute("aria-activedescendant");
    await expect(input).not.toHaveAttribute("aria-expanded", "true");
    await expect(input).not.toHaveAttribute("aria-controls");

    await input.fill("Navigate: Page Picker");
    await expect(navRows(frame).first()).toHaveText("Navigate: Page Picker");
    await sbPage.keyboard.press("Enter");
    await expect(input).toHaveAttribute("placeholder", "Page");

    await sbPage.keyboard.type("#");
    await expect(input).toHaveAttribute("placeholder", "Tag");
    await expect
      .poll(() => frame.locator('[role="option"]').count(), { timeout: 20_000 })
      .toBeGreaterThanOrEqual(2);
    await sbPage.keyboard.press("ArrowDown");
    await expect
      .poll(() => activeOption(sbPage))
      .toMatchObject({ position: 1, problems: [] });
    await sbPage.keyboard.press("ArrowUp");
    await expect
      .poll(() => activeOption(sbPage))
      .toMatchObject({ position: 0, problems: [] });
    // The libraries bring tags of their own, so narrow to a seeded one.
    await sbPage.keyboard.type("fruit");
    await expect
      .poll(() => activeOption(sbPage))
      .toMatchObject({ primary: "fruit", position: 0, problems: [] });
    await sbPage.keyboard.press("Enter");
    await expect(input).toHaveAttribute("placeholder", "Page");
    await expect(input).toHaveValue("#fruit ");
    await expect(
      frame.locator(".sb-nav-row", { hasText: "Fruit Apple" }),
    ).toBeVisible();
    console.log("AC3 EVIDENCE commands=ok tags=ok empty=none");
  });

  test("docked and modal pickers announce their own rows (announce-picker-selection AC4)", async ({
    sbPage,
  }) => {
    const frame = await openPagePicker(sbPage);
    await frame.getByRole("button", { name: /Change placement/ }).click();
    // The dock menu opens on document.body, outside the panel
    await sbPage.getByRole("menuitem", { name: "Right sidebar" }).click();
    const dock = sbPage.locator(".sb-nav-root-rhs");
    await expect(
      dock.locator(".sb-nav-row", { hasText: "Fruit Apple" }),
    ).toBeVisible({ timeout: 20_000 });
    await dock.locator("input.sb-nav-input").focus();
    await sbPage.keyboard.press("ArrowDown");
    await expect
      .poll(() => activeOption(sbPage, ".sb-nav-root-rhs"))
      .toMatchObject({ position: 1, problems: [] });

    await openPicker(sbPage, `${mod}+/`, "Command");
    await expect
      .poll(() => navFrame(sbPage).locator('[role="option"]').count(), {
        timeout: 20_000,
      })
      .toBeGreaterThan(1);
    await sbPage.keyboard.press("ArrowDown");
    await expect
      .poll(() => activeOption(sbPage))
      .toMatchObject({ position: 1, problems: [] });
    await expect
      .poll(() => activeOption(sbPage, ".sb-nav-root-rhs"))
      .toMatchObject({ position: 1, problems: [] });

    const ids = await sbPage.evaluate(() => {
      const options = [...document.querySelectorAll('[role="option"]')];
      const all = options.map((o) => o.id);
      const inputs = [...document.querySelectorAll("input.sb-nav-input")];
      return {
        duplicates: all.length - new Set(all).size,
        panels: document.querySelectorAll('.sb-nav-root [role="listbox"]')
          .length,
        controls: inputs
          .map((i) => i.getAttribute("aria-controls"))
          .filter((c) => c !== null),
      };
    });
    expect(ids.duplicates).toBe(0);
    expect(ids.panels).toBeGreaterThanOrEqual(2);
    expect(new Set(ids.controls).size).toBe(ids.controls.length);
    console.log(
      `AC4 EVIDENCE panels=${ids.panels} duplicateIds=${ids.duplicates}`,
    );
  });

  test("space tree keyboard selection and row menu still work (announce-picker-selection AC5)", async ({
    sbPage,
  }) => {
    await runCommandViaPalette(sbPage, "Navigate: Tree");
    const tree = sbPage.locator(".sb-nav-root-lhs");
    await expect(tree.locator("[data-path='Projects']")).toBeVisible({
      timeout: 20_000,
    });
    const input = tree.locator("input.sb-nav-input");
    await input.focus();
    await sbPage.keyboard.type("Alpha");
    // Typing highlights the top of the filtered tree: the match's folder.
    await expect(
      tree.locator("[data-path='Projects'].sb-nav-selected"),
    ).toBeVisible({ timeout: 20_000 });
    await sbPage.keyboard.press("ArrowDown");
    await expect(
      tree.locator("[data-path='Projects/Alpha'].sb-nav-selected"),
    ).toBeVisible();
    const dangling = () =>
      sbPage.evaluate(() => {
        const input = document.querySelector(
          ".sb-nav-root-lhs input.sb-nav-input",
        );
        const id = input?.getAttribute("aria-activedescendant");
        if (!id) return "none";
        const el = document.getElementById(id);
        return el?.classList.contains("sb-nav-selected") ? "ok" : "dangling";
      });
    await expect.poll(dangling).not.toBe("dangling");
    await sbPage.keyboard.press("Enter");
    await expect(currentPage(sbPage)).toHaveValue("Projects/Alpha");
    await expect(tree).toBeVisible();

    const menu = sbPage.getByRole("menu", { name: "Actions" });
    await input.focus();
    await input.press("Shift+F10");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Rename" })).toBeVisible();
    await sbPage.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(input).toBeFocused();
    await expect.poll(dangling).not.toBe("dangling");
    console.log("AC5 EVIDENCE opened=Projects/Alpha menu=ok");
  });

  test("the workbench modal announces no result list (announce-picker-selection AC6)", async ({
    sbPage,
  }) => {
    await runCommandViaPalette(sbPage, "Workbench: Console");
    await sbPage
      .locator(".sb-nav-root-bhs")
      .getByRole("button", { name: /Change placement/ })
      .click();
    // The dock menu opens on document.body, outside the panel
    await sbPage.getByRole("menuitem", { name: "Modal window" }).click();
    const modal = sbPage.locator('.sb-nav-root[data-slot="modal"]');
    await modal.getByRole("radio", { name: "Overview" }).click();
    await expect(modal.locator(".sb-wb-tab").nth(0)).toBeVisible();
    await expect(modal.locator(".sb-wb-tab:not([hidden])")).toHaveCount(1);
    await modal.getByRole("radio", { name: "Console" }).click();
    await expect(
      modal.locator(".sb-wb-tab:not([hidden]) .sb-workbench"),
    ).toBeVisible();
    const input = modal.locator("input.sb-nav-input");
    await expect(input).not.toHaveAttribute("aria-activedescendant");
    await expect(input).not.toHaveAttribute("role", "combobox");
    const controls = await input.getAttribute("aria-controls");
    if (controls) await expect(sbPage.locator(`#${controls}`)).toBeAttached();
    console.log("AC6 EVIDENCE tabs=2 combobox=none");
  });
});

test.describe("screen reader announcements: create row", () => {
  test.use({
    spaceFiles: { ...fruitSpace, "Fruit Durian Recipes.md": "Durian notes" },
  });

  test("the create row is announced and still creates (announce-picker-selection AC2)", async ({
    sbPage,
  }) => {
    const frame = await openPagePicker(sbPage);
    await navInput(sbPage).fill("Fruit Durian");
    // Without a real match the create row would be the only row, first.
    await expect(
      frame.locator('.sb-nav-row[role="option"]:not(.sb-nav-create)').first(),
    ).toBeVisible({ timeout: 20_000 });
    await sbPage.keyboard.press("ArrowDown");
    await expect
      .poll(() => activeOption(sbPage))
      .toMatchObject({ create: true, position: 1, problems: [] });
    const { text } = await activeOption(sbPage);
    expect(text).toContain("Fruit Durian");
    expect(text).toContain("Create");
    await sbPage.keyboard.press("ArrowUp");
    await expect
      .poll(() => activeOption(sbPage))
      .toMatchObject({ create: false, position: 0, problems: [] });
    await sbPage.keyboard.press("ArrowDown");
    await expect
      .poll(() => activeOption(sbPage))
      .toMatchObject({ create: true, position: 1, problems: [] });
    await sbPage.keyboard.press("Enter");
    await expect(currentPage(sbPage)).toHaveValue("Fruit Durian");
    await expect(sbPage.locator(".sb-modal")).toBeHidden();
    console.log("AC2 EVIDENCE create-row announced, created=Fruit Durian");
  });
});
