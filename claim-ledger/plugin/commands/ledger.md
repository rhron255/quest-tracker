---
description: Show the claim ledger (assumptions, facts, claims) for this project
allowed-tools: Bash(node:*)
---
Current claim ledger for this project:

!`node --no-warnings "${CLAUDE_PLUGIN_ROOT}/dist/ledger.mjs" view --deliver`

Show the ledger above to the user as is. If it lists human changes (lines starting with "!"), say in one line how they affect the current work. Do not call any tools.
