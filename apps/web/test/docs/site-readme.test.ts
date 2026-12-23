// F-726 task 5: where the README starts on the site, as nf-docs 0.4.0 reads it.
import { describe, expect, it } from "vitest";
import { readmeStart } from "../../src/docs/site-readme";

/** The text with what the site leaves out cut off. */
const shown = (text: string) => text.slice(readmeStart(text));

describe("F-726 readmeStart", () => {
  it.each([
    ["badges", "# T\n\n[![CI](a)](b)\n![logo](c)\n> x\n", "> x\n"],
    ["alert and badge lines", "# T\n[!NOTE]\nA badge.\n\nBody\n", "Body\n"],
    ["a heading after text", "intro\n\n# T\nBody\n", "Body\n"],
    ["an HTML h1", '<h1 align="center">\n  T\n</h1>\n\nBody\n', "Body\n"],
    ["a one-line HTML h1", "<H1>T</H1>\nBody\n", "Body\n"],
    ["a setext heading", "T\n===\n\nBody\n", ""],
    ["no heading", "Body\n\n## Sub\n", ""],
    ["a hash inside a fence", "```sh\n# run\nls\n```\n", "ls\n```\n"],
    ["CRLF", "# T\r\n\r\nBody\r\n", "Body\r\n"],
    ["nothing after the title", "# T\n\n", ""],
  ])("F-726 UX-82: readmeStart follows nf-docs: %s", (_, text, want) => {
    expect(shown(text)).toBe(want);
  });
});
