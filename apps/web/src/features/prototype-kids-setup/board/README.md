# Kids journey board (prototype, never merged)

`kids-jornadas.excalidraw`: every Kids screen from the three prototypes (setup, Guardian, team), grouped by journey, with arrows, the why of each screen, a reading guide, roles and a glossary. Open it at excalidraw.com (menu › Open).

Rebuild:
1. Run this worktree's dev server (`bun run dev`) and seed its dev database (`bun run db:reseed:dev`).
2. From `apps/web`, with the two capture scripts copied there so `@playwright/test` resolves:
   - `bun capture-setup.mjs <capdir>` (signs in as the seeded ChurchAdmin; setup screens)
   - `bun capture.mjs <capdir> <jobs.json>` (Guardian and team screens; jobs `[[route, tela, v, wide]]` from the two specs)
3. `python3 build_board.py <capdir> kids-jornadas.excalidraw spec-setup.json spec-guardian.json spec-team.json`
