import { h } from "preact";
import { renderToString } from "preact-render-to-string";
import { expect, test, vi } from "vitest";
import type { Client } from "../../../client.ts";
import type { RankedRow } from "../engine.ts";
import { CreateRow } from "./create_row.tsx";
import { ListView } from "./list_view.tsx";

vi.mock("./row_markdown.tsx", () => ({
  MarkdownText: () => null,
  renderRowMarkdown: async () => undefined,
}));

const ranked = (name: string) =>
  ({ row: { primary: name, obj: { name } } }) as unknown as RankedRow;

const base = {
  client: {} as Client,
  rows: [ranked("Fruit Apple"), ranked("Fruit Banana"), ranked("Fruit Cherry")],
  selectedIndex: 1,
  showEmpty: true,
  hasIcon: false,
  readOnly: false,
  onAction() {},
};

/** The opening `<div …>` tag carrying `id`, or "" when there is none. */
function openingTag(html: string, id: string) {
  return html.match(new RegExp(`<div[^>]*id="${id}"[^>]*>`))?.[0] ?? "";
}

test("a listId makes the list a listbox whose highlighted row is the one selected option (announce-picker-selection AC1)", () => {
  const html = renderToString(
    h(ListView, { ...base, listId: "sb-nav-list-modal", listLabel: "Pages" }),
  );
  const list = openingTag(html, "sb-nav-list-modal");
  expect(list).toContain('role="listbox"');
  expect(list).toContain('aria-label="Pages"');
  for (const i of [0, 2]) {
    const tag = openingTag(html, `sb-nav-list-modal-${i}`);
    expect(tag).toContain('role="option"');
    expect(tag).toContain('aria-selected="false"');
  }
  const selected = openingTag(html, "sb-nav-list-modal-1");
  expect(selected).toContain('role="option"');
  expect(selected).toContain('aria-selected="true"');
  expect(selected).toContain("sb-nav-selected");
  expect(html.split('aria-selected="true"').length - 1).toBe(1);
});

test("the create row's slot is an option with its own index (announce-picker-selection AC2)", () => {
  const html = renderToString(
    h(ListView, {
      ...base,
      rows: [ranked("Fruit Durian Recipes"), undefined, ranked("Fruit Apple")],
      listId: "sb-nav-list-modal",
      listLabel: "Pages",
      createRow: (selected: boolean, id?: string) =>
        h(CreateRow, {
          phrase: "Fruit Durian",
          hasIcon: false,
          selected,
          id,
          onClick() {},
        }),
    }),
  );
  const create = openingTag(html, "sb-nav-list-modal-1");
  expect(create).toContain("sb-nav-create");
  expect(create).toContain('role="option"');
  expect(create).toContain('aria-selected="true"');
  expect(html).toContain("Create");
  expect(openingTag(html, "sb-nav-list-modal-2")).toContain(
    'aria-selected="false"',
  );
});

test("no rows renders the empty text and no listbox (announce-picker-selection AC3)", () => {
  const html = renderToString(
    h(ListView, {
      ...base,
      rows: [],
      listId: "sb-nav-list-modal",
      listLabel: "Commands",
    }),
  );
  expect(html).toContain("No results");
  expect(html).not.toContain('role="listbox"');
  expect(html).not.toContain('role="option"');
});

test("without a listId the markup carries no list semantics (announce-picker-selection AC5)", () => {
  const html = renderToString(h(ListView, base));
  expect(html).toContain("Fruit Banana");
  expect(html).not.toContain("role=");
  expect(html).not.toContain("aria-selected");
  expect(html).not.toContain('id="');
  const pinned = renderToString(
    h(CreateRow, {
      phrase: "Projects/Gamma",
      hasIcon: false,
      selected: true,
      pinned: true,
      onClick() {},
    }),
  );
  expect(pinned).toContain("sb-nav-create-pinned");
  expect(pinned).not.toContain('role="option"');
  expect(pinned).not.toContain("aria-selected");
});
