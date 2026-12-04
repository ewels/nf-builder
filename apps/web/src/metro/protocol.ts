// Messages between the page and the metro map worker (F-607, FI-54). DOM-free.

export type MetroRequest = {
  readonly type: "render";
  readonly id: number;
  readonly source: string;
};

export type MetroReply =
  | { readonly type: "progress"; readonly detail: string }
  | { readonly type: "svg"; readonly id: number; readonly svg: string }
  | {
      readonly type: "error";
      readonly id: number | null;
      readonly message: string;
    };
