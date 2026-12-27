/* eslint-env mocha, es6 */
'use strict';
const assert = require('assert');
const Md = require('markdown-it');
const container = require('markdown-it-container');
const implicitFigures = require('markdown-it-implicit-figures');
const katex = require('markdown-it-katex');
const multimdTable = require('@peaceroad/markdown-it-multimd-table');
const attrs = require('./');
const utils = require('./utils.js');


describeTestsWithOptions({
  leftDelimiter: '{',
  rightDelimiter: '}'
}, '');

describeTestsWithOptions({
  leftDelimiter: '[',
  rightDelimiter: ']'
}, ' with [ ] delimiters');

describeTestsWithOptions({
  leftDelimiter: '[[',
  rightDelimiter: ']]'
}, ' with [[ ]] delimiters');

describe('markdown-it-attrs', () => {
  let md, src, expected;

  it('should not throw when getting only allowedAttributes option', () => {
    md = Md().use(attrs, { allowedAttributes: [/^(class|attr)$/] });
    src = 'text {.someclass #someid attr=allowed}';
    expected = '<p class="someclass" attr="allowed">text</p>\n';
    assert.equal(md.render(src), expected);
  });

  it('should not throw on tables without thead (headerless tables)', () => {
    md = Md().use(multimdTable, { headerless: true }).use(attrs);
    src = '| - | - |\n| a | b |\n| c | d |\n';
    let result;
    assert.doesNotThrow(() => { result = md.render(src); });
    expected = '<table>\n<tbody>\n<tr>\n<td>a</td>\n<td>b</td>\n</tr>\n<tr>\n<td>c</td>\n<td>d</td>\n</tr>\n</tbody>\n</table>\n';
    assert.equal(result, expected);
  });

  it('should apply attributes on headerless tables', () => {
    md = Md().use(multimdTable, { headerless: true }).use(attrs);
    src = '| - | - |\n| a | b |\n| c | d |\n{a=b}\n';
    expected = '<table a="b">\n<tbody>\n<tr>\n<td>a</td>\n<td>b</td>\n</tr>\n<tr>\n<td>c</td>\n<td>d</td>\n</tr>\n</tbody>\n</table>\n';
    assert.equal(md.render(src), expected);
  });

  it('should preserve spans already laid out by another table plugin', () => {
    const sources = [
      '| A | B | C |\n| -- | -- | -- |\n'
        + '| Row 1 | Shared B | Shared C |\n'
        + '| Row 2 | ^^ | ^^ |\n| Row 3 | ^^ | ^^ |\n'
        + '| Row 4 | ^^ | ^^ |\n| Row 5 | ^^ | ^^ |\n',
      '| A | B | C |\n| -- | -- | -- |\n| Merged || Tail |\n'
    ];
    const attrsBeforeTable = Md().use(attrs).use(multimdTable, { rowspan: true });
    const attrsAfterTable = Md().use(multimdTable, { rowspan: true }).use(attrs);
    const withoutAttrs = Md().use(multimdTable, { rowspan: true });
    for (const source of sources) {
      const expectedTable = withoutAttrs.render(source);
      assert.equal(attrsBeforeTable.render(source), expectedTable);
      assert.equal(attrsAfterTable.render(source), expectedTable);
    }
  });

  it('should parse attribute values containing closing curly braces in quotes', () => {
    md = Md().use(attrs);
    src = 'this is the markdown I\'m trying to parse {.replace-me data-tex="e^{i}=-1"}';
    expected = '<p class="replace-me" data-tex="e^{i}=-1">this is the markdown I\'m trying to parse</p>\n';
    assert.equal(md.render(src), expected);
  });
});

describe('attribute name collisions', () => {
  it('applies case variants in source order', () => {
    const md = Md().use(attrs);
    assert.equal(md.render('text {#a ID=b #c .One CLASS=Two .one}'),
      '<p id="c" class="One Two one">text</p>\n');
    assert.equal(md.render('text {ID=a id=b DATA-X=old Data-x=New style="a:b" STYLE="c:d"}'),
      '<p id="b" data-x="New" style="c:d">text</p>\n');
    assert.equal(md.render('*text*{..a CSS-MODULE=b}{..c}'),
      '<p><em css-module="a b c">text</em></p>\n');
  });

  it('matches only ASCII case and preserves unrelated names and values', () => {
    const md = Md().use(attrs);
    assert.equal(md.render('text {viewBox=old viewBox=AbC Ä=x ä=y #a Id=B}'),
      '<p viewBox="AbC" Ä="x" ä="y" id="B">text</p>\n');
  });

  it('filters each original name and value before resolving collisions', () => {
    const byName = Md().use(attrs, { allowedAttributes: ['id', 'class'] });
    assert.equal(byName.render('text {#first ID=last .keep CLASS=drop}'),
      '<p id="first" class="keep">text</p>\n');
    const byValue = Md().use(attrs, { allowedAttributeValues: ['first', 'second'] });
    assert.equal(byValue.render('text {#first ID=second #last}'), '<p id="second">text</p>\n');
  });

  it('updates native and earlier plugin attributes on the same token', () => {
    const md = Md().use(attrs);
    assert.equal(md.render('3. item\n\n{START=8}'), '<ol start="8">\n<li>item</li>\n</ol>\n');
    md.core.ruler.before('curly_attributes', 'prior', state => {
      state.tokens[0].attrs = [['ID', 'old'], ['CLASS', 'one'], ['id', 'prior'], ['Class', 'two'], ['data-Source', 'keep']];
    });
    assert.equal(md.render('text {.next #new}'), '<p id="new" class="one two next" data-Source="keep">text</p>\n');
  });

  it('matches a single list attribute against earlier names using ASCII case only', () => {
    const md = Md().use(attrs);
    const src = '- a\n{data-Äx=old}\n- b\n{data-äX=other}\n- c\n{data-ÄX=New}';
    assert.deepEqual(md.parse(src, {})[0].attrs, [['data-Äx', 'New'], ['data-äX', 'other']]);
  });

  it('uses the final accepted span in table layout', () => {
    const md = Md().use(attrs);
    const src = '| A | B |\n| - | - |\n| x {colspan=1 COLSPAN=2} | hidden |';
    const html = md.render(src);
    assert.equal(html, md.render(src.replace('colspan=1 COLSPAN=2', 'colspan=2')));
    assert.ok(!html.includes('hidden'));
    const rows = '| A | B |\n| - | - |\n| x {ROWSPAN=2} | y |\n| z | last |';
    assert.equal(md.render(rows), md.render(rows.replace('ROWSPAN', 'rowspan')));
    const filtered = Md().use(attrs, { allowedAttributes: ['rowspan'] });
    assert.ok(filtered.render(rows).includes('<td>last</td>'));
  });
});

