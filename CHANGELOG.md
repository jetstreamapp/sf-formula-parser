# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Changed

- The bundled RE2JS moves from 2.11.0 to 2.13.0, picking up its fixes for recursion in pattern factoring and for case-folded character ranges. This affects `REGEX` only.

## [3.0.0] - 2026-12-13

### Breaking Changes

- `REGEX` now uses bundled RE2JS for full-string matching. Lookarounds, backreferences and other unsupported patterns throw `FormulaError`.
- Parsing, walking, evaluation and formatting reject excessive input, nesting, work and output. See the README for limits.
- `HYPERLINK` and `IMAGE` escape HTML and reject unsupported URLs and link targets. `HYPERLINK` accepts HTTP(S), `mailto:`, `tel:` and relative URLs; `IMAGE` accepts HTTP(S) and relative URLs. `JSENCODE` also escapes markup characters and Unicode line separators.
- `HYPERLINK` escapes its label, so nested markup such as `HYPERLINK(url, IMAGE(...))` or a label containing `BR()` is now shown as text.
- `FunctionContext` has required `chargeRegex` and `resolvePrior` members. Code that builds a `FunctionContext` by hand must supply them.
- With a schema, `PRIORVALUE` returns the prior value typed like the current one: a date, datetime or time string becomes that value, a field missing from the schema throws, and a picklist field must go through `TEXT()` or `ISPICKVAL()`, so `PRIORVALUE(Status) = "Open"` now throws. Without a schema it is unchanged.

### Security

- Restrict the release job to the main branch and check `SUBSTITUTE` output size before allocation.
- **The release workflow validates its inputs before any credential is created.** The `version`
  input was passed to release-it as a bare argument, and release-it runs `--hooks.*=<command>`
  options in a shell, so anyone able to dispatch the workflow could run commands with the release
  token. The input must now be `auto`, `major`, `minor`, `patch` or `x.y.z`, and is passed as
  `--increment=<value>`. The workflow also refuses to run from any ref but the default branch.

### Fixed

- **`npm run release` releases the commit it verified.** The branch could move while the
  confirmation prompt was open, and the workflow would then publish the newer commit under a
  version derived from the older changelog. The branch is now re-checked after the prompt and the
  commit is passed to the workflow, which fails if the branch has moved past it.
- **`npm run release` watches its own run.** It took the newest run that appeared after
  dispatching, which could be someone else's. Each dispatch now carries a correlation id that is
  shown in the run name and matched exactly. Releases are also limited to one at a time.
- **Years 1 to 99 are no longer shifted into 1901 to 1999.** `DATE(50, 1, 1)`, `DATEVALUE("0050-01-01")`
  and `DATETIMEVALUE` returned a date in 1950, and date functions applied to such a date
  (`ADDMONTHS`, `DATEVALUE` of a datetime, `ISOWEEK`, `DAYOFYEAR`) shifted it too. `DATEVALUE` and
  `DATETIMEVALUE` now reject year 0, as `DATE` already did.
- **Schema date, datetime and time fields no longer turn an impossible value into a different one.**
  A record value such as `2024-02-31`, `2024-01-15 24:00:00` or the time `25:00:00` was rolled over
  into another date or time, and a time with trailing text was accepted. Such values are now left
  as the string they were, the same as any other text that is not a date or time.
- **A schema datetime without a time zone is read as UTC.** `2024-01-15T10:00:00` was read in the
  host's local time zone, so the result depended on where the code ran and differed from the same
  value written as `2024-01-15 10:00:00`.
- **`ISCHANGED` compares by value.** Unchanged date, datetime, time and geolocation fields were
  reported as changed whenever the current and prior records held separate objects, and with a
  schema so was every unchanged picklist, and every date or time supplied as a string. The prior
  value is now given the same schema typing as the current one before comparing.
- **`TEXT` of a date before the year 1000 pads the year to four digits**, so `TEXT(DATE(50, 1, 1))` is
  `0050-01-01` and reads back through `DATEVALUE`.
- **`npm run verify:formulas` exits non-zero when verification did not happen.** A Salesforce CLI
  error, an Apex compile error, a formula with no result from Salesforce or an unexpected failure
  used to end in a report and a successful exit.
- **The generated verification Apex encodes formulas and descriptions safely.** A multiline formula
  or description produced Apex that did not compile. Test ids are restricted to letters, digits,
  `_` and `-`, and must be unique.
