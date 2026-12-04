# Upstream example maps

`rnaseq_metro.mmd` and `sarek_metro.mmd` are the nf-core/rnaseq and nf-core/sarek example maps of
[seqeralabs/nf-metro](https://github.com/seqeralabs/nf-metro) at commit `2a92f3141eb428249f675a212f982fd5bf4f3e0c`
(`examples/`, MIT licence, see `docs/licences.md`). They are the two real-world maps spike S5 (F-010) rendered. The
`%%metro logo`, `%%metro logo_scale` and `%%metro legend_logo_gap` lines are removed because the browser renders a map
from text alone and nf-metro refuses a logo it can't find; nothing else is changed. The `.svg` files are the pinned
nf-metro CLI's render (`pnpm oracle --nf-metro <path> --write-metro`); the browser test (`e2e/metro-map.spec.ts`)
compares the app's render of the same text with them. rnaseq's layout makes `validate --strict` warn, so its fixture
sets `strict: false`.
