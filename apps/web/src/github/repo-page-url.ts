// The linked repository's page on github.com (F-410, UX-63, ADR 0123): the View on GitHub links in Settings and on the GitHub page (ADR 0131).
import { repoUrl } from "../import/messages";

/**
 * The repository page at the branch the project tracks: `/tree/<ref>` with each ref segment percent-encoded and the `/`
 * between them kept, or the repository itself when the source follows the default branch (`ref` null). Null when `repo`
 * isn't a plain owner/name.
 */
export function repoPageUrl(repo: string, ref: string | null): string | null {
  const base = repoUrl(repo);
  if (base === null || ref === null || ref === "") return base;
  return `${base}/tree/${ref.split("/").map(encodeURIComponent).join("/")}`;
}
