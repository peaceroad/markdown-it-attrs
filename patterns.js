'use strict';
/**
 * If a pattern matches the token stream,
 * then run transform.
 */

const utils = require('./utils.js');

/**
 * @param {import('.').Options} options
 * @returns {import('.').CurlyAttrsPattern[]}
 */
module.exports = options => {
  const onlyAttrs = utils.hasDelimiters('only', options);
  const hasSuffix = utils.hasDelimiters('end', options);
  const hr = new RegExp('^ {0,3}(?:-{3,}|\\*{3,}|_{3,}) ?(?='
                       + utils.escapeRegExp(options.leftDelimiter) + ')');

  const attributeLine = [
    { position: -2, type: 'softbreak' },
    { position: -1, type: 'text', content: onlyAttrs }
  ];

  function singleText(children) {
    return utils.lastChildIndex(children) === 0 && children[0].type === 'text';
  }

  // The final line matched attributeLine. Each earlier line must be a single group.
  function onlyAttributeLines(children, j) {
    let end = j - 1;
    while (end >= 0) {
      if (children[end].type !== 'softbreak') { return false; }
      const i = utils.lastChildIndex(children, end);
      if (i < 0 || children[i].type !== 'text' || !onlyAttrs(children[i].content)) { return false; }
      end = utils.lastChildIndex(children, i);
    }
    return true;
  }

  function applySuffix(token, target) {
    const start = utils.findLeftDelimiter(token.content, options);
    utils.addAttrs(utils.getAttrs(token.content, start, options), target);
    token.content = token.content.slice(0, token.content[start - 1] === ' ' ? start - 1 : start);
  }

  function applyAttributeLine(children, j, localTarget, lineTarget) {
    if (localTarget !== lineTarget) {
      const i = utils.lastChildIndex(children, j - 1);
      const token = children[i];
      if (token && token.type === 'text' && hasSuffix(token.content)) {
        // An entity or escape can put the suffix in its own token on the same line.
        const previous = children[utils.lastChildIndex(children, i)];
        const startsLine = !previous || previous.type === 'softbreak' || previous.type === 'hardbreak';
        if (!startsLine || !onlyAttrs(token.content)) {
          applySuffix(token, localTarget);
        }
      }
    }
    utils.addAttrs(utils.getAttrs(children[j].content, 0, options), lineTarget);
    children.splice(j - 1, 2);
  }

  return ([
    {
      /**
       * ```python {.cls}
       * for i in range(10):
       *     print(i)
       * ```
       */
      name: 'fenced code blocks',
      tests: [
        {
          shift: 0,
          block: true,
          info: utils.hasDelimiters('end', options)
        }
      ],
      transform: (tokens, i) => {
        const token = tokens[i];
        const start = utils.findLeftDelimiter(token.info, options);
        const attrs = utils.getAttrs(token.info, start, options);
        utils.addAttrs(attrs, token);
        token.info = utils.removeDelimiter(token.info, options);
      }
    }, {
      /**
       * bla `click()`{.c} ![](img.png){.d}
       *
       * differs from 'inline attributes' as it does
       * not have a closing tag (nesting: -1)
       */
      name: 'inline nesting 0',
      tests: [
        {
          shift: 0,
          type: 'inline',
          children: [
            {
              shift: -1,
              type: (str) => str === 'image' || str === 'code_inline'
            }, {
              shift: 0,
              type: 'text',
              content: utils.hasDelimiters('start', options)
            }
          ]
        }
      ],
      /**
       * @param {!number} j
       */
      transform: (tokens, i, j) => {
        const token = tokens[i].children[j];
        utils.applyInlineAttrs(token, tokens[i].children[j - 1], options);
        if (!token.content) { tokens[i].children.splice(j, 1); }
      }
    }, {
      /**
       * | h1 |
       * | -- |
       * | c1 |
       *
       * {.c}
       */
      name: 'tables',
      tests: [
        {
          // let this token be i, such that for-loop continues at
          // next token after tokens.splice
          shift: 0,
          type: 'table_close'
        }, {
          shift: 1,
          type: 'paragraph_open'
        }, {
          shift: 2,
          type: 'inline',
          content: str => !str.includes('\n') && onlyAttrs(str)
        }
      ],
      transform: (tokens, i) => {
        const token = tokens[i + 2];
        const tableOpen = utils.getMatchingOpeningToken(tokens, i);
        const attrs = utils.getAttrs(token.content, 0, options);
        utils.addAttrs(attrs, tableOpen);
        // remove <p>{.c}</p>
        tokens.splice(i + 1, 3);
      }
    }, {
      /**
       * | A | B |
       * | -- | -- |
       * | 1 | 2 |
       *
       * | C | D |
       * | -- | -- |
       *
       * only `| A | B |` sets the colsnum metadata
       */
      name: 'tables thead metadata',
      tests: [
        {
          shift: 0,
          type: 'tr_close',
        }, {
          shift: 1,
          type: 'thead_close'
        }, {
          shift: 2,
          type: 'tbody_open'
        }
      ],
      transform: (tokens, i) => {
        const tr = utils.getMatchingOpeningToken(tokens, i);
        const th = tokens[i - 1];
        let colsnum = 0;
        let n = i;
        while (--n) {
          if (tokens[n] === tr) {
            tokens[n - 1].meta = Object.assign({}, tokens[n - 1].meta, { colsnum });
            break;
          }
          colsnum += (tokens[n].level === th.level && tokens[n].type === th.type) >> 0;
        }
        tokens[i + 2].meta = Object.assign({}, tokens[i + 2].meta, { colsnum });
      }
    }, {
      /**
       * | A | B | C | D |
       * | -- | -- | -- | -- |
       * | 1 | 11 | 111 | 1111 {rowspan=3} |
       * | 2 {colspan=2 rowspan=2} | 22 | 222 | 2222 |
       * | 3 | 33 | 333 | 3333 |
       */
      name: 'tables tbody calculate',
      tests: [
        {
          shift: 0,
          type: 'tbody_close',
          hidden: false
        }
      ],
      /**
       * @param {number} i index of the tbody ending
       */
      transform: (tokens, i) => {
        const level = tokens[i].level;
        let start = i;
        let owned = false;
        while (--start >= 0) {
          const t = tokens[start];
          if (t.type === 'tbody_open' && t.level === level) { break; }
          if (t.type === 'td_open' && t.meta && t.meta.attrsSpans) { owned = true; }
        }
        if (start < 0) { return; }
        // MultiMarkdown tables can omit the header or split into several
        // bodies. Carry the column count across bodies, never the rowspans.
        const parent = tokens[start - 1];
        const sep = parent && parent.type === 'table_open' && parent.meta && parent.meta.sep;
        const width = (tokens[start].meta && tokens[start].meta.colsnum) ||
          (sep && Array.isArray(sep.aligns) && sep.aligns.length);
        if (!width) { return; }
        const next = tokens[i + 1];
        if (next && next.type === 'tbody_open' && next.level === level) {
          next.meta = Object.assign({}, next.meta, { colsnum: width });
        }
        if (!owned) { return; }

        // Track only the rows where occupied columns become free again. A
        // rowspan can never reach another tbody, even if its value is huge.
        const releases = new Map();
        let row = 0;
        let occupied = 0;
        let ownedUntil = 0;
        let remaining = 0;
        let sourceColumns = 0;
        let adjust = false;
        for (let n = start + 1; n < i; n++) {
          const token = tokens[n];
          if (token.type === 'tr_open' && token.level === level + 1) {
            row++;
            occupied -= releases.get(row) || 0;
            remaining = sourceColumns = width - occupied;
            adjust = row < ownedUntil;
            continue;
          }
          if (token.type !== 'td_open' || token.level !== level + 2 || token.hidden) { continue; }

          // Other plugins already removed their own covered cells. Only
          // suppress excess cells when an attrs span also changes this row.
          if (adjust && remaining <= 0) {
            do {
              const part = tokens[n];
              part.hidden = true;
              if (part.children) { part.children = []; }
              if (part.type === 'td_close' && part.level === level + 2) { break; }
            } while (++n < i);
            continue;
          }

          const spans = token.meta && token.meta.attrsSpans;
          const rows = token.attrGet('rowspan') >> 0;
          let cols = Math.max(1, token.attrGet('colspan') >> 0);
          if (spans && spans.colspan && cols > 1) {
            // Keep the original cap based on source columns. Count the
            // actual occupied width separately for successive colspans.
            if (width > 1 && sourceColumns > 0 && cols > sourceColumns) {
              cols = sourceColumns;
              token.attrSet('colspan', String(cols));
            }
            adjust = true;
          }
          sourceColumns--;
          remaining -= cols;
          if (rows > 1) {
            const end = row + rows;
            releases.set(end, (releases.get(end) || 0) + cols);
            occupied += cols;
            if (spans && spans.rowspan) { ownedUntil = Math.max(ownedUntil, end); }
          }
        }
      }
    }, {
      /**
       * *emphasis*{.with attrs=1}
       */
      name: 'inline attributes',
      tests: [
        {
          shift: 0,
          type: 'inline',
          children: [
            {
              shift: -1,
              nesting: -1  // closing inline tag, </em>{.a}
            }, {
              shift: 0,
              type: 'text',
              content: utils.hasDelimiters('start', options)
            }
          ]
        }
      ],
      /**
       * @param {!number} j
       */
      transform: (tokens, i, j) => {
        const token = tokens[i].children[j];
        const openingToken = utils.getMatchingOpeningToken(tokens[i].children, j - 1);
        utils.applyInlineAttrs(token, openingToken, options);
      }
    }, {
      /**
       * - item
       * {.a}
       */
      name: 'list softbreak',
      terminal: true,
      tests: [
        {
          shift: -2,
          type: 'list_item_open'
        }, {
          shift: 0,
          type: 'inline',
          children: attributeLine
        }
      ],
      /**
       * @param {!number} j
       */
      transform: (tokens, i, j) => {
        // Skip earlier siblings and their closed lists to reach this item's parent.
        const itemLevel = tokens[i - 2].level;
        let parent = i - 3;
        while (parent >= 0 && tokens[parent].level >= itemLevel) { parent--; }
        const list = tokens[parent];
        if (!list || (list.type !== 'ordered_list_open' && list.type !== 'bullet_list_open')) { return; }
        applyAttributeLine(tokens[i].children, j, tokens[i - 2], list);
      }
    }, {
      /**
       * - nested list
       *   - with double \n
       *   {.a} <-- apply to nested ul
       *
       * {.b} <-- apply to root <ul>
       */
      name: 'list double softbreak',
      tests: [
        {
          // let this token be i = 0 so that we can erase
          // the <p>{.a}</p> tokens below
          shift: 0,
          type: (str) =>
            str === 'bullet_list_close' ||
            str === 'ordered_list_close'
        }, {
          shift: 1,
          type: 'paragraph_open'
        }, {
          shift: 2,
          type: 'inline',
          content: onlyAttrs,
          children: singleText
        }, {
          shift: 3,
          type: 'paragraph_close'
        }
      ],
      transform: (tokens, i) => {
        const token = tokens[i + 2];
        const content = token.content;
        const attrs = utils.getAttrs(content, 0, options);
        const openingToken = utils.getMatchingOpeningToken(tokens, i);
        utils.addAttrs(attrs, openingToken);
        tokens.splice(i + 1, 3);
      }
    }, {
      /**
       * - end of {.list-item}
       */
      name: 'list item end',
      terminal: true,
      tests: [
        {
          shift: -2,
          type: 'list_item_open'
        }, {
          shift: 0,
          type: 'inline',
          children: [{ position: -1, type: 'text', content: hasSuffix }]
        }
      ],
      /**
       * @param {!number} j
       */
      transform: (tokens, i, j) => {
        applySuffix(tokens[i].children[j], tokens[i - 2]);
      }
    }, {
      /**
       * something with softbreak
       * {.cls}
       */
      name: '\n{.a} softbreak then curly in start',
      terminal: true,
      tests: [
        {
          shift: 0,
          type: 'inline',
          children: attributeLine
        }, {
          shift: 1,
          nesting: -1
        }
      ],
      /**
       * @param {!number} j
       */
      transform: (tokens, i, j) => {
        // find last closing tag
        let ii = i + 1;
        while (tokens[ii + 1] && tokens[ii + 1].nesting === -1) { ii++; }
        const paragraph = tokens[i - 1];
        const children = tokens[i].children;
        // Keep an attribute-only paragraph local even when its container closes next.
        const target = ii > i + 1 && paragraph.type === 'paragraph_open' && onlyAttributeLines(children, j)
          ? paragraph : utils.getMatchingOpeningToken(tokens, ii);
        applyAttributeLine(children, j, paragraph, target);
      }
    }, {
      /**
       * horizontal rule --- {#id}
       */
      name: 'horizontal rule',
      tests: [
        {
          shift: 0,
          type: 'paragraph_open'
        },
        {
          shift: 1,
          type: 'inline',
          children: singleText,
          content: (str) => {
            const marker = hr.exec(str);
            return marker !== null && onlyAttrs(str.slice(marker[0].length));
          }
        },
        {
          shift: 2,
          type: 'paragraph_close'
        }
      ],
      transform: (tokens, i) => {
        const token = tokens[i];
        token.type = 'hr';
        token.hidden = false;
        token.tag = 'hr';
        token.nesting = 0;
        const content = tokens[i + 1].content;
        const start = hr.exec(content)[0].length;
        const attrs = utils.getAttrs(content, start, options);
        utils.addAttrs(attrs, token);
        token.markup = content;
        tokens.splice(i + 1, 2);
      }
    }, {
      /**
       * end of {.block}
       *
       * A heading plugin can append a permalink after the source text.
       */
      name: 'end of block',
      tests: [
        {
          shift: 0,
          type: 'inline'
        }
      ],
      transform: (tokens, i) => {
        const inline = tokens[i];
        const children = inline.children;
        let token = children[utils.lastChildIndex(children)];
        if (!token || token.type !== 'text' || !hasSuffix(token.content)) {
          if (!tokens[i - 1] || tokens[i - 1].type !== 'heading_open' ||
              !inline.content.endsWith(options.rightDelimiter)) { return; }
          token = headingSuffix(children, inline.content);
          if (!token || !hasSuffix(token.content)) { return; }
        }
        let ii = i + 1;
        while (ii < tokens.length && tokens[ii].nesting !== -1) { ii++; }
        if (ii >= tokens.length) { return; }
        const openingToken = utils.getMatchingOpeningToken(tokens, ii);
        applySuffix(token, openingToken);
      }
    }
  ]);
};

/**
 * Skip navigation tokens appended to a heading. Match the original text,
 * since a later inline element may have consumed an identical attribute.
 * @param {import('.').Token[]} children
 * @param {string} source
 * @returns {import('.').Token|null}
 */
function headingSuffix(children, source) {
  let depth = 0;
  for (let i = children.length - 1; i >= 0; i--) {
    const child = children[i];
    if (child.type === 'softbreak' || child.type === 'hardbreak' ||
        child.type === 'code_inline' || child.type === 'math_inline') { return null; }
    depth -= child.nesting;
    if (depth < 0) { return null; }
    if (depth === 0 && child.type === 'text' && child.content.trim()) {
      const atEnd = i === 0 ? source === child.content : source.endsWith(child.content);
      return atEnd ? child : null;
    }
  }
  return null;
}
