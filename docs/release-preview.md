# Release candidate checklist — v0.4.6-rc.1

This is a research preview, not a security or correctness certification. The release includes the lean classifier and approval/evidence changes already merged in main, plus the optional behavioral lab, onboarding, demonstrations and CI updates. No new npm dependencies or model orchestration are introduced. The candidate version is aligned in `codedirector/package.json` and `package-lock.json`; the uploaded snapshot had different versions in those two files.

## Before publishing

- [ ] Review the PR diff, especially the verification scope and sample data.
- [ ] Core CI green on Linux (Node 22 and 24) and macOS (Node 22), including the real CLI demo. Do not describe Windows core support as established; Unix-specific test and execution assumptions remain.
- [ ] Behavioral lab CI green on Linux, macOS and Windows. Confirm the captured demo and both control experiments.
- [ ] From a clean checkout, run `npm ci`, `npm test` and `npm run demo` inside `codedirector/`. Run `npm pack --dry-run` and inspect the prospective npm contents. No package is published automatically.
- [ ] Compare the CLI demo output in the Actions artifact with the README excerpt. The excerpt comes from a local run of `npm run demo` (macOS, Node 26), trimmed of paths and timestamps; the Python lab demo is linked separately.
- [ ] Independently review limitations: transient edits/external effects, writable local evidence, conditional test coverage, and baseline environment/identity. Do not claim real-world regression detection rates from synthetic controls.
- [ ] Verify the repository's existing tag/release list. Once the exact merged commit has green CI and the maintainer approves, create a **pre-release** for that commit (not the reconstructed local snapshot). For example:

```sh
git switch main
git pull --ff-only
# Inspect the commit and its CI results before tagging.
git tag -a v0.4.6-rc.1 -m "Code Director research preview candidate"
git push origin v0.4.6-rc.1
# Optional, if GitHub CLI is authenticated:
gh release create v0.4.6-rc.1 --verify-tag --prerelease --title "Code Director 0.4.6-rc.1" --notes-file docs/release-notes-0.4.6-rc.1.md
```

Do not create a tag if that version already exists; choose the next candidate and update both package files. This is a manual maintainer action, not an automatic publishing workflow. A stable version should follow independent evaluation and the usual release review.
