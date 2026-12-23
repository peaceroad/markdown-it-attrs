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

  function applySuffix(token, target) {
    const start = utils.findLeftDelimiter(token.content, options);
    utils.addAttrs(utils.getAttrs(token.content, start, options), target);
    token.content = token.content.slice(0, token.content[start - 1] === ' ' ? start - 1 : start);
  }

  function applyAttributeLine(children, j, localTarget, lineTarget) {
    const previous = children[j - 2];
    // A body suffix can still target a different element, such as the item inside a list.
    if (localTarget !== lineTarget && previous && previous.type === 'text' &&
        hasSuffix(previous.content) && !onlyAttrs(previous.content)) {
      applySuffix(previous, localTarget);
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
            tokens[n - 1].meta = Object.assign({}, tokens[n + 2].meta, { colsnum });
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
        /** index of the tbody beginning */
        let idx = i - 2;
        while (idx > 0 && 'tbody_open' !== tokens[--idx].type);

        const calc = (tokens[idx].meta && tokens[idx].meta.colsnum) >> 0;
        if (calc < 2) { return; }

        const level = tokens[i].level + 2;
        for (let n = idx; n < i; n++) {
          if (tokens[n].level > level) { continue; }

          const token = tokens[n];
          const rows = token.hidden ? 0 : token.attrGet('rowspan') >> 0;
          const cols = token.hidden ? 0 : token.attrGet('colspan') >> 0;

          if (rows > 1) {
            let colsnum = calc - (cols > 0 ? cols : 1);
            for (let k = n, num = rows; k < i, num > 1; k++) {
              if ('tr_open' == tokens[k].type) {
                tokens[k].meta = Object.assign({}, tokens[k].meta);
                if (tokens[k].meta && tokens[k].meta.colsnum) {
                  colsnum -= 1;
                }
                tokens[k].meta.colsnum = colsnum;
                num--;
              }
            }
          }

          if ('tr_open' == token.type && token.meta && token.meta.colsnum) {
            const max = token.meta.colsnum;
            for (let k = n, num = 0; k < i; k++) {
              if ('td_open' == tokens[k].type) {
                num += 1;
              } else if ('tr_close' == tokens[k].type) {
                break;
              }
              num > max && (tokens[k].hidden || hidden(tokens[k]));
            }
          }

          if (cols > 1) {
            /** @type {number[]} index of one row's children */
            const one = [];
            /** last index of the row's children */
            let end = n + 3;
            /** number of the row's children */
            let num = calc;

            for (let k = n; k > idx; k--) {
              if ('tr_open' == tokens[k].type) {
                num = tokens[k].meta && tokens[k].meta.colsnum || num;
                break;
              } else if ('td_open' === tokens[k].type) {
                one.unshift(k);
              }
            }

            for (let k = n + 2; k < i; k++) {
              if ('tr_close' == tokens[k].type) {
                end = k;
                break;
              } else if ('td_open' == tokens[k].type) {
                one.push(k);
              }
            }

            const off = one.indexOf(n);
            let real = num - off;
            real = real > cols ? cols : real;
            cols > real && token.attrSet('colspan', real + '');

            for (let k = one.slice(num + 1 - calc - real)[0]; k < end; k++) {
              tokens[k].hidden || hidden(tokens[k]);
            }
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
        const openingToken = utils.getMatchingOpeningToken(tokens, ii);
        applyAttributeLine(tokens[i].children, j, tokens[i - 1], openingToken);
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

/**
 * Hidden table's cells and them inline children,
 * specially cast inline's content as empty
 * to prevent that escapes the table's box model
 * @see https://github.com/markdown-it/markdown-it/issues/639
 * @param {import('.').Token} token
 */
function hidden(token) {
  token.hidden = true;
  token.children && token.children.forEach(t => (
    t.content = '',
    hidden(t),
    undefined
  ));
}
