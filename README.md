
Configures Nix on GitHub Actions for the supported platforms: Linux and macOS.


## ⭐ Getting Started

Create `.github/workflows/ci.yml` in your repo with the following contents:

```yml
name: "CI"

on:
  pull_request:
  push:

jobs:
  tests:
    runs-on: ubuntu-latest
    steps:

    - name: Checkout
      uses: actions/checkout@v7

    - name: Install Nix
      uses: cachix/install-nix-action@v31

    - name: Configure Nix
      uses: flox/configure-nix-action@<full commit SHA> # <version>
      with: ...options...

    - name: Build
      run: nix build ...
```

Pin the action to the full commit SHA of a release from the [Releases](https://github.com/flox/configure-nix-action/releases) page, with the release's version in a comment. In a repository that runs Dependabot for GitHub Actions, Dependabot then opens pull requests that move the pin to each newer release.

### 🚀 Options

See `./action.yml` file.

## 🏷️ Releasing

Consumers pin releases, so publish one for each change to `main` that consumers should run:

1. Check that the "Update dist/index.js" workflow passed on the newest commit to `main` that changed more than Markdown files, which the workflow skips. The workflow fails when the committed `dist/index.js` or coverage badge differs from a fresh build. If it failed, run `npm run all` and merge the rebuilt files before releasing.
2. Publish a release from the newest commit on `main`:

   ```sh
   gh release create vX.Y.Z --target <full commit SHA> --generate-notes
   ```

Version releases with [semantic versioning](https://semver.org/): increase the patch version for a fix, the minor version for a new input or other new behavior, and the major version for a change that requires consumers to change their workflows.

