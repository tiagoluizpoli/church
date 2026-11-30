# Kids journey board (prototype, never merged)

Builds `kids-jornadas.excalidraw`: every Guardian (variant F) and team screen, grouped by journey, with arrows and the why of each screen.

1. Run the web dev server for this worktree (`bun run dev:web`; port in `.env.local`, the scripts assume 27916).
2. Write the job list `[[route, tela, v, wide]]` for every screen in the specs and capture it: from `apps/web`, `bun capture.mjs <capdir> <jobs.json>` (copy the script into `apps/web` so `@playwright/test` resolves).
3. `python3 build_board.py <capdir> kids-jornadas.excalidraw spec-guardian.json spec-team.json`, then import the file in Excalidraw.
