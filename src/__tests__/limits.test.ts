import { describe, it, expect } from 'vitest';
import {
  type ASTNode,
  createEvaluator,
  createDefaultRegistry,
  evaluateFormula,
  extractFields,
  formatAST,
  formatFormula,
  FormulaError,
  LexerError,
  parseFormula,
  ParseError,
  walkAST,
} from '../index.js';
import { printDoc, group, type Doc } from '../format/doc.js';

const empty = { record: {} };

describe('formula limits', () => {
  it('bounds input before lexing and token count during lexing', () => {
    expect(() => parseFormula(' '.repeat(262144) + '1')).toThrow(LexerError);
    expect(() => formatFormula('1+'.repeat(8192) + '1')).toThrow(/token limit/);
    expect(() => formatFormula(Array(100000).fill('1').join(' + '))).toThrow(LexerError);
  });

  it('checks both recursive nesting and the height of left-associative chains', () => {
    for (const source of [
      '('.repeat(128) + '1' + ')'.repeat(128),
      '-'.repeat(128) + '1',
      '1+'.repeat(1024) + '1',
      'F(' + Array(1025).fill('1').join(',') + ')',
    ]) {
      expect(() => parseFormula(source)).toThrow(ParseError);
      expect(() => formatFormula(source)).toThrow(ParseError);
      expect(() => extractFields(source)).toThrow(ParseError);
      expect(() => evaluateFormula(source, empty)).toThrow(ParseError);
    }
    expect(evaluateFormula('ABS('.repeat(127) + '1' + ')'.repeat(127), empty)).toBe(1);
  });

  it('allows flat operator chains well past the nesting limit', () => {
    const chain = Array(1024).fill('1').join(' + ');
    expect(evaluateFormula(chain, empty)).toBe(1024);
    expect(evaluateFormula(Array(1024).fill('TRUE').join(' && '), empty)).toBe(true);
    expect(evaluateFormula(Array(1024).fill('"a"').join(' & '), empty)).toBe('a'.repeat(1024));
    expect(formatFormula(chain).split('\n')).toHaveLength(1024);
    expect(extractFields(Array(1024).fill('Name').join(' & '))).toEqual(['Name']);
  });

  it('checks external trees and allows repeated references outside the active path', () => {
    const leaf = parseFormula('1');
    const shared: ASTNode = { type: 'BinaryExpression', operator: '+', left: leaf, right: leaf };
    const evaluator = createEvaluator();
    expect(evaluator.evaluate(shared)).toBe(2);
    expect(formatAST(shared)).toBe('1 + 1');
    let deep = leaf;
    for (let i = 0; i < 1024; i++) deep = { type: 'UnaryExpression', operator: '-', operand: deep };
    const cycle: ASTNode = { type: 'FunctionCall', name: 'ABS', args: [] };
    cycle.args.push(cycle);
    let wide = shared as ASTNode;
    for (let i = 0; i < 13; i++) wide = { type: 'BinaryExpression', operator: '+', left: wide, right: wide };
    for (const tree of [cycle, deep, wide]) {
      expect(() => walkAST(tree, () => {})).toThrow(FormulaError);
      expect(() => formatAST(tree)).toThrow(FormulaError);
      expect(() => evaluator.evaluate(tree)).toThrow(FormulaError);
    }
    expect(() => formatAST({ type: 'StringLiteral', value: 'a'.repeat(262145) })).toThrow(/AST text/);
    expect(() => formatAST({ type: 'FieldReference', parts: ['a'.repeat(262144)] })).toThrow(/AST text/);
  });

  it('bounds nesting and argument counts of external trees during evaluation', () => {
    const leaf = parseFormula('1');
    const evaluator = createEvaluator();
    let nested = leaf;
    for (let i = 0; i < 128; i++) nested = { type: 'UnaryExpression', operator: '-', operand: nested };
    expect(() => evaluator.evaluate(nested)).toThrow(/evaluation limit/);
    const wide: ASTNode = { type: 'FunctionCall', name: 'MAX', args: Array<ASTNode>(1025).fill(leaf) };
    expect(() => evaluator.evaluate(wide)).toThrow(/argument limit/);
    expect(() => walkAST(wide, () => {})).toThrow(/argument limit/);
    expect(() => formatAST(wide)).toThrow(/argument limit/);
    expect(evaluator.evaluate({ ...wide, args: wide.args.slice(0, 1024) })).toBe(1);
  });

  it('bounds each string and the total of computed strings, resetting per evaluation', () => {
    const evaluator = createEvaluator(createDefaultRegistry(), { record: { Big: 'a'.repeat(200000), Huge: 'a'.repeat(262145) } });
    const repeat = (count: number, term: string) => parseFormula(Array(count).fill(term).join(' + '));
    expect(() => evaluator.evaluate(parseFormula('Huge'))).toThrow(/text length limit/);
    expect(() => evaluator.evaluate(parseFormula('Big & Big'))).toThrow(/text length limit/);
    // Field reads and literals are free; only strings built by operators and functions count.
    expect(evaluator.evaluate(repeat(40, 'LEN(Big)'))).toBe(8000000);
    expect(() => evaluator.evaluate(repeat(21, 'LEN(Big & "x")'))).toThrow(/text length limit/);
    const within = repeat(20, 'LEN(Big & "x")');
    expect(evaluator.evaluate(within)).toBe(4000020);
    expect(evaluator.evaluate(within)).toBe(4000020);
  });

  it('shares the step budget through callbacks and resets after failure', () => {
    const registry = createDefaultRegistry();
    registry.register('MANY', ctx => {
      for (let i = 0; i < 16384; i++) ctx.evaluate(ctx.args[0]!);
      return null;
    });
    const evaluator = createEvaluator(registry);
    expect(() => evaluator.evaluate(parseFormula('MANY(1)'))).toThrow(/evaluation limit/);
    expect(evaluator.evaluate(parseFormula('1'))).toBe(1);
  });

  it('bounds formatting work and output', () => {
    expect(() => formatFormula('F(a)', { tabWidth: Infinity })).toThrow(FormulaError);
    const options = { printWidth: 80, tabWidth: 2, useTabs: false };
    let doc: Doc = 'a';
    for (let i = 0; i < 30; i++) doc = group([doc, 'a'.repeat(200000)]);
    expect(() => printDoc(doc, options)).toThrow(/layout work/);
    expect(() => printDoc('a'.repeat(1048577), options)).toThrow(/output limit/);
    expect(() => formatFormula('F(a)', { tabWidth: 129 })).toThrow(/tabWidth/);
    let nested: Doc = 'a';
    for (let i = 0; i < 2049; i++) nested = group([nested]);
    expect(() => printDoc(nested, options)).toThrow(/document depth/);
  });
});

