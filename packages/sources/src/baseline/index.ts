export type {
  BaselineEntry,
  BaselineMode,
  ChangeList,
  ManagedChange,
} from "./baseline.ts";
export {
  baselineFromTree,
  changeCount,
  diffBaseline,
  gitBlobSha,
  isManagedBaselinePath,
  newFileMode,
  storedBytes,
  validBaseline,
} from "./baseline.ts";
export { sha1Hex } from "./sha1.ts";
