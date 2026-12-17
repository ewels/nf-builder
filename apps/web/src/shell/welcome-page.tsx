// The connected welcome page (F-714, UX-60): the stored projects, their file counts, the clock the "Opened …" lines read
// from, and the dialogs the page opens.
import { type JSX, useEffect, useState } from "react";
import { githubSync, useGithubSync } from "../github/sync-store";
import { useProjects } from "../project/project-store";
import { WelcomeScreen } from "./welcome-screen";

const TICK_MS = 60_000;

export function WelcomePage({
  readOnly = false,
}: {
  readonly readOnly?: boolean;
}): JSX.Element {
  const projects = useProjects((s) => s.status.projects);
  const fileCounts = useProjects((s) => s.fileCounts);
  const loadFileCounts = useProjects((s) => s.loadFileCounts);
  const changeCounts = useGithubSync((s) => s.counts);
  const checkStorage = useProjects((s) => s.checkStorage);
  const showDialog = useProjects((s) => s.showDialog);
  const open = useProjects((s) => s.open);
  const welcomeFocus = useProjects((s) => s.welcomeFocus);
  const clearWelcomeFocus = useProjects((s) => s.clearWelcomeFocus);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  // the counts and the usage are read on arrival and when a project is added, removed or saved
  const changes = projects.map((p) => `${p.id}:${p.updatedAt}`).join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `changes` is the trigger
  useEffect(() => {
    void loadFileCounts();
    void githubSync().getState().loadCounts();
    void checkStorage();
  }, [changes, loadFileCounts, checkStorage]);
  // the heading takes the focus once (the screen does it when the flag is set), then the flag goes
  useEffect(() => {
    if (welcomeFocus) clearWelcomeFocus();
  }, [welcomeFocus, clearWelcomeFocus]);
  return (
    <WelcomeScreen
      projects={projects}
      fileCounts={fileCounts}
      changeCounts={changeCounts}
      now={now}
      onNew={(route) => showDialog({ kind: "new", route })}
      onOpen={(id) => void open(id).catch(() => undefined)}
      onDelete={(id) => showDialog({ kind: "delete", id })}
      onBackUpAll={() => showDialog({ kind: "export-all" })}
      onRestore={() => showDialog({ kind: "new", route: "restore" })}
      focusHeading={welcomeFocus}
      readOnly={readOnly}
    />
  );
}
