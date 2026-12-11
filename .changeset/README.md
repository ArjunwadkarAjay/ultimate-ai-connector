# Changesets

Every change that affects a published package needs a changeset: run `pnpm changeset`, pick the packages and the bump, and describe the change for the changelog.

All five packages share one version (`fixed` group). While the project is in pre-release mode (`.changeset/pre.json`) releases go out under the npm tag `beta`.

Merging to `main` makes the release workflow open or update a "Version Packages" pull request. Merging that pull request stages every package on npm, after a reviewer approves the `npm-publish` environment. Each staged version becomes public once a maintainer approves it on npmjs.com.
