# p7d changes and compatibility

The fork starts from [markdown-it-attrs 5.0.1](https://github.com/arve0/markdown-it-attrs/commit/2283317039877888528ee0ac42ea224813e14090).
Use `p7d` to review changes to the plugin and `package-p7d` to build `@peaceroad/markdown-it-attrs`.
The examples use the default delimiters. In inline examples, `\n` represents a line break.

## Changes in both branches

| Change | Result |
| --- | --- |
| Inline rendering (`30c464c`) | `renderInline('text\n{.group}')` preserves the second line. Inline attributes such as `*text*{.red}` still work. |
| Nested lists (`79df289`) | After returning to a parent item, the next attribute line applies to the parent list. |
| Quoted values (`6b2e70d`) | `*e*{data-a="x}y"} end` produces `<em data-a="x}y">e</em> end`. See also [upstream PR #197](https://github.com/arve0/markdown-it-attrs/pull/197). |
| Empty text tokens (`c13685b`) | Extra empty text tokens from another plugin no longer hide a trailing attribute group. |
| Continued paragraphs (`057cf79`) | In `body {.keep}\n*more*`, the paragraph continues after the group, so `{.keep}` stays visible. |
| Paragraphs after tables (`236ee94`) | A single attribute line after a blank line can style the table. A multiline paragraph keeps its text and follows the paragraph rules. |
| Repeated groups (`498752a`) | Only the final group targeting the same block supplies attributes. To apply several classes, put them together in one group. |

For example, a paragraph with two groups keeps the first as text.

```md
body {.one #first}
{.two #last}
```

```html
<p class="two" id="last">body {.one #first}</p>
```

An item and its list can each receive attributes. Here `.item` applies to the last `li` and `.list` to the outer `ul`.
To target the outer list immediately after a nested item, leave a blank line before the attribute group.

```md
- Parent
  - Child
- Next {.item}
{.list}
```

## Table spans

The fork adapts the span tracking and regression cases in [upstream PR #198](https://github.com/arve0/markdown-it-attrs/pull/198). It distinguishes spans added by this plugin from cells that a table plugin has already merged.

- A `rowspan` ends at the current `tbody`. It cannot hide cells in a later body or a different table.
- Each row accounts for every active `rowspan` and `colspan`. A row with no free columns emits no cells. Covered cells do not emit inline code or images.
- With `markdown-it-multimd-table`, the column count also applies to headerless tables and later bodies.

In this example `a` spans two rows and `b` spans three. The last row keeps both `g` and `h`.

```md
| A | B | C |
|---|---|---|
| a {rowspan=2} | b {rowspan=3} | c |
| d | | |
| g | h | |
```

## Rendering and attribute parsing

| Input or setting | Result |
| --- | --- |
| A tight list with `- --- {.x}` | The item contains `<hr class="x">`. |
| A fence with `{.demo}` and a highlighter that returns `<pre class="theme">…</pre>` | The wrapper receives `class="theme demo"`. Classes are combined without repeats. Fence styles follow existing styles. Other explicit attributes replace the corresponding wrapper values. |
| A `highlight` callback that throws | The renderer restores the original attributes and propagates the error. The same tokens can be rendered again. |
| `27" monitor {.wide}` | The paragraph receives `class="wide"`. A quote in the body does not affect the attribute suffix. |
| Global or sticky regular expressions in `allowedAttributes` or `allowedAttributeValues` | Each comparison starts at zero and restores the caller's `lastIndex`. Repeated renders give the same result. |

## Package build

`package-p7d` adds the following changes for `@peaceroad/markdown-it-attrs@5.0.1-p7d.1`.

- CommonJS, ES modules and the browser build put fence attributes on `<pre>` by default. Use `fenceAttrsOnPre: false` for `<code>`.
- The TypeScript declarations support both module formats. [Upstream PR #187](https://github.com/arve0/markdown-it-attrs/pull/187) discusses the related TS2709 error.
- Development uses TypeScript 7.1.2 with NodeNext, markdown-it 15.2.1 and `@peaceroad/markdown-it-multimd-table` for headerless table tests. The `p7d` branch keeps the upstream lockfile.

Run `npm ci` and `npm test` on either branch. Run `npm run browser` followed by `npm pack` on `package-p7d` to rebuild the browser script and create the local archive.

For ES modules, import the plugin with `import attrs from '@peaceroad/markdown-it-attrs'`.
For a page using script tags, load `dist/browser/markdown-it.umd.min.js` from markdown-it 15.2.1 followed by `markdown-it-attrs.browser.js` from this package.
Initialize the parser with `window.markdownit().use(window.markdownItAttrs)`.
