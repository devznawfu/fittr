---
name: warn-before-any-push
enabled: true
event: bash
pattern: git\s+push\b
action: warn
---

WARNING: about to push to a remote - stop and actually read this before approving.

This is not a "just click yes" moment. A `git push` here can make commits
publicly visible on GitHub and can list you (or whoever's git identity is
configured) as a contributor on that repo. Before approving:

- Confirm which remote/branch this is pushing to, and that it's intended.
- If this repo's workflow is feature branches + PRs, a direct push to
  `main`/`master` is almost never what you want - open a PR instead.
- If you're not 100% sure why this push is happening right now, say so
  instead of approving on reflex.
