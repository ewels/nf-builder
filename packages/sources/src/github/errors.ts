export type GithubErrorKind =
  | "invalid-input"
  | "not-found"
  | "no-such-ref"
  | "empty"
  | "rate-limited"
  | "refused"
  | "truncated"
  | "network"
  | "download"
  | "incomplete"
  | "unexpected"
  | "aborted"
  | "unauthorized"
  | "no-write-access"
  | "workflow-permission"
  | "not-fast-forward"
  | "ref-exists"
  | "rejected"
  | "repo-exists"
  | "repo-create-refused";

export interface GithubErrorDetail {
  readonly host?: "api" | "raw";
  readonly status?: number | null;
  readonly resetAt?: number | null;
  readonly retryAfterSeconds?: number | null;
  readonly path?: string | null;
  readonly authenticated?: boolean;
  readonly remoteMessage?: string | null;
  readonly remoteField?: string | null;
}

export class GithubError extends Error {
  readonly kind: GithubErrorKind;
  readonly host: "api" | "raw";
  readonly status: number | null;
  /** Epoch milliseconds when the primary rate limit resets. */
  readonly resetAt: number | null;
  readonly retryAfterSeconds: number | null;
  readonly path: string | null;
  /** The request carried a token or was authenticated by a proxy. */
  readonly authenticated: boolean;
  /** GitHub's own words for a refused write (kind "rejected" only), with the token removed by the client. Never part of `message`. */
  readonly remoteMessage: string | null;
  /** The request field GitHub's first `errors[]` entry names (kind "rejected" only), e.g. "name". */
  readonly remoteField: string | null;

  constructor(
    kind: GithubErrorKind,
    message: string,
    detail: GithubErrorDetail = {},
  ) {
    super(message);
    this.name = "GithubError";
    this.kind = kind;
    this.host = detail.host ?? "api";
    this.status = detail.status ?? null;
    this.resetAt = detail.resetAt ?? null;
    this.retryAfterSeconds = detail.retryAfterSeconds ?? null;
    this.path = detail.path ?? null;
    this.authenticated = detail.authenticated ?? false;
    this.remoteMessage = detail.remoteMessage ?? null;
    this.remoteField = detail.remoteField ?? null;
  }
}

