---
name: next-task
description: >-
  Execute exactly one task from TASKS.md end to end (read specs, plan,
  implement, add REQ tags and tests, verify, log AI usage, commit). Use when the
  user says "next task", "continue", or names a task id such as T1.1.
---

# Skill: next-task

1. Open `TASKS.md`. Select the task ID named by the user, or the first unchecked `- [ ]` task whose `Deps` are all checked.
2. Read every document listed in the task's **Read** line, plus the matching section of `specs/08-edge-cases-and-risks.md`.
3. If the task uses an SDK whose API may have changed (`ai`, `@ai-sdk/google`, `@ai-sdk/react`, `mcp-handler`, `@modelcontextprotocol/server`, `drizzle-orm`, `zod`), call `context7` MCP (`resolve-library-id` + `query-docs`) first.
4. Write a concise implementation plan (files to create/edit, exported signatures, tests, acceptance criteria). If the task has `[review]`, pause for user confirmation before editing files.
5. Implement cleanly following `.agents/rules/architecture.md` and `.agents/rules/security-and-mcp.md`. Place `// REQ:<ID>` tags at enforcement points.
6. Write the required unit/integration tests from `.agents/rules/testing-and-honesty.md`.
7. Run the task's **Verify** commands plus `npm run verify`. On failure, fix all errors and re-run (stop and report exact output after 3 unsuccessful attempts).
8. Check `rg -n "TODO|FIXME|as any|@ts-ignore|console\.log" src || true` and remove any hits.
9. Mark `- [x]` in `TASKS.md` and append one row to `docs/AI_USAGE_LOG.md`:
   `| <ID> | <YYYY-MM-DD> | <model> | <generated> | <verified / manual adjustments> |`
10. Commit atomically: `git add -A && git commit -m "feat(<ID>): <short summary>"`.
11. Reply briefly with: changed files, real verification output summary, any deferred item, and the next task ID. Stop.
