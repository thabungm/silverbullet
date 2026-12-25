import type { Locator, Page } from "@playwright/test";
import { runCommandViaPalette } from "../fixtures/actions.ts";
import {
  expect,
  gotoSilverBulletPage,
  mod,
  test,
  waitForPersistedContent,
} from "../fixtures/core.ts";

test.describe("page links and lifecycle", () => {
  test.use({
    spaceFiles: {
      "Source.md": "Read [[Reference]] and continue with [[Draft Target]].\n",
      "Reference.md":
        '---\npageDecoration:\n  icon: \'<svg viewBox="0 0 24 24" onload="globalThis.__unsafeIconLoaded = true"><script>globalThis.__unsafeIconScript = true</script><circle cx="12" cy="12" r="4"></circle></svg>\'\n---\n# Reference\n\nA useful reference.\n',
    },
  });

  test("following a wiki link opens the referenced page", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Source");
    const referenceLink = page
      .locator(".sb-wiki-link", { hasText: "Reference" })
      .first();
    await expect(
      referenceLink.locator(".sb-page-decoration-icon svg"),
    ).toBeVisible();
    await referenceLink.click();

    await expect(page.locator("#sb-current-page input.sb-input")).toHaveValue(
      "Reference",
    );
    await expect(page.locator("#sb-editor .cm-content")).toContainText(
      "A useful reference.",
    );
    await expect(
      page.locator(".sb-page-prefix .sb-page-decoration-icon svg"),
    ).toBeVisible();
    await expect(
      page.locator(
        ".sb-page-decoration-icon [onload], .sb-page-decoration-icon script",
      ),
    ).toHaveCount(0);
    expect(
      await page.evaluate(() => ({
        onload: (globalThis as any).__unsafeIconLoaded,
        script: (globalThis as any).__unsafeIconScript,
      })),
    ).toEqual({ onload: undefined, script: undefined });
  });

  test("an aspiring link creates a page that can be saved and renamed", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Source");
    const missing = page.locator(".sb-wiki-link-missing", {
      hasText: "Draft Target",
    });
    await expect(missing).toBeVisible();
    await missing.click();
    await expect(page.locator("#sb-current-page input.sb-input")).toHaveValue(
      "Draft Target",
    );

    const editor = page.locator("#sb-editor .cm-content");
    await page.evaluate(() => {
      const view = (globalThis as any).client.editorView;
      view.dispatch({ selection: { anchor: view.state.doc.length } });
      view.focus();
    });
    await page.keyboard.insertText("The page now has durable content.");
    await waitForPersistedContent(
      sbServer,
      "Draft Target.md",
      "The page now has durable content.",
    );

    const pageName = page.locator("#sb-current-page input.sb-input");
    await pageName.click();
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.insertText("Published Target");
    await page.keyboard.press("Enter");

    await waitForPersistedContent(
      sbServer,
      "Published Target.md",
      "The page now has durable content.",
    );
    await expect
      .poll(async () =>
        (
          await page.request.get(`${sbServer.url}/.fs/Draft%20Target.md`)
        ).status(),
      )
      .toBe(404);
    await gotoSilverBulletPage(page, sbServer, "Published Target");
    await expect(editor).toContainText("The page now has durable content.");
  });
});