- **A heading inside a fenced code block or HTML comment in `[Unreleased]` is no longer read as a
  changelog section**, so an entry that shows a heading in an example cannot change the bump. An
  unclosed fence or comment is an error.

## [2.2.4] - 2026-11-21

### Changed

- **Resolved the new `npm audit` and Dependabot advisories** — no code changes were needed. In the
  root, `release-it` moves to `^21.1.2`, which pulls in `undici` 7.30.1 (eight advisories including
  GHSA-xjj6-f33q-929c), and the lockfile picks up `ip-address` 10.7.5 (GHSA-rxp7-6hxx-x8q5). The
  docs site's `serialize-javascript` override rises to `^7.1.3` (GHSA-m5mm-p8h7-m29v), and its
  lockfile refresh patches `fast-uri`, `follow-redirects`, `joi`, `body-parser` and `qs`. `deepmerge`
  and `minimatch` in the docs site remain flagged with no usable patched release

## [2.2.3] - 2026-10-31

### Fixed

- **`LPAD` / `RPAD` no longer hang on an empty pad string** — `LPAD("a", 5, "")`, or a pad taken from
  a record field that is empty, looped forever because the loop appended nothing on each pass. A
  blank pad string now behaves like an omitted one (a single space), matching how a null pad string
  was already treated. A security scan found this one; it blocked the evaluating thread permanently
  from a tiny input
- **`LPAD` / `RPAD` cap the result length at 65,536 characters** — the requested length was used
  unbounded, so a formula or numeric field of `1e9` (or `Infinity`) tried to build a string of that
  size and could exhaust memory. A longer request now throws a `FormulaError`. Results up to the cap
  are unchanged
- **`formatFormula` no longer stalls on a string literal or comment with a very long run of spaces
  or tabs** — the trailing-whitespace trim used a regular expression that is quadratic on such a
  chunk (a 200 KB literal took over twenty seconds). It is now a single backward scan
- **`formatFormula` flattens long same-precedence operator chains in linear time** — `printBinary`
  prepended to two arrays on every step; it now appends and reverses once. Output is identical

### Changed

- **Resolved every fixable `npm audit` advisory with `overrides`** — no code changes were needed.
  In the root, `basic-ftp` is pinned to `^6.2.3` under release-it: `get-uri` still accepts only
  5.x, and 6.2.1 is the first release with the directory-listing ReDoS fix (GHSA-c475-qrg2-pj4r),
  with 6.2.2 and 6.2.3 closing two further advisories. In the docs site, `tinypool` moves to 2.x,
  `serialize-javascript` to 7.x, `postcss-selector-parser` to 7.x and `uuid` to 11.x, and the
  `minimatch` and `yaml` releases that `docusaurus-plugin-llms` pins exactly move to their patched
  versions. Each major jump either only drops old Node versions or is the same bump the upstream
  consumer has already taken, and the built site is byte-for-byte identical. `braces` and
  `sprintf-js` still have no patched release and stay flagged. The overrides and the conditions
  for removing them are recorded in `AGENTS.md`

## [2.2.2] - 2026-10-10

### Changed

- **Upgraded dependencies** — Vitest 5.0.3, `@types/node` 26.6.4, oxfmt 0.72, oxlint 1.87 and
  release-it 21.1.1 in the root; `@jetstreamapp/soql-parser-js` 8.1.1 and `docusaurus-plugin-llms`
  0.6.1 in the docs site, with every transitive dependency brought to the newest version its parent
  allows. No code changes were needed. The advisories `npm audit` still reports have no in-range
  fix: in the root a new `basic-ftp` ReDoS advisory covers every release `get-uri` accepts, and in
  the docs site each fix is either a major that Docusaurus 3.10 has not taken, a version
  `docusaurus-plugin-llms` pins exactly, or, for `braces` and `sprintf-js`, not published at all

## [2.2.1] - 2026-09-26

### Changed

