import { describe, expect, it } from "vitest";
import { ANY_FOLDER, globMatches, globTokens } from "../src/index";

const match = (pattern: string, path: string) =>
  globMatches(globTokens(pattern, { extended: true }), path);
const basic = (pattern: string, path: string) =>
  globMatches(globTokens(pattern), path);

describe("glob matcher (UX-16, ADR-0130)", () => {
  it("UX-16 ADR-0130: ?, *, ** and **/ keep their meanings, and match the whole path", () => {
    expect(match("a?c", "abc")).toBe(true);
    expect(match("a?c", "a/c")).toBe(false);
    expect(match("*.nf", "main.nf")).toBe(true);
    expect(match("*.nf", "a/main.nf")).toBe(false);
    expect(match("**.nf", "a/main.nf")).toBe(true);
    expect(match("a/**/b", "a/b")).toBe(true);
    expect(match("a/**/b", "a/x/y/b")).toBe(true);
    expect(match("a", "ab")).toBe(false);
  });

  it("UX-16 ADR-0130: without extended, brackets, braces and backslashes are literal", () => {
    expect(basic("{a,b}", "{a,b}")).toBe(true);
    expect(basic("{a,b}", "a")).toBe(false);
    expect(basic("[a]", "[a]")).toBe(true);
    expect(basic("a\\b", "a\\b")).toBe(true);
  });

  it("UX-16 ADR-0130: character classes, negated classes and literal members", () => {
    expect(match("[abc]", "b")).toBe(true);
    expect(match("[abc]", "d")).toBe(false);
    expect(match("x[a-z]", "xq")).toBe(true);
    expect(match("x[a-z]", "x1")).toBe(false);
    for (const p of ["[!x]", "[^x]"]) {
      expect(match(p, "y"), p).toBe(true);
      expect(match(p, "x"), p).toBe(false);
      expect(match(p, "/"), p).toBe(false);
    }
    expect(match("[.-0]", "/")).toBe(false);
    expect(match("[]a]", "]")).toBe(true);
    expect(match("[!]a]", "]")).toBe(false);
    expect(match("[a-]", "-")).toBe(true);
    expect(match("[ab", "[ab")).toBe(true);
    expect(match("[]", "[]")).toBe(true);
  });

  it("UX-16 ADR-0130: a backslash makes the next character literal", () => {
    expect(match("\\*", "*")).toBe(true);
    expect(match("\\*", "a")).toBe(false);
    expect(match("\\{a,b}", "{a,b}")).toBe(true);
    expect(match("[\\]]", "]")).toBe(true);
    expect(match("a\\", "a\\")).toBe(true);
  });

  it("UX-16 ADR-0130: alternatives, nested, empty or holding other tokens", () => {
    expect(match("*.{nf,config}", "x.config")).toBe(true);
    expect(match("*.{nf,config}", "x.md")).toBe(false);
    expect(match("{a,b{c,d}}e", "bde")).toBe(true);
    expect(match("main{,_test}.nf", "main.nf")).toBe(true);
    expect(match("main{,_test}.nf", "main_test.nf")).toBe(true);
    expect(match("{src/**/,}x[0-9].{n?,[!a]*}", "src/a/b/x1.nf")).toBe(true);
    expect(match("{src/**/,}x[0-9].{n?,[!a]*}", "x2.md")).toBe(true);
  });

  it("UX-16 ADR-0130: unclosed or comma-less braces are literal", () => {
    expect(match("{a}", "{a}")).toBe(true);
    expect(match("{a}", "a")).toBe(false);
    expect(match("{*}", "{xy}")).toBe(true);
    expect(match("{a,b", "{a,b")).toBe(true);
    expect(match("{a,{b,c}", "{a,c")).toBe(true);
    expect(match("a}", "a}")).toBe(true);
    expect(match("a,b", "a,b")).toBe(true);
  });

  it("UX-16 ADR-0130: a folders token in front matches from any folder down", () => {
    const tokens = [ANY_FOLDER, ...globTokens("b/*.nf")];
    expect(globMatches(tokens, "b/x.nf")).toBe(true);
    expect(globMatches(tokens, "a/b/x.nf")).toBe(true);
    expect(globMatches(tokens, "ab/x.nf")).toBe(false);
  });

  it("UX-16 ADR-0130: many wildcards or alternatives finish quickly", () => {
    const path = "a".repeat(200);
    const start = Date.now();
    expect(match(`${"*a".repeat(30)}b`, path)).toBe(false);
    expect(match(`${"{a,b}".repeat(30)}c`, path)).toBe(false);
    expect(match(`${"{a,a}".repeat(30)}*`, path)).toBe(true);
    expect(Date.now() - start).toBeLessThan(500);
  });
});
