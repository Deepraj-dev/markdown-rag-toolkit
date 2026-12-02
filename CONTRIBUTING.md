# Contributing

Use Node.js 22 LTS or 24 LTS and npm. From the repository root, install dependencies and run the credential-free tests.

```sh
npm ci
npm test
```

Use `npm run test:integration:openai` to run the opt-in integration against the public sample docs with your own OpenAI key. Keep provider credentials, generated indexes, and private documents out of commits and issue reports.

For documentation changes, install the showcase dependencies and check the static export.

```sh
npm --prefix showcase ci
npm run build:showcase
```

Include a concise description of the change and its verification in the pull request. For bugs, include the Node.js version, package version, command or import used, and the smallest public example that reproduces the issue.

## Release preparation

1. Update the version and changelog. Keep the Next.js example’s package dependency aligned with the release.
2. Run the test suite and build the showcase. Run `npm pack --dry-run` to inspect the archive, then install the tarball in a fresh project and verify the CLI and package exports.
3. Run `npm publish --dry-run` before requesting release approval. Use the corresponding changelog section for the GitHub release notes.
4. After approval, publish the verified version to the public npm registry with an authenticated npm account. Tag the approved commit with the matching version, such as `v0.1.0`, and use that tag for the GitHub release.
