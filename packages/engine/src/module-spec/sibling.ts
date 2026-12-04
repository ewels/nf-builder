/** A module's meta.yml (F-604, FI-20): the basename is exactly `meta.yml`, wherever the file is. */
export const isModuleSpecPath = (path: string): boolean =>
  path.slice(path.lastIndexOf("/") + 1) === "meta.yml";

/** The folder of a meta.yml's `main.nf`: the sibling script. */
export const siblingScript = (path: string): string =>
  path.includes("/")
    ? `${path.slice(0, path.lastIndexOf("/"))}/main.nf`
    : "main.nf";
