import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MoveDialog } from "../src/files/move-dialog";

const html = (check: (folder: string) => string | null = () => null) =>
  renderToStaticMarkup(
    <MoveDialog
      path="modules/local/a/main.nf"
      folders={["modules", "modules/local", "modules/local/a", "docs"]}
      check={check}
      onSubmit={async () => null}
      onClose={() => undefined}
    />,
  );

describe("F-313 move dialog", () => {
  it("F-313: it lists the top of the project and every folder, the current folder disabled", () => {
    const out = html();
    expect(out).toContain(">Move main.nf<");
    expect(out).toContain("Top of the project");
    for (const f of ["modules/local/", "docs/"]) expect(out).toContain(f);
    const current =
      /<div role="option"[^>]*data-value="modules\/local\/a"[^>]*>/.exec(
        out,
      )?.[0];
    expect(current).toContain('aria-disabled="true"');
    expect(
      /<div role="option"[^>]*data-value="docs"[^>]*>/.exec(out)?.[0],
    ).not.toContain("aria-disabled");
  });

  it("F-313: a clash shows inline and disables Move", () => {
    const out = html((folder) =>
      folder === "" ? "main.nf already exists." : null,
    );
    // the first enabled folder is chosen at first, so its problem shows at once
    expect(out).toContain('role="alert"');
    expect(out).toContain("main.nf already exists.");
    expect(out).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
  });

  it("F-313 ADR-0055: .nf-builder/ is not offered as a destination", () => {
    const out = renderToStaticMarkup(
      <MoveDialog
        path="README.md"
        folders={["docs", ".nf-builder"]}
        check={() => null}
        onSubmit={async () => null}
        onClose={() => undefined}
      />,
    );
    expect(out).toContain("docs/");
    expect(out).not.toContain(".nf-builder");
  });
});
