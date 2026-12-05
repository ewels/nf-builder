// F-701 step 2: axe reports no WCAG 2.0, 2.1 or 2.2 A or AA violation on the main screens, in both schemes (QA-10, QA-14,
// ADR 0105). The canvas drawing is exempt from colour contrast only.
import { test } from "@playwright/test";
import { expectNoAxeViolations, MAIN_SCREENS } from "./a11y.ts";
import { SCHEMES } from "./design.ts";
import { resize, WIDE } from "./read-only.ts";

for (const screen of MAIN_SCREENS)
  for (const scheme of SCHEMES)
    test(`F-701 step 2 QA-14 QA-10: axe reports no violations on ${screen.name} (${scheme})`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== "chromium", "one browser is enough");
      await page.emulateMedia({ colorScheme: scheme });
      await resize(page, WIDE);
      await screen.open(page);
      await expectNoAxeViolations(page, screen.name);
    });