describe('markdown-it-attrs fence renderer', () => {
  it('should add attributes to <pre> on fenced code blocks', () => {
    const md = Md().use(attrs);
    const src = '```js {data-file="index.js"}\nfoo();\n```';
    const res = md.render(src);
    assert.equal(res, '<pre data-file="index.js"><code class="language-js">foo();\n</code></pre>\n');
  });

  it('should recognize the built-in fence from another markdown-it build', () => {
    const BrowserMarkdownIt = require('markdown-it/browser');
    const md = new BrowserMarkdownIt().use(attrs);
    const src = '~~~js {.demo}\nx\n~~~';
    assert.equal(md.render(src), '<pre class="demo"><code class="language-js">x\n</code></pre>\n');
  });

  it('joins mixed-case classes before the renderer adds the language or wrapper', () => {
    const src = '~~~js {#a ID=b #c .x CLASS=y .z}  \nx\n~~~';
    const onCode = Md().use(attrs, { fenceAttrsOnPre: false });
    assert.equal(onCode.render(src), '<pre><code id="c" class="x y z language-js">x\n</code></pre>\n');
    const highlight = () => '<pre CLASS="theme" id="old"><code>x</code></pre>';
    const onPre = Md({ highlight }).use(attrs);
    assert.equal(onPre.render(src), '<pre class="theme x y z" id="c"><code>x</code></pre>\n');
  });

  it('matches ASCII letters only when merging a highlighter wrapper', () => {
    const highlight = () => '<pre Ä="upper" DATA-X="old"><code>x</code></pre>';
    const md = Md({ highlight }).use(attrs);
    assert.equal(md.render('~~~js {ä=lower data-x=New}\nx\n~~~'),
      '<pre Ä="upper" ä="lower" data-x="New"><code>x</code></pre>\n');
  });

  it('preserves the raw info when there is no final group or filtering throws', () => {
    const md = Md().use(attrs);
    for (const info of ['js  ', 'js {.bad  ', 'js {title="x}  ', 'js {.x} other\t', 'js {.x}\u3000', 'js {#}  ']) {
      const token = md.parse('~~~' + info + '\nx\n~~~', {})[0];
      assert.equal(token.info, info);
      assert.equal(token.attrs, null);
    }
    const errors = [];
    class ThrowingFilter extends RegExp {
      test() { throw new Error('filter'); }
    }
    const failing = Md().use(attrs, {
      allowedAttributes: [new ThrowingFilter('.')],
      errorHandler: e => errors.push(e.message)
    });
    assert.equal(failing.parse('~~~js {.x}  \nx\n~~~', {})[0].info, 'js {.x}  ');
    assert.deepEqual(errors, ['filter']);
  });

  it('consumes only the last group even when every attribute is filtered out', () => {
    const md = Md().use(attrs, { allowedAttributes: ['start'] });
    const token = md.parse('~~~js {start=7} {#drop} \t\nx\n~~~', {})[0];
    assert.equal(token.info, 'js {start=7}');
    assert.equal(token.attrs, null);
  });

  it('keeps the original suffix rule for other block info strings', () => {
    const md = Md().use(container, 'column').use(attrs);
    const token = md.parse(':::column {.box}  \nbody\n:::', {})[0];
    assert.equal(token.info, 'column {.box}  ');
    assert.equal(token.attrs, null);
  });

  it('should keep language class on <code> with no attrs', () => {
    const md = Md().use(attrs);
    const src = '```js\nfoo();\n```';
    const res = md.render(src);
    assert.equal(res, '<pre><code class="language-js">foo();\n</code></pre>\n');
  });

  it('should not override an existing custom fence renderer', () => {
    const md = Md();
    const customFence = (tokens, idx) => {
      const token = tokens[idx];
      return '<pre class="custom"><code>' + md.utils.escapeHtml(token.content) + '</code></pre>\n';
    };
    md.renderer.rules.fence = customFence;
    md.use(attrs);

    const src = '```js {data-file="index.js"}\nfoo();\n```';
    const res = md.render(src);
    assert.equal(md.renderer.rules.fence, customFence);
    assert.equal(res, '<pre class="custom"><code>foo();\n</code></pre>\n');
  });

  it('combines pre attributes without changing the highlighted code', () => {
    const highlight = () => '<pre data-note="a > b" CLASS=\'theme\' id=old style="color:red">' +
      '<code class="inner">x</code></pre>';
    const md = Md({ highlight }).use(attrs);
    const src = '~~~js {.demo #source style="padding:1em" title="a & b"}\nx\n~~~';
    const tokens = md.parse(src, {});
    const saved = tokens[0].attrs;
    const snapshot = JSON.stringify(saved);
    for (let pass = 0; pass < 2; pass++) {
      const html = md.renderer.render(tokens, md.options, {});
      assert.equal(html, '<pre data-note="a > b" class="theme demo" style="color:red; padding:1em"' +
        ' id="source" title="a &amp; b"><code class="inner">x</code></pre>\n');
      assert.strictEqual(tokens[0].attrs, saved);
      assert.equal(JSON.stringify(saved), snapshot);
    }
  });

  it('preserves quoted values and blank attributes in a custom pre tag', () => {
    const highlight = () => '<pre\nclass=theme data-x=\'id="unused"\' hidden><code>ok</code></pre>';
    const md = Md({ highlight }).use(attrs);
    assert.equal(md.render('~~~js {.theme .extra #x}\nx\n~~~'),
      '<pre class="theme extra" data-x=\'id="unused"\' hidden id="x"><code>ok</code></pre>\n');
    const filtered = Md({ highlight }).use(attrs, { allowedAttributes: ['id'] });
    assert.equal(filtered.render('~~~js {.demo #x}\nx\n~~~'),
      '<pre\nclass=theme data-x=\'id="unused"\' hidden id="x"><code>ok</code></pre>\n');
  });

  it('leaves unrelated or incomplete wrapper tags alone', () => {
    for (const html of ['<pre-view>test</pre-view>', '<pre class="broken>']) {
      const md = Md({ highlight: () => html }).use(attrs);
      assert.equal(md.render('~~~js {.demo}\nx\n~~~'), html + '\n');
    }
  });

  it('restores the same attributes if the highlighter throws', () => {
    const error = new Error('highlight failed');
    const md = Md({ highlight: () => { throw error; } }).use(attrs);
    const tokens = md.parse('~~~js {.demo #src}\nx\n~~~', {});
    const saved = tokens[0].attrs;
    assert.throws(() => md.renderer.render(tokens, md.options, {}), e => e === error);
    assert.strictEqual(tokens[0].attrs, saved);
    assert.equal(md.renderer.render(tokens, Object.assign({}, md.options, { highlight: null }), {}),
      '<pre class="demo" id="src"><code class="language-js">x\n</code></pre>\n');
  });

  it('should allow opting out of pre attrs renderer', () => {
    const md = Md().use(attrs, { fenceAttrsOnPre: false });
    const src = '```js {data-file="index.js"}\nfoo();\n```';
    const res = md.render(src);
    assert.equal(res, '<pre><code data-file="index.js" class="language-js">foo();\n</code></pre>\n');
  });
});

describe('markdown-it-attrs errorHandler', () => {
  // an allowedAttributes RegExp that throws an error on test/render
  class ThrowingRegExp extends RegExp {
    test () { throw new Error('transform failed'); }
  }
  const failingOptions = () => ({ allowedAttributes: [new ThrowingRegExp('.')] });
  const src = 'text{.red}';

  it('should call errorHandler instead of logging when a transform throws', () => {
    let called = null;
    const md = Md().use(attrs, Object.assign(failingOptions(), {
      errorHandler: (error, patternName) => { called = { error, patternName }; }
    }));
    md.render(src);
    assert.ok(called, 'errorHandler should have been called');
    assert.ok(called.error instanceof Error);
    assert.equal(typeof called.patternName, 'string');
  });

  it('should propagate the error when errorHandler throws', () => {
    const md = Md().use(attrs, Object.assign(failingOptions(), {
      errorHandler: (error) => { throw error; }
    }));
    assert.throws(() => md.render(src), Error);
  });

  it('should not throw and fall back to console.error without errorHandler', () => {
    const md = Md().use(attrs, failingOptions());
    const original = console.error;
    const logged = [];
    console.error = (...args) => { logged.push(args.join(' ')); };
    try {
      assert.doesNotThrow(() => md.render(src));
    } finally {
      console.error = original;
    }
    assert.ok(logged.length > 0, 'should log to console.error');
    assert.ok(logged.some(msg => msg.includes('markdown-it-attrs')), 'should mention markdown-it-attrs');
  });
});

