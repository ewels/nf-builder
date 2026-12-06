import { describe, expect, it } from "vitest";
import { formatOpened, projectLine } from "../src/project/opened";
import type { ProjectMeta } from "../src/workspace/types";

const now = new Date(2026, 11, 6, 12, 0, 0);
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const meta = (openedAt: number): ProjectMeta => ({
  id: "a",
  name: "A",
  languageVersion: "26.10",
  createdAt: 1,
  updatedAt: 1,
  openedAt,
});

describe("F-714 project rows", () => {
  it('F-714 step 2 UX-60: formatOpened reads Opened 10 minutes ago, Opened yesterday, and Opened 2 Dec 2026 after a week; projectLine adds "· 14 files", "· 1 file", or nothing while unknown', () => {
    const at = now.getTime();
    expect(formatOpened(at, now)).toBe("Opened just now");
    expect(formatOpened(at - 10 * MINUTE, now)).toBe("Opened 10 minutes ago");
    expect(formatOpened(at - DAY, now)).toBe("Opened yesterday");
    expect(formatOpened(at - 6 * DAY, now)).toBe("Opened 6 days ago");
    expect(
      formatOpened(new Date(2026, 11, 2, 9).getTime() - 7 * DAY, now),
    ).toBe("Opened 25 Nov 2026");
    expect(
      formatOpened(
        new Date(2026, 11, 2, 9).getTime() - 7 * DAY,
        new Date(2026, 11, 10),
      ),
    ).toBe("Opened 25 Nov 2026");
    expect(
      formatOpened(new Date(2026, 11, 2).getTime(), new Date(2027, 0, 20)),
    ).toBe("Opened 2 Dec 2026");
    const m = meta(at - 10 * MINUTE);
    expect(projectLine(m, 14, now)).toBe("Opened 10 minutes ago · 14 files");
    expect(projectLine(m, 1, now)).toBe("Opened 10 minutes ago · 1 file");
    expect(projectLine(m, 0, now)).toBe("Opened 10 minutes ago · 0 files");
    expect(projectLine(m, undefined, now)).toBe("Opened 10 minutes ago");
  });
});
