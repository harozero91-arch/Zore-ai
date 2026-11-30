---
name: zore-development
description: Safely inspect, modify, debug, and verify the existing ZORE AI repository while preserving its Gemini + Hermes architecture and full-source deliverable rules.
---

# ZORE AI development workflow

1. Read the repository rules in `AGENTS.md`, then inspect the relevant source files, imports, callers, tests, and current git status.
2. Identify whether the requested change belongs to the local development workflow or ZORE's deployed runtime. Antigravity is a local coding environment; never treat it as a hosted model API or an always-on ZORE employee.
3. Keep Gemini as ZORE's primary runtime AI and Hermes Gateway as its orchestration layer. Use Antigravity only to work on the repository while a developer has the workspace open.
4. Before editing, describe the smallest safe implementation plan. Avoid unrelated refactors and new paid services.
5. Make the change in complete source files. Preserve existing data contracts and backward compatibility unless the task explicitly asks for a migration.
6. Inspect the final diff for secrets, accidental deletions, fake status indicators, incomplete files, and changes outside scope.
7. Run the checks supported by the repository. Record commands and exact outcomes; do not fabricate test results.
8. Commit only requested changes. Do not deploy production automatically unless the owner explicitly requested deployment and the target has been verified.
9. In the handoff, include changed paths, commit identifier, checks actually run, deployment state, and any manual setup still required.
