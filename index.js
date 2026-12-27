'use strict';

const createMarkdownIt = require('markdown-it');
const patternsConfig = require('./patterns.js');
const utils = require('./utils.js');

/**
 * @typedef {import('markdown-it')} MarkdownIt
 *
 * @typedef {import('markdown-it/lib/rules_core/state_core.mjs').default} StateCore
 *
 * @typedef {import('markdown-it/lib/token.mjs').default} Token
 *
 * @typedef {import('markdown-it/lib/token.mjs').Nesting} Nesting
 *
 * @typedef {Object} Options
 * @property {!string} leftDelimiter left delimiter, default is `{`(left curly bracket)
 * @property {!string} rightDelimiter right delimiter, default is `}`(right curly bracket)
 * @property {AllowedAttribute[]} allowedAttributes empty means no limit
 * @property {AllowedAttribute[]} allowedAttributeValues empty means no limit
 * @property {boolean} fenceAttrsOnPre set fenced-code attrs on <pre>, default true
 * @property {(error: Error, patternName: string) => void} errorHandler called when a pattern transform throws; default logs via console.error
 *
 * @typedef {string|RegExp} AllowedAttribute rule of allowed attribute
 *
 * @typedef {[string, string]} AttributePair
 *
 * @typedef {[number, number]} SourceLineInfo
 *
 * @typedef {Object} CurlyAttrsPattern
 * @property {string} name
 * @property {DetectingRule[]} tests
 * @property {boolean=} terminal Stop matching this token after processing its block suffix.
 * @property {(tokens: Token[], i: number, j?: number, list?: Token) => void} transform
 *
 * @typedef {Object} MatchedResult
 * @property {boolean} match true means matched
 * @property {number?} j postion index number of Array<{@link Token}>
 *
 * @typedef {(str: string) => boolean} DetectingStrRule
 *
 * @typedef {Object} DetectingRule rule for testing {@link Token}'s properties
 * @property {number=} shift offset index number of Array<{@link Token}>
 * @property {number=} position fixed index number of Array<{@link Token}>
 * @property {(string | DetectingStrRule)=} type
 * @property {(string | DetectingStrRule)=} tag
 * @property {DetectingRule[]=} children
 * @property {(string | DetectingStrRule)=} content
 * @property {(string | DetectingStrRule)=} markup
 * @property {(string | DetectingStrRule)=} info
 * @property {Nesting=} nesting
 * @property {number=} level
 * @property {boolean=} block
 * @property {boolean=} hidden
 * @property {AttributePair[]=} attrs
 * @property {SourceLineInfo[]=} map
 * @property {any=} meta
 */

/** @type {Options} */
const defaultOptions = {
  leftDelimiter: '{',
  rightDelimiter: '}',
  allowedAttributes: [],
  allowedAttributeValues: [],
  fenceAttrsOnPre: true
};

/**
 * @param {MarkdownIt} md
 * @param {Options=} options_
 */
module.exports = function attributes(md, options_) {
  let options = Object.assign({}, defaultOptions);
  options = Object.assign(options, options_);

  const patterns = patternsConfig(options);

  /**
   * @param {StateCore} state
   */
  function curlyAttrs(state) {
    const tokens = state.tokens;

    // Keep the current list available without scanning back over earlier items.
    const lists = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.type === 'bullet_list_open' || token.type === 'ordered_list_open') {
        lists.push(token);
      } else if (token.type === 'bullet_list_close' || token.type === 'ordered_list_close') {
        lists.pop();
      }

      for (let p = 0; p < patterns.length; p++) {
        const pattern = patterns[p];
        let j = null; // position of child with offset 0
        const match = pattern.tests.every(t => {
          const res = test(tokens, i, t);
          if (res.j !== null) { j = res.j; }
          return res.match;
        });
        if (match) {
          try {
            pattern.transform(tokens, i, j, lists[lists.length - 1]);
            if (pattern.name === 'inline attributes' || pattern.name === 'inline nesting 0') {
              // retry, may be several inline attributes
              p--;
            }
          } catch (error) {
            if (typeof options.errorHandler === 'function') {
              options.errorHandler(error, pattern.name);
            } else {
              // eslint-disable-next-line no-console
              console.error(`markdown-it-attrs: Error in pattern '${pattern.name}': ${error.message}`);
              console.error(error.stack);
            }
          }
          if (pattern.terminal) { break; }
        }
      }
    }
  }

  md.core.ruler.before('linkify', 'curly_attributes', curlyAttrs);

  // Install a fence renderer to place attrs on <pre> instead of <code>.
  // Do this only when enabled and no custom fence renderer is already present.
  const defaultFence = createMarkdownIt().renderer.rules.fence;
  const currentFence = md.renderer.rules.fence;
  const hasCustomFence = typeof currentFence === 'function' && currentFence !== defaultFence;

  if (options.fenceAttrsOnPre && !hasCustomFence && typeof currentFence === 'function') {
    md.renderer.rules.fence = function (tokens, idx, mdOptions, env, slf) {
      const token = tokens[idx];
      const savedAttrs = token.attrs;
      if (!savedAttrs || !savedAttrs.length) {
        return currentFence(tokens, idx, mdOptions, env, slf);
      }

      // Let the host format the language on <code> without the <pre> attributes.
      let result;
      try {
        token.attrs = null;
        result = currentFence(tokens, idx, mdOptions, env, slf);
      } finally {
        token.attrs = savedAttrs;
      }
      return addPreAttrs(result, token, slf);
    };
  }
};

