import { getCollection } from "astro:content";
import type { APIRoute, GetStaticPaths } from "astro";
import tokensCss from "../../../../web/src/tokens.css?raw";
import { ogCard } from "../../og-card.ts";

export const getStaticPaths: GetStaticPaths = async () =>
  (await getCollection("docs")).map((entry) => ({
    params: { route: `${entry.id}.png` },
    props: { id: entry.id, title: entry.data.title },
  }));

export const GET: APIRoute<{ id: string; title: string }> = async ({ props }) =>
  new Response(new Uint8Array(await ogCard(props, tokensCss)), {
    headers: { "Content-Type": "image/png" },
  });
