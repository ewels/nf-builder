/** Where to create a fine-grained token. A link only: never fetched (ADR 0117). */
export const TOKEN_PAGE_URL =
  "https://github.com/settings/personal-access-tokens/new?name=nf-builder&description=Sync%20Nextflow%20pipelines%20from%20nf-builder&contents=write&workflows=write&repository_creation=write";

/**
 * Why pasted text can't be a token, or null. Trims; refuses empty text, inner whitespace and anything
 * outside printable ASCII (the token goes in a header). Accepts fine-grained and classic tokens.
 * The messages never echo the text (QA-33).
 */
export function tokenProblem(text: string): string | null {
  const t = text.trim();
  if (t === "") return "Paste a token.";
  if (/\s/.test(t))
    return "A token has no spaces or line breaks. Paste only the token.";
  if (!/^[\x21-\x7e]+$/.test(t))
    return "A token uses only letters, digits and symbols from the ASCII set.";
  return null;
}
