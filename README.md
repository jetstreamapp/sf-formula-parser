<p align="center">
  <img src="logo.svg" alt="sf-formula-parser" width="480" />
</p>

# sf-formula-parser

> Built 100% by [Claude Code](https://claude.com/claude-code) — lexer, parser, evaluator, 90+ functions, tests, and docs.
>
> Some tests cases were extracted from [formula-engine](https://github.com/salesforce/formula-engine) to validate actual Salesforce behavior.

A JavaScript/TypeScript implementation of the Salesforce formula language. Parses formula strings into an AST and evaluates them against a record context — entirely client-side.

[Documentation](https://sf-formula-parser.getjetstream.app/)

[npm](https://www.npmjs.com/package/@jetstreamapp/sf-formula-parser)

## Why?

Salesforce formulas are powerful, but evaluating them outside of Salesforce (in custom UIs, offline tools, testing harnesses, or migration scripts) has historically required either round-tripping to the API or reimplementing logic by hand. This library gives you a spec-faithful formula engine that runs anywhere JavaScript runs — browsers, Node.js, edge functions.

The implementation was built by studying the [open-source Salesforce formula engine](https://github.com/salesforce/formula-engine) to match real-world behavior, not just documentation.

## Features

- **90+ functions** across logical, math, text, and date/time categories
- **All operators** — arithmetic (`+`, `-`, `*`, `/`, `^`), comparison (`=`, `!=`, `<`, `>`, `<=`, `>=`), logical (`&&`, `||`, `!`), and string concatenation (`&`)
- **Case-insensitive** — `IF`, `if`, `If` all work, just like Salesforce
- **Lazy evaluation** — `IF`, `CASE`, `IFS`, and other branching functions only evaluate the branch that's taken
- **Related record traversal** — `Account.Name`, `Contact.Account.Industry`
- **Prior value support** — `ISCHANGED`, `PRIORVALUE`, `ISNEW`, `ISCLONE`
- **Return type validation** — optionally declare the expected return type (`number`, `string`, `boolean`, `date`, `datetime`, `time`) and get Salesforce-accurate type mismatch errors
- **Schema-aware validation** — pass `describeSObject().fields` directly to enable field existence checks and picklist restrictions
- **Strict operator type checking** — arithmetic operators reject booleans and strings, matching Salesforce behavior
- **Formatter** — `formatFormula` pretty-prints formulas Prettier-style without changing their meaning (parentheses, comments, and literals preserved)
- **Self-contained bundles** — include RE2JS for regular expressions
- **Browser-compatible** — no Node.js APIs required

## Handling untrusted formulas

Treat every string result as untrusted, including results assembled from `HYPERLINK` and `IMAGE`.
Render plain text with `textContent`. If you need HTML, sanitize the complete result with an allowlist
and apply your own link and image origin policy. Both functions escape their inputs and accept HTTP(S)
and relative URLs; `HYPERLINK` also accepts `mailto:` and `tel:`. Network-path references starting with
`//` are rejected. Link targets must be `_blank`, `_self`, `_parent` or `_top` in any letter case, and a
blank target means `_blank`. Use `JSENCODE` only for the contents of a single- or double-quoted
JavaScript string.

Because labels are escaped, markup nested in a link label is shown as text: `HYPERLINK(url, IMAGE(...))`
and labels containing `BR()` no longer render an image or a line break.

The following fixed limits throw `FormulaError` (including `LexerError` and `ParseError`). Lengths count
UTF-16 code units.

- Source and AST text are limited to 262,144 units. Formulas allow 16,384 tokens or node visits and
  1,024 arguments per call. Cyclic trees are rejected.
- Nesting is limited to 128 levels: parentheses, function arguments, unary operands and right-hand
  operands each add one. A flat operator chain such as `a & b & c` does not nest, so it is bounded
  separately by a tree depth of 1,024, which allows 1,024 operands.
- Each evaluation allows 16,384 steps and 262,144 units per string. Strings produced by operators and
  functions also share a total of 4,194,304 units; field values and literals do not count towards it.
  Evaluation checks only the branches it evaluates, while `walkAST` and `formatAST` check the whole tree.
- `REGEX` matches the entire input using RE2 syntax. Replace lookarounds and backreferences before
  upgrading. Patterns are limited to 512 units and inputs to 65,536. Compiled program size and
  cumulative matching work are also bounded.
- Formatting allows a tab width from 0 to 128, up to 1,048,576 units of output and a separate layout
  work limit for repeated measurements.

Use trusted custom functions. For a hard deadline, run evaluation in a worker that the host can terminate.

## Installation

```bash
npm install @jetstreamapp/sf-formula-parser
```

## Quick Start

```typescript
import { evaluateFormula } from '@jetstreamapp/sf-formula-parser';

const result = evaluateFormula('IF(Amount > 1000, "Large", "Small")', {
  record: {
    Amount: 5000,
  },
});
// result: "Large"
```

## API

### `evaluateFormula(formula, context, options?)`

Parse and evaluate a formula in one call.

```typescript
import { evaluateFormula } from '@jetstreamapp/sf-formula-parser';

const result = evaluateFormula('UPPER(LEFT(Name, 3))', {
  record: { Name: 'Acme Corp' },
});
// result: "ACM"
```

### `parseFormula(formula)`

Parse a formula string into an AST without evaluating it. Useful for caching, inspection, or building tooling on top of formulas.

```typescript
import { parseFormula } from '@jetstreamapp/sf-formula-parser';

const ast = parseFormula('1 + 2 * 3');
```

### `createEvaluator(registry?, context?, options?)`

Create a reusable evaluator instance. Useful when evaluating many formulas against the same context or with a custom function registry.

```typescript
import { createEvaluator, createDefaultRegistry } from '@jetstreamapp/sf-formula-parser';

const evaluator = createEvaluator(createDefaultRegistry(), {
  record: { Status: 'Active', Amount: 100 },
});
```

### `formatFormula(formula, options?)`

Pretty-print a formula with consistent spacing and indentation. Formatting never changes meaning — parentheses, comments, and literals are preserved and the output parses to the same AST. Function names and keywords are upper-cased. Accepts `{ printWidth, tabWidth, useTabs }` (defaults `80`, `2`, `false`). Use `formatAST(node, options?)` to print an AST you built or transformed yourself.

```typescript
import { formatFormula } from '@jetstreamapp/sf-formula-parser';

formatFormula('CASE(StageName,"Prospecting",1,"Qualification",2,"Needs Analysis",3,"Value Proposition",4,0)');
// CASE(
//   StageName,
//   "Prospecting", 1,
//   "Qualification", 2,
//   "Needs Analysis", 3,
//   "Value Proposition", 4,
//   0
// )
```

## Record Context

The `FormulaContext` object represents the record a formula is evaluated against:

```typescript
interface FormulaContext {
  record: FormulaRecord; // field values and related records
  globals?: Record<string, FormulaRecord>; // e.g., $User.Id
  priorRecord?: FormulaRecord; // for ISCHANGED / PRIORVALUE
  isNew?: boolean; // for ISNEW()
  isClone?: boolean; // for ISCLONE()
}

// A flat record — fields and related records coexist as keys, just like a SOQL result
type FormulaRecord = { [key: string]: FormulaValue | FormulaRecord };
```

`FormulaValue` can be `number`, `string`, `boolean`, `Date`, `SfTime`, `GeoLocation`, or `null`.

### Related Records

Related records are nested directly in the record — no separate `related` property needed:

```typescript
evaluateFormula('Account.Industry', {
  record: {
    Account: { Industry: 'Technology' },
  },
});
// result: "Technology"
```

### Options

```typescript
interface EvaluationOptions {
  returnType?: FormulaReturnType; // validate result type ('number' | 'string' | 'boolean' | 'date' | 'datetime' | 'time')
  schema?: SchemaInput; // flat FieldSchema[] or Record<string, FieldSchema[]> for related/global schemas
  treatBlanksAsZeroes?: boolean; // default: true (matches Salesforce default)
  now?: Date; // override current time for deterministic tests
}
```

### Return Type Validation

Declare the expected return type to catch type mismatches, just like Salesforce:

```typescript
// Passes — formula returns a number
evaluateFormula('Amount + 1', { record: { Amount: 100 } }, { returnType: 'number' });

// Throws — formula returns a Date, but number was expected
evaluateFormula('CreatedDate + 1', { record: { CreatedDate: new Date() } }, { returnType: 'number' });
// FormulaError: Formula result is data type (Date), incompatible with expected data type (Number).
```

### Schema Validation

Pass Salesforce field metadata for field existence checks and picklist restrictions:

```typescript
import { evaluateFormula } from '@jetstreamapp/sf-formula-parser';

// Fields from describeSObject() — pass directly, no transformation needed
const schema = [
  { name: 'Name', type: 'string' },
  { name: 'Amount', type: 'currency' },
  { name: 'Status', type: 'picklist' },
];

// Field existence check
evaluateFormula('MissingField', { record: {} }, { schema });
// FormulaError: Field MissingField does not exist. Check spelling.

// Picklist restriction (matches Salesforce behavior)
evaluateFormula('Status & " test"', { record: { Status: 'Active' } }, { schema });
// FormulaError: Field status is a picklist field. Picklist fields are only supported in certain functions.

// Use ISPICKVAL instead
evaluateFormula('ISPICKVAL(Status, "Active")', { record: { Status: 'Active' } }, { schema });
// true
```

#### Related Object & Global Schema

Pass a `Record<string, FieldSchema[]>` to validate related object fields and globals too. Use `'$record'` for the root object, relationship names for related objects, and `$`-prefixed names for globals:

```typescript
const schema = {
  $record: describeContact.fields, // current object (Contact)
  Account: describeAccount.fields, // Account relationship
  $User: describeUser.fields, // $User global
};

evaluateFormula('Account.Name', context, { schema }); // validated against Account schema
evaluateFormula('$User.FirstName', context, { schema }); // validated against $User schema
evaluateFormula('Account.MissingField', context, { schema });
// FormulaError: Field MissingField does not exist. Check spelling.
```

Relationships not included in the schema map bypass validation — you only need to provide schemas for the objects you want validated.

## Supported Functions

| Category           | Functions                                                                                                                                                                                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Logical** (16)   | `IF`, `IFS`, `CASE`, `AND`, `OR`, `NOT`, `ISBLANK`, `ISNULL`, `ISNUMBER`, `BLANKVALUE`, `NULLVALUE`, `IFERROR`, `ISCHANGED`, `ISNEW`, `ISCLONE`, `PRIORVALUE`                                                                                                                             |
| **Math** (19)      | `ABS`, `CEILING`, `FLOOR`, `MCEILING`, `MFLOOR`, `EXP`, `LN`, `LOG`, `MAX`, `MIN`, `MOD`, `PI`, `POWER`, `RAND`, `ROUND`, `SQRT`, `TRUNC`, `DISTANCE`, `GEOLOCATION`                                                                                                                      |
| **Text** (27)      | `BEGINS`, `BR`, `CASESAFEID`, `CONTAINS`, `FIND`, `GETSESSIONID`, `HTMLENCODE`, `HYPERLINK`, `IMAGE`, `INCLUDES`, `ISPICKVAL`, `JSENCODE`, `JSINHTMLENCODE`, `LEFT`, `LEN`, `LOWER`, `LPAD`, `MID`, `RIGHT`, `RPAD`, `SUBSTITUTE`, `TEXT`, `TRIM`, `UPPER`, `URLENCODE`, `VALUE`, `REGEX` |
| **Date/Time** (17) | `ADDMONTHS`, `DATE`, `DATEVALUE`, `DATETIMEVALUE`, `DAY`, `HOUR`, `MILLISECOND`, `MINUTE`, `MONTH`, `NOW`, `SECOND`, `TIMENOW`, `TIMEVALUE`, `TODAY`, `WEEKDAY`, `YEAR`                                                                                                                   |

## Architecture

```
Formula String → Lexer → Tokens → Parser → AST → Evaluator → FormulaValue
                                                      ↑
                                              FormulaContext + Options
```

- **Lexer** — tokenizes the formula string, handling string escapes, comments, and operators
- **Parser** — hand-rolled Pratt parser (top-down operator precedence) producing a discriminated union AST
- **Evaluator** — tree-walking evaluator with lazy argument evaluation and a pluggable function registry
- **Formatter** — Prettier-style pretty-printer (`formatFormula` / `formatAST`) built on a small width-aware document printer; tree-shaken away when unused

## Error Handling

The library throws typed errors you can catch and inspect:

```typescript
import { FormulaError, LexerError, ParseError } from '@jetstreamapp/sf-formula-parser';

try {
  evaluateFormula('IF(', { record: {} });
} catch (e) {
  if (e instanceof ParseError) {
    // syntax error
  } else if (e instanceof FormulaError) {
    // runtime evaluation error
  }
}
```

## License

MIT
