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
exports.lastChildIndex = function (children, end = children.length) {
  let j = end - 1;
  while (j >= 0 && children[j].type === 'text' && children[j].content === '') { j--; }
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
  const allowedKeyChars = /[^\t\n\f />"'=]/;
  const pairSeparator = ' ';
  const keySeparator = '=';
  const classChar = '.';
  const idChar = '#';

  let key = '';
  let value = '';
  let parsingKey = true;
  let valueInsideQuotes = false;

  for (let i = start; i < str.length; i++) {
    if (!valueInsideQuotes && str.startsWith(options.rightDelimiter, i)) {
      if (attrs && key !== '') { attrs.push([key, value]); }
      return i;
    }
    const char_ = str.charAt(i);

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
    if ((char_ === pairSeparator && !valueInsideQuotes)) {
      if (key === '') {
        // beginning or ending space: { .red } vs {.red}
        continue;
      }
      if (attrs) { attrs.push([key, value]); }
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
  const attrs = [];
  readAttrs(str, start + options.leftDelimiter.length, options, attrs);
  return filterAttrs(attrs, options);
};

/**
 * @param {Token} token
 * @param {Token} target
 * @param {Options} options
 */
exports.applyInlineAttrs = function (token, target, options) {
  const attrs = [];
  const end = readAttrs(token.content, options.leftDelimiter.length, options, attrs);
  exports.addAttrs(filterAttrs(attrs, options), target);
  token.content = token.content.slice(end + options.rightDelimiter.length);
};

/**
 * @param {AttributePair[]} attrs
 * @param {Options} options
 */
function filterAttrs(attrs, options) {
  const names = options.allowedAttributes;
  const values = options.allowedAttributeValues;
  if ((!names || !names.length) && (!values || !values.length)) { return attrs; }
  return attrs.filter(pair => allowed(pair[0], names) && allowed(pair[1], values));
}

/**
 * @param {string} value
 * @param {AllowedAttribute[]} rules
 */
function allowed(value, rules) {
  if (!rules || !rules.length) { return true; }
  return rules.some(rule => {
    if (!(rule instanceof RegExp)) { return rule === value; }
    if (!rule.global && !rule.sticky) { return rule.test(value); }
    // Each name or value is a separate input. Leave caller-owned state alone.
    const index = rule.lastIndex;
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
  return /[\u0080-\uffff]/.test(key) ? key.replace(/[A-Z]/g, c => c.toLowerCase()) : key.toLowerCase();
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
  if (raw.length !== name.length) { return false; }
  for (let i = raw.length - 1; i >= 0; i--) {
    const code = raw.charCodeAt(i);
    const folded = code >= 65 && code <= 90 ? code + 32 : code; // A-Z
    if (folded !== name.charCodeAt(i)) { return false; }
  }
  return true;
}

// Only mixed-case input needs an index. Keep the spelling of custom names
// unless two spellings collide. The renderer and table layout use exact keys.
function resolveNames(attrs, token) {
  const fields = attrs.length > 1 ? new Map() : null;
  const names = attrs.map(pair => {
    const raw = pair[0];
    const name = htmlName(raw);
    let field = fields && fields.get(name);
    if (!field) {
      const key = joinsValues(name) || name === 'id' || isCellSpan(token, name) ? name : raw;
      field = { key, name, index: -1 };
      if (fields) { fields.set(name, field); }
    } else if (field.key !== raw) {
      field.key = name;
    }
    return field;
  });

  // Earlier plugins can supply their own spellings. Coalesce only the
  // attributes we are about to write, keeping their original positions.
  const prior = token.attrs;
  if (!prior) { return names; }
  const single = names[0];
  let write = 0;
  for (let i = 0; i < prior.length; i++) {
    const pair = prior[i];
    const field = fields
      ? fields.get(htmlName(pair[0]))
      : matchesName(pair[0], single.name) && single;
    if (field) {
      if (field.key !== pair[0]) { field.key = field.name; }
      if (field.index !== -1) {
        const first = prior[field.index][1];
        prior[field.index] = [field.key, joinsValues(field.name) ? first + ' ' + pair[1] : first];
        continue;
      }
      field.index = write;
    }
    if (field && field.key !== pair[0]) { prior[write] = [field.key, pair[1]]; }
    else if (write !== i) { prior[write] = pair; }
    write++;
  }
  if (write !== prior.length) { prior.length = write; }
  return names;
}

/**
 * add attributes from [['key', 'val']] list
 * @param {AttributePair[]} attrs: [['key', 'val']]
 * @param {Token} token: which token to add attributes
 * @returns token
 */
exports.addAttrs = function (attrs, token) {
  if (!attrs.length) { return token; }
  // Filters have seen the original spelling. Resolve names before attrSet
  // can lose the write order of a sequence like #a ID=b #c.
  const mixed = attrs.some(hasUpperName) || (token.attrs && token.attrs.some(hasUpperName));
  const names = mixed ? resolveNames(attrs, token) : null;
  for (let j = 0; j < attrs.length; j++) {
    const key = names ? names[j].key : attrs[j][0];
    if (joinsValues(key)) { token.attrJoin(key, attrs[j][1]); }
    else { token.attrSet(key, attrs[j][1]); }
    // Other plugins may already have laid out their own table spans.
    if (isCellSpan(token, key)) {
      token.meta = Object.assign({}, token.meta);
      token.meta.attrsSpans = Object.assign({}, token.meta.attrsSpans, { [key]: true });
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
    const minCurlyLength = options.leftDelimiter.length + 1 + options.rightDelimiter.length;
    if (!str || typeof str !== 'string' || str.length < minCurlyLength) {
      return false;
    }

    let start = 0;
    switch (where) {
    case 'start':
      if (!str.startsWith(options.leftDelimiter)) { return false; }
      break;
    case 'only':
      if (!str.startsWith(options.leftDelimiter) || !str.endsWith(options.rightDelimiter)) { return false; }
      break;
    case 'end':
      if (!str.endsWith(options.rightDelimiter)) { return false; }
      start = findLeftDelimiter(str, options);
      if (start === -1) { return false; }
      break;
    default:
      throw new Error(`Unexpected case ${where}, expected 'start', 'end' or 'only'`);
    }

    // A whole attribute line must end at the first unquoted closing delimiter.
    const first = start + options.leftDelimiter.length;
    const end = findRightDelimiter(str, first, options);
    if (!validGroup(str, first, end)) { return false; }

    const after = end + options.rightDelimiter.length;
    if (where !== 'start') { return after === str.length; }
    const nextChar = str.charAt(after);
    return !nextChar || options.rightDelimiter.indexOf(nextChar) === -1;
  };
};

function validGroup(str, first, end) {
  return end > first && (end > first + 1 || (str[first] !== '.' && str[first] !== '#'));
}

/**
 * @param {Token} token
 * @param {Options} options
 */
exports.applyInfoAttrs = function (token, options) {
  let info = token.info;
  const right = options.rightDelimiter;
  if (!info.endsWith(right)) {
    // Only a fence may have padding after the delimiter. Other plugins
    // (e.g. markdown-it-container) also store block parameters in info.
    if (token.type !== 'fence' || !/[ \t]$/.test(info)) { return; }
    const last = info.lastIndexOf(right);
    if (last === -1) { return; }
    const after = last + right.length;
    if (/[^ \t]/.test(info.slice(after))) { return; }
    info = info.slice(0, after);
  }

  const start = findLeftDelimiter(info, options);
  if (start === -1) { return; }
  const first = start + options.leftDelimiter.length;
  const end = info.length - right.length;
  if (!validGroup(info, first, end)) { return; }
  const attrs = [];
  if (readAttrs(info, first, options, attrs) !== end) { return; }

  // Consume exactly one group, even when the filters reject all its attributes.
  exports.addAttrs(filterAttrs(attrs, options), token);
  const before = info[start - 1];
  token.info = info.slice(0, before === ' ' || before === '\n' ? start - 1 : start);
};

/**
 * Escapes special characters in string s such that the string
 * can be used in `new RegExp`. For example "[" becomes "\\[".
 *
 * @param {string} s Regex string.
 * @return {string} Escaped string.
 */
function escapeRegExp (s) {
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

  const level = tokens[i].level;
  const type = tokens[i].type.replace('_close', '_open');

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
const HTML_ESCAPE_TEST_RE = /[&<>"]/;
const HTML_ESCAPE_REPLACE_RE = /[&<>"]/g;
const HTML_REPLACEMENTS = {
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
function findRightDelimiter (str, start, options) {
  const end = str.indexOf(options.rightDelimiter, start);
  if (end === -1 || !str.slice(start, end).includes('"')) { return end; }
  return readAttrs(str, start, options);
}

/**
 * Find last left delimiter index outside quoted values.
 * @param {string} str
 * @param {Options} options
 * @returns {number}
 */
function findLeftDelimiter (str, options) {
  const left = options.leftDelimiter;
  const right = options.rightDelimiter;
  let start = -1;
  let quoted = false;

  for (let i = 0; i < str.length; i++) {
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
function isUnescapedDoubleQuote (str, i) {
  if (str.charAt(i) !== '"') {
    return false;
  }
  let slashCount = 0;
  for (let n = i - 1; n >= 0 && str.charAt(n) === '\\'; n--) {
    slashCount++;
  }
  return slashCount % 2 === 0;
}