- **Replaced Prettier with [oxfmt](https://oxc.rs/docs/guide/usage/formatter.html) and added
  [oxlint](https://oxc.rs/docs/guide/usage/linter) as the project linter** — the repository had no
  linter at all. Settings live in `.oxfmtrc.json` and `.oxlintrc.json`, with `npm run format`,
  `format:check`, `lint` and `lint:fix`. oxlint runs the `correctness`, `suspicious` and `perf`
  categories as errors across the `typescript`, `unicorn`, `oxc`, `import` and `vitest` plugins.
  `style` and `pedantic` stay off: oxfmt already owns layout, and the remainder asks for the code to
  be restructured rather than pointing at defects. Rules that genuinely misfire are disabled in
  narrowly scoped `overrides` with the reason recorded inline
- **The `pre-commit` hook blocks a commit when staged files are unformatted or fail lint**, running
  both checks so one attempt reports everything to fix. `npm install` wires it up by pointing
  `core.hooksPath` at `.githooks/`. Emergency bypass: `git commit --no-verify`
- **CI now gates on `format:check`, `lint` and `typecheck`** alongside the tests and build, since the
  pre-commit hook can be bypassed. CI also runs on pushes to `main` and on pull requests rather than
  on every push
- **A `Changelog` workflow requires an `[Unreleased]` entry on pull requests that touch published
  code.** That section decides the version, so a change nobody wrote down was previously only
  noticed at release time, after the bump had been derived. It fails when `CHANGELOG.md` is
  untouched, then runs `scripts/derive-increment.mjs` so a file edited without a real entry fails
  too. The `skip-changelog` label opts out
- **The release version is derived from the changelog headings alone.** The previous rule scanned the
  `[Unreleased]` body for a `BREAKING` marker, which fires on ordinary prose, and mapped
  `### Removed` to a minor. `scripts/derive-increment.mjs` now reads only `### ` headings —
  `Breaking Changes` is a major, `Added`/`Deprecated` a minor, `Changed`/`Removed`/`Fixed`/`Security`
  a patch — and an unrecognized heading is an error rather than a guess, because guessing risks
  publishing a breaking change as a patch. `npm run release` starts a release from the terminal and
  `npm run release:increment` shows the reasoning; `release-it` moved behind `npm run release:ci`
- **The release workflow now matches the one in the Jetstream monorepo.** It authenticates with
  `client-id` rather than `app-id`, which the action marks deprecated with `Use 'client-id' instead`.
  **This needs a `CLIENT_ID` secret holding the GitHub App's client ID.** The commit identity is
  derived from the token rather than hardcoded — `app-slug` names the committer and the App's numeric
  user id forms the `<id>+<slug>[bot]@users.noreply.github.com` address GitHub links back to the App
  account, so release commits carry the bot's avatar. Every action is pinned to a commit SHA with the
  version in a trailing comment, because a tag can be repointed at new code and a SHA cannot
- **Tooling is now shared with [soql-parser-js](https://github.com/jetstreamapp/soql-parser-js)** —
  `scripts/derive-increment.mjs`, `scripts/release.mjs`, `.githooks/pre-commit` and the `ci`,
  `release` and `changelog` workflows are identical in both repositories, as are `.oxfmtrc.json` and
  `.claude/settings.json`
- **Upgraded dependencies** — TypeScript 7, Vitest 5, `@types/node` 26, and the latest esbuild, tsx,
  oxfmt, oxlint and release-it. `npm-run-all` was dropped in favour of chaining the build steps with
  `&&`, `prettier` and `vite` are gone, and `@types/node` and `@vitest/coverage-v8` were added so
  `npm run test:coverage` runs without prompting to install a provider. `vitest.config.ts` became
  `vitest.config.mts`, since it is ESM while the root package is CommonJS. The docs site moved to
  React 19.3 and `docusaurus-plugin-llms` 0.6
- **`npm run typecheck` in `docs/` passes.** TypeScript 7 removed `baseUrl`, which
  `@docusaurus/tsconfig` still sets, so `tsc` stopped at the config before checking any file. The docs
  `tsconfig.json` now unsets it and declares `paths` itself, adding one for
  `@jetstreamapp/sf-formula-parser` that mirrors the webpack alias serving the library from `../dist`
  — without it the playground's import of the library did not resolve
- **Enabled `isolatedDeclarations`, and `npm run typecheck` now covers `scripts/` as well as `src/`.**
  The source already satisfied `isolatedDeclarations`, so this only locks the property in — every
  export keeps an explicit type, which keeps declaration emit independent of type inference.
  `tsconfig.typecheck.json` duplicated the compiler options rather than extending `tsconfig.json`, so
  the two could drift, and its `include` left the TypeScript under `scripts/formula-verify/`
  unchecked — oxlint read those files but `tsc` never did
- **Documentation** — `AGENTS.md` gained sections on linting, the commit hook, types and releasing,
  and no longer tells contributors to run `yarn` in `docs/`, which has a `package-lock.json` and no
  `yarn.lock`. The `IFS`, `CASE` and `DISTANCE` examples in the function reference were run through
  `formatFormula`, so they now show the same layout and upper-cased keywords the formatter produces

### Fixed

- Removed dead code found by the new linter: an unused `formatDate` helper and an unused `toNumber`
  import, plus an unused local in the `Date + Date` error path of the evaluator. No behavior change —
  the error message for adding two dates already reported only the right-hand operand's type
- The `basic-ftp` version pin was declared under `resolutions`, a Yarn field that npm ignores, so it
  was never applied. The pin is gone rather than moved to `overrides`: the `release-it` dependency
  chain now requires `basic-ftp@^5.3.1` on its own, and the pinned `5.2.1` is itself affected by
  three high-severity advisories, so forcing it would reintroduce them
- `files` in `package.json` listed `LICENSE.txt`, but the file is named `LICENSE`, so the entry
  matched nothing. The license still shipped — npm always includes it — but the manifest now names
  the file that exists

## [2.2.0] - 2026-08-16

### Added

- **`formatFormula(formula, options?)`** — Prettier-style formatter for formulas. Normalizes whitespace and upper-cases function names and keywords (`TRUE`, `FALSE`, `NULL`, `NOT`) while preserving parentheses, comments, and string/number literals exactly as written; the output always parses to the same AST as the input. Calls that exceed `printWidth` (default `80`) break one argument per line, `CASE`/`IFS` value–result pairs stay together, and long operator chains break after each operator. Options: `printWidth`, `tabWidth`, `useTabs`
- **`formatAST(node, options?)`** — print an `ASTNode` back to formula source with the same layout rules, inserting only the parentheses required by operator precedence
- _Internal:_ the lexer can now preserve comments and tokens carry source offsets, and the formula grammar is shared by the AST and formatter parsers — groundwork for the formatter, with no change to the public API
- `"sideEffects": false` in `package.json` so bundlers can tree-shake unused exports (such as the formatter)

## [2.1.2] - 2026-08-06

### Removed

- Removed the GitHub Pages docs deployment from the release pipeline — documentation at https://sf-formula-parser.dev is now built and hosted by Cloudflare Pages

## [2.1.1] - 2026-06-10

### Security

- Updated dependencies to latest versions to resolve security vulnerabilities

## [2.1.0] - 2026-03-25

### Fixed

- **Schema-based type coercion for date/datetime/time fields** — when a schema is provided, field values stored as strings in the record (e.g., `"2024-01-15T12:00:00.000Z"` for a datetime field) are now automatically coerced to their proper types (`Date` for date/datetime, `SfTime` for time). Previously, operators like `+` would see two strings and concatenate instead of enforcing type rules (e.g., `CreatedDate + CreatedDate + "test"` returned a concatenated string instead of throwing an error)
- **Date-only values preserved through arithmetic** — date-only field values (e.g., `"2026-03-24"`) are now correctly treated as date-only even when the schema declares `datetime`. Date arithmetic (`Date + Number`) preserves date-only status, and datetime arithmetic (`DateTime + Number`) preserves the datetime marker on the result

## [2.0.0] - 2026-03-24

### Added

- **Return type validation** — new optional `returnType` field on `EvaluationOptions` validates the formula result matches the declared type (`number`, `string`, `boolean`, `date`, `datetime`, `time`). Throws a descriptive `FormulaError` on mismatch
- **Schema-aware validation** — new optional `schema` field on `EvaluationOptions` accepts Salesforce `describeSObject().fields` directly for:
  - Field existence validation (throws "Field X does not exist" instead of returning null)
  - Picklist/multipicklist field restrictions (matches Salesforce behavior — picklist fields only allowed in TEXT, ISPICKVAL, CASE, ISBLANK, ISNULL, NULLVALUE, BLANKVALUE, INCLUDES, ISCHANGED, PRIORVALUE)
  - **Related object and global schema** — pass `Record<string, FieldSchema[]>` to validate fields on related objects (e.g., `Account.Name`) and globals (e.g., `$User.FirstName`). Use `'$record'` key for root object, relationship names for related objects, `$`-prefixed names for globals
- **New exported types** — `FormulaReturnType`, `FieldSchema`, `SalesforceFieldType`, `FormulaType`, `SchemaInput`, `toFormulaType()`
- **Argument count validation** — all 70+ functions now validate argument counts with descriptive error messages matching Salesforce format
- **GEOLOCATION range validation** — latitude must be [-90, 90], longitude must be [-180, 180]
- **SfTime - Number subtraction** — `Time - Number` now works (was missing, only Time + Number was supported)

### Fixed

- **Strict operator type checking** — arithmetic operators (`+`, `-`, `*`, `/`, `^`) now reject boolean and string operands, matching Salesforce behavior
- **Date + Date rejection** — `Date + Date` and `DateTime + DateTime` now throw, matching Salesforce
- **Unary operator type checking** — unary `-`/`+` require Number, `!`/`NOT` require Boolean
- **Date/Time type guards in subtraction** — invalid combinations like `String - Date` now throw instead of returning null

### Changed

- Argument count error messages standardized to Salesforce format: "Incorrect number of parameters for function 'NAME()'. Expected N, received M"
- Date-time function validation uses strict equality (`!== N`) instead of minimum check (`< N`)

## [1.1.0]

### Added

- `extractFields(formula)` — extract field references from a formula string without evaluating
- `extractFieldsByCategory(formula)` — extract and categorize fields by `$`-prefix (objectFields, globals, customMetadata, customLabels, customSettings, customPermissions)
- `walkAST(node, visitor)` — generic AST walker utility
- docusaurus-plugin-llms for enhanced documentation support

## [1.0.0]

### Added

- Initial release
- Lexer, parser (Pratt), and tree-walking evaluator
- 90+ Salesforce formula functions across 4 categories
  - Logical: IF, IFS, CASE, AND, OR, NOT, ISBLANK, ISNULL, ISNUMBER, BLANKVALUE, NULLVALUE, IFERROR, ISCHANGED, ISNEW, ISCLONE, PRIORVALUE
  - Math: ABS, CEILING, FLOOR, MCEILING, MFLOOR, ROUND, TRUNC, MOD, MAX, MIN, EXP, LN, LOG, SQRT, PI, POWER, RAND, DISTANCE, GEOLOCATION
  - Text: BEGINS, BR, CASESAFEID, CONTAINS, FIND, GETSESSIONID, HTMLENCODE, HYPERLINK, IMAGE, INCLUDES, ISPICKVAL, JSENCODE, JSINHTMLENCODE, LEFT, LEN, LOWER, LPAD, MID, RIGHT, RPAD, SUBSTITUTE, TEXT, TRIM, UPPER, URLENCODE, VALUE, REGEX, CHR, ASCII, INITCAP
  - Date/Time: ADDMONTHS, DATE, DATEVALUE, DATETIMEVALUE, DAY, HOUR, MILLISECOND, MINUTE, MONTH, NOW, SECOND, TIMENOW, TIMEVALUE, TODAY, WEEKDAY, YEAR, ISOWEEK, ISOYEAR, DAYOFYEAR, UNIXTIMESTAMP, FROMUNIXTIME
- Salesforce-specific operator precedence (^ below \*, left-associative)
- Oracle three-valued null semantics
- Date/DateTime/Time arithmetic
- Field path resolution with related records and global variables
- Zero production dependencies
- 883 unit/integration tests
- Verified against live Salesforce org (47/47 FormulaEval API tests passing)
- Added documentation site

[Unreleased]: https://github.com/jetstreamapp/sf-formula-parser/compare/3.0.0...HEAD
[3.0.0]: https://github.com/jetstreamapp/sf-formula-parser/compare/2.2.4...3.0.0
[2.2.4]: https://github.com/jetstreamapp/sf-formula-parser/compare/2.2.3...2.2.4
[2.2.3]: https://github.com/jetstreamapp/sf-formula-parser/compare/2.2.2...2.2.3
[2.2.2]: https://github.com/jetstreamapp/sf-formula-parser/compare/2.2.1...2.2.2
[2.2.1]: https://github.com/jetstreamapp/sf-formula-parser/compare/2.2.0...2.2.1
[2.2.0]: https://github.com/jetstreamapp/sf-formula-parser/compare/2.1.2...2.2.0
[2.1.2]: https://github.com/jetstreamapp/sf-formula-parser/compare/2.1.1...2.1.2
[2.1.1]: https://github.com/jetstreamapp/sf-formula-parser/compare/2.1.0...2.1.1
[2.1.0]: https://github.com/jetstreamapp/sf-formula-parser/compare/2.0.0...2.1.0
