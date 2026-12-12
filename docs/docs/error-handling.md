---
sidebar_position: 4
title: Error Handling
---

# Error Handling

The library throws typed errors that you can catch and inspect. All errors extend the base `FormulaError` class.

## Error Hierarchy

```
FormulaError
├── LexerError    — invalid tokens (unterminated strings, bad characters)
└── ParseError    — syntax errors (missing parens, invalid expressions)
```

Runtime evaluation errors (division by zero, type mismatches) throw the base `FormulaError`, as do the [limits](#limits) on evaluation, tree walking and formatting.

## Catching Errors

```typescript
import { evaluateFormula, FormulaError, LexerError, ParseError } from '@jetstreamapp/sf-formula-parser';

try {
  evaluateFormula('IF(Amount >', { record: {} });
} catch (e) {
  if (e instanceof ParseError) {
    console.log('Syntax error:', e.message);
    console.log('Position:', e.line, e.column);
  } else if (e instanceof LexerError) {
    console.log('Tokenization error:', e.message);
    console.log('Position:', e.line, e.column);
  } else if (e instanceof FormulaError) {
    console.log('Runtime error:', e.message);
  }
}
```

## Error Properties

### `LexerError`

| Property  | Type     | Description                            |
| --------- | -------- | -------------------------------------- |
| `message` | `string` | Human-readable error description       |
| `line`    | `number` | Line number where the error occurred   |
| `column`  | `number` | Column number where the error occurred |

### `ParseError`

| Property  | Type     | Description                            |
| --------- | -------- | -------------------------------------- |
| `message` | `string` | Human-readable error description       |
| `line`    | `number` | Line number where the error occurred   |
| `column`  | `number` | Column number where the error occurred |

### `FormulaError`

| Property  | Type     | Description                      |
| --------- | -------- | -------------------------------- |
| `message` | `string` | Human-readable error description |

## Common Error Scenarios

### Syntax errors

```typescript
evaluateFormula('IF(', { record: {} });
// ParseError: Unexpected end of input at line 1, column 4

evaluateFormula('1 +', { record: {} });
// ParseError: Unexpected end of input at line 1, column 4
```

### Invalid tokens

```typescript
evaluateFormula('"unterminated string', { record: {} });
// LexerError: Unterminated string literal at line 1, column 1
```

### Runtime errors

```typescript
evaluateFormula('1 / 0', { record: {} });
// FormulaError or returns Infinity (matches Salesforce behavior)

evaluateFormula('MID("hello", -1, 3)', { record: {} });
// FormulaError: Invalid arguments
```

### Operator type errors

```typescript
evaluateFormula('true + true', { record: {} });
// FormulaError: Incorrect parameter type for operator '+'. Expected Number, Date, Date/Time, received Boolean

evaluateFormula('1 - "test"', { record: {} });
// FormulaError: Incorrect parameter type for operator '-'. Expected Number, Date, Date/Time, received Text
```

### Return type mismatch

```typescript
evaluateFormula('1 + 2', { record: {} }, { returnType: 'string' });
// FormulaError: Formula result is data type (Number), incompatible with expected data type (Text).
```

### Field not found (with schema)

```typescript
const schema = [{ name: 'Name', type: 'string' }];
evaluateFormula('MissingField', { record: {} }, { schema });
// FormulaError: Field MissingField does not exist. Check spelling.
```

### Picklist field restriction (with schema)

```typescript
const schema = [{ name: 'Status', type: 'picklist' }];
evaluateFormula('UPPER(Status)', { record: { Status: 'Open' } }, { schema });
// FormulaError: Field status is a picklist field. Picklist fields are only supported in certain functions.
```

### Argument count errors

```typescript
evaluateFormula('ABS()', { record: {} });
// FormulaError: Incorrect number of parameters for function 'ABS()'. Expected 1, received 0

evaluateFormula('IF(true)', { record: {} });
// FormulaError: Incorrect number of parameters for function 'IF()'. Expected 2-3, received 1
```

### Limits exceeded

```typescript
evaluateFormula('('.repeat(200) + '1' + ')'.repeat(200), { record: {} });
// ParseError: Formula exceeds nesting limit at line 1, column 129

evaluateFormula('REGEX(Name, "(?=a)a")', { record: { Name: 'a' } });
// FormulaError: Invalid or unsupported REGEX pattern
```

## Limits

Every entry point enforces fixed limits so that a hostile or accidental formula fails with an error instead of exhausting memory, the call stack or CPU time. Exceeding one throws `FormulaError` — `LexerError` or `ParseError` when it is detected while reading the source. Lengths count UTF-16 code units.

| Limit                                  | Value        | Applies to                                                                        |
| -------------------------------------- | ------------ | --------------------------------------------------------------------------------- |
| Source length                          | 262,144      | Lexing                                                                            |
| Tokens                                 | 16,384       | Lexing and parsing                                                                |
| Nesting                                | 128          | Parsing and evaluation                                                            |
| Tree depth                             | 1,024        | Parsing, `walkAST`, `formatAST` and evaluation                                    |
| Arguments per call                     | 1,024        | Parsing, `walkAST`, `formatAST` and evaluation                                    |
| Node visits                            | 16,384       | `walkAST`, `formatAST`, `extractFields`                                           |
| AST text (names, strings, field paths) | 262,144      | `formatAST`                                                                       |
| Evaluation steps                       | 16,384       | Each top-level `evaluate` call                                                    |
| Length of one string                   | 262,144      | Every string value during evaluation                                              |
| Total computed string length           | 4,194,304    | Strings produced by operators and functions during one evaluation                 |
| `REGEX` pattern / input length         | 512 / 65,536 | Each `REGEX` call; compiled program size and total matching work are also bounded |
| Formatted output                       | 1,048,576    | `formatFormula` and `formatAST`, which also bound layout work                     |

**Nesting versus tree depth.** Parentheses, function arguments, unary operands and right-hand operands each add a level of nesting. A flat operator chain such as `a & b & c` builds a deep tree without nesting, so it is bounded only by the tree depth, which allows 1,024 operands.

**Steps.** Each node evaluated costs one step, so only the branches that run are counted — the untaken side of an `IF` is free. Evaluation likewise checks only what it evaluates, while `walkAST` and `formatAST` check the whole tree, including for cycles.

**Strings.** Field values and literals are checked against the per-string limit but do not count towards the total; only strings built by operators and functions do.

These limits bound work, not wall-clock time. For a hard deadline, run evaluation in a worker that the host can terminate. Treat every string result as untrusted when rendering it — see [HTML Generation](/docs/functions/text#html-generation).

## Best Practices

**Validate formulas before storing them.** Use `parseFormula()` to check syntax without evaluating:

```typescript
import { parseFormula, ParseError } from '@jetstreamapp/sf-formula-parser';

function isValidFormula(formula: string): boolean {
  try {
    parseFormula(formula);
    return true;
  } catch (e) {
    return false;
  }
}
```

**Use type narrowing for specific handling:**

```typescript
import { FormulaError, ParseError } from '@jetstreamapp/sf-formula-parser';

function handleError(e: unknown): string {
  if (e instanceof ParseError) {
    return `Syntax error at line ${e.line}, column ${e.column}: ${e.message}`;
  }
  if (e instanceof FormulaError) {
    return `Formula error: ${e.message}`;
  }
  return 'Unknown error';
}
```
