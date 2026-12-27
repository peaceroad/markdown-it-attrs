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

## Changes for 5.0.1-p7d.3

### Repeated attribute names

On a single element, the plugin now treats ASCII case variants of a name as the same HTML attribute. In `5.0.1-p7d.2`, `{#a ID=b}` could produce both `id="a"` and `ID="b"`. An HTML parser [ignores the second attribute](https://html.spec.whatwg.org/multipage/parsing.html#parse-error-duplicate-attribute).

The last accepted value wins, including for `style`. The plugin joins `class` and `css-module` values in source order. Class names keep their case. For example, this paragraph has one ID and three classes.

```md
Text {#a ID=b #c .One CLASS=Two .one}
```

```html
<p id="c" class="One Two one">Text</p>
```

- `allowedAttributes` and `allowedAttributeValues` run before merging, with the original spelling of each name and value. With `allowedAttributes: ['id']`, `{#a ID=b}` keeps `id="a"`.
- Existing attributes on the target take part in the merge. For example, `3. Item\n\n{START=8}` produces `<ol start="8">`. IDs on different elements remain independent.
- The plugin writes conflicting spellings in lowercase. It also uses lowercase for `id`, `class`, `css-module` and the `rowspan` and `colspan` attributes on body cells. A custom name such as `viewBox` keeps its spelling when there is no case conflict.

### Spaces after fence attributes

An opening code fence now accepts any number of ASCII spaces or tabs after its final attribute group. The following opening lines have the same effect. Here `␠` denotes an ASCII space and `⇥` denotes a tab.

```text
~~~js {.demo}
~~~js {.demo}␠␠
~~~js {.demo}␠⇥
```

With the default renderer and settings, the opening tags are `<pre class="demo"><code class="language-js">`.

Only the last group is consumed. For `js {start=7} {#demo}␠␠`, the remaining info string is `js {start=7}`, even if a filter rejects the ID. An invalid suffix or a trailing fullwidth space (U+3000) leaves the info string unchanged. Code content, spaces inside quoted values and the [rule for spaces before block attributes](#note-on-spaces-before-block-attributes) are unchanged.

## Changes for 5.0.1-p7d.2

### Item attributes before a list attribute

Adding a list attribute on the next line preserves the item attribute, including after a character reference or a backslash escape. This restores upstream behavior for inputs that `5.0.1-p7d.1` could misread as two standalone groups.

```md
- Text&amp;{.item}
{.list}
```

```html
<ul class="list">
<li class="item">Text&amp;</li>
</ul>
```

In `Text\*{.item}`, the backslash escapes the asterisk. To display the braces too, write `Text\*\{.item}`. The same distinction applies to a paragraph followed by a blockquote attribute. Two separate attribute-only lines still follow the repeated-group rule.

### Attribute paragraphs inside containers

A single attribute line after a blank line can still style a table. If a separate paragraph consists of two or more attribute lines joined by soft breaks, the last group applies to the paragraph and the earlier lines remain visible.

```md
3. Parent

   | Column |
   | --- |
   | Value |

   {.one}
   {#note}
```

In this example the list starts at 3, the table has no attributes, and the next paragraph is `<p id="note">{.one}</p>`. To put both attributes on the table, replace the two lines with a single line, `{.one #note}`.

In `5.0.1-p7d.1`, the target of `{#note}` depended on what followed the paragraph.

| What follows the two lines | `5.0.1-p7d.1` | `5.0.1-p7d.2` |
| --- | --- | --- |
| End of the document | Outer `ol` | `p` |
| The next item, `4. Next` | Current `li` | `p` |
| A blank line and another paragraph in the same item | `p` | `p` |

The old rule chose the outermost block that closed immediately after the paragraph. With `{#note start=8}` on the last line of the document, this could even change the list's starting number from 3 to 8. Upstream `5.0.1` instead put `.one` on the table and discarded the second line.

The same paragraph rule applies after other blocks and inside blockquotes. An item's first paragraph still follows the list rules, and a paragraph containing text still follows the usual block rules. For example, `- item\n{.list}` styles the list and `> text\n> {.quote}` styles the blockquote.

### Parent list lookup

An attribute on the line immediately below an item's text applies to the list containing that item. Both IDs below target the same `ol`, so the last ID wins.

```md
1. Parent 1
{#parent1}
   - Child 1
1. Parent 2
{#parent2}
   - Child 2
```

The result starts with `<ol id="parent2">`. Neither child list receives an ID. Upstream `5.0.1` stopped at the previous child's `ul` and gave it `parent2`. The fix in `5.0.1-p7d.1` (`79df289`) skipped closed lists to find the correct parent, but scanned earlier siblings again for each attribute line.

The plugin now keeps a stack of open lists during the existing token pass. Each lookup takes O(1) time and the stack grows only with the nesting depth. This preserves the output of `5.0.1-p7d.1` for the example above.

With markdown-it 15.2.1, we repeated the example for 512 parent items, with and without the child bullets. The counts measure the total number of token positions scanned backwards from the item openers to find their parent lists.

| One list attribute line per item | Upstream `5.0.1` | `5.0.1-p7d.1` | `5.0.1-p7d.2` |
| --- | ---: | ---: | ---: |
| Flat list | 654,592 | 654,592 | 0 |
| One child list per item | 4,089 (wrong target after the first item) | 1,570,304 | 0 |

The quadratic cost arose when many items supplied attributes for the same list. A single attribute line at the end of a flat list required just one search. An attribute on the same line as the item text, such as `- item {.item}`, applies to the `li` and bypasses this lookup.

## Note on spaces before block attributes

We considered removing all consecutive ASCII spaces (U+0020) before a trailing block attribute. We kept the behavior of upstream 5.0.1, which removes at most one. Removing more would change existing HTML and could discard intentional spaces. It would also require extra checks when a parser or plugin has merged character references into ordinary text.

Here `␠` represents one ASCII space. With `Text␠{.note}` the paragraph text is `Text`. With `Text␠␠{.note}` it is `Text␠`. Spaces inside the body, such as the one between `**bold**` and `text` in `**bold** text {.note}`, are independent of this rule.

## Package build

The following settings apply to `@peaceroad/markdown-it-attrs` on `package-p7d`.

- CommonJS, ES modules and the browser build put fence attributes on `<pre>` by default. Use `fenceAttrsOnPre: false` for `<code>`.
- The TypeScript declarations support both module formats. [Upstream PR #187](https://github.com/arve0/markdown-it-attrs/pull/187) discusses the related TS2709 error.
- Development uses TypeScript 7.1.2 with NodeNext, markdown-it 15.2.1 and `@peaceroad/markdown-it-multimd-table` for headerless table tests. The `p7d` branch keeps the upstream lockfile.

Run `npm ci` and `npm test` on either branch. Run `npm run browser` followed by `npm pack` on `package-p7d` to rebuild the browser script and create the local archive.

For ES modules, import the plugin with `import attrs from '@peaceroad/markdown-it-attrs'`.
For a page using script tags, load `dist/browser/markdown-it.umd.min.js` from markdown-it 15.2.1 followed by `markdown-it-attrs.browser.js` from this package.
Initialize the parser with `window.markdownit().use(window.markdownItAttrs)`.
