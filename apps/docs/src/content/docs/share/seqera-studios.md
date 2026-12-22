---
title: Run in Seqera Studios
description: Run nf-builder as a Studio in Seqera Platform, so that it uses your workspace's GitHub token and the token never reaches the browser.
---

nf-builder is also available as a container image for [Seqera Studios](https://docs.seqera.io/platform-cloud/studios/overview). It is the same app. The difference is that it can push to GitHub with a token that is stored in Seqera Platform, so you don't paste one into the browser.

## Before you start

In the Seqera Platform workspace you need:

- the **Maintain** role or above
- Data Explorer turned on
- Git credentials for `github.com`

## Add your GitHub token

This step is optional. Without it, you [connect an account in the app](/nf-builder/share/github/#connect-your-account).

1. In the user menu, open **Secrets** and add a user secret named `GITHUB_TOKEN`.
2. Give the token the permissions in [Connect your account](/nf-builder/share/github/#connect-your-account).

Seqera passes a user secret to a Studio only if the Studio is private, you created and started it, the workspace belongs to an organisation, and it runs on AWS Batch, AWS Cloud, Seqera Compute or Google Cloud.

## Add the Studio

1. Go to **Studios**, choose **Add Studio**, then **Import from a Git repository**.
2. Enter `https://github.com/ewels/nf-builder` and keep the default branch.
3. Choose a compute environment, then **Add and start**.

To use the image directly as a custom container, enter:

```text
ghcr.io/ewels/nf-builder-studio:latest
```

When the token is available, the app shows **Connected via Studio**.

## Save your work before you stop

:::caution
Projects are stored in the browser for the address of the Studio. A new session can have another address, and then your projects are not there. Push to GitHub or export a backup before you stop the Studio.
:::