describe('text output and matching', () => {
  it('escapes tag attributes and text from records', () => {
    const ctx = { record: { Url: '/a?b=1&c="two"', Label: "<A's>" } };
    expect(evaluateFormula('HYPERLINK(Url, Label)', ctx)).toBe(
      '<a href="/a?b=1&amp;c=&quot;two&quot;" target="_blank">&lt;A&#39;s&gt;</a>',
    );
    expect(evaluateFormula('IMAGE(Url, Label, 10)', ctx)).toBe(
      '<img src="/a?b=1&amp;c=&quot;two&quot;" alt="&lt;A&#39;s&gt;" height="10">',
    );
    expect(() => evaluateFormula('HYPERLINK("/", "Link", "unknown")', empty)).toThrow(/Invalid HYPERLINK target/);
    for (const Url of ['custom:example', '//example.org', 'a\\b', 'a\tb']) {
      for (const fn of ['IMAGE', 'HYPERLINK'])
        expect(() => evaluateFormula(fn + '(Url,"label")', { record: { Url } })).toThrow(FormulaError);
    }
  });

  it('links to mail and phone addresses but does not load images from them', () => {
    const ctx = { record: { Email: 'a@example.org', Phone: '+1-555-0100' } };
    expect(evaluateFormula('HYPERLINK("mailto:" & Email, Email)', ctx)).toBe(
      '<a href="mailto:a@example.org" target="_blank">a@example.org</a>',
    );
    expect(evaluateFormula('HYPERLINK("TEL:" & Phone, Phone, "_self")', ctx)).toBe(
      '<a href="TEL:+1-555-0100" target="_self">+1-555-0100</a>',
    );
    expect(() => evaluateFormula('IMAGE("mailto:" & Email, "alt")', ctx)).toThrow(/HTTP\(S\) or relative URL/);
    expect(() => evaluateFormula('HYPERLINK("javascript:alert(1)", "x")', ctx)).toThrow(/mailto, tel or relative URL/);
  });

  it('defaults a blank link target and matches target keywords in any case', () => {
    for (const target of ['""', 'NULL', '"_BLANK"']) {
      expect(evaluateFormula(`HYPERLINK("/x", "y", ${target})`, empty)).toBe('<a href="/x" target="_blank">y</a>');
    }
    expect(evaluateFormula('HYPERLINK("/x", "y", "_Top")', empty)).toBe('<a href="/x" target="_top">y</a>');
  });

  it('escapes markup nested in a link label, including IMAGE and BR output', () => {
    expect(evaluateFormula('HYPERLINK("/x", IMAGE("/a.png", "alt"))', empty)).toBe(
      '<a href="/x" target="_blank">&lt;img src=&quot;/a.png&quot; alt=&quot;alt&quot;&gt;</a>',
    );
    expect(evaluateFormula('HYPERLINK("/x", "a" & BR() & "b")', empty)).toBe('<a href="/x" target="_blank">a&lt;br&gt;b</a>');
  });

  it('escapes markup and Unicode line separators in JS string content', () => {
    expect(evaluateFormula('JSENCODE(Value)', { record: { Value: '<>&\u2028\u2029' } })).toBe('\\u003c\\u003e\\u0026\\u2028\\u2029');
  });

  it('bounds substitution before allocation while preserving non-overlapping and empty searches', () => {
    expect(evaluateFormula('SUBSTITUTE("aaa","aa","abcd")', empty)).toBe('abcda');
    expect(evaluateFormula('SUBSTITUTE("abc","","-")', empty)).toBe('a-b-c');
    for (const search of ['a', '']) {
      expect(() =>
        evaluateFormula('SUBSTITUTE(Value, Search, Replacement)', {
          record: { Value: 'a'.repeat(513), Search: search, Replacement: 'x'.repeat(513) },
        }),
      ).toThrow(/SUBSTITUTE exceeds/);
    }
  });

  it('matches entire strings using RE2 and reports invalid or excessive inputs', () => {
    const test = (Pattern: string, Value = 'abc') => evaluateFormula('REGEX(Value,Pattern)', { record: { Value, Pattern } });
    expect(test('a|b')).toBe(false);
    expect(test('[a-z]{3}')).toBe(true);
    for (const pattern of ['[', '(?=abc)abc', 'a'.repeat(513)]) expect(() => test(pattern)).toThrow(FormulaError);
    expect(() => test('a', 'a'.repeat(65537))).toThrow(FormulaError);
    expect(() => test('a{200}', 'a'.repeat(65536))).toThrow(/work limit/);
    expect(() => test('(?:abcdefghij){500}')).toThrow(/program size/);
  });

  it('shares the REGEX work limit across calls and resets it per evaluation', () => {
    const evaluator = createEvaluator(createDefaultRegistry(), { record: { Value: 'a'.repeat(65536) } });
    const calls = (count: number) => parseFormula(Array(count).fill('REGEX(Value, "a*")').join(' && '));
    expect(evaluator.evaluate(calls(1))).toBe(true);
    expect(() => evaluator.evaluate(calls(200))).toThrow(/work limit/);
    expect(evaluator.evaluate(calls(1))).toBe(true);
  });
});
