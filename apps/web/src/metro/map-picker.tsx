// The Metro map page's file picker, shown when the project has another metro map than the main one (F-724, UX-16).
import { METRO_MMD_PATH } from "@nf-builder/engine";
import type { JSX } from "react";
import { pageStore } from "../shell/page-store";
import { Select } from "../ui/select";
import "./metro.css";

export default function MapPicker({
  path,
  mainPresent,
  others,
}: {
  readonly path: string;
  readonly mainPresent: boolean;
  readonly others: readonly string[];
}): JSX.Element {
  return (
    <Select
      aria-label="Metro map file"
      className="metro-file-select"
      mono
      value={path}
      options={[
        {
          value: METRO_MMD_PATH,
          label: METRO_MMD_PATH,
          ...(mainPresent ? {} : { description: "Not created yet" }),
        },
        ...others.map((other) => ({ value: other, label: other })),
      ]}
      onChange={(next) => pageStore.getState().chooseFile("metro", next)}
    />
  );
}
