import { parseTransclusion } from "@silverbulletmd/silverbullet/lib/transclusion";
import { afterEach, expect, test, vi } from "vitest";
import { mediaTestDocument } from "../test_media_dom.ts";
import { createMediaElement, getMimeTypeFromUrl } from "./inline.ts";

afterEach(() => vi.unstubAllGlobals());

test("wiki images containing colons use the local filesystem", () => {
  vi.stubGlobal("document", mediaTestDocument());
  const element = createMediaElement({
    url: "meeting:diagram.png",
    alias: "Diagram",
    linktype: "wikilink",
  });
  expect(element?.getAttribute("src")).toBe(".fs/meeting%3Adiagram.png");
});

const pngDataUrl =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test("markdown images with a data:image URL keep the URL as their source", () => {
  vi.stubGlobal("document", mediaTestDocument());
  const element = createMediaElement(
    parseTransclusion(`![SQLite (FTS5 + vec)](${pngDataUrl})`)!,
  )!;
  expect(element.tagName).toBe("IMG");
  expect(element.getAttribute("src")).toBe(pngDataUrl);
  expect(element.getAttribute("alt")).toBe("SQLite (FTS5 + vec)");
});

test("data URLs that are not pictures are not embedded", () => {
  vi.stubGlobal("document", mediaTestDocument());
  for (const url of [
    "data:text/html;base64,PGI+eDwvYj4=",
    "data:text/plain,notes.pdf",
    "data:application/pdf;base64,JVBERi0=",
    "data:,hello",
  ]) {
    expect(getMimeTypeFromUrl(url, true)).toBeNull();
    expect(
      createMediaElement({ url, alias: "x", linktype: "markdownlink" }),
    ).toBeNull();
  }
});

test("sized data:image embeds keep their width", () => {
  vi.stubGlobal("document", mediaTestDocument());
  const element = createMediaElement(
    parseTransclusion(`![Pic|300](${pngDataUrl})`)!,
  )!;
  expect(element.style.width).toBe("300px");
});