// A highlighter can supply its own wrapper. Only inspect its opening tag.
function addPreAttrs(html, token, renderer) {
  if (html.startsWith('<pre>')) {
    return '<pre' + renderer.renderAttrs(token) + html.slice(4);
  }
  if (!/^<pre[\t\n\f\r ]/.test(html)) { return html; }

  const extra = new Map(token.attrs.map(pair => [utils.htmlName(pair[0]), pair]));
  const attr = /[\t\n\f\r ]+([^\t\n\f\r "'<>/=]+)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"|'([^']*)'|([^\t\n\f\r "'=<>`]+)))?/y;
  const end = /[\t\n\f\r ]*>/y;
  let pos = 4;
  let opening = '<pre';
  while (pos < html.length) {
    end.lastIndex = pos;
    if (end.test(html)) {
      return opening + renderer.renderAttrs({ attrs: Array.from(extra.values()) }) + html.slice(pos);
    }
    attr.lastIndex = pos;
    const match = attr.exec(html);
    if (!match) { return html; }
    pos = attr.lastIndex;
    const name = utils.htmlName(match[1]);
    const incoming = extra.get(name);
    if (!incoming) {
      opening += match[0];
    } else if (name === 'class' || name === 'style') {
      // The wrapper value is already HTML. Escape only the new text and any
      // literal double quotes from a single-quoted wrapper attribute.
      const current = (match[2] || match[3] || match[4] || '').replace(/"/g, '&quot;');
      const value = utils.escapeHtml(incoming[1]);
      let merged;
      if (name === 'class') {
        merged = Array.from(new Set((current + ' ' + value).split(/[\t\n\f\r ]+/).filter(Boolean))).join(' ');
      } else {
        merged = current && value ? current + (current.trim().endsWith(';') ? ' ' : '; ') + value : current || value;
      }
      opening += ' ' + name + '="' + merged + '"';
      extra.delete(name);
    }
    // A single-valued attribute from the fence replaces the wrapper's value.
  }
  return html;
}

/**
 * Test if t matches token stream.
 *
 * @param {Token[]} tokens
 * @param {number} i
 * @param {DetectingRule} t
 * @returns {MatchedResult}
 */
function test(tokens, i, t) {
  /** @type {MatchedResult} */
  const res = {
    match: false,
    j: null  // position of child
  };

  const token = tokens[i + (t.shift || 0)];
  if (token === undefined) { return res; }

  for (const key of Object.keys(t)) {
    if (key === 'shift' || key === 'position') { continue; }

    if (token[key] === undefined) { return res; }

    if (key === 'children' && isArrayOfObjects(t.children)) {
      if (token.children.length === 0) {
        return res;
      }
      let match;
      /** @type {DetectingRule[]} */
      const childTests = t.children;
      /** @type {Token[]} */
      const children = token.children;
      if (childTests.every(tt => tt.position !== undefined)) {
        // Resolve negative positions relative to the last non-empty child.
        const end = utils.lastChildIndex(children) + 1;
        match = childTests.every(tt => {
          const j = tt.position < 0 ? end + tt.position : tt.position;
          if (j < 0 || !test(children, j, tt).match) { return false; }
          res.j = j;
          return true;
        });
      } else {
        for (let j = 0; j < children.length; j++) {
          match = childTests.every(tt => test(children, j, tt).match);
          if (match) {
            res.j = j;
            // all tests true, continue with next key of pattern t
            break;
          }
        }
      }

      if (match === false) { return res; }

      continue;
    }

    switch (typeof t[key]) {
    case 'boolean':
    case 'number':
    case 'string':
      if (token[key] !== t[key]) { return res; }
      break;
    case 'function':
      if (!t[key](token[key])) { return res; }
      break;
    case 'object':
      if (isArrayOfFunctions(t[key])) {
        const r = t[key].every(tt => tt(token[key]));
        if (r === false) { return res; }
        break;
      }
    // fall through for objects !== arrays of functions
    default:
      throw new Error(`Unknown type of pattern test (key: ${key}). Test should be of type boolean, number, string, function or array of functions.`);
    }
  }

  // no tests returned false -> all tests returns true
  res.match = true;
  return res;
}

function isArrayOfObjects(arr) {
  return Array.isArray(arr) && arr.length && arr.every(i => typeof i === 'object');
}

function isArrayOfFunctions(arr) {
  return Array.isArray(arr) && arr.length && arr.every(i => typeof i === 'function');
}
