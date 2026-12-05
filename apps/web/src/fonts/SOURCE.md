# Font provenance

Vendored for the design pass (F-706, ADR 0098). Not npm dependencies. Both are variable `woff2` files, Latin subset, from Fontsource packages that repackage the upstream fonts under the SIL Open Font Licence 1.1.

| Committed name | Package | Version | Tarball | npm integrity | File in tarball | Bytes | SHA-256 |
|---|---|---|---|---|---|---|---|
| `InterVariable.woff2` | `@fontsource-variable/inter` | 5.3.0 | `https://registry.npmjs.org/@fontsource-variable/inter/-/inter-5.3.0.tgz` | `sha512-OupL48va4JNofb97w6NYeF9S7W/kHNKM0Er8Dem5nqi4jeOLrVJDoE8tZEpnMJmtkvNbB1EIPPwHcdkF6b1oUA==` | `package/files/inter-latin-wght-normal.woff2` | 48256 | `3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62` |
| `JetBrainsMono-Variable.woff2` | `@fontsource-variable/jetbrains-mono` | 5.3.0 | `https://registry.npmjs.org/@fontsource-variable/jetbrains-mono/-/jetbrains-mono-5.3.0.tgz` | `sha512-F32xpS2NsGYoQi2ADSkKTgpJj7ozajsGgDJ8woTnqjmIB+dxDIqImjl4pXZVEExu8UFZ2ndhmX18EBS/hdz3Lw==` | `package/files/jetbrains-mono-latin-wght-normal.woff2` | 40404 | `18be452724bfdc236c074ca94a249a7f41a86752c7d04ab258ce9ed5651f6a7e` |

Licences: `OFL-Inter.txt` and `OFL-JetBrainsMono.txt` are each tarball's `package/LICENSE`.

The Latin subset lacks some symbols the UI uses; they fall back per glyph. There are no italic files.

## Refetch

```
D=$(mktemp -d) && cd "$D"
curl -fsSLO https://registry.npmjs.org/@fontsource-variable/inter/-/inter-5.3.0.tgz
curl -fsSLO https://registry.npmjs.org/@fontsource-variable/jetbrains-mono/-/jetbrains-mono-5.3.0.tgz
echo "sha512-$(openssl dgst -sha512 -binary inter-5.3.0.tgz | base64 -w0)"
echo "sha512-$(openssl dgst -sha512 -binary jetbrains-mono-5.3.0.tgz | base64 -w0)"
mkdir inter jbm
tar -xzf inter-5.3.0.tgz -C inter package/files/inter-latin-wght-normal.woff2 package/LICENSE
tar -xzf jetbrains-mono-5.3.0.tgz -C jbm package/files/jetbrains-mono-latin-wght-normal.woff2 package/LICENSE
sha256sum inter/package/files/*.woff2 jbm/package/files/*.woff2
```
