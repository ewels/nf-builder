import type { JSX, KeyboardEvent, MouseEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { canvasStore, useWorkspace } from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import {
  MARKDOWN_PREVIEW_MARKER,
  PROJECT_IMAGE_ATTRIBUTE,
  projectLinkOf,
  renderMarkdown,
} from "./render-markdown";

/** Swaps each project `.svg` placeholder for the file shown through a `blob:` URL; returns the URLs to revoke (F-607). */
async function showProjectImages(
  container: HTMLElement,
  isCurrent: () => boolean,
): Promise<string[]> {
  const urls: string[] = [];
  for (const placeholder of container.querySelectorAll(
    `[${PROJECT_IMAGE_ATTRIBUTE}]`,
  )) {
    const path = placeholder.getAttribute(PROJECT_IMAGE_ATTRIBUTE) ?? "";
    try {
      const text = await getEngine().readFile(path);
      if (!isCurrent()) break;
      if (text === null) continue;
      const url = URL.createObjectURL(
        new Blob([text], { type: "image/svg+xml" }),
      );
      urls.push(url);
      const img = placeholder.ownerDocument.createElement("img");
      img.src = url;
      img.alt = (placeholder.textContent ?? "").replace(/^\[|\]$/g, "");
      placeholder.replaceWith(img);
    } catch {
      // the placeholder stays
    }
  }
  return urls;
}

type PreviewState = "loading" | "ready" | "unavailable";

/**
 * The sanitised preview of a Markdown file (F-605, FI-30, QA-31). It holds its own file's text while mounted, as an
 * editor model does (AR-30, ADR 0048), and imports nothing from `code/`, so Preview never loads Monaco.
 */
export default function MarkdownPreview({
  path,
  onStatus,
}: {
  readonly path: string;
  readonly onStatus: (text: string) => void;
}): JSX.Element {
  const container = useRef<HTMLElement>(null);
  const [state, setState] = useState<PreviewState>("loading");
  const [message, setMessage] = useState("");
  // the newest read wins: a result of an older read, or of another project, is dropped
  const reads = useRef(0);
  const blobUrls = useRef<string[]>([]);
  const revokeImages = useRef(() => {
    for (const url of blobUrls.current) URL.revokeObjectURL(url);
    blobUrls.current = [];
  });
  const session = useRef(canvasStore.getState().session);
  const lastChange = useWorkspace((s) => s.lastChange);
  const revision = lastChange?.paths.includes(path) ? lastChange.revision : 0;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `revision` re-reads the file after an edit to it
  useEffect(() => {
    const read = ++reads.current;
    const mine = session.current;
    void (async () => {
      try {
        const text = await getEngine().readFile(path);
        if (
          read !== reads.current ||
          mine !== canvasStore.getState().session ||
          container.current === null
        )
          return;
        if (text === null) {
          container.current.replaceChildren();
          setMessage(`${path} is not in the project.`);
          setState("unavailable");
          return;
        }
        revokeImages.current();
        container.current.replaceChildren(renderMarkdown(text, { path }));
        setState("ready");
        const urls = await showProjectImages(
          container.current,
          () =>
            read === reads.current && mine === canvasStore.getState().session,
        );
        if (read === reads.current) blobUrls.current = urls;
        else for (const url of urls) URL.revokeObjectURL(url);
      } catch (error) {
        if (
          read !== reads.current ||
          mine !== canvasStore.getState().session ||
          container.current === null
        )
          return;
        container.current.replaceChildren();
        setMessage(
          `The preview couldn't be shown: ${error instanceof Error ? error.message : String(error)}`,
        );
        setState("unavailable");
      }
    })();
  }, [path, revision]);

  useEffect(
    () => () => {
      reads.current++;
      revokeImages.current();
    },
    [],
  );

  const open = (target: string) => {
    void canvasStore
      .getState()
      .openPath(target)
      .then((outcome) =>
        onStatus(
          outcome === "missing" ? `${target} is not in this project.` : "",
        ),
      );
  };
  const follow = (
    event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>,
  ) => {
    const target = projectLinkOf(event.target);
    if (target === null) return;
    event.preventDefault();
    open(target);
  };

  return (
    <>
      {state === "unavailable" ? (
        <p className="muted" role="alert">
          {message}
        </p>
      ) : null}
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: one delegated handler for the project links inside the rendering */}
      <article
        ref={container}
        className="markdown-preview"
        aria-label={`Preview of ${path}`}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so the preview scrolls by keyboard (QA-10)
        tabIndex={0}
        data-preview-state={state}
        data-marker={MARKDOWN_PREVIEW_MARKER}
        hidden={state === "unavailable"}
        onClick={follow}
        onKeyDown={(event) => {
          if (event.key === "Enter") follow(event);
        }}
      />
    </>
  );
}
