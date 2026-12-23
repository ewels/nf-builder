// The home page headline drawn as a pipeline: data and geometry, shared by the server render and the browser script.

export interface Point {
  x: number;
  y: number;
}

export interface HeroNode extends Point {
  id: string;
  word: string;
  label: string;
  kind: "param" | "workflow" | "process" | "output";
  width: number;
}

/** Logical units: the stage scales with its container. */
export const STAGE = { width: 560, height: 400 };
export const NODE_HEIGHT = 88;
const MARGIN = 12;

export const NODES: readonly HeroNode[] = [
  {
    id: "build",
    word: "Build",
    label: "Params",
    kind: "param",
    x: 24,
    y: 72,
    width: 136,
  },
  {
    id: "nextflow",
    word: "Nextflow",
    label: "Workflow",
    kind: "workflow",
    x: 224,
    y: 72,
    width: 212,
  },
  {
    id: "pipelines",
    word: "pipelines",
    label: "Process",
    kind: "process",
    x: 72,
    y: 240,
    width: 212,
  },
  {
    id: "visually",
    word: "visually",
    label: "Output",
    kind: "output",
    x: 346,
    y: 240,
    width: 184,
  },
];

export const EDGES = [
  { from: "build", to: "nextflow" },
  { from: "nextflow", to: "pipelines" },
  { from: "pipelines", to: "visually" },
] as const;

export const outputPort = (node: Point & { width: number }): Point => ({
  x: node.x + node.width,
  y: node.y + NODE_HEIGHT / 2,
});

export const inputPort = (node: Point): Point => ({
  x: node.x,
  y: node.y + NODE_HEIGHT / 2,
});

/** A wire that would run backwards loops through the middle, between the two boxes. */
export function wirePath(from: Point, to: Point): string {
  const bend = Math.max((to.x - from.x) / 2, 56);
  const out = from.x + bend;
  const into = to.x - bend;
  const start = `M ${from.x} ${from.y} C ${out} ${from.y}`;
  if (to.x >= from.x) return `${start}, ${into} ${to.y}, ${to.x} ${to.y}`;
  const middle = (from.y + to.y) / 2;
  return `${start}, ${out} ${middle}, ${from.x} ${middle} L ${to.x} ${middle} C ${into} ${middle}, ${into} ${to.y}, ${to.x} ${to.y}`;
}

export function clampToStage(width: number, x: number, y: number): Point {
  const clamp = (value: number, max: number) =>
    Math.min(Math.max(value, MARGIN), max - MARGIN);
  return {
    x: clamp(x, STAGE.width - width),
    y: clamp(y, STAGE.height - NODE_HEIGHT),
  };
}
