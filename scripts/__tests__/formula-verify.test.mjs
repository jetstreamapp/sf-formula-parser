import { describe, expect, it } from 'vitest';
import { apexComment, apexString, generateApex } from '../formula-verify/generate-apex.ts';
import { parseSfResults } from '../formula-verify/verify.ts';

/** A formula test with the fields `generateApex` reads */
function formulaTest(overrides = {}) {
  return { id: 'math-001', formula: '1 + 1', returnType: 'DECIMAL', description: 'adds', ...overrides };
}

/** The `sf apex run --json` response for a run whose debug log is `logs` */
function response(logs, result = {}) {
  return JSON.stringify({ status: 0, result: { success: true, compiled: true, logs, ...result } });
}

describe('apexString', () => {
  it('escapes backslashes before quotes', () => {
    expect(apexString("a\\'b")).toBe("a\\\\\\'b");
  });

  it('escapes line breaks and tabs', () => {
    expect(apexString('a\nb\r\nc\td')).toBe('a\\nb\\r\\nc\\td');
  });

  it('escapes other control characters and Unicode line separators', () => {
    expect(apexString('a\u0000b\u007fc d e')).toBe('a\\u0000b\\u007fc\\u2028d\\u2029e');
  });

  it('leaves ordinary text alone', () => {
    expect(apexString('IF(A > 1, "x", "y")')).toBe('IF(A > 1, "x", "y")');
  });
});

describe('apexComment', () => {
  it('flattens line breaks so the text stays inside the comment', () => {
    expect(apexComment('one\r\ntwo three')).toBe('one two three');
  });
});

describe('generateApex', () => {
  it('keeps a multiline formula inside one string literal', () => {
    const apex = generateApex([formulaTest({ formula: "IF(\n  true,\n  'a',\n  'b\\'\n)" })]);

    expect(apex).toContain(".withFormula('IF(\\n  true,\\n  \\'a\\',\\n  \\'b\\\\\\'\\n)')");
  });

  it('keeps a multiline description on its comment line', () => {
    const apex = generateApex([formulaTest({ description: 'first\nSystem.debug(1);' })]);

    expect(apex).toContain('// math-001: first System.debug(1);\n');
  });

  it('tolerates a missing description', () => {
    expect(generateApex([formulaTest({ description: undefined })])).toContain('// math-001: \n');
  });

  it('turns the id into a valid Apex identifier', () => {
    expect(generateApex([formulaTest()])).toContain('FormulaEval.FormulaInstance f_math_001 = ');
  });

  it('skips skipped tests', () => {
    expect(generateApex([formulaTest({ skip: true })])).not.toContain('math-001');
  });

  it('falls back to STRING for an unknown return type', () => {
    expect(generateApex([formulaTest({ returnType: 'NOPE' })])).toContain('FormulaEval.FormulaReturnType.STRING');
  });

  it.each(["a'b", 'a=b', 'a b', 'a\nb', ''])('rejects the id %j', id => {
    expect(() => generateApex([formulaTest({ id })])).toThrow(/Invalid formula test id/);
  });

  it('rejects duplicate ids', () => {
    expect(() => generateApex([formulaTest(), formulaTest()])).toThrow(/Duplicate formula test id "math-001"/);
  });

  it('generates from the tracked fixture by default', () => {
    expect(generateApex()).toContain('###FORMULA_RESULT###');
  });
});

describe('parseSfResults', () => {
  it('reads each result marker from the debug log', () => {
    const logs = 'noise\nUSER_DEBUG|###FORMULA_RESULT### math-001=2\nUSER_DEBUG|###FORMULA_RESULT### text-001=a=b\n';

    expect([...parseSfResults(response(logs))]).toEqual([
      ['math-001', '2'],
      ['text-001', 'a=b'],
    ]);
  });

  it('returns nothing when the log has no markers', () => {
    expect(parseSfResults(response('nothing here')).size).toBe(0);
    expect(parseSfResults(response(undefined)).size).toBe(0);
  });

  it('throws when the CLI reports an error', () => {
    const output = JSON.stringify({ status: 1, name: 'NoDefaultEnvError', message: 'No default environment found.' });

    expect(() => parseSfResults(output)).toThrow(/did not run the Apex script: No default environment found/);
  });

  it('throws on a compile error', () => {
    const output = response('', { success: false, compiled: false, compileProblem: "Unexpected token '('." });

    expect(() => parseSfResults(output)).toThrow(/Unexpected token/);
  });

  it('throws on an uncaught exception', () => {
    const output = response('', { success: false, exceptionMessage: 'System.NullPointerException' });

    expect(() => parseSfResults(output)).toThrow(/System.NullPointerException/);
  });

  it('throws when the response has no result or reason', () => {
    expect(() => parseSfResults(JSON.stringify({ status: 0 }))).toThrow(/no reason given/);
  });

  it('throws when the output is not JSON', () => {
    expect(() => parseSfResults('Error: command not found')).toThrow(/Could not read the Salesforce CLI response as JSON/);
  });
});
