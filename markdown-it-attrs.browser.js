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
 * @property {(tokens: Token[], i: number, j?: number) => void} transform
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
    var _loop = function _loop(i) {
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
            pattern.transform(tokens, i, j);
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
      var savedAttrs = token.attrs ? token.attrs.slice() : null;

      // Temporarily remove user attrs so the built-in renderer does not place
      // them on <code>.
      token.attrs = null;
      var result = currentFence(tokens, idx, mdOptions, env, slf);
      token.attrs = savedAttrs;
      if (!savedAttrs || savedAttrs.length === 0) {
        return result;
      }

      // Inject user attrs into the opening <pre> tag.
      var attrsStr = slf.renderAttrs(token);
      return result.replace(/^<pre([ >])/, function (_, ch) {
        return "<pre".concat(attrsStr).concat(ch);
      });
    };
  }
};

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
  function applySuffix(token, target) {
    var start = utils.findLeftDelimiter(token.content, options);
    utils.addAttrs(utils.getAttrs(token.content, start, options), target);
    token.content = token.content.slice(0, token.content[start - 1] === ' ' ? start - 1 : start);
  }
  function applyAttributeLine(children, j, localTarget, lineTarget) {
    var previous = children[j - 2];
    // A body suffix can still target a different element, such as the item inside a list.
    if (localTarget !== lineTarget && previous && previous.type === 'text' && hasSuffix(previous.content) && !onlyAttrs(previous.content)) {
      applySuffix(previous, localTarget);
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
      info: utils.hasDelimiters('end', options)
    }],
    transform: function transform(tokens, i) {
      var token = tokens[i];
      var start = utils.findLeftDelimiter(token.info, options);
      var attrs = utils.getAttrs(token.info, start, options);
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
          tokens[n - 1].meta = Object.assign({}, tokens[n + 2].meta, {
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
      /** index of the tbody beginning */
      var idx = i - 2;
      while (idx > 0 && 'tbody_open' !== tokens[--idx].type);
      var calc = (tokens[idx].meta && tokens[idx].meta.colsnum) >> 0;
      if (calc < 2) {
        return;
      }
      var level = tokens[i].level + 2;
      for (var n = idx; n < i; n++) {
        if (tokens[n].level > level) {
          continue;
        }
        var token = tokens[n];
        var rows = token.hidden ? 0 : token.attrGet('rowspan') >> 0;
        var cols = token.hidden ? 0 : token.attrGet('colspan') >> 0;
        if (rows > 1) {
          var colsnum = calc - (cols > 0 ? cols : 1);
          for (var k = n, num = rows; k < i, num > 1; k++) {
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
          var max = token.meta.colsnum;
          for (var _k = n, _num = 0; _k < i; _k++) {
            if ('td_open' == tokens[_k].type) {
              _num += 1;
            } else if ('tr_close' == tokens[_k].type) {
              break;
            }
            _num > max && (tokens[_k].hidden || hidden(tokens[_k]));
          }
        }
        if (cols > 1) {
          /** @type {number[]} index of one row's children */
          var one = [];
          /** last index of the row's children */
          var end = n + 3;
          /** number of the row's children */
          var _num2 = calc;
          for (var _k2 = n; _k2 > idx; _k2--) {
            if ('tr_open' == tokens[_k2].type) {
              _num2 = tokens[_k2].meta && tokens[_k2].meta.colsnum || _num2;
              break;
            } else if ('td_open' === tokens[_k2].type) {
              one.unshift(_k2);
            }
          }
          for (var _k3 = n + 2; _k3 < i; _k3++) {
            if ('tr_close' == tokens[_k3].type) {
              end = _k3;
              break;
            } else if ('td_open' == tokens[_k3].type) {
              one.push(_k3);
            }
          }
          var off = one.indexOf(n);
          var real = _num2 - off;
          real = real > cols ? cols : real;
          cols > real && token.attrSet('colspan', real + '');
          for (var _k4 = one.slice(_num2 + 1 - calc - real)[0]; _k4 < end; _k4++) {
            tokens[_k4].hidden || hidden(tokens[_k4]);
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
     */
    transform: function transform(tokens, i, j) {
      // Skip earlier siblings and their closed lists to reach this item's parent.
      var itemLevel = tokens[i - 2].level;
      var parent = i - 3;
      while (parent >= 0 && tokens[parent].level >= itemLevel) {
        parent--;
      }
      var list = tokens[parent];
      if (!list || list.type !== 'ordered_list_open' && list.type !== 'bullet_list_open') {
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
      var openingToken = utils.getMatchingOpeningToken(tokens, ii);
      applyAttributeLine(tokens[i].children, j, tokens[i - 1], openingToken);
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

/**
 * Hidden table's cells and them inline children,
 * specially cast inline's content as empty
 * to prevent that escapes the table's box model
 * @see https://github.com/markdown-it/markdown-it/issues/639
 * @param {import('.').Token} token
 */
function hidden(token) {
  token.hidden = true;
  token.children && token.children.forEach(function (t) {
    return t.content = '', hidden(t), undefined;
  });
}

},{"./utils.js":3}],3:[function(require,module,exports){
"use strict";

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
 * @returns {number}
 */
exports.lastChildIndex = function (children) {
  var j = children.length - 1;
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
  var needsFilterAttributes = options.allowedAttributes && options.allowedAttributes.length;
  var needsFilterAttributeValues = options.allowedAttributeValues && options.allowedAttributeValues.length;
  if (needsFilterAttributes || needsFilterAttributeValues) {
    var allowedAttributes = options.allowedAttributes;
    var allowedAttributeValues = options.allowedAttributeValues;
    return attrs.filter(function (attrPair) {
      var attr = attrPair[0];
      var attrValue = attrPair[1];
      var attrPassed = !needsFilterAttributes;
      var attrValuePassed = !needsFilterAttributeValues;
      /**
       * @param {AllowedAttribute} allowedAttributeValue
       */
      function isAllowedAttributeValue(allowedAttributeValue) {
        return attrValue === allowedAttributeValue || allowedAttributeValue instanceof RegExp && allowedAttributeValue.test(attrValue);
      }
      /**
       * @param {AllowedAttribute} allowedAttribute
       */
      function isAllowedAttribute(allowedAttribute) {
        return attr === allowedAttribute || allowedAttribute instanceof RegExp && allowedAttribute.test(attr);
      }
      if (needsFilterAttributes) {
        attrPassed = allowedAttributes.some(isAllowedAttribute);
      }
      if (needsFilterAttributeValues) {
        attrValuePassed = allowedAttributeValues.some(isAllowedAttributeValue);
      }
      return attrPassed && attrValuePassed;
    });
  }
  return attrs;
}

/**
 * add attributes from [['key', 'val']] list
 * @param {AttributePair[]} attrs: [['key', 'val']]
 * @param {Token} token: which token to add attributes
 * @returns token
 */
exports.addAttrs = function (attrs, token) {
  for (var j = 0, l = attrs.length; j < l; ++j) {
    var key = attrs[j][0];
    if (key === 'class') {
      token.attrJoin('class', attrs[j][1]);
    } else if (key === 'css-module') {
      token.attrJoin('css-module', attrs[j][1]);
    } else {
      token.attrSet(key, attrs[j][1]);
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
    if (end <= first) {
      return false;
    }
    if (end === first + 1 && (str[first] === '.' || str[first] === '#')) {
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

/**
 * Removes last curly from string.
 * @param {string} str
 * @param {Options} options
 */
exports.removeDelimiter = function (str, options) {
  var start = findLeftDelimiter(str, options);
  if (start === -1) {
    return str;
  }
  var end = findRightDelimiter(str, start + options.leftDelimiter.length, options);
  if (end !== str.length - options.rightDelimiter.length) {
    return str;
  }
  var prefix = str.slice(0, start);
  return /[ \n]$/.test(prefix) ? prefix.slice(0, -1) : prefix;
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
  var start = -1;
  var valueInsideQuotes = false;
  for (var i = 0; i < str.length; i++) {
    if (isUnescapedDoubleQuote(str, i)) {
      valueInsideQuotes = !valueInsideQuotes;
      continue;
    }
    if (!valueInsideQuotes && str.slice(i, i + options.leftDelimiter.length) === options.leftDelimiter) {
      start = i;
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
