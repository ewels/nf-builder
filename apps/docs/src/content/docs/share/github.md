---
title: Push to GitHub
description: Connect a GitHub account with an access token, create a repository, and commit and push your changes to a branch from nf-builder.
---

You can commit a project to GitHub from the app. This is also the best way to keep a safe copy.

## Connect your account

1. Choose **GitHub** in the bar on the left, then **Sign in to GitHub…** or **GitHub account…**. With no project open, choose **Connect GitHub** in the header.
2. Follow the link to create a token. It opens GitHub's page for a fine-grained personal access token with the right permissions filled in.
3. Select the repositories that the token may use, and create it.
4. Paste the token into nf-builder and sign in.

| Permission | Access | Used to |
|---|---|---|
| Contents | Read and write | Import and push |
| Workflows | Read and write | Push files in `.github/workflows/` |
| Repository creation | Read and write | Create a repository; leave it out if you don't need that |

The token goes only to GitHub. nf-builder forgets it when you close the page, unless you tick **Remember on this device**. Don't tick it on a shared computer.

## Link a project to a repository

A project is linked to a repository if you:

- [imported it from GitHub](/nf-builder/start/open-a-pipeline/#import-from-github), or
- ticked **Create a GitHub repository** when you created it.

To create a repository for any other project:

1. Open the project and choose **GitHub** in the bar on the left.
2. Set the owner and the repository name, and leave **Private** ticked if others shouldn't see it.
3. Choose **Create repository**. The project is now linked, but nothing is pushed yet.
4. Commit and push your files, as described below.

GitHub starts a repository with a README. Your first push replaces it with yours, or removes it if the project has none.

You can't link a project to a repository that already exists. Import that repository instead.

## Commit and push

**GitHub** in the bar on the left shows how many files you changed. Choose it to:

1. Check the list of changed files. The file you choose is compared with the version on GitHub.
2. Write a commit message.
3. Choose where the commit goes: the linked branch, or a new branch.
4. Choose **Commit and push**. You can work on other pages while it runs.

After a push to a new branch, **Start a pull request** opens the pull request page on GitHub.

nf-builder never force-pushes. If someone else pushed to the branch, **GitHub** shows an exclamation mark, and you can push to a new branch and merge on GitHub. **Check the branch again** looks for new commits.

:::note
nf-builder doesn't pull. To get new commits from GitHub, import the repository again as a new project.
:::
