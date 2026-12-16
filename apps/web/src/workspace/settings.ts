// Remembered settings (ADR 0116, IO-15): the keys the `settings` store may hold and the shape of each value. Worker-safe:
// it must not import `@nf-builder/sources/github`.

export interface RememberedGithubAccount {
  readonly token: string;
  readonly login: string;
}

export interface Settings {
  readonly "github.account": RememberedGithubAccount;
}

export type SettingKey = keyof Settings;

/** The stored value if it has the right shape, else null: a malformed record reads as absent. */
export function parseSetting<K extends SettingKey>(
  key: K,
  value: unknown,
): Settings[K] | null {
  if (key === "github.account") {
    if (typeof value !== "object" || value === null) return null;
    const { token, login } = value as { token?: unknown; login?: unknown };
    if (typeof token !== "string" || token === "") return null;
    if (typeof login !== "string" || login === "") return null;
    return { token, login } as Settings[K];
  }
  return null;
}