const number = (res: Response, header: string): number | null => {
  const value = res.headers.get(header);
  if (value === null || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** ADR 0009, IO-14: what a non-2xx response means. */
export function errorFromResponse(
  res: Response,
  host: "api" | "raw",
  path: string | null = null,
  authenticated = false,
): GithubError {
  const status = res.status;
  const detail = { host, status, path, authenticated };
  if (host === "raw") {
    if (status === 429)
      return new GithubError(
        "rate-limited",
        "GitHub is limiting downloads.",
        detail,
      );
    return new GithubError("download", `HTTP ${status}`, detail);
  }
  if (status === 401)
    return new GithubError(
      "unauthorized",
      "GitHub didn't accept the token.",
      detail,
    );
  if (status === 403 || status === 429) {
    const reset = number(res, "x-ratelimit-reset");
    if (number(res, "x-ratelimit-remaining") === 0)
      return new GithubError("rate-limited", "Rate limit used up.", {
        ...detail,
        resetAt: reset === null ? null : reset * 1000,
        retryAfterSeconds: number(res, "retry-after"),
      });
    return new GithubError("refused", "GitHub refused the request.", {
      ...detail,
      retryAfterSeconds: number(res, "retry-after"),
    });
  }
  if (status === 404) return new GithubError("not-found", "Not found.", detail);
  if (status === 409)
    return new GithubError("empty", "Empty repository.", detail);
  if (status === 422)
    return new GithubError("no-such-ref", "No such ref.", detail);
  return new GithubError("unexpected", `HTTP ${status}`, detail);
}

export type WriteCall =
  | "blob"
  | "tree"
  | "commit"
  | "update-ref"
  | "create-ref"
  | "create-repo";

const messageOf = (body: unknown): string => {
  const m = (body as { message?: unknown } | null)?.message;
  return typeof m === "string" ? m.slice(0, 300) : "";
};

/** GitHub's `errors[].message` texts of a write answer, each capped like `message`. */
export const errorMessagesOf = (body: unknown): string[] => {
  const errors = (body as { errors?: unknown } | null)?.errors;
  if (!Array.isArray(errors)) return [];
  return errors
    .map((e: unknown) => (e as { message?: unknown } | null)?.message)
    .filter((m): m is string => typeof m === "string")
    .map((m) => m.slice(0, 300));
};

/** ADR 0114 point 8, ADR 0118 point 5: what a non-2xx answer to a write means. GitHub's message only classifies; `message` comes from a fixed table (QA-33). */
export function errorFromWrite(
  res: Response,
  body: unknown,
  call: WriteCall,
  authenticated: boolean,
): GithubError {
  const status = res.status;
  const detail = { host: "api" as const, status, path: null, authenticated };
  const text = messageOf(body);
  const lower = text.toLowerCase();
  if (status === 401)
    return new GithubError(
      "unauthorized",
      "GitHub didn't accept the token.",
      detail,
    );
  if (status === 403 || status === 429) {
    const retryAfterSeconds = number(res, "retry-after");
    if (number(res, "x-ratelimit-remaining") === 0) {
      const reset = number(res, "x-ratelimit-reset");
      return new GithubError("rate-limited", "Rate limit used up.", {
        ...detail,
        resetAt: reset === null ? null : reset * 1000,
        retryAfterSeconds,
      });
    }
    if (retryAfterSeconds !== null || status === 429)
      return new GithubError("refused", "GitHub refused the request.", {
        ...detail,
        retryAfterSeconds,
      });
  }
  if (call === "create-repo") {
    const texts = [text, ...errorMessagesOf(body)];
    if (
      status === 422 &&
      texts.some((t) => t.toLowerCase().includes("already exists"))
    )
      return new GithubError(
        "repo-exists",
        "A repository with that name already exists.",
        detail,
      );
    if (status === 403 || status === 404)
      return new GithubError(
        "repo-create-refused",
        "The token can't create this repository.",
        detail,
      );
    if (status === 422) {
      const first = texts[1] ?? text;
      const errors = (body as { errors?: unknown } | null)?.errors;
      const entry = Array.isArray(errors)
        ? (errors.find(
            (e) =>
              typeof (e as { message?: unknown } | null)?.message === "string",
          ) as { field?: unknown } | undefined)
        : undefined;
      const named = entry?.field;
      return new GithubError("rejected", "GitHub rejected the repository.", {
        ...detail,
        remoteMessage: first === "" ? null : first,
        remoteField: typeof named === "string" ? named.slice(0, 40) : null,
      });
    }
  }
  if ([403, 404, 422].includes(status) && lower.includes("workflow"))
    return new GithubError(
      "workflow-permission",
      "The token needs the Workflows permission.",
      detail,
    );
  if (status === 403 || status === 404)
    return new GithubError(
      "no-write-access",
      "The token can't write to this repository.",
      detail,
    );
  if (status === 422) {
    // ADR 0118 point 5: any 422 on the fast-forward (not a fast-forward, a protected branch, a failed rule) is `not-fast-forward`; the
    // caller looks at the branch again to tell a moved head from a refusal, and either way offers a new branch
    if (call === "update-ref")
      return new GithubError(
        "not-fast-forward",
        "The branch moved on GitHub.",
        detail,
      );
    if (call === "create-ref" && lower.includes("already exists"))
      return new GithubError(
        "ref-exists",
        "The branch already exists.",
        detail,
      );
  }
  if (status >= 400 && status < 500)
    return new GithubError("rejected", "GitHub rejected the push.", {
      ...detail,
      remoteMessage: text === "" ? null : text,
    });
  return new GithubError("unexpected", `HTTP ${status}`, detail);
}
