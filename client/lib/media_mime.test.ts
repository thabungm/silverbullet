import { expect, test } from "vitest";
import { getDataUrlMimeType, getMediaMimeType } from "./media_mime.ts";

test("getMediaMimeType resolves markdown, media, and pdf extensions", () => {
  expect(getMediaMimeType("md")).toBe("text/markdown");
  expect(getMediaMimeType(".MD")).toBe("text/markdown");
  expect(getMediaMimeType("photo.png")).toBe("image/png");
  expect(getMediaMimeType("JPG")).toBe("image/jpeg");
  expect(getMediaMimeType("svg")).toBe("image/svg+xml");
  expect(getMediaMimeType("mp3")).toBe("audio/mpeg");
  expect(getMediaMimeType("mp4")).toBe("video/mp4");
  expect(getMediaMimeType("pdf")).toBe("application/pdf");
});

test("getMediaMimeType returns null for unknown or empty extensions", () => {
  expect(getMediaMimeType("")).toBeNull();
  expect(getMediaMimeType("unknownext")).toBeNull();
  expect(getMediaMimeType("constructor")).toBeNull();
});

test("getDataUrlMimeType reads the declared type of data URLs only", () => {
  expect(getDataUrlMimeType("data:image/png;base64,AAAA")).toBe("image/png");
  expect(getDataUrlMimeType("DATA:Image/SVG+XML,<svg/>")).toBe("image/svg+xml");
  expect(getDataUrlMimeType("data:image/png;charset=utf-8;base64,AAAA")).toBe(
    "image/png",
  );
  expect(getDataUrlMimeType("data:text/html,x")).toBe("text/html");
  expect(getDataUrlMimeType("data:,hello")).toBe("");
  expect(getDataUrlMimeType("https://example.com/a.png")).toBeNull();
  expect(getDataUrlMimeType("image.png")).toBeNull();
  expect(getDataUrlMimeType("")).toBeNull();
});