function describeTestsWithOptions(options, postText) {
  describe('markdown-it-attrs.utils' + postText, () => {
    it(replaceDelimiters('should parse {.class ..css-module #id key=val .class.with.dot}', options), () => {
      const src = '{.red ..mod #head key=val .class.with.dot}';
      const expected = [['class', 'red'], ['css-module', 'mod'], ['id', 'head'], ['key', 'val'], ['class', 'class.with.dot']];
      const res = utils.getAttrs(replaceDelimiters(src, options), 0, options);
      assert.deepEqual(res, expected);
    });

    it(replaceDelimiters('should omit values {.class ..css-module #id key=val .class.with.dot}', options), () => {
      const src = '{.good-class .keep-me .ignore-class .good.class.with.dot .ignore.class.with.dot ..good ..ignore #good #ignore-id key=key-to-ignore key=good-key}';
      const expected = [['class', 'good-class'], ['class', 'keep-me'], ['class', 'good.class.with.dot'], ['css-module', 'good'], ['id', 'good'], ['key', 'good-key']];
      const newOptions = Object.assign({}, options, { allowedAttributeValues: [/^good/, 'keep-me'] });
      const res = utils.getAttrs(replaceDelimiters(src, options), 0, newOptions);
      assert.deepEqual(res, expected);
    });

    it(replaceDelimiters('should parse attributes with = {attr=/id=1}', options), () => {
      const src = '{link=/some/page/in/app/id=1}';
      const expected = [['link', '/some/page/in/app/id=1']];
      const res = utils.getAttrs(replaceDelimiters(src, options), 0, options);
      assert.deepEqual(res, expected);
    });

    it(replaceDelimiters('should parse attributes whose are ignored the key chars(\\t,\\n,\\f,\\s,/,>,",\',=) eg: {gt>=true slash/=trace i\\td "q\\fnu e\'r\\ny"=}', options), () => {
      const src = '{gt>=true slash/=trace i\td "q\fu\ne\'r\ny"=}';
      const expected = [['gt', 'true'], ['slash', 'trace'], ['id', ''], ['query', '']];
      const res = utils.getAttrs(replaceDelimiters(src, options), 0, options);
      assert.deepEqual(res, expected);
    });

    it(replaceDelimiters('should throw an error while calling `hasDelimiters` with an invalid `where` param', options), () => {
      assert.throws(() => utils.hasDelimiters(0, options), { name: 'Error', message: /Should be "start", "end" or "only"/ });
      assert.throws(() => utils.hasDelimiters('', options), { name: 'Error', message: /Should be "start", "end" or "only"/ });
      assert.throws(() => utils.hasDelimiters(null, options), { name: 'Error', message: /Should be "start", "end" or "only"/ });
      assert.throws(() => utils.hasDelimiters(undefined, options), { name: 'Error', message: /Should be "start", "end" or "only"/ });
      assert.throws(() => utils.hasDelimiters('center', options)('has {#test} delimiters'), { name: 'Error', message: /expected 'start', 'end' or 'only'/ });
    });

    it('should escape html entities(&,<,>,") eg: <a href="?a&b">TOC</a>', () => {
      const src = '<a href="a&b">TOC</a>';
      const expected = '&lt;a href=&quot;a&amp;b&quot;&gt;TOC&lt;/a&gt;';
      const res = utils.escapeHtml(src);
      assert.deepEqual(res, expected);
    });

    it('should keep the origional input which is not contains(&,<,>,") char(s) eg: |a|b|', () => {
      const src = '|a|b|';
      const expected = '|a|b|';
      const res = utils.escapeHtml(src);
      assert.deepEqual(res, expected);
    });
  });

  describe('markdown-it-attrs' + postText, () => {
    let md, src, expected;
    beforeEach(() => {
      md = Md().use(attrs, options);
    });

    it(replaceDelimiters('should add attributes when {} in end of last inline', options), () => {
      src = 'some text {with=attrs}';
      expected = '<p with="attrs">some text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should not add attributes when it has too many delimiters {{}}', options), () => {
      src = 'some text {{with=attrs}}';
      expected = '<p>some text {{with=attrs}}</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it(replaceDelimiters('should add attributes when {} in last line', options), () => {
      src = 'some text\n{with=attrs}';
      expected = '<p with="attrs">some text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('should preserve text between a leading group and a block suffix', () => {
      src = 'body\n{term} in a sentence {.note}';
      expected = '<p class="note">body\n{term} in a sentence</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should not open quotes in the middle of an unquoted value', () => {
      src = replaceDelimiters('body\n{title=a"} text "}', options);
      assert.equal(md.render(src), Md().render(src));
    });

    it('should preserve extra delimiters after a softbreak', () => {
      for (const line of ['{{variable}}', '{} text }', '{.red} text }']) {
        src = replaceDelimiters('> body\n> ' + line, options);
        assert.equal(md.render(src), Md().render(src));
      }
    });

    it('should keep an attribute-like continuation in its list item', () => {
      src = replaceDelimiters('- *item* {.item}\n{.list} more }', options);
      assert.equal(md.render(src), Md().render(src));
    });

    it('should keep a paragraph with text after a list or table', () => {
      for (const block of ['- item', '1. item', '| h |\n|---|\n| c |']) {
        src = replaceDelimiters(block + '\n\n{.a} more }', options);
        assert.equal(md.render(src), Md().render(src));
      }
    });

    it('should ignore closing delimiters inside quoted values on an attribute line', () => {
      src = '- item\n{title="a}b" .list}';
      expected = '<ul title="a}b" class="list">\n<li>item</li>\n</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should only consume the last standalone attribute line', () => {
      for (const prefix of ['', 'body\n', 'body\n{.earlier}\n']) {
        src = prefix + '{.x #first}\n{.y #last}';
        expected = '<p class="y" id="last">' + prefix + '{.x #first}</p>\n';
        assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
      }
    });

    it('should only consume the final group targeting the same paragraph', () => {
      for (const separator of [' ', '\n']) {
        src = 'body {.x #first}' + separator + '{.y #last}';
        expected = '<p class="y" id="last">body {.x #first}</p>\n';
        assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
      }
    });

    it('should not fall back to earlier groups when filtering the final group', () => {
      md = Md().use(attrs, Object.assign({}, options, {
        allowedAttributeValues: ['x', 'y', 'first']
      }));
      src = '**body**{.x} {.x #first}\n{.y #last}';
      expected = '<p class="y"><strong class="x">body</strong> {.x #first}</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
      for (const body of ['body {.x #first}', 'body\n{.x}']) {
        src = body + '\n{.ignored}';
        expected = '<p>' + body + '</p>\n';
        assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
      }
    });

    it('should preserve the earlier standalone line in a list item', () => {
      src = '- a\n- b\n{.x}\n{.y}';
      expected = '<ul class="y">\n<li>a</li>\n<li>b\n{.x}</li>\n</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should keep the item suffix when a list attribute line follows', () => {
      for (const [text, body] of [
        ['Text', 'Text'], ['Text ', 'Text'], ['Text&#32;', 'Text '],
        ['Text&#x20;', 'Text '], ['Text&amp;', 'Text&amp;'], ['Text\\*', 'Text*']
      ]) {
        src = '- ' + text + '{.item}';
        const item = '<li class="item">' + body + '</li>\n';
        assert.equal(md.render(replaceDelimiters(src, options)), '<ul>\n' + item + '</ul>\n', src);
        src += '\n{.list}';
        assert.equal(md.render(replaceDelimiters(src, options)), '<ul class="list">\n' + item + '</ul>\n', src);
      }
    });

    it('should respect an escaped opening delimiter and an inline target before a list attribute', () => {
      for (const [body, html] of [
        ['Text&amp;\\{.item}', 'Text&amp;{.item}'],
        ['Text\\*\\{.item}', 'Text*{.item}'],
        ['**Text**{.item}', '<strong class="item">Text</strong>']
      ]) {
        src = '- ' + body + '\n{.list}';
        expected = '<ul class="list">\n<li>' + html + '</li>\n</ul>\n';
        assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options), src);
      }
    });

    it('should distinguish a split paragraph suffix from a standalone group in a quote', () => {
      src = '> Text&amp;{.p}\n> {.q}';
      expected = '<blockquote class="q">\n<p class="p">Text&amp;</p>\n</blockquote>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
      src = 'Text&amp;{.p}\n{.last}';
      expected = '<p class="last">Text&amp;{.p}</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should ignore empty text around a suffix without crossing line breaks', () => {
      md.core.ruler.before('curly_attributes', 'pad_group', state => {
        const children = state.tokens.find(t => t.type === 'inline').children;
        const group = children.length - 3;
        children.splice(group + 1, 0, new state.Token('text', '', 0));
        children.splice(group, 0, new state.Token('text', '', 0));
      });
      for (const [input, item] of [
        ['Text&#32;{.i}', '<li class="i">Text </li>'],
        ['{.i}', '<li>{.i}</li>'],
        ['Text\n{.i}', '<li>Text\n{.i}</li>'],
        ['Text  \n{.i}', '<li>Text<br>\n{.i}</li>']
      ]) {
        src = '- ' + input + '\n{.list}';
        expected = '<ul class="list">\n' + item + '\n</ul>\n';
        assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options), src);
      }
    });

    it('should not parse a second item suffix on a hidden paragraph', () => {
      src = '1. item {.x} {.y}';
      expected = '<ol>\n<li class="y">item {.x}</li>\n</ol>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should keep a quote and its paragraph as separate targets', () => {
      src = '> body {.x #first}\n> {.y #last}';
      expected = '<blockquote class="y" id="last">\n<p class="x" id="first">body</p>\n</blockquote>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
      src = '> body\n> {.x}\n> {.y}';
      expected = '<blockquote class="y">\n<p>body\n{.x}</p>\n</blockquote>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should keep attribute-like text before a continuation on the next line', () => {
      const plain = Md({ breaks: true });
      md = Md({ breaks: true }).use(attrs, options);
      for (const prefix of ['body', '- item', '> quote']) {
        for (const ending of ['*more*', '**more**', '[link](url)', '![image](url)', '`code`']) {
          for (const separator of ['\n', '  \n']) {
            src = replaceDelimiters(prefix + '\n{.keep}' + separator + ending, options);
            assert.equal(md.render(src), plain.render(src), src);
          }
        }
      }
    });

    it('should keep attribute-like text before inline content in the source', () => {
      for (const prefix of ['body', '- item', '## heading']) {
        for (const ending of ['*more*', '[link](url)', '![image](url)']) {
          src = replaceDelimiters(prefix + ' {.keep}' + ending, options);
          assert.equal(md.render(src), Md().render(src), src);
        }
      }
      src = 'body {.keep}**more**{.inline}';
      expected = '<p>body {.keep}<strong class="inline">more</strong></p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should distinguish identical groups in heading text and on an inline element', () => {
      for (const prefix of ['## heading ', '## ']) {
        for (const ending of ['*more*', '[more](url)', '![more](url)']) {
          const tail = replaceDelimiters(ending + '{.x}', options);
          src = prefix + replaceDelimiters('{.x}', options) + tail;
          expected = md.render(prefix + 'PLACEHOLDER' + tail).replace('PLACEHOLDER', replaceDelimiters('{.x}', options));
          assert.equal(md.render(src), expected, src);
        }
      }
    });

    it('should ignore trailing empty text tokens when choosing the target block', () => {
      const padded = Md();
      padded.core.ruler.before('linkify', 'append_empty_text', state => {
        for (const token of state.tokens) {
          if (token.type === 'inline') { token.children.push(new state.Token('text', '', 0)); }
        }
      });
      padded.use(attrs, options);
      for (const input of ['- item {#item}', '- item {#item}\n{#list}', '3. item\n\n{#list start=8}', '--- {#rule}', 'body\n{#body}']) {
        src = replaceDelimiters(input, options);
        assert.equal(padded.render(src), md.render(src));
      }
    });

    it(replaceDelimiters('should add classes with {.class} dot notation', options), () => {
      src = 'some text {.green}';
      expected = '<p class="green">some text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should add css-modules with {..css-module} double dot notation', options), () => {
      src = 'some text {..green}';
      expected = '<p css-module="green">some text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should add identifiers with {#id} hashtag notation', options), () => {
      src = 'some text {#section2}';
      expected = '<p id="section2">some text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should support classes, css-modules, identifiers and attributes in same {}', options), () => {
      src = 'some text {attr=lorem .class ..css-module #id}';
      expected = '<p attr="lorem" class="class" css-module="css-module" id="id">some text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should support attributes inside " {attr="lorem ipsum"}', options), () => {
      src = 'some text {attr="lorem ipsum"}';
      expected = '<p attr="lorem ipsum">some text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should add classes in same class attribute {.c1 .c2} -> class="c1 c2"', options), () => {
      src = 'some text {.c1 .c2}';
      expected = '<p class="c1 c2">some text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should add css-modules in same css-modules attribute {..c1 ..c2} -> css-module="c1 c2"', options), () => {
      src = 'some text {..c1 ..c2}';
      expected = '<p css-module="c1 c2">some text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should add nested css-modules {..c1.c2} -> css-module="c1.c2"', options), () => {
      src = 'some text {..c1.c2}';
      expected = '<p css-module="c1.c2">some text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should support empty inline tokens', options), () => {
      src = ' 1 | 2 \n --|-- \n a | ';
      md.render(replaceDelimiters(src, options));  // should not crash / throw error
    });

    it(replaceDelimiters('should add classes to inline elements', options), () => {
      src = 'paragraph **bold**{.red} asdf';
      expected = '<p>paragraph <strong class="red">bold</strong> asdf</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should not add classes to inline elements with too many {{}}', options), () => {
      src = 'paragraph **bold**{{.red}} asdf';
      expected = '<p>paragraph <strong>bold</strong>{{.red}} asdf</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it(replaceDelimiters('should only remove last {}', options), () => {
      src = '{{.red}';
      expected = replaceDelimiters('<p class="red">{</p>\n', options);
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should add classes for list items', options), () => {
      src = '- item 1{.red}\n- item 2';
      expected = '<ul>\n';
      expected += '<li class="red">item 1</li>\n';
      expected += '<li>item 2</li>\n';
      expected += '</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should add classes in nested lists', options), () => {
      src =  '- item 1{.a}\n';
      src += '  - nested item {.b}\n';
      src += '  {.c}\n';
      src += '    1. nested nested item {.d}\n';
      src += '    {.e}\n';
      // Adding class to top ul not supported
      //    src += '{.f}';
      //    expected = '<ul class="f">\n';
      expected = '<ul>\n';
      expected += '<li class="a">item 1\n';
      expected += '<ul class="c">\n';
      expected += '<li class="b">nested item\n';
      expected += '<ol class="e">\n';
      expected += '<li class="d">nested nested item</li>\n';
      expected += '</ol>\n';
      expected += '</li>\n';
      expected += '</ul>\n';
      expected += '</li>\n';
      expected += '</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('should attach a list attribute to the list containing the current item', () => {
      src = '- first\n  - child\n  {.inner}\n- last {.item}\n{.outer}';
      expected = '<ul class="outer">\n<li>first\n<ul class="inner">\n<li>child</li>\n</ul>\n' +
        '</li>\n<li class="item">last</li>\n</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('should keep repeated list attributes on the active parent across child lists', () => {
      src = '1. first\n{#a .one}\n   - child\n   {.inner}\n2. second\n{#b .two}\n   - child\n3. last\n{#c .three}';
      expected = '<ol id="c" class="one two three">\n<li>first\n<ul class="inner">\n<li>child</li>\n' +
        '</ul>\n</li>\n<li>second\n<ul>\n<li>child</li>\n</ul>\n</li>\n<li>last</li>\n</ol>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('should return to the correct list at each level of a mixed list', () => {
      src = '- first\n  1. sub\n     - leaf\n  2. more\n  {.middle}\n- last\n{.outer}';
      expected = '<ul class="outer">\n<li>first\n<ol class="middle">\n<li>sub\n' +
        '<ul>\n<li>leaf</li>\n</ul>\n</li>\n<li>more</li>\n</ol>\n</li>\n<li>last</li>\n</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('should distinguish a child item from a later parent item inside a quote', () => {
      src = '> 1. first\n>    - child\n> {.inner}\n> 2. next\n> {.outer}';
      expected = '<blockquote>\n<ol class="outer">\n<li>first\n<ul class="inner">\n' +
        '<li>child</li>\n</ul>\n</li>\n<li>next</li>\n</ol>\n</blockquote>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should work with nested inline elements', options), () => {
      src = '- **bold *italics*{.blue}**{.green}';
      expected = '<ul>\n';
      expected += '<li><strong class="green">bold <em class="blue">italics</em></strong></li>\n';
      expected += '</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should add class to inline code block', options), () => {
      src = 'bla `click()`{.c}';
      expected = '<p>bla <code class="c">click()</code></p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('should remove at most one ASCII space before a block suffix', () => {
      for (const [input, output] of [
        ['Text{.p}', '<p class="p">Text</p>'],
        ['Text {.p}', '<p class="p">Text</p>'],
        ['Text  {.p}', '<p class="p">Text </p>'],
        ['**bold** text   {.p}', '<p class="p"><strong>bold</strong> text  </p>'],
        ['Text&#32;  {.p}', '<p class="p">Text  </p>'],
        ['Text\t{.p}', '<p class="p">Text\t</p>'],
        ['Text\u3000{.p}', '<p class="p">Text\u3000</p>'],
        ['- item  {.i}\n{.l}', '<ul class="l">\n<li class="i">item </li>\n</ul>'],
        ['Text  \n{.p}', '<p class="p">Text<br>\n</p>']
      ]) {
        src = replaceDelimiters(input, options);
        assert.equal(md.render(src), output + '\n', src);
      }
    });

    it(replaceDelimiters('should not trim unrelated white space', options), () => {
      src = '- **bold** text {.red}';
      expected = '<ul>\n';
      expected += '<li class="red"><strong>bold</strong> text</li>\n';
      expected += '</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should not create empty attributes', options), () => {
      src = 'text { .red }';
      expected = '<p class="red">text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should add attributes to ul when below last bullet point', options), () => {
      src = '- item1\n- item2\n{.red}';
      expected = '<ul class="red">\n<li>item1</li>\n<li>item2</li>\n</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should add classes for both last list item and ul', options), () => {
      src = '- item{.red}\n{.blue}';
      expected = '<ul class="blue">\n';
      expected += '<li class="red">item</li>\n';
      expected += '</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should add class ul after a "softbreak"', options), () => {
      src = '- item\n{.blue}';
      expected = '<ul class="blue">\n';
      expected += '<li>item</li>\n';
      expected += '</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should ignore non-text "attr-like" text after a "softbreak"', options), () => {
      src = '- item\n*{.blue}*';
      expected = '<ul>\n';
      expected += '<li>item\n<em>{.blue}</em></li>\n';
      expected += '</ul>\n';
      assert.equal(md.render(src), expected);
    });

    it(replaceDelimiters('should work with ordered lists', options), () => {
      src = '1. item\n{.blue}';
      expected = '<ol class="blue">\n';
      expected += '<li>item</li>\n';
      expected += '</ol>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should work with typography enabled', options), () => {
      src = 'text {key="val with spaces"}';
      expected = '<p key="val with spaces">text</p>\n';
      const res = md.set({ typographer: true }).render(replaceDelimiters(src, options));
      assert.equal(res, expected);
    });

    it(replaceDelimiters('should support code blocks', options), () => {
      src = '```{.c a=1 #ii}\nfor i in range(10):\n```';
      expected = '<pre class="c" a="1" id="ii"><code>for i in range(10):\n</code></pre>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should support code blocks with language defined', options), () => {
      src = '```python {.c a=1 #ii}\nfor i in range(10):\n```';
      expected = '<pre class="c" a="1" id="ii"><code class="language-python">for i in range(10):\n</code></pre>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('accepts spaces and tabs after a fence group without trimming other content', () => {
      const info = replaceDelimiters('js  {.a CLASS=B title="x} y "}', options);
      const title = replaceDelimiters('x} y ', options);
      for (const tail of ['', ' ', '  ', '\t', ' \t ']) {
        src = '~~~' + info + tail + '\r\nx  \r\n~~~';
        const token = md.parse(src, {})[0];
        assert.equal(token.info, 'js ');
        assert.equal(token.content, 'x  \n');
        assert.equal(md.render(src), '<pre class="a B" title="' + title + '"><code class="language-js">x  \n</code></pre>\n');
      }
    });

    it(replaceDelimiters('should support blockquotes', options), () => {
      src = '> quote\n{.c}';
      expected = '<blockquote class="c">\n<p>quote</p>\n</blockquote>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('should leave multiline paragraphs after a table to the normal paragraph rules', () => {
      const table = '| h |\n|---|\n| c |\n\n';
      src = table + '{.x}\n{.y}';
      expected = md.render(table) + '<p class="y">{.x}</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
      for (const text of ['{#first}\n{#last}', 'body {.x}\n{.y}', '{.x}\nbody {.y}', '{.x\nbody}']) {
        const paragraph = replaceDelimiters(text, options);
        assert.equal(md.render(table + paragraph), md.render(table) + md.render(paragraph));
      }
    });

    it('should keep an attribute-only paragraph inside its list item after a table', () => {
      const table = '| h |\n|---|\n| c |';
      const prefix = '3. parent\n\n   ' + table.replace(/\n/g, '\n   ') + '\n\n   ';
      const start = '<ol start="3">\n<li>\n<p>parent</p>\n' + Md().render(table);
      for (const [tail, html] of [
        ['', ''], ['\n4. next', '</li>\n<li>\n<p>next</p>\n'], ['\n\n   more', '<p>more</p>\n']
      ]) {
        src = prefix + '{.one}\n   {#last start=8}' + tail;
        expected = start + '<p id="last" start="8">{.one}</p>\n' + html + '</li>\n</ol>\n';
        assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
      }
      src = prefix + '{.one #last}';
      expected = start.replace('<table>', '<table class="one" id="last">') + '</li>\n</ol>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('should keep repeated attribute lines on their paragraph inside nested blocks', () => {
      src = '> - item\n>\n>   {.one}\n>   {title="a}b"}\n>   {.last #local}';
      expected = '<blockquote>\n<ul>\n<li>\n<p>item</p>\n<p class="last" id="local">{.one}\n' +
        '{title=&quot;a}b&quot;}</p>\n</li>\n</ul>\n</blockquote>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
      md = Md().use(attrs, Object.assign({}, options, { allowedAttributes: ['id'] }));
      src = '> {.one #first}\n> {.last}';
      expected = '<blockquote>\n<p>{.one #first}</p>\n</blockquote>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should still target the container when the paragraph has body text', () => {
      src = '> {.one}\n> text\n> {.two}\n> {.quote}';
      expected = '<blockquote class="quote">\n<p>{.one}\ntext\n{.two}</p>\n</blockquote>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should still apply a single attribute line to a table', () => {
      const table = '| h |\n|---|\n| c |\n\n';
      src = table + '{.x .y title="a}b"}';
      expected = md.render(table).replace('<table>', '<table class="x y" title="a}b">');
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should keep a paragraph containing body text between attribute lines after a table', () => {
      const table = '| h |\n|---|\n| c |\n\n';
      src = table + '{.one}\nbody\n{.two}';
      expected = md.render(table) + '<p class="two">{.one}\nbody</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should keep a horizontal rule marker as text if the attributes do not fill the rest of the line', () => {
      for (const line of ['--- {.a} text', '--- {.a} text }', '--- {{template}}', '--- {.a']) {
        src = replaceDelimiters(line, options);
        assert.equal(md.render(src), Md().render(src));
      }
    });

    it('accounts for every colspan in a row and releases spans in the right row', () => {
      src = '| A | B | C | D |\n| -- | -- | -- | -- |\n' +
        '| left {colspan=2} | right {colspan=2} | hidden | hidden |\n' +
        '| left {colspan=2 rowspan=2} | right {colspan=2 rowspan=3} | hidden | hidden |\n' +
        '| hidden | hidden | hidden | hidden |\n' +
        '| a | b | hidden | hidden |\n' +
        '| end | e | f | g |';
      const body = md.render(replaceDelimiters(src, options)).match(/<tbody>[\s\S]*?<\/tbody>/)[0];
      assert.equal(body, '<tbody>\n<tr>\n<td colspan="2">left</td>\n<td colspan="2">right</td>\n</tr>\n' +
        '<tr>\n<td colspan="2" rowspan="2">left</td>\n<td colspan="2" rowspan="3">right</td>\n</tr>\n' +
        '<tr></tr>\n<tr>\n<td>a</td>\n<td>b</td>\n</tr>\n' +
        '<tr>\n<td>end</td>\n<td>e</td>\n<td>f</td>\n<td>g</td>\n</tr>\n</tbody>');
    });

    it('handles headerless and later table bodies without carrying over earlier spans', () => {
      const parser = Md().use(multimdTable, { headerless: true }).use(attrs, options);
      for (const header of ['| -- | -- |\n', '| A | B |\n| -- | -- |\n| old {rowspan=5} | other |\n\n']) {
        src = header + '| x {rowspan=2} | y |\n| z | hidden |';
        const html = parser.render(replaceDelimiters(src, options));
        assert.ok(html.includes('<td rowspan="2">x</td>\n<td>y</td>'), html);
        assert.ok(html.includes('<tr>\n<td>z</td>\n</tr>'), html);
      }
    });

    it('preserves cells when filters reject a span', () => {
      const filtered = Md().use(attrs, Object.assign({}, options, { allowedAttributes: ['class'] }));
      src = '| A | B |\n| -- | -- |\n| a {rowspan=2 colspan=2 .label} | b |\n| c | d |';
      const html = filtered.render(replaceDelimiters(src, options));
      assert.ok(html.includes('<td class="label">a</td>\n<td>b</td>'));
      assert.ok(html.includes('<td>c</td>\n<td>d</td>'));
    });

    it('preserves following tables and hides all content in covered cells', () => {
      src = '| A | B |\n| - | - |\n| x {rowspan=3} | y |\n| z | ![alt](a.png) `hidden` |\n\n' +
        'Between\n\n| C | D |\n| - | - |\n| keep | visible |';
      const html = md.render(replaceDelimiters(src, options));
      assert.ok(html.includes('<tr>\n<td>z</td>\n</tr>'), html);
      assert.ok(html.includes('<td>keep</td>\n<td>visible</td>'), html);
      assert.ok(!html.includes('<img') && !html.includes('hidden'), html);
    });

    it('releases each rowspan separately even if a shorter span appears first', () => {
      src = '| A | B | C |\n| - | - | - |\n| a {rowspan=2} | b {rowspan=3} | c |\n' +
        '| d | hidden | hidden |\n| g | h | hidden |';
      const html = md.render(replaceDelimiters(src, options));
      assert.ok(html.includes('<td>g</td>\n<td>h</td>'), html);
      assert.ok(!html.includes('hidden'), html);
    });

    it('keeps horizontal rules visible in tight and loose lists', () => {
      for (const marker of ['---', '***', '___']) {
        for (const prefix of ['- item\n- ', '- item\n\n- ', '1. item\n2. ', '- parent\n  - ']) {
          src = replaceDelimiters(prefix + marker + ' {.divider}', options);
          assert.equal(md.render(src), Md().render(prefix + '___').replace('<hr>', '<hr class="divider">'));
        }
      }
    });

    it('starts quoted values inside attributes independently of quotes in the body', () => {
      for (const prefix of ['27" monitor', '{term} 27" monitor', 'a "quoted" 27" monitor']) {
        src = replaceDelimiters(prefix + ' {title="a{b}c" .wide}', options);
        expected = '<p title="a{b}c" class="wide">' + prefix.replace(/"/g, '&quot;') + '</p>\n';
        assert.equal(md.render(src), replaceDelimiters(expected, options));
      }
      src = replaceDelimiters('27" monitor {title="unfinished {.note}', options);
      assert.equal(md.render(src), Md().render(src));
    });

    it('runs global and sticky filters from zero without changing their state', () => {
      for (const flags of ['g', 'y', 'gy']) {
        const keys = new RegExp('id', flags);
        const values = new RegExp('ok', flags);
        keys.lastIndex = values.lastIndex = 1;
        const parser = Md().use(attrs, Object.assign({}, options, {
          allowedAttributes: [keys], allowedAttributeValues: [values]
        }));
        src = replaceDelimiters('A {#ok .ok}\n\nB {#ok}\n\nC {#bad}\n\nD {#xok}', options);
        expected = '<p id="ok">A</p>\n<p id="ok">B</p>\n<p>C</p>\n' +
          (flags === 'g' ? '<p id="xok">D</p>\n' : '<p>D</p>\n');
        for (let repeat = 0; repeat < 3; repeat++) {
          assert.equal(parser.render(src), expected);
          assert.equal(keys.lastIndex, 1);
          assert.equal(values.lastIndex, 1);
        }
      }
    });

    it('should use the opening delimiter outside a quoted value on a horizontal rule', () => {
      src = '--- {title="a{b}c"}';
      expected = '<hr title="a{b}c">\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it('should consume the entire inline attribute even with a quoted closing delimiter', () => {
      src = '*word*{title="a}b"} and `code`{title="c}d"} after';
      expected = '<p><em title="a}b">word</em> and <code title="c}d">code</code> after</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it(replaceDelimiters('should support tables', options), () => {
      src = '| h1 | h2 |\n';
      src += '| -- | -- |\n';
      src += '| c1 | c1 |\n';
      src += '\n';
      src += '{.c}';
      expected = '<table class="c">\n';
      expected += '<thead>\n';
      expected += '<tr>\n';
      expected += '<th>h1</th>\n';
      expected += '<th>h2</th>\n';
      expected += '</tr>\n';
      expected += '</thead>\n';
      expected += '<tbody>\n';
      expected += '<tr>\n';
      expected += '<td>c1</td>\n';
      expected += '<td>c1</td>\n';
      expected += '</tr>\n';
      expected += '</tbody>\n';
      expected += '</table>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should apply attributes to the last column of tables', options), () => {
      src = '| title | title {.title-primar} |\n';
      src += '| :---: | :---: |\n';
      src += '| text | text {.text-primar} |\n';
      src += '| text {.text-primary} | text |\n';
      src += '\n';
      src += '{.c}';
      expected = '<table class="c">\n';
      expected += '<thead>\n';
      expected += '<tr>\n';
      expected += '<th style="text-align:center">title</th>\n';
      expected += '<th style="text-align:center" class="title-primar">title</th>\n';
      expected += '</tr>\n';
      expected += '</thead>\n';
      expected += '<tbody>\n';
      expected += '<tr>\n';
      expected += '<td style="text-align:center">text</td>\n';
      expected += '<td style="text-align:center" class="text-primar">text</td>\n';
      expected += '</tr>\n';
      expected += '<tr>\n';
      expected += '<td style="text-align:center" class="text-primary">text</td>\n';
      expected += '<td style="text-align:center">text</td>\n';
      expected += '</tr>\n';
      expected += '</tbody>\n';
      expected += '</table>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should caculate table\'s colspan and/or rowspan', options), () => {
      src = '| A | B | C | D |\n';
      src += '| -- | -- | -- | -- |\n';
      src += '| 1 | 11 | 111 | 1111 {rowspan=3} |\n';
      src += '| 2 {colspan=2 rowspan=2} | 22 | 222 | 2222 |\n';
      src += '| 3 | 33 | 333 | 3333 |\n';
      src += '\n';
      src += '{border=1}\n';
      src += '| A |\n';
      src += '| -- |\n';
      src += '| 1 {colspan=3}|\n';
      src += '| 2 |\n';
      src += '| 3 |\n';
      src += '\n';
      src += '{border=2}\n';
      src += '| A | B | C |\n';
      src += '| -- | -- | -- |\n';
      src += '| 1 {rowspan=2}| 11 | 111 |\n';
      src += '| 2 {rowspan=2}| 22 | 222 |\n';
      src += '| 3 | 33 | 333 |\n';
      src += '\n';
      src += '{border=3}\n';
      src += '| A | B | C | D |\n';
      src += '| -- | -- | -- | -- |\n';
      src += '| 1 {colspan=2}| 11 {colspan=3} | 111| 1111 |\n';
      src += '| 2 {rowspan=2} | 22 {colspan=2} | 222 | 2222 |\n';
      src += '| 3 | 33 {colspan=4} | 333 | 3333 |\n';
      src += '\n';
      src += '{border=4}';
      expected = '<table border="1">\n';
      expected += '<thead>\n';
      expected += '<tr>\n';
      expected += '<th>A</th>\n';
      expected += '<th>B</th>\n';
      expected += '<th>C</th>\n';
      expected += '<th>D</th>\n';
      expected += '</tr>\n';
      expected += '</thead>\n';
      expected += '<tbody>\n';
      expected += '<tr>\n';
      expected += '<td>1</td>\n';
      expected += '<td>11</td>\n';
      expected += '<td>111</td>\n';
      expected += '<td rowspan="3">1111</td>\n';
      expected += '</tr>\n';
      expected += '<tr>\n';
      expected += '<td colspan="2" rowspan="2">2</td>\n';
      expected += '<td>22</td>\n';
      expected += '</tr>\n';
      expected += '<tr>\n';
      expected += '<td>3</td>\n';
      expected += '</tr>\n';
      expected += '</tbody>\n';
      expected += '</table>\n';
      expected += '<table border="2">\n';
      expected += '<thead>\n';
      expected += '<tr>\n';
      expected += '<th>A</th>\n';
      expected += '</tr>\n';
      expected += '</thead>\n';
      expected += '<tbody>\n';
      expected += '<tr>\n';
      expected += '<td colspan="3">1</td>\n';
      expected += '</tr>\n';
      expected += '<tr>\n';
      expected += '<td>2</td>\n';
      expected += '</tr>\n';
      expected += '<tr>\n';
      expected += '<td>3</td>\n';
      expected += '</tr>\n';
      expected += '</tbody>\n';
      expected += '</table>\n';
      expected += '<table border="3">\n';
      expected += '<thead>\n';
      expected += '<tr>\n';
      expected += '<th>A</th>\n';
      expected += '<th>B</th>\n';
      expected += '<th>C</th>\n';
      expected += '</tr>\n';
      expected += '</thead>\n';
      expected += '<tbody>\n';
      expected += '<tr>\n';
      expected += '<td rowspan="2">1</td>\n';
      expected += '<td>11</td>\n';
      expected += '<td>111</td>\n';
      expected += '</tr>\n';
      expected += '<tr>\n';
      expected += '<td rowspan="2">2</td>\n';
      expected += '<td>22</td>\n';
      expected += '</tr>\n';
      expected += '<tr>\n';
      expected += '<td>3</td>\n';
      expected += '<td>33</td>\n';
      expected += '</tr>\n';
      expected += '</tbody>\n';
      expected += '</table>\n';
      expected += '<table border="4">\n';
      expected += '<thead>\n';
      expected += '<tr>\n';
      expected += '<th>A</th>\n';
      expected += '<th>B</th>\n';
      expected += '<th>C</th>\n';
      expected += '<th>D</th>\n';
      expected += '</tr>\n';
      expected += '</thead>\n';
      expected += '<tbody>\n';
      expected += '<tr>\n';
      expected += '<td colspan="2">1</td>\n';
      expected += '<td colspan="3">11</td>\n';
      expected += '</tr>\n';
      expected += '<tr>\n';
      expected += '<td rowspan="2">2</td>\n';
      expected += '<td colspan="2">22</td>\n';
      expected += '<td>222</td>\n';
      expected += '</tr>\n';
      expected += '<tr>\n';
      expected += '<td>3</td>\n';
      expected += '<td colspan="2">33</td>\n';
      expected += '</tr>\n';
      expected += '</tbody>\n';
      expected += '</table>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should apply multiple rowspans independently to each row', options), () => {
      src = '| A | B | C |\n| -- | -- | -- |\n'
        + '| Row 1 | Shared B {rowspan=5} | Shared C {rowspan=5} |\n'
        + '| Row 2 | hidden | hidden |\n| Row 3 | hidden | hidden |\n'
        + '| Row 4 | hidden | hidden |\n| Row 5 | hidden | hidden |\n';
      expected = '<tbody>\n<tr>\n<td>Row 1</td>\n'
        + '<td rowspan="5">Shared B</td>\n<td rowspan="5">Shared C</td>\n</tr>\n';
      for (let row = 2; row <= 5; row++) {
        expected += `<tr>\n<td>Row ${row}</td>\n</tr>\n`;
      }
      expected += '</tbody>';
      assert.equal(md.render(replaceDelimiters(src, options)).match(/<tbody>[\s\S]*?<\/tbody>/)[0], expected);
    });

    it(replaceDelimiters('should hide cells when rowspans fill every column', options), () => {
      src = '| A | B |\n| -- | -- |\n'
        + '| Shared A {rowspan=3} | Shared B {rowspan=3} |\n'
        + '| hidden | hidden |\n| hidden | hidden |\n';
      expected = '<tbody>\n<tr>\n<td rowspan="3">Shared A</td>\n'
        + '<td rowspan="3">Shared B</td>\n</tr>\n<tr></tr>\n<tr></tr>\n</tbody>';
      assert.equal(md.render(replaceDelimiters(src, options)).match(/<tbody>[\s\S]*?<\/tbody>/)[0], expected);
    });

    it(replaceDelimiters('should stop rowspan calculations at the end of the table', options), () => {
      md = Md().use(attrs, Object.assign({}, options, {
        errorHandler: error => { throw error; }
      }));
      src = '| A | B |\n| -- | -- |\n'
        + '| First | Shared {rowspan=9} |\n| Second | hidden |\n';
      expected = '<tbody>\n<tr>\n<td>First</td>\n<td rowspan="9">Shared</td>\n'
        + '</tr>\n<tr>\n<td>Second</td>\n</tr>\n</tbody>';
      assert.equal(md.render(replaceDelimiters(src, options)).match(/<tbody>[\s\S]*?<\/tbody>/)[0], expected);
    });

    it(replaceDelimiters('should add a class without recalculating foreign rowspans', options), () => {
      const plain = '| A | B | C |\n| -- | -- | -- |\n'
        + '| Row 1 | Shared B | Shared C |\n'
        + '| Row 2 | ^^ | ^^ |\n| Row 3 | ^^ | ^^ |\n'
        + '| Row 4 | ^^ | ^^ |\n| Row 5 | ^^ | ^^ |\n';
      expected = Md().use(multimdTable, { rowspan: true }).render(plain)
        .replace('<td>Row 1</td>', '<td class="label">Row 1</td>');
      md = Md().use(multimdTable, { rowspan: true }).use(attrs, options);
      src = plain.replace('Row 1 |', 'Row 1 {.label} |');
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should account for foreign rowspans beside attrs rowspans', options), () => {
      for (const wide of [false, true]) {
        src = wide ? '| A | B | C | D |\n| -- | -- | -- | -- |\n'
          : '| A | B | C |\n| -- | -- | -- |\n';
        src += wide ? '| AA || BB {rowspan=2} | CC |\n| ^^ || remaining | ignored |\n'
          : '| AA | BB {rowspan=2} | CC |\n| ^^ | remaining | ignored |\n';
        expected = '<tbody>\n<tr>\n<td' + (wide ? ' colspan="2"' : '') + ' rowspan="2">AA</td>\n'
          + '<td rowspan="2">BB</td>\n<td>CC</td>\n</tr>\n'
          + '<tr>\n<td>remaining</td>\n</tr>\n</tbody>';
        for (const attrsFirst of [false, true]) {
          md = attrsFirst ? Md().use(attrs, options).use(multimdTable, { rowspan: true })
            : Md().use(multimdTable, { rowspan: true }).use(attrs, options);
          assert.equal(md.render(replaceDelimiters(src, options)).match(/<tbody>[\s\S]*?<\/tbody>/)[0], expected);
        }
      }
    });

    it(replaceDelimiters('should retain short table rows beside attrs rowspans', options), () => {
      md = Md().use(multimdTable, { rowspan: true }).use(attrs, options);
      src = '| A | B | C |\n| -- | -- | -- |\n'
        + '| AA | BB {rowspan=2} | CC |\n| remaining |\n';
      expected = '<tbody>\n<tr>\n<td>AA</td>\n<td rowspan="2">BB</td>\n<td>CC</td>\n'
        + '</tr>\n<tr>\n<td>remaining</td>\n</tr>\n</tbody>';
      assert.equal(md.render(replaceDelimiters(src, options)).match(/<tbody>[\s\S]*?<\/tbody>/)[0], expected);
    });

    it(replaceDelimiters('should support nested lists', options), () => {
      src =  '- item\n';
      src += '  - nested\n';
      src += '  {.red}\n';
      src += '\n';
      src += '{.blue}\n';
      expected = '<ul class="blue">\n';
      expected += '<li>item\n';
      expected += '<ul class="red">\n';
      expected += '<li>nested</li>\n';
      expected += '</ul>\n';
      expected += '</li>\n';
      expected += '</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should support images', options), () => {
      src =  '![alt](img.png){.a}';
      expected = '<p><img src="img.png" alt="alt" class="a"></p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should work with plugin implicit-figures', options), () => {
      md = md.use(implicitFigures);
      src =  '![alt](img.png){.a}';
      expected = '<figure><img src="img.png" alt="alt" class="a"></figure>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should work with plugin katex', options), () => {
      md = md.use(katex);
      const mdWithOnlyKatex = Md().use(katex);
      src = '$\\sqrt{a}$';
      assert.equal(md.render(src), mdWithOnlyKatex.render(src));
    });

    it(replaceDelimiters('should work with plugin markdown-it-container', options), () => {
      md = md.use(container, 'column');
      src = ':::column {.column-container}\n\ncolumn test1 {.column-1}\n\n:::\n';
      expected = '<div class="column-container column">\n<p class="column-1">column test1</p>\n</div>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it(replaceDelimiters('should not apply inside `code{.red}`', options), () => {
      src =  'paragraph `code{.red}`';
      expected = '<p>paragraph <code>code{.red}</code></p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it(replaceDelimiters('should not apply inside item lists with trailing `code{.red}`', options), () => {
      src = '- item with trailing `code = {.red}`';
      expected = '<ul>\n<li>item with trailing <code>code = {.red}</code></li>\n</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it(replaceDelimiters('should not apply inside item lists with trailing non-text, eg *{.red}*', options), () => {
      src = '- item with trailing *{.red}*';
      expected = '<ul>\n<li>item with trailing <em>{.red}</em></li>\n</ul>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it(replaceDelimiters('should work with multiple inline code blocks in same paragraph', options), () => {
      src = 'bla `click()`{.c} blah `release()`{.cpp}';
      expected = '<p>bla <code class="c">click()</code> blah <code class="cpp">release()</code></p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should support {} curlies with length == 3', options), () => {
      src = 'text {1}';
      expected = '<p 1="">text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should do nothing with empty classname {.}', options), () => {
      src = 'text {.}';
      expected = '<p>text {.}</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it(replaceDelimiters('should do nothing with empty id {#}', options), () => {
      src = 'text {#}';
      expected = '<p>text {#}</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });

    it(replaceDelimiters('should support horizontal rules ---{#id}', options), () => {
      src = '---{#id}';
      expected = '<hr id="id">\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('should restrict attributes by allowedAttributes (string)', () => {
      md = Md().use(attrs, Object.assign({ allowedAttributes: ['id', 'class'] }, options));
      src = 'text {.someclass #someid attr=notAllowed}';
      expected = '<p class="someclass" id="someid">text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('should restrict attributes by allowedAttributes (regex)', () => {
      md = Md().use(attrs, Object.assign({ allowedAttributes: [/^(class|attr)$/] }, options));
      src = 'text {.someclass #someid attr=allowed}';
      expected = '<p class="someclass" attr="allowed">text</p>\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it('should support multiple classes for <hr>', () => {
      src = '--- {.a .b}';
      expected = '<hr class="a b">\n';
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should not crash on {#ids} in front of list items', options), () => {
      src = '- {#ids} [link](./link)';
      expected = replaceDelimiters('<ul>\n<li>{#ids} <a href="./link">link</a></li>\n</ul>\n', options);
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should support empty quoted attrs', options), () => {
      src = '![](https://example.com/image.jpg){class="" height="100" width=""}';
      expected = replaceDelimiters('<p><img src="https://example.com/image.jpg" alt="" class="" height="100" width=""></p>\n', options);
      assert.equal(md.render(replaceDelimiters(src, options)), expected);
    });

    it(replaceDelimiters('should work with heading anchor navigation plugins that add tokens before curly_attributes', options), () => {
      // Simulate a navigation/heading-anchor plugin that registers its core rule
      // using md.core.ruler.before('linkify', ...) – i.e. BEFORE curly_attributes –
      // and appends link tokens after the heading text.  The attrs plugin must still
      // be able to find and process the {#id} even though it is no longer the last
      // child of the inline token.
      function headingAnchorPlugin(mdInstance) {
        mdInstance.core.ruler.before('linkify', 'heading_anchor_test', function(state) {
          const Token = state.Token;
          state.tokens.forEach((t, idx) => {
            if (t.type !== 'heading_open') { return; }
            const inlineToken = state.tokens[idx + 1];
            const space = new Token('text', '', 0);
            space.content = ' ';
            const aOpen = new Token('link_open', 'a', 1);
            aOpen.attrs = [['href', '#']];
            const anchorSymbol = new Token('html_inline', '', 0);
            anchorSymbol.content = '#';
            const aClose = new Token('link_close', 'a', -1);
            inlineToken.children.push(space, aOpen, anchorSymbol, aClose);
          });
        });
      }

      // headingAnchorPlugin is loaded FIRST, so its core rule runs before
      // curly_attributes (which is registered by md.use(attrs) below).
      const mdNav = Md();
      headingAnchorPlugin(mdNav);
      mdNav.use(attrs, options);

      src = replaceDelimiters('## H2 heading {#my-id}', options);
      expected = '<h2 id="my-id">H2 heading <a href="#">#</a></h2>\n';
      assert.equal(mdNav.render(src), expected);
    });

    it('should leave block attributes untouched in inline mode without reporting errors', () => {
      md = Md().use(attrs, Object.assign({}, options, {
        errorHandler: error => { throw error; }
      }));
      for (const separator of ['', ' ', '  ', '\n']) {
        src = replaceDelimiters('body' + separator + '{.note}', options);
        assert.equal(md.renderInline(src), src);
        assert.deepEqual(md.parseInline(src, {}), Md().parseInline(src, {}));
      }
    });

    it('should still apply inline attributes before an unattached attribute line', () => {
      md = Md({ breaks: true }).use(attrs, Object.assign({}, options, {
        errorHandler: error => { throw error; }
      }));
      src = '**body**{.bold}\n{#id}';
      expected = '<strong class="bold">body</strong><br>\n{#id}';
      assert.equal(md.renderInline(replaceDelimiters(src, options)), replaceDelimiters(expected, options));
    });
  });
}

function replaceDelimiters(text, options) {
  return text.replace(/{/g, options.leftDelimiter).replace(/}/g, options.rightDelimiter);
}
