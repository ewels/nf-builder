import { readFileSync } from "node:fs";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import codeblocks, { linksValidatorExclude } from "starlight-codeblocks";
import { nextflow } from "starlight-codeblocks/adapters/nextflow";
import starlightLinksValidator from "starlight-links-validator";
import starlightLlmsTxt from "starlight-llms-txt";
import starlightPageActions from "starlight-page-actions";
import { basePath } from "../../scripts/base-path.ts";
import { readTokens } from "../../scripts/gen-design.ts";
import { codeTheme } from "../web/src/code/code-theme.ts";
import { markdownScreenshots } from "./src/markdown-screenshots.ts";

// Links in the pages spell this base out, so the links validator fails the build if Pages serves another one.
const base = basePath({ BASE_PATH: process.env.BASE_PATH ?? "/nf-builder/" });

const tokens = readTokens(
  readFileSync(new URL("../web/src/tokens.css", import.meta.url), "utf8"),
);
const light = Object.fromEntries(
  tokens.light.map(({ name, value }) => [`--${name}`, value]),
);
const dark = {
  ...light,
  ...Object.fromEntries(
    [...tokens.dark].map(([name, value]) => [`--${name}`, value]),
  ),
};

export default defineConfig({
  site: "https://ewels.github.io",
  base,
  trailingSlash: "always",
  integrations: [
    starlight({
      title: "nf-builder",
      description:
        "Build and edit Nextflow pipelines on a visual canvas, in your browser. The code is always real, formatted Nextflow.",
      logo: { src: "./src/assets/mark.svg", alt: "" },
      favicon: "/favicon.svg",
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/ewels/nf-builder",
        },
      ],
      editLink: {
        baseUrl: "https://github.com/ewels/nf-builder/edit/main/apps/docs/",
      },
      customCss: ["../web/src/tokens.css", "./src/styles/theme.css"],
      components: {
        Head: "./src/components/Head.astro",
        Hero: "./src/components/Hero.astro",
        SocialIcons: "./src/components/SocialIcons.astro",
      },
      expressiveCode: {
        themes: [codeTheme("dark", dark), codeTheme("light", light)],
        useStarlightUiThemeColors: true,
        styleOverrides: {
          borderRadius: "var(--radius-2)",
          codeFontFamily: "var(--font-mono)",
          uiFontFamily: "var(--font-ui)",
        },
      },
      plugins: [
        // Nextflow only: the default Python adapter downloads inventories during the build.
        codeblocks({ apiLinks: { adapters: [nextflow()] } }),
        starlightLinksValidator({
          exclude: (link) =>
            link.link.startsWith(`${base}app/`) ||
            link.link.startsWith(`${base}llms`) ||
            linksValidatorExclude(link),
        }),
        starlightLlmsTxt({
          projectName: "nf-builder",
          description:
            "nf-builder is a free, open-source web app for building and editing Nextflow pipelines on a visual canvas. It runs entirely in the browser, treats the Nextflow files as the source of truth, and targets Nextflow 26.10 with static typing.",
          customSelectors: { all: [".scb-deco", "[data-dark-copy]"] },
        }),
        starlightPageActions({
          actions: { chatgpt: false, claude: false, markdown: true },
        }),
      ],
      sidebar: [
        {
          label: "Start here",
          items: [
            "start/introduction",
            "start/first-pipeline",
            "start/open-a-pipeline",
          ],
        },
        {
          label: "Build a pipeline",
          items: [
            "build/canvas",
            "build/components",
            "build/registry",
            "build/edit-nodes",
            "build/code",
            "build/problems",
            "build/migrate-to-typed",
          ],
        },
        {
          label: "Project files",
          items: [
            "files/config",
            "files/parameters",
            "files/module-metadata",
            "files/documentation",
            "files/metro-map",
          ],
        },
        {
          label: "Save and share",
          items: ["share/projects", "share/github", "share/seqera-studios"],
        },
        {
          label: "Reference",
          items: [
            "reference/keyboard-shortcuts",
            "reference/language-support",
            "reference/privacy",
            "reference/limits",
          ],
        },
      ],
    }),
    markdownScreenshots(),
  ],
});
