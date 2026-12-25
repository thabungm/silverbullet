import { readFileSync } from "node:fs";
import * as sass from "sass";
import { expect, test } from "vitest";

test("the accent background is limited to the admonition title", () => {
  const css = sass.compileString(
    readFileSync("client/styles/colors.scss", "utf-8"),
    { loadPaths: ["client/styles"], style: "expanded" },
  ).css;
  const admonitionRule = css.match(/\.sb-admonition \{[^}]*\}/)?.[0] ?? "";
  const titleRule = css.match(/\.sb-admonition-title \{[^}]*\}/)?.[0] ?? "";

  expect(admonitionRule).not.toMatch(/background-color:/);
  expect(titleRule).toMatch(/background-color:/);
});

test("rendered callouts fall back to the plain quote look unless the type has a colour (render-admonitions-in-html AC3)", () => {
  const css = sass.compileString(
    readFileSync("client/styles/theme.scss", "utf-8"),
    { loadPaths: ["client/styles"], style: "expanded" },
  ).css;
  const property =
    css.match(/@property --sb-admonition-styled \{[^}]*\}/)?.[0] ?? "";
  const calloutRule =
    css.match(/(?:^|\n)blockquote\.sb-admonition \{[^}]*\}/)?.[0] ?? "";
  const navRule =
    css.match(
      /\.sb-nav-root \.sb-nav-content blockquote\.sb-admonition \{[^}]*\}/,
    )?.[0] ?? "";

  expect(property).toContain("inherits: false");
  expect(property).toContain("initial-value: 1");
  expect(calloutRule).toContain(
    "--sb-admonition-styled: var(--admonition-color, 0)",
  );
  expect(calloutRule).toContain("calc(var(--sb-admonition-styled) * 4px)");
  expect(calloutRule).toContain(
    "background-color: var(--sb-admonition-tint, transparent)",
  );
  expect(navRule).toContain(
    "border-left-width: calc(3px + var(--sb-admonition-styled) * 1px)",
  );
});

test("editor callout line styles do not reach rendered callouts (render-admonitions-in-html AC9)", () => {
  const css = sass.compileString(
    readFileSync("client/styles/editor.scss", "utf-8"),
    { loadPaths: ["client/styles"], style: "expanded" },
  ).css;

  expect(css).toContain(":where(.cm-line).sb-admonition {");
  expect(css).toContain(":where(.cm-line).sb-admonition-title {");
  expect(css).not.toMatch(/\s\.sb-admonition \{/);
});
