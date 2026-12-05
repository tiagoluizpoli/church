---
target: sidebar nav prototype variant A
total_score: 24
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 3
target_identity: "file:/home/tiago/workspaces/05-worktrees/church/prototype-1415-sidebar-modules/apps/web/src/components/sidebar-nav.prototype.tsx"
target_fingerprint: "sha256:b0dc1ff0e124096a477281a2113bcac16b09846835630f216485ff475da8d858"
target_path: /home/tiago/workspaces/05-worktrees/church/prototype-1415-sidebar-modules/apps/web/src/components/sidebar-nav.prototype.tsx
timestamp: 2026-12-05T07-59-33Z
slug: apps-web-src-components-sidebar-nav-prototype-tsx
---
Method: dual-agent (A: design review · B: detector + browser)

## Design Health Score: 24/40 (Acceptable)

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of system status | 2 | Desktop current page is semibold blue text only; hover tint competes with it |
| 2 | Match system / real world | 3 | Servindo/Gestão is plain; three "escala" labels in one group |
| 3 | User control and freedom | 3 | Every level folds; folded state lost on reload |
| 4 | Consistency and standards | 2 | Current-page look differs per mode; Igreja items unindented, Module items indented |
| 5 | Error prevention | 3 | Sub-groups keep Minha escala and Escalas apart (expanded + drawer) |
| 6 | Recognition rather than recall | 2 | Rail drops headings; Users vs UsersRound, Church vs School near-twins |
| 7 | Flexibility and efficiency | 2 | Drawer from Minha escala: Gestão folded, an extra tap to Escalas |
| 8 | Aesthetic and minimalist design | 2 | Admin: 8 headings, 7 chevrons for 13 items |
| 9 | Error recovery | 3 | Dot on a folded group holding the current page |
| 10 | Help and documentation | 2 | Rail tooltips never say Gestão |

## Priority issues
1. [P1] Top headings and sub-headings don't read as two levels (sub-heading 12.8px > top 12px, same colour, weight, x, chevron). Fix: indent sub-headings to the item column, lighter sub-heading, firmer top heading; consider non-collapsible sub-labels.
2. [P1] Current page weak on desktop and inconsistent across modes. Fix: bg-primary/11 row + primary icon chip as DESIGN.md says; weaker hover.
3. [P1] Rail loses the mine/managing split. Fix: distinct Escalas icon (ClipboardList/CalendarCog), distinct Kids icons, tooltip "Gestão · Escalas", separators differ by size not dash.
4. [P2] Headings over single items (Kids leader: Servindo over 1, Gestão over 1). Fix: label only the managing side; own items unlabelled at the top of the Module.
5. [P2] Structure invisible to screen readers (dot only in title, no ul/li, no aria-controls). Fix: sr-only "contém a página atual", ul aria-labelledby, aria-controls.

## Detector
CLI exit 0; one in-target advisory: off-scale `text-[0.8rem]` (sidebar-nav.prototype.tsx:417). Browser overlay: only TanStack devtools hits (false positives); drawer clean. Drawer targets 44/48px; heading contrast 5.93:1.

## Minor
- Dot sits against the chevron; hover tint lingers after tap in the drawer; breadcrumb lacks Module; Início may carry aria-current on child routes (check TanStack Link active matching in the real build).
