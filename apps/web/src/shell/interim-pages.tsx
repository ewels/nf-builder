// F-720 and F-721 delete this file: until the editors are pages, these lead to today's tabs and dialogs (F-719, ADR 0131).
import type { JSX } from "react";
import { canvasStore, useWorkspace } from "../canvas/canvas-store";
import { useProjects } from "../project/project-store";
import { schemaStore } from "../schema/schema-store";
import { toast } from "../ui/toast-store";
import { openFilesView } from "./left-view";
import { PAGE_PATHS } from "./page-files";

type InterimPageName = keyof typeof PAGE_PATHS;

interface Route {
  readonly text: string;
  readonly label: string;
  run(): void;
}

const openPath = (path: string): void =>
  void canvasStore.getState().openPath(path);

async function createSchema(path: string): Promise<void> {
  const created = await schemaStore.getState().create(path);
  if (created !== "exists" && (created === null || !created.ok)) {
    toast({
      text: created?.message ?? "Open a project to create the schema.",
      tone: "error",
      key: "create-schema",
    });
    return;
  }
  openPath(path);
}

function route(
  page: InterimPageName,
  present: boolean,
  showDialog: (dialog: { kind: "add-metro" | "add-docs" }) => void,
): Route {
  const path = PAGE_PATHS[page];
  const files = { label: "Open files", run: openFilesView };
  switch (page) {
    case "params":
      return present
        ? {
            text: "The parameters open in a tab on the Workflow page.",
            label: "Open parameters",
            run: () => openPath(path),
          }
        : {
            text: "This project has no parameter schema yet.",
            label: "Create schema",
            run: () => void createSchema(path),
          };
    case "samplesheets":
      return present
        ? {
            text: "The samplesheet schema opens in a tab on the Workflow page.",
            label: "Open samplesheet",
            run: () => openPath(path),
          }
        : {
            text: "This project has no samplesheet schema. That is fine if it doesn't read a samplesheet.",
            ...files,
          };
    case "config":
      return present
        ? {
            text: "The configuration opens in a tab on the Workflow page.",
            label: "Open configuration",
            run: () => void canvasStore.getState().openFile(path),
          }
        : { text: "This project has no nextflow.config.", ...files };
    case "metro":
      return present
        ? {
            text: "The metro map opens in a tab on the Workflow page.",
            label: "Open metro map",
            run: () => openPath(path),
          }
        : {
            text: "This project has no metro map yet.",
            label: "Add metro map…",
            run: () => showDialog({ kind: "add-metro" }),
          };
    case "docs":
      return present
        ? {
            text: "The docs workflow opens in a tab on the Workflow page.",
            label: "Open docs workflow",
            run: () => openPath(path),
          }
        : {
            text: "This project doesn't publish a docs site yet.",
            label: "Add docs publishing…",
            run: () => showDialog({ kind: "add-docs" }),
          };
  }
}

export default function InterimPage({
  page,
}: {
  readonly page: InterimPageName;
}): JSX.Element {
  const present = useWorkspace(
    (s) => s.summary?.files.some((f) => f.path === PAGE_PATHS[page]) === true,
  );
  const stored = useProjects((s) => s.status.current !== null);
  const showDialog = useProjects((s) => s.showDialog);
  const to = route(page, present, showDialog);
  return (
    <div className="page-column interim-page">
      <p>{to.text}</p>
      {/* one element whatever it does, so focus returns to it after a dialog */}
      <button
        type="button"
        className="btn btn-secondary"
        disabled={!stored}
        onClick={() => to.run()}
      >
        {to.label}
      </button>
    </div>
  );
}
