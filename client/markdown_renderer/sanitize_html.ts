import { getDataUrlMimeType } from "../lib/media_mime.ts";
import { Fragment, type Tag } from "./html_render.ts";

// Elements whose mere presence executes code or embeds a foreign document.
const FORBIDDEN_ELEMENTS = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "base",
]);

// Attributes that carry a URL and could hold a javascript:/data: payload.
const URL_ATTRS = new Set([
  "href",
  "src",
  "xlink:href",
  "formaction",
  "action",
]);

const BROWSER_SCHEMES = new Set([
  "about",
  "blob",
  "chrome",
  "chrome-extension",
  "chrome-untrusted",
  "data",
  "devtools",
  "file",
  "filesystem",
  "javascript",
  "vbscript",
  "view-source",
]);

function stripUrlControlChars(url: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional — strip the control chars (0x00-0x1F) that browsers remove from URLs before scheme resolution, so obfuscated `java\tscript:` etc. cannot slip past the scheme check.
  return url.replace(/[\t\n\r\x00-\x1f]/g, "");
}

// An <img> shows a data: picture without running any script inside it (SVG included).
function isDataImageUrl(url: string): boolean {
  return (
    getDataUrlMimeType(stripUrlControlChars(url))?.startsWith("image/") ?? false
  );
}

export function isSafeUrl(url: string, allowApplicationLinks = false): boolean {
  const stripped = stripUrlControlChars(url);
  const m = /^\s*([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(stripped);
  if (!m) {
    return true; // no scheme → relative/anchor/local
  }
  const scheme = m[1].toLowerCase();
  if (allowApplicationLinks) {
    return !BROWSER_SCHEMES.has(scheme);
  }
  return (
    scheme === "http" ||
    scheme === "https" ||
    scheme === "mailto" ||
    scheme === "tel"
  );
}

export function sanitizeTag(tag: Tag): Tag {
  if (typeof tag === "string") {
    return tag;
  }
  if (FORBIDDEN_ELEMENTS.has(tag.name.toLowerCase())) {
    return { name: Fragment, body: [] }; // drop element and contents
  }
  if (tag.attrs) {
    const cleaned: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(tag.attrs)) {
      const k = key.toLowerCase();
      if (k.startsWith("on")) {
        continue; // event handler
      }
      if (
        URL_ATTRS.has(k) &&
        typeof value === "string" &&
        !isSafeUrl(value, tag.name.toLowerCase() === "a" && k === "href") &&
        !(
          tag.name.toLowerCase() === "img" &&
          k === "src" &&
          isDataImageUrl(value)
        )
      ) {
        continue; // unsafe URL scheme
      }
      cleaned[key] = value;
    }
    tag.attrs = cleaned;
  }
  if (Array.isArray(tag.body)) {
    tag.body = tag.body.map(sanitizeTag);
  }
  return tag;
}
