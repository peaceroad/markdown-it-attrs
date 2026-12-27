(function(f){if(typeof exports==="object"&&typeof module!=="undefined"){module.exports=f()}else if(typeof define==="function"&&define.amd){define([],f)}else{var g;if(typeof window!=="undefined"){g=window}else if(typeof global!=="undefined"){g=global}else if(typeof self!=="undefined"){g=self}else{g=this}g.markdownItAttrs = f()}})(function(){var define,module,exports;return (function(){function r(e,n,t){function o(i,f){if(!n[i]){if(!e[i]){var c="function"==typeof require&&require;if(!f&&c)return c(i,!0);if(u)return u(i,!0);var a=new Error("Cannot find module '"+i+"'");throw a.code="MODULE_NOT_FOUND",a}var p=n[i]={exports:{}};e[i][0].call(p.exports,function(r){var n=e[i][1][r];return o(n||r)},p,p.exports,r,e,n,t)}return n[i].exports}for(var u="function"==typeof require&&require,i=0;i<t.length;i++)o(t[i]);return o}return r})()({1:[function(require,module,exports){
'use strict';

function _typeof(o) { "@babel/helpers - typeof"; return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function (o) { return typeof o; } : function (o) { return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o; }, _typeof(o); }
var patternsConfig = require('./patterns.js');
var utils = require('./utils.js');

/**
 * @typedef {import('markdown-it').MarkdownIt} MarkdownIt
 *
 * @typedef {import('markdown-it').StateCore} StateCore
 *
 * @typedef {import('markdown-it').Token} Token
 *
 * @typedef {Token['nesting']} Nesting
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
var defaultOptions = {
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
  var options = Object.assign({}, defaultOptions);
  options = Object.assign(options, options_);
  var patterns = patternsConfig(options);

  /**
   * @param {StateCore} state
   */
  function curlyAttrs(state) {
    var tokens = state.tokens;

    // Keep the current list available without scanning back over earlier items.
    var lists = [];
    var _loop = function _loop(i) {
      var token = tokens[i];
      if (token.type === 'bullet_list_open' || token.type === 'ordered_list_open') {
        lists.push(token);
      } else if (token.type === 'bullet_list_close' || token.type === 'ordered_list_close') {
        lists.pop();
      }
      var _loop2 = function _loop2(_p) {
        var pattern = patterns[_p];
        var j = null; // position of child with offset 0
        var match = pattern.tests.every(function (t) {
          var res = test(tokens, i, t);
          if (res.j !== null) {
            j = res.j;
          }
          return res.match;
        });
        if (match) {
          try {
            pattern.transform(tokens, i, j, lists[lists.length - 1]);
            if (pattern.name === 'inline attributes' || pattern.name === 'inline nesting 0') {
              // retry, may be several inline attributes
              _p--;
            }
          } catch (error) {
            if (typeof options.errorHandler === 'function') {
              options.errorHandler(error, pattern.name);
            } else {
              // eslint-disable-next-line no-console
              console.error("markdown-it-attrs: Error in pattern '".concat(pattern.name, "': ").concat(error.message));
              console.error(error.stack);
            }
          }
          if (pattern.terminal) {
            p = _p;
            return 1; // break
          }
        }
        p = _p;
      };
      for (var p = 0; p < patterns.length; p++) {
        if (_loop2(p)) break;
      }
    };
    for (var i = 0; i < tokens.length; i++) {
      _loop(i);
    }
  }
  md.core.ruler.before('linkify', 'curly_attributes', curlyAttrs);

  // Compare against the host's renderer. ESM, CommonJS and browser builds
  // each have their own default fence function.
  var Renderer = md.constructor.Renderer || md.renderer.constructor;
  var currentFence = md.renderer.rules.fence;
  if (options.fenceAttrsOnPre && typeof currentFence === 'function' && currentFence === new Renderer().rules.fence) {
    md.renderer.rules.fence = function (tokens, idx, mdOptions, env, slf) {
      var token = tokens[idx];
      var savedAttrs = token.attrs;
      if (!savedAttrs || !savedAttrs.length) {
        return currentFence(tokens, idx, mdOptions, env, slf);
      }

      // Let the host format the language on <code> without the <pre> attributes.
      var result;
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
  if (!/^<pre[\t\n\f\r ]/.test(html)) {
    return html;
  }
  var extra = new Map(token.attrs.map(function (pair) {
    return [utils.htmlName(pair[0]), pair];
  }));
  var attr = new RegExp("[\\t\\n\\f\\r ]+([^\\t\\n\\f\\r \"'<>/=]+)(?:[\\t\\n\\f\\r ]*=[\\t\\n\\f\\r ]*(?:\"([^\"]*)\"|'([^']*)'|([^\\t\\n\\f\\r \"'=<>`]+)))?", "y");
  var end = new RegExp("[\\t\\n\\f\\r ]*>", "y");
  var pos = 4;
  var opening = '<pre';
  while (pos < html.length) {
    end.lastIndex = pos;
    if (end.test(html)) {
      return opening + renderer.renderAttrs({
        attrs: Array.from(extra.values())
      }) + html.slice(pos);
    }
    attr.lastIndex = pos;
    var match = attr.exec(html);
    if (!match) {
      return html;
    }
    pos = attr.lastIndex;
    var name = utils.htmlName(match[1]);
    var incoming = extra.get(name);
    if (!incoming) {
      opening += match[0];
    } else if (name === 'class' || name === 'style') {
      // The wrapper value is already HTML. Escape only the new text and any
      // literal double quotes from a single-quoted wrapper attribute.
      var current = (match[2] || match[3] || match[4] || '').replace(/"/g, '&quot;');
      var value = utils.escapeHtml(incoming[1]);
      var merged = void 0;
      if (name === 'class') {
        merged = Array.from(new Set((current + ' ' + value).split(/[\t\n\f\r ]+/).filter(Boolean))).join(' ');
      } else {
        merged = current && value ? current + (current.trim().endsWith(';') ? ' ' : '; ') + value : current || value;
      }
      opening += ' ' + name + '="' + merged + '"';
      extra["delete"](name);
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
  var res = {
    match: false,
    j: null // position of child
  };
  var token = tokens[i + (t.shift || 0)];
  if (token === undefined) {
    return res;
  }
  var _loop3 = function _loop3() {
      var key = _Object$keys[_i];
      if (key === 'shift' || key === 'position') {
        return 0; // continue
      }
      if (token[key] === undefined) {
        return {
          v: res
        };
      }
      if (key === 'children' && isArrayOfObjects(t.children)) {
        if (token.children.length === 0) {
          return {
            v: res
          };
        }
        var match;
        /** @type {DetectingRule[]} */
        var childTests = t.children;
        /** @type {Token[]} */
        var children = token.children;
        if (childTests.every(function (tt) {
          return tt.position !== undefined;
        })) {
          // Resolve negative positions relative to the last non-empty child.
          var end = utils.lastChildIndex(children) + 1;
          match = childTests.every(function (tt) {
            var j = tt.position < 0 ? end + tt.position : tt.position;
            if (j < 0 || !test(children, j, tt).match) {
              return false;
            }
            res.j = j;
            return true;
          });
        } else {
          var _loop4 = function _loop4(j) {
            match = childTests.every(function (tt) {
              return test(children, j, tt).match;
            });
            if (match) {
              res.j = j;
              // all tests true, continue with next key of pattern t
              return 1; // break
            }
          };
          for (var j = 0; j < children.length; j++) {
            if (_loop4(j)) break;
          }
        }
        if (match === false) {
          return {
            v: res
          };
        }
        return 0; // continue
      }
      switch (_typeof(t[key])) {
        case 'boolean':
        case 'number':
        case 'string':
          if (token[key] !== t[key]) {
            return {
              v: res
            };
          }
          break;
        case 'function':
          if (!t[key](token[key])) {
            return {
              v: res
            };
          }
          break;
        case 'object':
          if (isArrayOfFunctions(t[key])) {
            var r = t[key].every(function (tt) {
              return tt(token[key]);
            });
            if (r === false) {
              return {
                v: res
              };
            }
            break;
          }
        // fall through for objects !== arrays of functions
        default:
          throw new Error("Unknown type of pattern test (key: ".concat(key, "). Test should be of type boolean, number, string, function or array of functions."));
      }
    },
    _ret;
  for (var _i = 0, _Object$keys = Object.keys(t); _i < _Object$keys.length; _i++) {
    _ret = _loop3();
    if (_ret === 0) continue;
    if (_ret) return _ret.v;
  }

  // no tests returned false -> all tests returns true
  res.match = true;
  return res;
}
function isArrayOfObjects(arr) {
  return Array.isArray(arr) && arr.length && arr.every(function (i) {
    return _typeof(i) === 'object';
  });
}
function isArrayOfFunctions(arr) {
  return Array.isArray(arr) && arr.length && arr.every(function (i) {
    return typeof i === 'function';
  });
}

},{"./patterns.js":2,"./utils.js":3}],2:[function(require,module,exports){
'use strict';

/**
 * If a pattern matches the token stream,
 * then run transform.
 */
var utils = require('./utils.js');

/**
 * @param {import('.').Options} options
 * @returns {import('.').CurlyAttrsPattern[]}
 */
module.exports = function (options) {
  var minInfoLength = options.leftDelimiter.length + 1 + options.rightDelimiter.length;
  var onlyAttrs = utils.hasDelimiters('only', options);
  var hasSuffix = utils.hasDelimiters('end', options);
  var hr = new RegExp('^ {0,3}(?:-{3,}|\\*{3,}|_{3,}) ?(?=' + utils.escapeRegExp(options.leftDelimiter) + ')');
  var attributeLine = [{
    position: -2,
    type: 'softbreak'
  }, {
    position: -1,
    type: 'text',
    content: onlyAttrs
  }];
  function singleText(children) {
    return utils.lastChildIndex(children) === 0 && children[0].type === 'text';
  }

  // The final line matched attributeLine. Each earlier line must be a single group.
  function onlyAttributeLines(children, j) {
    var end = j - 1;
    while (end >= 0) {
      if (children[end].type !== 'softbreak') {
        return false;
      }
      var i = utils.lastChildIndex(children, end);
      if (i < 0 || children[i].type !== 'text' || !onlyAttrs(children[i].content)) {
        return false;
      }
      end = utils.lastChildIndex(children, i);
    }
    return true;
  }
  function applySuffix(token, target) {
    var start = utils.findLeftDelimiter(token.content, options);
    utils.addAttrs(utils.getAttrs(token.content, start, options), target);
    token.content = token.content.slice(0, token.content[start - 1] === ' ' ? start - 1 : start);
  }
  function applyAttributeLine(children, j, localTarget, lineTarget) {
    if (localTarget !== lineTarget) {
      var i = utils.lastChildIndex(children, j - 1);
      var token = children[i];
      if (token && token.type === 'text' && hasSuffix(token.content)) {
        // An entity or escape can put the suffix in its own token on the same line.
        var previous = children[utils.lastChildIndex(children, i)];
        var startsLine = !previous || previous.type === 'softbreak' || previous.type === 'hardbreak';
        if (!startsLine || !onlyAttrs(token.content)) {
          applySuffix(token, localTarget);
        }
      }
    }
    utils.addAttrs(utils.getAttrs(children[j].content, 0, options), lineTarget);
    children.splice(j - 1, 2);
  }
  return [{
    /**
     * ```python {.cls}
     * for i in range(10):
     *     print(i)
     * ```
     */
    name: 'fenced code blocks',
    tests: [{
      shift: 0,
      block: true,
      info: function info(str) {
        return typeof str === 'string' && str.length >= minInfoLength;
      }
    }],
    transform: function transform(tokens, i) {
      utils.applyInfoAttrs(tokens[i], options);
    }
  }, {
    /**
     * bla `click()`{.c} ![](img.png){.d}
     *
     * differs from 'inline attributes' as it does
     * not have a closing tag (nesting: -1)
     */
    name: 'inline nesting 0',
    tests: [{
      shift: 0,
      type: 'inline',
      children: [{
        shift: -1,
        type: function type(str) {
          return str === 'image' || str === 'code_inline';
        }
      }, {
        shift: 0,
        type: 'text',
        content: utils.hasDelimiters('start', options)
      }]
    }],
    /**
     * @param {!number} j
     */
    transform: function transform(tokens, i, j) {
      var token = tokens[i].children[j];
      utils.applyInlineAttrs(token, tokens[i].children[j - 1], options);
      if (!token.content) {
        tokens[i].children.splice(j, 1);
      }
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
    tests: [{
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
      content: function content(str) {
        return !str.includes('\n') && onlyAttrs(str);
      }
    }],
    transform: function transform(tokens, i) {
      var token = tokens[i + 2];
      var tableOpen = utils.getMatchingOpeningToken(tokens, i);
      var attrs = utils.getAttrs(token.content, 0, options);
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
    tests: [{
      shift: 0,
      type: 'tr_close'
    }, {
      shift: 1,
      type: 'thead_close'
    }, {
      shift: 2,
      type: 'tbody_open'
    }],
    transform: function transform(tokens, i) {
      var tr = utils.getMatchingOpeningToken(tokens, i);
      var th = tokens[i - 1];
      var colsnum = 0;
      var n = i;
      while (--n) {
        if (tokens[n] === tr) {
          tokens[n - 1].meta = Object.assign({}, tokens[n - 1].meta, {
            colsnum: colsnum
          });
          break;
        }
        colsnum += (tokens[n].level === th.level && tokens[n].type === th.type) >> 0;
      }
      tokens[i + 2].meta = Object.assign({}, tokens[i + 2].meta, {
        colsnum: colsnum
      });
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
    tests: [{
      shift: 0,
      type: 'tbody_close',
      hidden: false
    }],
    /**
     * @param {number} i index of the tbody ending
     */
    transform: function transform(tokens, i) {
      var level = tokens[i].level;
      var start = i;
      var owned = false;
      while (--start >= 0) {
        var t = tokens[start];
        if (t.type === 'tbody_open' && t.level === level) {
          break;
        }
        if (t.type === 'td_open' && t.meta && t.meta.attrsSpans) {
          owned = true;
        }
      }
      if (start < 0) {
        return;
      }
      // MultiMarkdown tables can omit the header or split into several
      // bodies. Carry the column count across bodies, never the rowspans.
      var parent = tokens[start - 1];
      var sep = parent && parent.type === 'table_open' && parent.meta && parent.meta.sep;
      var width = tokens[start].meta && tokens[start].meta.colsnum || sep && Array.isArray(sep.aligns) && sep.aligns.length;
      if (!width) {
        return;
      }
      var next = tokens[i + 1];
      if (next && next.type === 'tbody_open' && next.level === level) {
        next.meta = Object.assign({}, next.meta, {
          colsnum: width
        });
      }
      if (!owned) {
        return;
      }

      // Track only the rows where occupied columns become free again. A
      // rowspan can never reach another tbody, even if its value is huge.
      var releases = new Map();
      var row = 0;
      var occupied = 0;
      var ownedUntil = 0;
      var remaining = 0;
      var sourceColumns = 0;
      var adjust = false;
      for (var n = start + 1; n < i; n++) {
        var token = tokens[n];
        if (token.type === 'tr_open' && token.level === level + 1) {
          row++;
          occupied -= releases.get(row) || 0;
          remaining = sourceColumns = width - occupied;
          adjust = row < ownedUntil;
          continue;
        }
        if (token.type !== 'td_open' || token.level !== level + 2 || token.hidden) {
          continue;
        }

        // Other plugins already removed their own covered cells. Only
        // suppress excess cells when an attrs span also changes this row.
        if (adjust && remaining <= 0) {
          do {
            var part = tokens[n];
            part.hidden = true;
            if (part.children) {
              part.children = [];
            }
            if (part.type === 'td_close' && part.level === level + 2) {
              break;
            }
          } while (++n < i);
          continue;
        }
        var spans = token.meta && token.meta.attrsSpans;
        var rows = token.attrGet('rowspan') >> 0;
        var cols = Math.max(1, token.attrGet('colspan') >> 0);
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
          var end = row + rows;
          releases.set(end, (releases.get(end) || 0) + cols);
          occupied += cols;
          if (spans && spans.rowspan) {
            ownedUntil = Math.max(ownedUntil, end);
          }
        }
      }
    }
  }, {
    /**
     * *emphasis*{.with attrs=1}
     */
    name: 'inline attributes',
    tests: [{
      shift: 0,
      type: 'inline',
      children: [{
        shift: -1,
        nesting: -1 // closing inline tag, </em>{.a}
      }, {
        shift: 0,
        type: 'text',
        content: utils.hasDelimiters('start', options)
      }]
    }],
    /**
     * @param {!number} j
     */
    transform: function transform(tokens, i, j) {
      var token = tokens[i].children[j];
      var openingToken = utils.getMatchingOpeningToken(tokens[i].children, j - 1);
      utils.applyInlineAttrs(token, openingToken, options);
    }
  }, {
    /**
     * - item
     * {.a}
     */
    name: 'list softbreak',
    terminal: true,
    tests: [{
      shift: -2,
      type: 'list_item_open'
    }, {
      shift: 0,
      type: 'inline',
      children: attributeLine
    }],
    /**
     * @param {!number} j
     * @param {import('.').Token=} list
     */
    transform: function transform(tokens, i, j, list) {
      if (!list || list.level + 1 !== tokens[i - 2].level) {
        return;
      }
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
    tests: [{
      // let this token be i = 0 so that we can erase
      // the <p>{.a}</p> tokens below
      shift: 0,
      type: function type(str) {
        return str === 'bullet_list_close' || str === 'ordered_list_close';
      }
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
    }],
    transform: function transform(tokens, i) {
      var token = tokens[i + 2];
      var content = token.content;
      var attrs = utils.getAttrs(content, 0, options);
      var openingToken = utils.getMatchingOpeningToken(tokens, i);
      utils.addAttrs(attrs, openingToken);
      tokens.splice(i + 1, 3);
    }
  }, {
    /**
     * - end of {.list-item}
     */
    name: 'list item end',
    terminal: true,
    tests: [{
      shift: -2,
      type: 'list_item_open'
    }, {
      shift: 0,
      type: 'inline',
      children: [{
        position: -1,
        type: 'text',
        content: hasSuffix
      }]
    }],
    /**
     * @param {!number} j
     */
    transform: function transform(tokens, i, j) {
      applySuffix(tokens[i].children[j], tokens[i - 2]);
    }
  }, {
    /**
     * something with softbreak
     * {.cls}
     */
    name: '\n{.a} softbreak then curly in start',
    terminal: true,
    tests: [{
      shift: 0,
      type: 'inline',
      children: attributeLine
    }, {
      shift: 1,
      nesting: -1
    }],
    /**
     * @param {!number} j
     */
    transform: function transform(tokens, i, j) {
      // find last closing tag
      var ii = i + 1;
      while (tokens[ii + 1] && tokens[ii + 1].nesting === -1) {
        ii++;
      }
      var paragraph = tokens[i - 1];
      var children = tokens[i].children;
      // Keep an attribute-only paragraph local even when its container closes next.
      var target = ii > i + 1 && paragraph.type === 'paragraph_open' && onlyAttributeLines(children, j) ? paragraph : utils.getMatchingOpeningToken(tokens, ii);
      applyAttributeLine(children, j, paragraph, target);
    }
  }, {
    /**
     * horizontal rule --- {#id}
     */
    name: 'horizontal rule',
    tests: [{
      shift: 0,
      type: 'paragraph_open'
    }, {
      shift: 1,
      type: 'inline',
      children: singleText,
      content: function content(str) {
        var marker = hr.exec(str);
        return marker !== null && onlyAttrs(str.slice(marker[0].length));
      }
    }, {
      shift: 2,
      type: 'paragraph_close'
    }],
    transform: function transform(tokens, i) {
      var token = tokens[i];
      token.type = 'hr';
      token.hidden = false;
      token.tag = 'hr';
      token.nesting = 0;
      var content = tokens[i + 1].content;
      var start = hr.exec(content)[0].length;
      var attrs = utils.getAttrs(content, start, options);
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
    tests: [{
      shift: 0,
      type: 'inline'
    }],
    transform: function transform(tokens, i) {
      var inline = tokens[i];
      var children = inline.children;
      var token = children[utils.lastChildIndex(children)];
      if (!token || token.type !== 'text' || !hasSuffix(token.content)) {
        if (!tokens[i - 1] || tokens[i - 1].type !== 'heading_open' || !inline.content.endsWith(options.rightDelimiter)) {
          return;
        }
        token = headingSuffix(children, inline.content);
        if (!token || !hasSuffix(token.content)) {
          return;
        }
      }
      var ii = i + 1;
      while (ii < tokens.length && tokens[ii].nesting !== -1) {
        ii++;
      }
      if (ii >= tokens.length) {
        return;
      }
      var openingToken = utils.getMatchingOpeningToken(tokens, ii);
      applySuffix(token, openingToken);
    }
  }];
};

/**
 * Skip navigation tokens appended to a heading. Match the original text,
 * since a later inline element may have consumed an identical attribute.
 * @param {import('.').Token[]} children
 * @param {string} source
 * @returns {import('.').Token|null}
 */
function headingSuffix(children, source) {
  var depth = 0;
  for (var i = children.length - 1; i >= 0; i--) {
    var child = children[i];
    if (child.type === 'softbreak' || child.type === 'hardbreak' || child.type === 'code_inline' || child.type === 'math_inline') {
      return null;
    }
    depth -= child.nesting;
    if (depth < 0) {
      return null;
    }
    if (depth === 0 && child.type === 'text' && child.content.trim()) {
      var atEnd = i === 0 ? source === child.content : source.endsWith(child.content);
      return atEnd ? child : null;
    }
  }
  return null;
}

},{"./utils.js":3}],3:[function(require,module,exports){
"use strict";

function _typeof(o) { "@babel/helpers - typeof"; return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function (o) { return typeof o; } : function (o) { return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o; }, _typeof(o); }
function _defineProperty(e, r, t) { return (r = _toPropertyKey(r)) in e ? Object.defineProperty(e, r, { value: t, enumerable: !0, configurable: !0, writable: !0 }) : e[r] = t, e; }
function _toPropertyKey(t) { var i = _toPrimitive(t, "string"); return "symbol" == _typeof(i) ? i : i + ""; }
function _toPrimitive(t, r) { if ("object" != _typeof(t) || !t) return t; var e = t[Symbol.toPrimitive]; if (void 0 !== e) { var i = e.call(t, r || "default"); if ("object" != _typeof(i)) return i; throw new TypeError("@@toPrimitive must return a primitive value."); } return ("string" === r ? String : Number)(t); }
/**
 * @typedef {import('.').Token} Token
 * @typedef {import('.').Options} Options
 * @typedef {import('.').AttributePair} AttributePair
 * @typedef {import('.').AllowedAttribute} AllowedAttribute
 * @typedef {import('.').DetectingStrRule} DetectingStrRule
 */
/**
 * Inline rules may leave empty text tokens after the last visible child.
 * @param {Token[]} children
 * @param {number} [end] Exclusive end of the range to search.
 * @returns {number}
 */
exports.lastChildIndex = function (children) {
  var end = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : children.length;
  var j = end - 1;
  while (j >= 0 && children[j].type === 'text' && children[j].content === '') {
    j--;
  }
  return j;
};

/**
 * Read up to the first closing delimiter outside a quoted value. Delimiter
 * checks can omit the output array and must never run attribute filters.
 * @param {string} str
 * @param {number} start First character inside the delimiters
 * @param {Options} options
 * @param {AttributePair[]} [attrs]
 * @returns {number} Closing delimiter index or -1
 */
function readAttrs(str, start, options, attrs) {
  // not tab, line feed, form feed, space, solidus, greater than sign, quotation mark, apostrophe and equals sign
  var allowedKeyChars = /[^\t\n\f />"'=]/;
  var pairSeparator = ' ';
  var keySeparator = '=';
  var classChar = '.';
  var idChar = '#';
  var key = '';
  var value = '';
  var parsingKey = true;
  var valueInsideQuotes = false;
  for (var i = start; i < str.length; i++) {
    if (!valueInsideQuotes && str.startsWith(options.rightDelimiter, i)) {
      if (attrs && key !== '') {
        attrs.push([key, value]);
      }
      return i;
    }
    var char_ = str.charAt(i);

    // switch to reading value if equal sign
    if (char_ === keySeparator && parsingKey) {
      parsingKey = false;
      continue;
    }

    // {.class} {..css-module}
    if (char_ === classChar && key === '') {
      if (str.charAt(i + 1) === classChar) {
        key = 'css-module';
        i += 1;
      } else {
        key = 'class';
      }
      parsingKey = false;
      continue;
    }

    // {#id}
    if (char_ === idChar && key === '') {
      key = 'id';
      parsingKey = false;
      continue;
    }

    // {value="inside quotes"}
    if ((valueInsideQuotes || value === '') && isUnescapedDoubleQuote(str, i)) {
      valueInsideQuotes = !valueInsideQuotes;
      continue;
    }

    // read next key/value pair
    if (char_ === pairSeparator && !valueInsideQuotes) {
      if (key === '') {
        // beginning or ending space: { .red } vs {.red}
        continue;
      }
      if (attrs) {
        attrs.push([key, value]);
      }
      key = '';
      value = '';
      parsingKey = true;
      continue;
    }

    // continue if character not allowed
    if (parsingKey && char_.search(allowedKeyChars) === -1) {
      continue;
    }

    // no other conditions met; append to key/value
    if (parsingKey) {
      key += char_;
      continue;
    }
    value += char_;
  }
  return -1;
}

/**
 * parse {.class #id key=val} strings
 * @param {string} str: string to parse
 * @param {number} start: where to start parsing (including {)
 * @param {Options} options
 * @returns {AttributePair[]}: [['key', 'val'], ['class', 'red']]
 */
exports.getAttrs = function (str, start, options) {
  var attrs = [];
  readAttrs(str, start + options.leftDelimiter.length, options, attrs);
  return filterAttrs(attrs, options);
};

/**
 * @param {Token} token
 * @param {Token} target
 * @param {Options} options
 */
exports.applyInlineAttrs = function (token, target, options) {
  var attrs = [];
  var end = readAttrs(token.content, options.leftDelimiter.length, options, attrs);
  exports.addAttrs(filterAttrs(attrs, options), target);
  token.content = token.content.slice(end + options.rightDelimiter.length);
};

/**
 * @param {AttributePair[]} attrs
 * @param {Options} options
 */
function filterAttrs(attrs, options) {
  var names = options.allowedAttributes;
  var values = options.allowedAttributeValues;
  if ((!names || !names.length) && (!values || !values.length)) {
    return attrs;
  }
  return attrs.filter(function (pair) {
    return allowed(pair[0], names) && allowed(pair[1], values);
  });
}

/**
 * @param {string} value
 * @param {AllowedAttribute[]} rules
 */
function allowed(value, rules) {
  if (!rules || !rules.length) {
    return true;
  }
  return rules.some(function (rule) {
    if (!(rule instanceof RegExp)) {
      return rule === value;
    }
    if (!rule.global && !rule.sticky) {
      return rule.test(value);
    }
    // Each name or value is a separate input. Leave caller-owned state alone.
    var index = rule.lastIndex;
    try {
      rule.lastIndex = 0;
      return rule.test(value);
    } finally {
      rule.lastIndex = index;
    }
  });
}

// HTML folds only ASCII letters. Keep other characters and all values intact.
function htmlName(key) {
  return /[\u0080-\uffff]/.test(key) ? key.replace(/[A-Z]/g, function (c) {
    return c.toLowerCase();
  }) : key.toLowerCase();
}
exports.htmlName = htmlName;
function hasUpperName(pair) {
  return /[A-Z]/.test(pair[0]);
}
function joinsValues(name) {
  return name === 'class' || name === 'css-module';
}
function isCellSpan(token, key) {
  return token.type === 'td_open' && (key === 'rowspan' || key === 'colspan');
}

// The incoming name is already folded. Compare from the end so names
// sharing a prefix (e.g. data-*) usually differ before we reach it.
function matchesName(raw, name) {
  if (raw.length !== name.length) {
    return false;
  }
  for (var i = raw.length - 1; i >= 0; i--) {
    var code = raw.charCodeAt(i);
    var folded = code >= 65 && code <= 90 ? code + 32 : code; // A-Z
    if (folded !== name.charCodeAt(i)) {
      return false;
    }
  }
  return true;
}

// Only mixed-case input needs an index. Keep the spelling of custom names
// unless two spellings collide. The renderer and table layout use exact keys.
function resolveNames(attrs, token) {
  var fields = attrs.length > 1 ? new Map() : null;
  var names = attrs.map(function (pair) {
    var raw = pair[0];
    var name = htmlName(raw);
    var field = fields && fields.get(name);
    if (!field) {
      var key = joinsValues(name) || name === 'id' || isCellSpan(token, name) ? name : raw;
      field = {
        key: key,
        name: name,
        index: -1
      };
      if (fields) {
        fields.set(name, field);
      }
    } else if (field.key !== raw) {
      field.key = name;
    }
    return field;
  });

  // Earlier plugins can supply their own spellings. Coalesce only the
  // attributes we are about to write, keeping their original positions.
  var prior = token.attrs;
  if (!prior) {
    return names;
  }
  var single = names[0];
  var write = 0;
  for (var i = 0; i < prior.length; i++) {
    var pair = prior[i];
    var field = fields ? fields.get(htmlName(pair[0])) : matchesName(pair[0], single.name) && single;
    if (field) {
      if (field.key !== pair[0]) {
        field.key = field.name;
      }
      if (field.index !== -1) {
        var first = prior[field.index][1];
        prior[field.index] = [field.key, joinsValues(field.name) ? first + ' ' + pair[1] : first];
        continue;
      }
      field.index = write;
    }
    if (field && field.key !== pair[0]) {
      prior[write] = [field.key, pair[1]];
    } else if (write !== i) {
      prior[write] = pair;
    }
    write++;
  }
  if (write !== prior.length) {
    prior.length = write;
  }
  return names;
}

/**
 * add attributes from [['key', 'val']] list
 * @param {AttributePair[]} attrs: [['key', 'val']]
 * @param {Token} token: which token to add attributes
 * @returns token
 */
exports.addAttrs = function (attrs, token) {
  if (!attrs.length) {
    return token;
  }
  // Filters have seen the original spelling. Resolve names before attrSet
  // can lose the write order of a sequence like #a ID=b #c.
  var mixed = attrs.some(hasUpperName) || token.attrs && token.attrs.some(hasUpperName);
  var names = mixed ? resolveNames(attrs, token) : null;
  for (var j = 0; j < attrs.length; j++) {
    var key = names ? names[j].key : attrs[j][0];
    if (joinsValues(key)) {
      token.attrJoin(key, attrs[j][1]);
    } else {
      token.attrSet(key, attrs[j][1]);
    }
    // Other plugins may already have laid out their own table spans.
    if (isCellSpan(token, key)) {
      token.meta = Object.assign({}, token.meta);
      token.meta.attrsSpans = Object.assign({}, token.meta.attrsSpans, _defineProperty({}, key, true));
    }
  }
  return token;
};

/**
 * Does string have properly formatted curly?
 *
 * start: '{.a} asdf'
 * end: 'asdf {.a}'
 * only: '{.a}'
 *
 * @param {'start'|'end'|'only'} where to expect {} curly. start, end or only.
 * @param {Options} options
 * @return {DetectingStrRule} Function which testes if string has curly.
 */
exports.hasDelimiters = function (where, options) {
  if (!where) {
    throw new Error('Parameter `where` not passed. Should be "start", "end" or "only".');
  }

  /**
   * @param {string} str
   * @return {boolean}
   */
  return function (str) {
    // we need minimum three chars, for example {b}
    var minCurlyLength = options.leftDelimiter.length + 1 + options.rightDelimiter.length;
    if (!str || typeof str !== 'string' || str.length < minCurlyLength) {
      return false;
    }
    var start = 0;
    switch (where) {
      case 'start':
        if (!str.startsWith(options.leftDelimiter)) {
          return false;
        }
        break;
      case 'only':
        if (!str.startsWith(options.leftDelimiter) || !str.endsWith(options.rightDelimiter)) {
          return false;
        }
        break;
      case 'end':
        if (!str.endsWith(options.rightDelimiter)) {
          return false;
        }
        start = findLeftDelimiter(str, options);
        if (start === -1) {
          return false;
        }
        break;
      default:
        throw new Error("Unexpected case ".concat(where, ", expected 'start', 'end' or 'only'"));
    }

    // A whole attribute line must end at the first unquoted closing delimiter.
    var first = start + options.leftDelimiter.length;
    var end = findRightDelimiter(str, first, options);
    if (!validGroup(str, first, end)) {
      return false;
    }
    var after = end + options.rightDelimiter.length;
    if (where !== 'start') {
      return after === str.length;
    }
    var nextChar = str.charAt(after);
    return !nextChar || options.rightDelimiter.indexOf(nextChar) === -1;
  };
};
function validGroup(str, first, end) {
  return end > first && (end > first + 1 || str[first] !== '.' && str[first] !== '#');
}

/**
 * @param {Token} token
 * @param {Options} options
 */
exports.applyInfoAttrs = function (token, options) {
  var info = token.info;
  var right = options.rightDelimiter;
  if (!info.endsWith(right)) {
    // Only a fence may have padding after the delimiter. Other plugins
    // (e.g. markdown-it-container) also store block parameters in info.
    if (token.type !== 'fence' || !/[ \t]$/.test(info)) {
      return;
    }
    var last = info.lastIndexOf(right);
    if (last === -1) {
      return;
    }
    var after = last + right.length;
    if (/[^ \t]/.test(info.slice(after))) {
      return;
    }
    info = info.slice(0, after);
  }
  var start = findLeftDelimiter(info, options);
  if (start === -1) {
    return;
  }
  var first = start + options.leftDelimiter.length;
  var end = info.length - right.length;
  if (!validGroup(info, first, end)) {
    return;
  }
  var attrs = [];
  if (readAttrs(info, first, options, attrs) !== end) {
    return;
  }

  // Consume exactly one group, even when the filters reject all its attributes.
  exports.addAttrs(filterAttrs(attrs, options), token);
  var before = info[start - 1];
  token.info = info.slice(0, before === ' ' || before === '\n' ? start - 1 : start);
};

/**
 * Escapes special characters in string s such that the string
 * can be used in `new RegExp`. For example "[" becomes "\\[".
 *
 * @param {string} s Regex string.
 * @return {string} Escaped string.
 */
function escapeRegExp(s) {
  return s.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
}
exports.escapeRegExp = escapeRegExp;

/**
 * find corresponding opening block
 * @param {Token[]} tokens
 * @param {number} i
 */
exports.getMatchingOpeningToken = function (tokens, i) {
  if (tokens[i].type === 'softbreak') {
    return false;
  }
  // non closing blocks, example img
  if (tokens[i].nesting === 0) {
    return tokens[i];
  }
  var level = tokens[i].level;
  var type = tokens[i].type.replace('_close', '_open');
  for (; i >= 0; --i) {
    if (tokens[i].type === type && tokens[i].level === level) {
      return tokens[i];
    }
  }
  return false;
};

/**
 * from https://github.com/markdown-it/markdown-it/blob/master/lib/common/utils.js
 */
var HTML_ESCAPE_TEST_RE = /[&<>"]/;
var HTML_ESCAPE_REPLACE_RE = /[&<>"]/g;
var HTML_REPLACEMENTS = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;'
};

/**
 * @param {string} ch
 * @returns {string}
 */
function replaceUnsafeChar(ch) {
  return HTML_REPLACEMENTS[ch];
}

/**
 * @param {string} str
 * @returns {string}
 */
exports.escapeHtml = function (str) {
  if (HTML_ESCAPE_TEST_RE.test(str)) {
    return str.replace(HTML_ESCAPE_REPLACE_RE, replaceUnsafeChar);
  }
  return str;
};

/**
 * Find right delimiter index outside quoted values.
 * @param {string} str
 * @param {number} start
 * @param {Options} options
 * @returns {number}
 */
function findRightDelimiter(str, start, options) {
  var end = str.indexOf(options.rightDelimiter, start);
  if (end === -1 || !str.slice(start, end).includes('"')) {
    return end;
  }
  return readAttrs(str, start, options);
}

/**
 * Find last left delimiter index outside quoted values.
 * @param {string} str
 * @param {Options} options
 * @returns {number}
 */
function findLeftDelimiter(str, options) {
  var left = options.leftDelimiter;
  var right = options.rightDelimiter;
  var start = -1;
  var quoted = false;
  for (var i = 0; i < str.length; i++) {
    // Quotes in prose, including inch marks, have no effect on later groups.
    if (start !== -1 && isUnescapedDoubleQuote(str, i)) {
      if (quoted || str[i - 1] === '=' || str[i - 1] === '.' || str[i - 1] === '#') {
        quoted = !quoted;
      }
    } else if (!quoted && str.startsWith(left, i)) {
      start = i;
    } else if (!quoted && start !== -1 && str.startsWith(right, i) && i + right.length < str.length) {
      start = -1;
    }
  }
  return start;
}
exports.findLeftDelimiter = findLeftDelimiter;

/**
 * @param {string} str
 * @param {number} i
 * @returns {boolean}
 */
function isUnescapedDoubleQuote(str, i) {
  if (str.charAt(i) !== '"') {
    return false;
  }
  var slashCount = 0;
  for (var n = i - 1; n >= 0 && str.charAt(n) === '\\'; n--) {
    slashCount++;
  }
  return slashCount % 2 === 0;
}

},{}]},{},[1])(1)
});