test.describe("callouts in rendered Markdown", () => {
  test.use({
    spaceFiles: {
      "Callouts.md":
        "> **warning** Mind the gap\n> Keep clear of the doors\n\n> [!tip] Try this\n> A tip body\n\n> **Ada said:** hello there\n\n> A plain quote\n",
      "Host.md": "# Host\n\n> **note** Editor note\n> Body\n\n![[Callouts]]\n",
      "Widgets Callout.md":
        '${widget.markdown("> **important** From a widget")}\n\n${widget.new { markdown = "> **caution** Literal text", evaluate = false }}\n',
      "Library/Callout Style.md":
        '```space-style\n.sb-admonition[admonition="idea" i] { --admonition-color: rgb(0, 128, 0); }\n```\n',
      "Idea.md": "> **idea** Ship it\n",
      "Idea Host.md": "![[Idea]]\n",
      "Api Callout.md":
        'Callout HTML: ${string.find(markdown.markdownToHtml("> **tip** Hi"), \'admonition="tip"\', 1, true) ~= nil}\n',
      "Library/Config.md": [
        "```space-lua",
        "view.define {",
        '  name = "fixture.callout",',
        '  title = "Callout View",',
        '  command = "Fixture: Open Callout View",',
        '  dock = "modal",',
        '  content = function() return widget.markdown("> **note** Panel note") end,',
        "}",
        "",
        "--- > **tip** Handle with care",
        "function calloutDoc()",
        "  return 1",
        "end",
        "```",
        "",
      ].join("\n"),
      "Footnote Callout.md":
        "Read this[^1].\n\n[^1]: See below.\n    > **note** Footnote callout\n",
      "Completion Callout.md": "```space-lua\nlocal value = calloutD\n```\n",
    },
  });

  // Rendered widgets and transclusions show only while the cursor is away
  async function parkCursorAtEnd(page: Page) {
    await page.evaluate(() => {
      const view = (globalThis as any).client.editorView;
      view.dispatch({ selection: { anchor: view.state.doc.length } });
      view.focus();
    });
  }

  function admonitionColor(callout: Locator): Promise<string> {
    return callout.evaluate((element) =>
      getComputedStyle(element).getPropertyValue("--admonition-color").trim(),
    );
  }

  test("a transcluded callout shows as a callout (render-admonitions-in-html AC1)", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Host");
    await parkCursorAtEnd(page);
    const callout = page.locator(
      '.sb-inline-content blockquote.sb-admonition[admonition="warning"]',
    );
    await expect(callout).toHaveCount(1);
    await expect(callout).toBeVisible();
    await expect(callout).toHaveCSS("border-left-width", "4px");
    await expect(callout).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect.poll(() => admonitionColor(callout)).not.toBe("");
    await expect(callout.locator(".sb-admonition-type strong")).toBeHidden();
    await expect(callout.locator(".sb-admonition-title")).toContainText(
      "Mind the gap",
    );
  });

  test("a transcluded GitHub-style callout shows as a callout (render-admonitions-in-html AC2)", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Host");
    await parkCursorAtEnd(page);
    const transclusion = page.locator(".sb-inline-content");
    const callout = transclusion.locator(
      'blockquote.sb-admonition[admonition="tip"]',
    );
    await expect(callout).toBeVisible();
    await expect(callout).toHaveCSS("border-left-width", "4px");
    await expect(callout).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(transclusion.getByText("[!tip]")).toBeHidden();
    await expect(callout.getByText("Try this")).toBeVisible();
  });

  test("ordinary quotes keep their look in a transclusion (render-admonitions-in-html AC3)", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Host");
    await parkCursorAtEnd(page);
    const transclusion = page.locator(".sb-inline-content");
    const plain = transclusion.locator("blockquote", {
      hasText: "A plain quote",
    });
    const boldLed = transclusion.locator("blockquote", {
      hasText: "Ada said:",
    });
    await expect(plain).toBeVisible();
    await expect(plain).not.toHaveClass(/sb-admonition/);
    await expect(
      boldLed.locator("strong", { hasText: "Ada said:" }),
    ).toBeVisible();
    await expect(boldLed).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const plainBorder = await plain.evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.borderLeftWidth, style.borderLeftColor];
    });
    await expect(boldLed).toHaveCSS("border-left-width", plainBorder[0]);
    await expect(boldLed).toHaveCSS("border-left-color", plainBorder[1]);
  });

  test("widget callouts show as callouts (render-admonitions-in-html AC4)", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Widgets Callout");
    await parkCursorAtEnd(page);
    for (const type of ["important", "caution"]) {
      const callout = page.locator(
        `.sb-lua-wrapper blockquote.sb-admonition[admonition="${type}"]`,
      );
      await expect(callout).toBeVisible();
      await expect(callout).toHaveCSS("border-left-width", "4px");
      await expect(callout.locator(".sb-admonition-type strong")).toBeHidden();
    }
  });

  test("a Space Style callout type gets its colour (render-admonitions-in-html AC5)", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Idea Host");
    await parkCursorAtEnd(page);
    const callout = page.locator(
      '.sb-inline-content blockquote.sb-admonition[admonition="idea"]',
    );
    await expect(callout).toHaveCSS("border-left-color", "rgb(0, 128, 0)");
  });

  test("markdownToHtml returns callout markup (render-admonitions-in-html AC6)", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Api Callout");
    await parkCursorAtEnd(page);
    await expect(page.locator("#sb-editor .cm-content")).toContainText(
      "Callout HTML: true",
    );
  });

  test("a panel shows a callout as a callout (render-admonitions-in-html AC7)", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Host");
    await runCommandViaPalette(page, "Fixture: Open Callout View");
    const callout = page.locator(
      '.sb-nav-content blockquote.sb-admonition[admonition="note"]',
    );
    await expect(callout).toBeVisible();
    await expect(callout).toHaveCSS("border-left-width", "4px");
    await expect(callout.locator(".sb-admonition-type strong")).toBeHidden();
  });

  test("a footnote preview shows a callout (render-admonitions-in-html AC8)", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Footnote Callout");
    await parkCursorAtEnd(page);
    await page.locator(".sb-footnote-ref").first().hover();
    const callout = page.locator(
      '.sb-footnote-tooltip blockquote.sb-admonition[admonition="note"]',
    );
    await expect(callout).toBeVisible();
    await expect(callout).toContainText("Footnote callout");
    await expect(callout.locator(".sb-admonition-type strong")).toBeHidden();
  });

  test("the editor's own callout is unchanged (render-admonitions-in-html AC9)", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Host");
    await parkCursorAtEnd(page);
    const title = page.locator(
      '.cm-line.sb-admonition.sb-admonition-title[admonition="note"]',
    );
    await expect(title).toBeVisible();
    await expect(title).toHaveCSS("border-left-width", "4px");
    await expect(title.locator(".sb-admonition-type")).toHaveCount(1);
    const body = page.locator('.cm-line.sb-admonition[admonition="note"]', {
      hasText: "Body",
    });
    await expect(body).toHaveCSS("border-left-width", "4px");
  });

  test("completion help shows a callout (render-admonitions-in-html AC10)", async ({
    page,
    sbServer,
  }) => {
    await gotoSilverBulletPage(page, sbServer, "Completion Callout");
    await page.evaluate(() => {
      const view = (globalThis as any).client.editorView;
      const text = view.state.doc.toString();
      const cursor = text.indexOf("calloutD") + "calloutD".length;
      view.dispatch({ selection: { anchor: cursor } });
      view.focus();
    });
    await expect(page.locator(".cm-content")).toBeFocused();
    await page.keyboard.press("Control+Space");
    await expect(
      page.locator(".cm-tooltip-autocomplete li", { hasText: "calloutDoc" }),
    ).toBeVisible();
    const callout = page.locator(
      '.cm-completionInfo blockquote.sb-admonition[admonition="tip"]',
    );
    await expect(callout).toBeVisible();
    await expect(callout.locator(".sb-admonition-type strong")).toBeHidden();
  });
});
