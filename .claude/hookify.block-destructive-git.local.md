---
name: block-destructive-git
enabled: true
event: bash
pattern: git\s+push[^\n]*(--force(-with-lease)?\b|\s-f(\s|$))|git\s+reset\s+--hard|git\s+filter-branch|git\s+rebase\s+(-i|--interactive)\b
action: block
---

BLOCKED: destructive/irreversible git operation.

This command (force-push, `reset --hard`, `filter-branch`, or an
interactive rebase) can overwrite or destroy shared history. Do not run
this without asking the user directly, in this conversation, right now.
If they do confirm they want it, explain exactly what will be
overwritten/lost first.
