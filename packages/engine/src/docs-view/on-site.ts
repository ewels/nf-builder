// Which process inputs and outputs nf-docs 0.4.0 puts in its tables (F-726, UX-82): it reads them from the language
// server's hover with regexes, so wrapped types, plain legacy inputs and whatever follows a record are lost.
// `test/docs-view/on-site.test.ts` checks these rules against a recorded nf-docs run.

/** A typed input, record field or output is shown when its type is one word; an unknown one counts as shown. */
export const typedTypeOnSite = (type: string): boolean =>
  type === "" || /^\w+$/.test(type);

/** A legacy input line: a `tuple`, `path '<pattern>'` or `stdin`. */
export const legacyInputOnSite = (qualifier: string, arg: string): boolean =>
  qualifier === "tuple" ||
  qualifier === "stdin" ||
  (qualifier === "path" && /^['"]/.test(arg));
