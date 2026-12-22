---
title: Privacy and network access
description: What nf-builder stores in your browser, which hosts it contacts and when, and how it handles GitHub tokens.
---

nf-builder has no server, no accounts, no analytics and no telemetry. Your pipelines stay in your browser until you export or push them.

## Hosts the app contacts

| Host | When |
|---|---|
| The site itself | To load the app, the registry snapshot and the metro map renderer |
| `api.github.com` | When you import from GitHub, sign in or push |
| `raw.githubusercontent.com` | When you import a public repository without signing in |
| `registry.nextflow.io` | Allowed for live registry data; the app uses the daily snapshot at present |

A security policy in the page stops the app from contacting any other host.

## What is stored in the browser

- your projects, and their undo history while the page is open
- settings such as the theme and the width of the columns
- your GitHub token, only if you tick **Remember on this device**

To delete everything, clear the site data for this address in your browser.

:::note
On GitHub Pages, all sites of one account share an address, and browsers store data by address. A remembered token can therefore be read by other sites under `ewels.github.io`. If that matters to you, don't let the app remember the token.
:::

## Imported files

nf-builder reads the files that you import, but never runs them. Markdown previews have scripts removed and load no images from the network.
