---
name: Church CRM
description: Calm, legible scheduling workspace for volunteers and ministry planners.
colors:
  background: "oklch(0.978 0.004 236)"
  foreground: "oklch(0.286 0.032 254)"
  card: "oklch(0.992 0.002 220)"
  card-foreground: "oklch(0.286 0.032 254)"
  popover: "oklch(0.996 0.002 220)"
  popover-foreground: "oklch(0.286 0.032 254)"
  primary: "oklch(0.378 0.09 255)"
  primary-foreground: "oklch(0.985 0 0)"
  secondary: "oklch(0.962 0.01 240)"
  secondary-foreground: "oklch(0.336 0.028 252)"
  muted: "oklch(0.955 0.008 236)"
  muted-foreground: "oklch(0.48 0.024 250)"
  accent: "oklch(0.948 0.018 247)"
  accent-foreground: "oklch(0.324 0.037 252)"
  destructive: "oklch(0.52 0.207 26)"
  border: "oklch(0.885 0.012 242)"
  input: "oklch(0.902 0.012 242)"
  ring: "oklch(0.532 0.082 254)"
  sidebar: "oklch(0.968 0.01 242)"
  sidebar-accent: "oklch(0.942 0.018 246)"
  chart-1: "oklch(0.378 0.09 255)"
  chart-2: "oklch(0.536 0.073 221)"
  chart-3: "oklch(0.652 0.054 195)"
  chart-4: "oklch(0.704 0.038 145)"
  chart-5: "oklch(0.612 0.063 285)"
  meter-success: "oklch(0.527 0.154 150.069)"
  meter-warning: "oklch(0.554 0.135 66.442)"
  status-success: "#16a34a"
  status-warning: "#eab308"
typography:
  headline:
    fontFamily: "Atkinson Hyperlegible, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "normal"
  title:
    fontFamily: "Atkinson Hyperlegible, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "normal"
  body:
    fontFamily: "Atkinson Hyperlegible, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.625
    letterSpacing: "normal"
  label:
    fontFamily: "Atkinson Hyperlegible, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "normal"
  mono:
    fontFamily: "JetBrains Mono, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
rounded:
  sm: "0.375rem"
  md: "0.5rem"
  lg: "0.625rem"
  xl: "0.875rem"
  2xl: "1.125rem"
  3xl: "1.375rem"
  4xl: "1.625rem"
  pill: "999px"
spacing:
  workspace-pad-x: "1rem"
  workspace-pad-y: "1rem"
  workspace-gap: "1rem"
  workspace-panel-pad: "1rem"
  workspace-panel-pad-lg: "1.25rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.md}"
    height: "2rem"
    padding: "0 0.625rem"
  button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: "2rem"
    padding: "0 0.625rem"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: "2rem"
    padding: "0 0.625rem"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.md}"
    height: "2rem"
    padding: "0 0.625rem"
  input-default:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: "2rem"
    padding: "0.25rem 0.625rem"
  button-touch:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.md}"
    height: "2.75rem"
    padding: "0 1rem"
  input-touch:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: "2.75rem"
    padding: "0.5rem 0.75rem"
  card-default:
    backgroundColor: "{colors.card}"
    textColor: "{colors.card-foreground}"
    rounded: "{rounded.lg}"
    padding: "1rem"
  switch-checked:
    backgroundColor: "{colors.primary}"
    rounded: "{rounded.pill}"
    height: "1.5rem"
    width: "2.75rem"
  switch-unchecked:
    backgroundColor: "{colors.input}"
    rounded: "{rounded.pill}"
    height: "1.5rem"
    width: "2.75rem"
  badge-default:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.md}"
    height: "1.25rem"
    padding: "0.125rem 0.5rem"
---

# Design System: Church CRM

## Overview

**Creative North Star: "The Legible Sanctuary"**

The system serves two very different people in the same building: a volunteer glancing at their phone between errands, and a planner staring at a schedule for twenty minutes deciding who covers Sunday. Both need to trust the tool instantly and read it without strain. That is why Atkinson Hyperlegible, a typeface engineered for low-vision readers, carries every label, button and data point in the app. The choice is load-bearing, not decorative, and the rest of the system follows from it: a tight single-family type scale, a restrained low-chroma blue that never competes with the content, and flat surfaces that stay calm under real scheduling data instead of performing depth for its own sake.

This is not a generic AI-SaaS-cream tool (no tinted-cream backgrounds, no gradient text, no hero-metric tiles), not cartoonish or precious, and not an enterprise-bloated legacy ChMS dashboard. It is a well-run community tool: warm enough to feel human, disciplined enough that a scheduler never has to second-guess whether a save worked.

**Key Characteristics:**
- One typeface (Atkinson Hyperlegible) carries the entire hierarchy. There is no display/body pairing, because product UI doesn't need one.
- A single low-chroma blue (`primary`) is the only saturated brand color; it appears on ≤10% of any screen.
- Surfaces are flat and ring-bordered at rest; shadow is reserved for anything that floats above the page.
- Density flexes by device: compact on desktop admin screens, deliberately larger touch targets on mobile volunteer screens.
- Status color (green/amber plus the `destructive` red) is a separate, literal vocabulary reserved for state: staffing, confirmation and needs-attention notices. It is never brand decoration.
- Motion is rare and informative: data that changes (a count, a bar, a band) eases to its new value over 700ms on one exponential ease-out (`cubic-bezier(0.16, 1, 0.3, 1)`), the Home coverage title morphs into the schedule header on navigation, and all of it drops to instant under `prefers-reduced-motion`.
- Forms don't get a mobile-specific redesign; they get a shell swap. `ResponsiveFormSurface` renders the identical form inside a desktop `Dialog` or a mobile `Drawer`, and context promotes every descendant `Button`/`Input` to the 44px `touch` size with no per-screen sizing decisions.

## Colors

Restrained by default: tinted cool-blue neutrals carry almost the entire surface, and the primary blue appears only on primary actions, current selection and the sidebar's active state. All brand tokens are authored in OKLCH in `src/first-paint.css` (light on `:root`, dark on `.dark`, so the boot shell paints with them before any script) and exposed to Tailwind by the `@theme` block in `src/index.css`. The page background is not perfectly flat: a vertical gradient from `background` to `background` mixed 8% toward `accent`, fixed to the viewport (`background-attachment: fixed`, no repeat) so it never tiles below a page shorter than the window. An earlier top-left radial wash was removed: it was invisible in light mode and a grey smear in dark mode. This is the one place a gradient is allowed system-wide: an ambient, whole-page atmosphere, never on text, buttons, or cards.

### Primary
- **Deep Chapel Blue** (`primary`): primary buttons, active nav/sidebar state, the checked `Switch` track, badges that need to read as "the main action," and the selected day in `Calendar`/`DatePickerField`. Never used decoratively or as a background fill beyond low-opacity tints (`/8`, `/11`, `/12`). Text selection uses it mixed 32% with white.

### Neutral
- **Cool Paper** (`background`): page background. A near-white with a faint cool tint toward the primary hue, not a warm cream.
- **Ink Slate** (`foreground`): body text and headings.
- **Chapel Mist** (`card`): card and popover surfaces, a hair lighter than the page so panels lift without a shadow.
- **Quiet Blue** (`secondary`): secondary buttons, badge backgrounds, tab rail.
- **Whisper Gray** (`muted`): disabled states, subtle section backgrounds, hover fills for outline and ghost buttons.
- **Muted Slate** (`muted-foreground`): descriptions, secondary metadata, section descriptions. Lightness is 0.48 (was 0.53) so a 14px section description keeps 4.5:1 on the lifted `.surface-panel`, not only on flat `card`.
- **Hairline Blue** (`border`, `input`): strokes and field borders; `input` also fills the unchecked `Switch` track.
- **Focus Blue** (`ring`): focus borders and focus rings.
- **Sidebar Fog** (`sidebar`): the desktop sidebar and the mobile top header and bottom tab bar. One step cooler than the content area, so the wayfinding chrome reads as its own layer.

### Data
- **Chart Ramp** (`chart-1` … `chart-5`): a cool, low-chroma ramp from Deep Chapel Blue through teal and sage to a soft violet, for neutral data series (the Igreja card's "serving in a ministry" bar is `chart-1`). Home's dashboard draws its charts from its own route tokens instead (see Home: the "spotlight" dashboard).

### Status (outside the brand palette, by design)
- **Confirmed Green** (`status-success`, Tailwind `green-600`): published-assignment icon, positive suggestion markers. Its text form is `green-700` in light mode and `green-400` in dark mode.
- **Pending Amber** (`status-warning`, Tailwind `yellow-500`): partial or unanswered availability on a suggestion, an assignee who is unavailable or unqualified for the slot. Its text form is `yellow-700` / `yellow-300`. A sibling `amber` family (`amber-500/8` fill, `amber-600`/`amber-700` text) carries needs-attention notices such as "removed from this church" and a usual setup that needs review.
- **Conflict Red** (`destructive`): staffing under 50%, failed assignment writes, destructive actions, unavailable/double-booked conflict chips. Lightness was lowered to 0.52 so it passes AA as small text on every surface and on its own `destructive/10` tint: 6.03:1 on `card`, 5.77:1 on `background`, and 5.05:1 and 4.84:1 on the tint over them; at 0.56 the tint measured 4.33:1 and 4.15:1. In dark the tint is the same 10%, 4.68:1 over `card`.

### Dark Mode
Dark mode is a deliberate re-tuning, not a straight invert. `background` drops to a near-black cool slate (`oklch(0.205 0.018 252)`) rather than pure black. `primary` lightens and desaturates to `oklch(0.72 0.066 238)`, because Deep Chapel Blue would fail contrast as a fill on a dark surface, and `primary-foreground` stays dark (`oklch(0.226 0.022 254)`) instead of flipping to white. `card` sits one step lighter than `background` (`oklch(0.24 0.018 252)`) and `sidebar` one step darker (`oklch(0.186 0.016 252)`), so the chrome still reads as its own layer. `destructive` lightens to `oklch(0.682 0.183 24)`. The Staffing Meter fills come from their own `--meter-*` tokens and re-tune per theme (see Staffing Meter), so a fill keeps 3:1 against its track and surface in both.

### Named Rules
**The One Voice Rule.** Deep Chapel Blue is the only saturated brand color and it never exceeds roughly 10% of a screen's surface. Reach for a neutral tint (`/8`–`/15` opacity) before reaching for a stronger blue.

**The Traffic-Light Exception.** Green and amber are the one place the system intentionally steps outside the OKLCH brand ramp and uses literal Tailwind palette colors. This is deliberate: staffing and confirmation state must read instantly to an anxious admin or an older volunteer, and a brand-tinted "success" would blunt that. Use them only for staffing meters, availability confirmation and needs-attention notices; red always comes from the `destructive` token, never a raw `red-*`.

## Typography

**Body/UI Font:** Atkinson Hyperlegible (with sans-serif fallback), loaded from Google Fonts at weights 400 and 700 only.
**Mono Font:** JetBrains Mono (with monospace fallback), weights 400–700. Used for timestamps, keyboard hints and audit-log/technical detail only.

**Character:** One accessibility-first sans carries the whole interface (headings, labels, buttons, body, data) at a tight scale. Atkinson Hyperlegible was designed by the Braille Institute to keep letterforms distinguishable at small sizes for low-vision readers, which is exactly the population this app can't afford to lose.

### Hierarchy
- **Headline** (600, 1rem/16px, 1.25 line-height): section titles (`.workspace-section-title`) and the title of every window (dialog, drawer, confirmation), on a computer and on a phone. The shared components set it; a window never sets its own title size.
- **Title** (500, 0.875rem/14px, 1.3 line-height): card titles, headings inside a window (`font-semibold text-sm`), the church's name beside its logo in the sidebar head.
- **Body** (400, 0.75rem/12px, 1.625 line-height): default UI copy, card content, table content. Section descriptions step up to 0.875rem at 1.6 line-height and cap at 72ch.
- **Label** (500, 0.75rem/12px, 1 line-height): nav links, badges, tabs, buttons. Touch-size buttons and inputs step up to 0.875rem.
- **Lead** (600, 1.25rem/20px, 1.5rem/24px from 768px, snug): the one place type steps above Headline, on Home only: the priority card's sentence and the role section titles (1.25rem). The cycle band's stage counts and the plain welcome line use 1.125rem/18px.
- **Mono** (400, 0.75rem/12px): audit log entries, timestamps, the `⌘K` hint chip (0.65rem).

Only 400 and 700 of Atkinson Hyperlegible are loaded, so the browser renders the authored 500 as 400 and the authored 600 as 700. Labels and titles therefore read regular in practice, and headlines read bold. Treat this as the real rendered hierarchy until a 500/600 cut is added. The family on Google Fonts ships only 400 and 700.

### Named Rules
**The One-Family Rule.** Product UI does not get a display/body pairing. Atkinson Hyperlegible carries every weight of the hierarchy; a second family "for impact" would undercut the legibility mandate that is the point of the system.

## Layout

The shell is a fixed sidebar plus a scrolling workspace on desktop, and a sticky header plus bottom tab bar on mobile. The switch happens at `768px` (`md`).

- **Desktop sidebar:** 240px expanded, 64px collapsed, animated on a spring (`stiffness 300, damping 30`). The desktop top bar and the sidebar head are both 64px tall (`h-16`). The collapse toggle is the sidebar's own: a foot row under the nav, behind a top rule, with a panel icon (`PanelLeftClose` and "Recolher barra lateral" open; `PanelLeftOpen` alone on the rail, its name in a tooltip). It keeps that place in both states, and the top bar starts with the breadcrumbs at its left edge.
- **Mobile chrome:** a 64px sticky top header (`z-40`, `sidebar/95` with backdrop blur) holding the church switcher, search and a menu button that opens the navigation in a `MobileDrawer`. There is no bottom tab bar. Toasts on mobile are offset 80px from the top so they clear the header.
- **Workspace rhythm:** pages use `.workspace-page`, a single column whose sections are separated by `workspace-gap` (1rem). Page padding is responsive: `workspace-pad-x` is 1rem on mobile (a 16px phone gutter), 1.25rem from 768px, and 1.5rem from 1280px; `workspace-pad-y` is 1rem, then 1.25rem from 768px. Panels pad at `workspace-panel-pad` (1rem) or `workspace-panel-pad-lg` (1.25rem, then 1.5rem from 1280px).
- **Section headers:** title and description stacked with a 0.5rem gap (`.workspace-section-header`); descriptions never run wider than 72ch.
- **Density:** desktop controls are 32px tall with `text-xs`; mobile sheets and volunteer controls are 44px with `text-sm`. The density shift is driven by `FormControlSizeProvider`, not by per-screen breakpoints.

### Named Rules
**The Sections-Not-Cards Rule.** Group content into flat workspace sections separated by `workspace-gap`. Reach for `.surface-subtle` for a nested group instead of nesting a second Card.

## Elevation & Depth

Flat by default, ring-bordered instead of shadowed at rest. Cards, panels and inputs use a 1px `ring-foreground/10` or `border` to separate from the background, never a resting shadow. Shadow is reserved for layers that detach from the page flow, and its strength scales with how far that layer floats. Full-bleed sheets (`Drawer`, `MobileDrawer`) are the deliberate exception: they carry no shadow, only a `border-t`, because a bottom sheet is flush with the viewport edge and has no page beneath that edge for a shadow to fall onto.

### Shadow Vocabulary
- **Ambient badge** (`shadow-sm`): icon badges in the sidebar/header, the active sidebar nav row.
- **Floating panel** (`shadow-md`, paired with `ring-1 ring-foreground/10`): popovers, dropdown menus, select menus, the `Calendar` popup inside `DatePickerField`.
- **Floating panel, elevated** (`shadow-lg`): the deepest dropdown-menu submenu tier, a volunteer card while being dragged.
- **Modal peak** (`shadow-xl`, paired with `ring-1 ring-foreground/10`): dialogs, confirmations and the command palette, the highest layers in the app. A window opened over a window dims and blurs the one below it.
- **Flush sheet** (no shadow, `border-t` only): `Drawer` and `MobileDrawer` bottom sheets.
- **Native-field fallback** (`0 1px 2px` at 6% foreground): only on unstyled native `input`/`select`/`textarea` elements that don't come from `@/components/ui`. Every design-system field is flat.

### Stacking Order
A four-tier z-index scale, lowest to highest: in-component layers such as sticky action bars, select scroll arrows and the drawer handle (`z-10`) → mobile top header (`z-40`) → dialogs, drawers, popovers, selects, tooltips, command palette (`z-50`) → dropdown menus (`z-60`). Dropdown menus sit one tier above everything else on purpose. A `DropdownMenu` (for example the user menu) can be triggered from inside an open `Drawer`, and the drawer library sets `pointer-events: none` on `<body>` while open. A menu at the same `z-50` would inherit that lock and silently swallow clicks.

### Named Rules
**The Grounded-Until-Floating Rule.** Apart from the Ambient badge, a surface earns a shadow only when it has left the document flow (popover, dropdown, dialog, command palette). Cards, panels and list rows stay flat and use a ring or border. Depth means "this is temporary and overlaid," not "this is important." Flush sheets are the second carve-out: `border-t` does the job a shadow does everywhere else.

**The Escalation Rule.** A floating menu or popup always out-ranks any sheet it can be opened from. `DropdownMenu` is pinned to `z-60`, one tier above the `z-50` shared by dialogs, drawers, popovers, selects and tooltips, so it stays interactive inside an open `Drawer`.

## Shapes

Gently rounded, never bubbly. Every radius derives from one base (`--radius`, 0.625rem/10px) and is applied through role utilities, never raw `rounded-*` classes:

- **Control** (`.radius-control`, 8px): buttons, inputs, badges, calendar day cells, avatars, icon chips (`.radius-icon` is the same 8px).
- **Check** (`.radius-check`, 4px): checkboxes. At the control radius a 16px box reads as a radio button.
- **Surface** (`.radius-surface`, 10px): `Card` and in-flow containers.
- **Floating** (`.radius-floating`, 10px): popovers, menus and dialogs.
- **Panel** (`.surface-panel`, 14px): the gradient-lifted section panel is one step rounder than a Card.
- **Sheet top** (`.radius-sheet-top`, 14px top corners only): bottom-sheet drawers.
- **Pill** (`.radius-pill`, 999px): the `Switch` track and thumb and the drawer grab handle. Pills are reserved for toggles and handles; buttons and badges stay at the control radius.

Avatars are square at the control radius, a deliberate break from the base-ui default circle so they match every other control.

### Named Rules
**The Role-Radius Rule.** Pick the radius by role (control, surface, floating, sheet, pill), not by eye. A new component that needs a corner uses a `.radius-*` utility.

## Components

Sourced from shadcn/ui, ported onto `@base-ui/react` primitives (not Radix), with `class-variance-authority` for variants and Tailwind v4's CSS-first `@theme` for tokens. Every interactive primitive lives under `@/components/ui` and is consumed identically across the volunteer and admin surfaces: the same button is the same button everywhere. `Calendar` is shadcn's calendar block re-pointed at `react-day-picker` and this system's tokens; `Drawer` is shadcn's drawer pattern re-pointed at `@base-ui/react/drawer` instead of `vaul`. All built-in UI copy in these primitives (screen-reader labels, table loading/empty text) comes from the Paraglide message catalogue, never hardcoded English.

### Named Rules
**The Shadcn-First Rule.** No new UI primitive is built from scratch if shadcn/ui already ships it. Pull the shadcn block or primitive, re-skin it onto this system's tokens, and swap its primitive to base-ui.

### Buttons
- **Shape:** control radius (8px).
- **Sizes:** `xs` (24px) / `sm` (28px) / `default` (32px) / `lg` (36px) / `touch` (44px, `text-sm`), with matching icon sizes (`icon-xs`…`icon-lg`, `icon-touch`). Desktop-dense by default; `touch` and `icon-touch` exist for mobile sheets and volunteer-facing controls. Outside the volunteer-facing screens a `Button` never fixes `size="touch"` or `"icon-touch"`: leave `size` out (a dialog's or a confirmation's footer included) so `FormControlSizeProvider` makes it 44px in a phone drawer and 32px on a desktop, choose it from a device check (`isTouch ? 'touch' : 'sm'`), or size it down for a mouse with `md:pointer-fine:size-8`. `tests/contract/button.density.unit.test.ts` fails on a breach (#1487).
- **Primary:** solid Deep Chapel Blue with `primary-foreground` text. A primary rendered as a link (`<a>`) dims to `primary/80` on hover; a primary `<button>` has no hover fill change.
- **Outline:** `background` fill with a `border` stroke, hover to `muted`. **Secondary:** `secondary` fill, hover to `secondary/80`. **Ghost:** transparent, hover to `muted`. **Link:** `primary` text, underline on hover.
- **Destructive:** a soft `destructive/10` tint with red text at rest, `destructive/20` on hover. It doesn't read as an alarm until interacted with.
- **Focus:** border shifts to `ring` plus a solid 2px `ring` ring set 2px off the control on a `background` gap, consistent across variants, so focus on a filled primary still measures above 3:1. Disabled is 50% opacity with pointer events off.
- **Context-driven sizing:** a `Button` with no explicit `size` reads `FormControlSizeProvider` context and resolves to `touch` inside a mobile sheet, `default` everywhere else.
- **A Draft Cycle** has one main button, "Abrir ciclo".

### Badges
- **Style:** 20px tall, control radius, `text-xs` medium. Used for counts (unread tabs), staffing percentages and conflict labels.
- **Variants:** default (primary fill), secondary, destructive, outline, ghost: the same vocabulary as buttons. Focus uses a wider 3px `ring/50` ring than buttons.
- **Cancelled:** a cancelled Event or time block always carries the `destructive` badge with Planning's "cancelled" label (`CancelledBadge`), so the builder, Prepare and Planning say it the same way.
- **Ministry Access Level:** the people and Ministry screens show a level as "Voluntário" or "Líder do ministério" ("Volunteer" / "Ministry leader"), from the shared `ministry_access_level_*` messages, never a bare "Líder" that reads like a Role of that name.

### Avatars
- **Shape:** a rounded square at the control radius, every person's avatar, with a photo or with initials.
- **Style:** initials in `AvatarFallback` on a `primary/12` tint with `primary` text.
- **Photo:** a person's Account photo (`AvatarImage`) replaces their initials in exactly five places: the user menu, "Minha conta", the Ministry add-member dialog, the Schedule builder's volunteer rail and its drag preview, and the next Shift's team on Volunteer home. Nowhere else. Without a photo, or when it fails to load, the initials stay. It is decorative (`alt=""`) wherever the name stands beside it. A photo never changes an avatar's shape. The Church's own initials (logo tile, opening screen) are not avatars and never show a photo. The photo's crop is the logo's shared editor with a fixed square, and its previews show the rounded square.
- **Sizes:** `sm` / `default` / `lg` via `data-size`, each with a matching fallback type step.

### Cards / Containers
- **Card:** surface radius (10px), `card` background, `ring-1 ring-foreground/10` instead of a stroke, `text-xs` relaxed body. Vertical padding 1rem with a 1rem internal gap; the `size="sm"` variant drops to 0.75rem and 0.5rem. Images flush to the top edge inherit the corner.
- **`.surface-panel`:** the section-level panel. 14px radius, 1px `border` mixed 12% toward white, and a top-to-bottom lift from `card` mixed 86% with white to plain `card`, in place of a shadow.
- **`.surface-subtle`:** a flatter, recessed 10px container (`card` mixed 58% with white) for nested or secondary content. Use it instead of nesting a second Card.

### Inputs / Fields
- **Style:** control radius, 32px tall, 1px `input` border, `text-xs`. Inside `FormControlSizeProvider size="touch"` they become 44px with `text-sm`, the same automatic promotion as `Button`.
- **Focus:** border shifts to `ring`, plus a 1px ring glow. Focus is never signalled by color alone.
- **Placeholder:** deliberately darker than the usual washed-out gray, so it keeps body-text contrast.
- **Error:** `destructive` border and ring, in both themes.

### Checkbox
- **Shape:** a 16px box at the check radius (4px), never the control radius, so it can't be mistaken for a radio.
- **Colors:** the unchecked border is `muted-foreground`, so the box measures at least 3:1 against `card` and `background`; checked fills `primary` with a `primary-foreground` tick.
- **Hit area:** an `after` overlay extends it 12px sideways and 8px vertically; mobile rows wrap it in a 44px cell.

### Switch
- **Shape:** a 44×24px pill track with a 20px pill thumb that slides 20px when checked. An invisible `after` overlay extends the hit area 10px above and below, giving a 44px-tall touch target without enlarging the visual.
- **Colors:** unchecked track is `input` with an `input` border; checked track and border are `primary`. The thumb is `background`.
- **States:** focus shifts the border to `ring` with a 1px `ring/50` ring; disabled is 50% opacity with a not-allowed cursor. The thumb slide is disabled under `prefers-reduced-motion`.
- **Use:** turning a Module on or off for a Ministry (in the Ministry's Configurações, below) is the one switch that saves at once, with a confirmation first only when work is under way or when turning off would lose unsaved changes. Every other switch is a per-row on/off answer that edits a local draft a Save button commits, such as "available" for each shift on the volunteer availability page: each switch sits in a label with a 44px minimum height, and a sticky full-width `touch` Save button commits the whole list. On the Módulos page (below) a switch changes nothing by itself: it opens a window, and only Confirm there saves.

### Settings with a side list
- **When to use it:** settings of one thing (a Ministry) that belong to several owners: the thing itself and each Module it may use. The list is the index of the settings beside it, and each entry is a page of its own with its own address, so a reload, Back and a sent link open the same entry. A Module joins by registering its entry (name, address, whether it is used, a one-line hint); Core draws the list and imports no Module. Settings that share one owner stay on one page, in sections, without a list. Two lists of different things are routed tabs, not this.
- **Frame:** `MinistrySettingsSurface`, one `.surface-panel` at full page width: the list (13rem, `muted/70`, a rule on its inner edge) and the settings (1rem padding) share it, never two cards. The list stays in sight while the settings scroll. Its breakpoint is the surface's own width (42rem), not the window's. With a single entry there is no list, only the settings.
- **List:** the thing's own entry alone on top ("Geral"), then groups behind a top rule with a muted `text-xs` heading: "Módulos em uso", then "Módulos não usados" in muted text. An empty group isn't drawn. An entry is a link at least 36px tall with its name and, under it, one `text-xs` line on how it stands ("Equipe chega 30 min antes", amber "Encerrando"). The current one is `card` with a `primary/50` border and semibold.
- **Phone:** there is no list page in between. The open entry's title is a 44px button with "Trocar" and a chevron at its end; it opens the same list in a `MobileDrawer`, entries 44px tall. Choosing goes there and closes it; the focus returns to the title.
- **Arrival:** Configurações opens the first Module in use, or Geral when none is: renaming and archiving are rare.
- **Unsaved changes:** nothing is carried from one entry to another. Choosing another entry, a tab, Back or any link with an unsaved draft first asks with `LeaveGuard` ("Sair sem salvar?"), once for the whole entry however many of its forms changed.
- **Who sees what:** an entry the caller may not use isn't in the list. A leader gets the Modules in use, without Geral or a switch, and no Configurações tab when none is left. An old link to a Module the Ministry doesn't use says so in a `FallbackPanel` inside the page.

### A Module's settings in a Ministry
- **Order:** the title (`text-lg` semibold) with "Usar neste ministério" and its Switch at the line's end, then, behind a rule, the Module's sections. For Escala de voluntários the times it serves lead, with "Antes e depois do horário" and "Escala exportada" in a side column (18rem, 24rem with more room); one column when the surface is narrower than 48rem. Section titles are `.workspace-section-title`, 16px.
- **Switch:** only for who may change it. The line under its label says what it reaches: "Vale só para este ministério. Não muda a cobrança da igreja." It saves at once. Switching off with work under way opens an AlertDialog to confirm first, which names the last day and the Cycles it still serves ("Ele encerra depois de 28/02/2027 (Janeiro 2027 e Fevereiro 2027)."); otherwise there is no dialog. A failed save shows a `destructive` `role="alert"` line and the switch returns to the saved state.
- **Encerrando:** an outline amber badge sits beside the title, the last day is said under it, and an outline "Cancelar encerramento" button (`min-h-11` on a phone) takes the Switch's place and acts like switching on; the focus follows from one to the other. Everything below stays open.
- **Not used:** only the title, the Switch and one paragraph: what was set up is kept, and what turning on asks for. No field.
- **Minutes (Scheduling):** Tempo de preparo and Tempo de encerramento, whole minutes 0–240, `IconInputField`s in two columns where the section has 24rem for them, bottom-aligned, stacked otherwise, 44px on a phone. One description says what both are for, and an example on the first time the Ministry serves follows the typing ("Culto 10:30 (10:30–12:30): a equipe chega às 10:00 e fica até 12:45."). The refusal "Informe um número inteiro de 0 a 240." shows at the field before anything is sent.
- **Saving minutes:** typing stages a local draft; one primary Salvar sends only the fields that changed, with a spinner and "Salvando…" while pending. While nothing changed or a save is pending, Salvar is `aria-disabled` at 50% opacity, not `disabled`, so it keeps focus; the fields go read-only during a save. "Salvar grupos" rests the same way. A refused Salvar moves focus to the first refused field. A successful save confirms with the same `toast.success` as the Ministry name form ("Tempos salvos"); a failed save keeps the draft and says so. The switch never carries the draft. While Encerrando the fields and the draft stay; the draft goes only once the Ministry has stopped, with the fields. A stop that takes effect at once asks first ("Desligar sem salvar?") when the minutes or the export groups hold a draft. Without the permission the fields are disabled and there is no Salvar.

### Módulos page
- **Frame:** `/app/modules`, for the Owner and Admins: the intro panel (title, one line and the chips), Billing's alerts, then two columns from lg that end at the same height: "Módulos pagos" and a 20rem side column with "Já incluído, sem custo" over "Faixa de preço". Below lg they stack in that order. No next Bill on this page: it is Faturamento's.
- **Header chips** (`ModulesStats`): "Módulos ligados" ("1 de 3"), "Total por mês" (the list prices of what is on, added up; while any of it is free today it reads "Depois do período grátis R$ 99/mês"; what is turning off is left out and what is free with no end counts nothing; there is no chip while one that is on is locked or waits for its Lock, while all that is on is turning off, or while a price it needs is missing) and "Faixa de preço", each its own chip.
- **Loading:** one skeleton stands for the two columns until the Modules are read and Billing's alert is known (one failed try is enough), then chips, alert and columns land together: nothing on the page moves after it is drawn.
- **Section head:** "Módulos pagos", with the underlined "Ver faturas" at the head's end for who may see the Church's bills (`billing:bills.view`); an Admin who may not reads who takes care of them.
- **Grid** (`ModulesList`, `ModuleCell`): one ruled sheet inside the panel, never cards. Up to three to a row by the room there is (three on a full screen, two on a laptop, one on a phone), four two by two. A short last row stretches, so no hole is left. Each cell draws its top and start rule.
- **Cell:** a 36px tone chip, the name as the Switch's label with one badge, then the eye (`RowViewAction`, "Ver Escala de voluntários") and the Switch at the end; the description under them; at the foot, behind a rule, what it costs. A line under the description holds only what the person has to know or do: why turning on is refused, a cancel that came too late, the next step, the kept data. Never leave one of these behind the eye.
- **What it gives, in the cell** (`ModuleResults`): with up to three Modules, a row for each screen (tone chip, name, one line) shares the height the side column leaves; two or three Modules show them only where they all fit in one row. With more, one line of names, only on a wide grid. The details always have them all.
- **Já incluído** (`ModulesIncluded`): one line for each thing every Church has, a tone chip and its name, which opens its screen.
- **Faixa de preço** (`ModuleRange`): the month's highest number of members ("Chegou a 284 membros neste mês"), never today's, and the Member Ranges in two lines of three, each a thin bar over its bounds, the Church's own bar `primary` and its text semibold. It informs and is never pressed; no price stands there. Its eye ("Ver os preços de cada faixa") opens the price table. It is not there while no Module has a price.
- **What it costs:** what is paid today first, in semibold, then what comes after: "Grátis até 27/01, depois R$ 99/mês", "30 dias grátis, depois…", "R$ 99/mês, a partir do dia em que ligar" (never that it is charged then: those days go on the next 1st's Bill), "Cortesia até 30/06/2027, depois…", "Sem custo durante a cortesia", "R$ 99/mês, funciona até 31/12" (locked: "desliga depois de 31/12"; held by a running Event: "desliga depois do evento"). A turn-off's day is always the last one the Module works, in the church's time zone, on the cell, in the details and in the window: never the 1st it is off. Whole reais in tabular numerals, for everyone who opens the page. While turning on is refused, only the price. What comes after stands at the end of the same line. With the Range, it is part of the Switch's description.
- **No price:** "Este módulo ainda não tem preço." on the cell's line and nothing at the foot; a turn-off that waits says its last day there too, since no cost carries it; the Switch is read-only while off, and the Module isn't in the price table.
- **State badges:** always one, in the Module's own gender ("Ligada", "Desligada"): tinted while on, "Em teste" inside its Trial (not under a Courtesy), outline while off, outline amber "Desligando" while a turn-off waits, outline amber "Só para consulta" while a late Bill locks it, also when a turn-off waits.
- **Details** (`ModuleDetailsWindow`): the eye opens a `medium` `ResponsiveFormSurface` with the cost in a `surface-subtle` strip beside a tone chip, the next size's price ("Se a igreja passar de 500 membros: R$ 139/mês", nothing at the last size, with no price there or while turning off), the full sentence of a state, and what the Module gives, one entry for each screen with its tone chip. A screen's name is a link only while the Module is on and the person holds the permission the menu asks for.
- **Module texts** (`MODULE_TEXTS`): everything that is one Module's own, its name, icon and tone, badge words, results, screens and permissions, lives there; a new Module only adds its entry.
- **Prices** (`ModulePrices`): a `wide` window opened from "Faixa de preço", its description saying which count of members applies. From lg a real table, a row for each Module and a column for each Member Range, from the server's `rangePrices`; each size headed by the same bar as in the card (`RangeBar`) and each Module by its tone chip; the Church's own column is one tinted, rounded block, headed "Sua igreja" in words, its bar `primary` and its prices larger. Below lg a "Tamanho da igreja" select, the Church's own chosen first, over one price for each Module, with its tone chip, in a `surface-subtle` list. A missing price reads "Sem preço", and an off Module wears its "Desligada" badge: it is in no total and its prices are muted. With two or more Modules staying on, a "Total por mês" row, set off by a heavier rule and larger in the Church's own column, adds them up and says of how many ("2 módulos ligados"; "2 módulos ligados, depois do período grátis" while one of them is free today) and reads "Sem total" at a size where one that is on has no price. There is no row at all while one that is on is locked, waits for its Lock, is free with no end or has no price at any size: the sum would not be what the Church comes to pay. A note says that what is turning off is left out.
- **Missing billing details** (`MissingProfileAlert`): here one amber line, "Adicione os dados de cobrança.", who it is for from md, and an outline "Adicionar" that opens Faturamento.
- **Terms of Use:** while the version in effect isn't accepted, an `Alert` (`role="status"`, `FileText` icon, surface radius) stays at the top of the list section with a "Ler os Termos de uso" link that opens in a new tab. In the window that turns a Module on, the Owner gets a checkbox line behind a top rule ("Li e aceito os Termos de uso (versão 1)", a 44px row on a phone) with the same link, and Ligar stays `aria-disabled` until it is ticked. An Admin reads "O Responsável precisa aceitar…" there instead, and Ligar's description points at that sentence. A newer announced version adds one line under the alert with a muted `CalendarClock` icon, its date and its link.
- **The window** (`ModuleChangeWindow`): a switch changes nothing; it opens a `medium` `ResponsiveFormSurface` (a landscape dialog, a sheet on a phone) for that one Module, titled with the question ("Ligar a Escala de voluntários?") over "A mudança vale para a igreja toda." Turning off, "Quando desliga" opens the body, across both columns, so the day is on screen before Desligar on the smallest phone too. Each part is a `surface-subtle` region headed by a tone chip. Under it, two regions sit side by side from md, stacked below: "O que muda na igreja" says what goes ("Quando desligar, …", never as if it were already so), what stays and names each Open Cycle with its last date; "O que muda no pagamento" is a `<dl>` with the price and its Range, when paying starts, and the next Bill. What it says of the Trial or the paid month: "30 dias grátis, até 19/01. Depois, R$ 99/mês.", "Volta no período de teste: grátis até 19/01.", "Passa a ser cobrado a R$ 99/mês. Deste mês, a igreja paga só os dias que faltam" (with ": R$ 41,50." for who sees bills), "Desliga agora ou, se houver um evento acontecendo, quando ele terminar. O período de teste continua contando até 19/01, mesmo com o módulo desligado." (the page isn't told of a running Event; on the last day "… Hoje é o último dia do período de teste."; under a Courtesy, the Courtesy and its last day instead) or "Continua funcionando até 31/01 e desliga no fim do mês pago. Sem reembolso."
- **The next Bill in the window:** a muted term with its issue day, then the new total and due day in semibold and what it would be without the change ("R$ 99,00, com vencimento em 10/01. Sem essa mudança: R$ 0,00."), or that it doesn't change. While the amounts load or fail (`RetryAlert`) the window says so in their place, and Confirm waits: nobody confirms an amount they didn't see. An Admin who may not see bills reads the price, when it starts and who takes care of the bills, with no amounts and nothing to wait for.
- **Confirming:** the footer holds an outline Cancelar and the one button that saves, named for what it does: primary Ligar, `destructive` Desligar. While it waits (Terms, amounts, a save) it is `aria-disabled` at 50% opacity, not `disabled`, so it keeps focus, and its description points at the reason. A failed save keeps the window open with a `destructive` `role="alert"` line. Closing without confirming leaves the switch as it was, with the focus back on it. If the Module changed meanwhile, or turning on is no longer allowed, the window says only that, with Fechar.
- **Waiting:** the Switch stays on, read-only at 50% opacity, the cell says its last day, and an outline "Cancelar desligamento" under it, 44px tall on a phone, is the only thing that cancels it; it is on the cell alone, never in the details, which say the latest time in the church's time zone. It isn't there for a turn-off Billing asked for, nor for one due at the month's end while a Bill is overdue: the cell says why instead, naming the Bill only to who may see bills. Pressing it moves the focus to the Switch; a failed cancel says so under it, one that came too late on the cell's line. Confirming a turn-off that waits shows no success toast: the cell says it.
- **Next step:** while a Module is on and Início still lists the setup steps (no Cycle opened yet), its cell says the first thing left ("Próximo passo: crie os ministérios e abra um ciclo.") with an underlined "Ver os passos no Início". It goes away with the steps, and is not shown over a waiting turn-off or a Lock.
- **Kept data:** an off cell always says it, short and with the day the data goes ("Dados guardados. Serão apagados em 27/12/2027."). That day is the deletion's own, so never write "até" it. The details say what turning on brings back. Once deleted: "Dados apagados em 27/12/2027."
- **Coming deletion:** from the first warning, the same line turns amber with a warning icon ("Os dados serão apagados em 20/01/2027 se você não ligar."), and the details say it in an amber `Alert`. While turning on is refused neither asks for it.
- **Courtesy:** it takes the Trial's place in the cost, for a Module on or off, and no badge names the Trial. A turn-off past the Trial reads "Continua funcionando até 31/01 e desliga no fim do mês." in the window, with nothing about money, and the next Bill there says only "Sem fatura durante a cortesia".
- **Off screen:** the pages of a Module that is off show one centred panel (`ModuleOffScreen`, the same panel as the other full-screen fallbacks): a title that names the Module, the line below and, for who may turn it on, a primary "Abrir Módulos" with an outline "Ir para o início"; for everyone else a primary "Ir para o início". Inside a Ministry's page its title is a level 2 heading.
- **The way there:** a Module's off screen and the refusals of Core actions end with one line (`ModuleTurnOnHint`): an underlined "Abrir Módulos" for whoever may turn it on, "peça a um administrador" for everyone else; on the off screen the line has no link, the button replaces it.

### Faturamento
- **Header chips** (`BillingHeaderChips`): the intro panel's `aside` holds four `HeaderStatChip`s, each label clear alone, with no tooltip: "Faixa de preço" ("até 150 membros"), "Maior número de membros no mês" (the count that prices the Church, never today's), "Faturas em aberto" and "Faturas atrasadas", numbers in tabular numerals and shown at 0 too. The two Bill counts come from the server and cover every unpaid Bill of the Church, whatever its month, each in one of the two by the rule its badge follows; paid and waived Bills are in neither. Under a Courtesy a fifth follows, "Cortesia até". On a phone the header stays no taller than Identidade da igreja's.
- **Columns:** from lg, two rows of two that end together: "Fatura atual" beside "Próxima fatura", then "Dados de cobrança" beside "Faixa de preço" (over "Forma de pagamento", only while automatic Pix is offered), the narrow column 22rem. "Faturas anteriores" and the Finance role panel run full width below. On a phone the same order, stacked. Every panel is a `.surface-panel.workspace-panel-lg` with a `.workspace-section-title`.
- **Loading:** as on Módulos, one skeleton stands for the page until the current Bill, the late Bills, the next Bill and the billing details are read (one failed try, or five seconds, is enough), then chips, alerts and panels land together. "Faturas anteriores" isn't waited for: it is below the rest and moves nothing. The page reads each part once; a panel that mounts later passes `onlyWatches`.
- **Current-Bill panel** ("Fatura atual", `CurrentBillPanel`): the page's answer. The standing badge sits beside the title, then the amount in semibold `text-2xl` over the month and dates, with "Pagar agora" and "Enviar para quem paga" at the end of the same row; the lines follow behind a top rule. A Bill that asks for no payment names its due day only once that is past. A paid Bill says what it was paid with when the provider told us. With no Bill and nothing unpaid the amount's place says "Nada a pagar agora" over what comes next; on a paid or waived Bill, with nothing else unpaid, the same is one muted line under the dates.
- **Next-Bill panel** ("Próxima fatura", `NextBillPanel`): the title over a muted line with the issue and due dates ("Sai em 01/01 · vence em 10/01"); then a `divide-y` list, one line per Module charged: the name in medium weight over a muted detail ("Janeiro 2027, mês inteiro", "22/12 a 31/12, proporcional (10 dias)"), the amount to the centavo at the end in tabular numerals. A Trial that runs past the 1st adds a muted note under the list; one that ends before it says so inside the Module's line ("Em período de teste: grátis até 31/12. Depois, R$ 50/mês."). The total sits behind a top rule, "Total" and its amount in semibold `text-sm`, "Nada a pagar" at R$ 0: the amount due now is the larger one, in "Fatura atual". Above R$ 0 a muted closing line says that the amount can still change until the 1st. In a Courtesy month the panel keeps its title and says only "Sem fatura durante a cortesia" in muted text: no dates, lines or total. Loading is a `Pending` skeleton; a failed read is a `RetryAlert`.
- **Courtesy:** the intro panel adds a `HeaderStatChip` "Cortesia até" with the last day, or "Cortesia" alone with no end. From the ending notice on, an `Alert` (`role="status"`, `CalendarClock` icon) under the intro says "A cortesia termina em 30/06/2027." and "As faturas voltam em 01/07/2027." In a Courtesy month "Próxima fatura" says "Sem fatura durante a cortesia".
- **Late notice** (`OverdueSection`): the amber alert at the panels' own side padding, its title in semibold `text-base` like a panel's. Its "Pagar agora" shows a spinner until its window is on screen. A late Bill reads "Atrasada" with no payer too: "Sem dados de cobrança" is for one still in time.
- **Pagar agora** (`PayNowDialog`): Pix, Boleto and Cartão as tabs, one way on screen at a time, Pix first; a way the provider doesn't give has no tab, and Pix alone has no tabs. Each way is one `surface-subtle` region with one primary button. The Pix region has the QR code (13rem) beside the code, under it on a phone. A copy button reads "Copiado" for three seconds. The Boleto region has "Baixar boleto (PDF)" beside its copy button. The footer holds a pulsing dot with "Aguardando pagamento" (still with reduced motion) and "Enviar para quem paga". On a phone the sheet keeps one height, so the tabs don't move.
- **Billing windows:** a past Bill ("O que foi cobrado", "Situação") and Dados de cobrança ("Quem paga", "Endereço") use two `surface-subtle` regions side by side, each headed by a tone chip, as the Módulos windows do.
- **Locked, on screen:** a paid Module under the Lock is "Só para consulta", never "só leitura": it can be seen and exported, not changed.
- **Payment confirmed** (`PaymentConfirmed`): in the codes' place, centred: a 48px `CircleCheck` in `meter-success` whose tick draws itself once, "Pagamento confirmado" in semibold `text-lg`, the Bill it paid, "Baixar comprovante" (outline) and "Fechar". It fades in once, still with reduced motion. The window's due day goes.
- **Provider documents** (`ProviderDocument`): nota fiscal and comprovante share one outline button. "Baixar" asks the provider for the link, then "Abrir" takes its place and its focus. A paid Bill offers its comprovante in Pagamento confirmado, in Fatura atual and in its window.
- **Past Bills between a phone and a wide screen:** "Módulos" shows from xl and "Nota fiscal" from lg; narrower, the row's window has them, so the eye never leaves the screen.
- **Waived Bill:** an outline badge "Dispensada" takes the standing's place, on "Fatura atual" and on past Bills; "Fatura atual" also says "Esta fatura foi dispensada." in muted text under the total.

### Date & Calendar
- **Calendar:** a flat `background` panel with no card chrome of its own. It always sits inside a `Popover` or a form surface. Day cells are 32px squares at the control radius, nav chevrons are ghost icon buttons, and the month/year dropdown is a bordered control matching every other input, not a bare native `<select>`.
- **Selected state:** a selected day fills solid Deep Chapel Blue with white text, the same treatment as a primary button.
- **DatePickerField:** an outline `Button` trigger (calendar icon plus the formatted date or a placeholder) that opens the `Calendar` in a `Popover`, replacing the OS date picker so the calendar matches the rest of the system in both themes.

### Lists & Tables
- **DataTable:** renders as a `listbox` only when a selection mode is set; otherwise it is a plain `list` with `listitem` rows and an `aria-label`. Loading and empty states default to localized one-line messages. The actions column (`actionsColumnId`, default `actions`) keeps its title for screen readers only; pass `hideName: false` to show it. A focused cell shows an inset 2px `ring` and a focused row an inset 2px `primary` outline, never color alone.
- **A table that doesn't fit below 1280px:** a column whose content is also on the row's own page may be left out there. Pessoas leaves E-mail out; its name, e-mail and Ministry badges are cut only when a row doesn't fit (access badges never), a cut text shows whole in a tooltip on hover or keyboard focus, and with a coarse pointer these texts wrap instead. From 768px to 1023px a detail may instead move to a small muted line under the row's name, in place of its column: the date and time in the Cycle review table, the time on Notificações, Função · Setor on Minha escala. No table turns into cards above 768px.
- **Long names:** a name from the data is cut with the shared `CutTooltip` (`components/ui/tooltip.tsx`), the breadcrumb included: whole on hover or keyboard focus, and it wraps instead for a finger. It never pushes a column, button or badge away. The schedule board's chips and Role names show the whole name with a plain `title` instead.
- **Row actions** (#1487): a row ends with an **eye icon button** that opens the record (a link with a "Ver" tooltip and an aria-label naming the record, "Ver Ana Souza"), then the **⋯ menu** with every other action, last and right-aligned; a row with nothing for the menu shows the eye alone. Both are ghost icon buttons, 44px on a phone, and a phone card carries the same pair at its top right. The record's name or e-mail is plain text, not a second link. Build it with `RowActions`, `RowViewAction` and `RowActionsMenu` (`src/components/row-actions.tsx`), with the generic names "Ver {nome}" and "Ações de {nome}". Every table follows it except Escalas (below): no text buttons ("Abrir", "Editar", "Renomear") in a row, no name as a link, and destructive items (Arquivar, Excluir, Cancelar, Revogar) last in the menu. A record with no page of its own (a Função, a Setor, a time block of the Cycle review) has the ⋯ menu alone. A phone card that is already one link to the record (Escala habitual, Preparar, Minha escala, the Ministry Membros tab) keeps that link and shows no eye. Every component test checks the tables it renders (`tests/setup/row-actions-standard.ts`, run after each test from the component setup): an action in a row's actions cell with visible text, or a link in a row-header cell, fails the test. The tables that needed a choice of their own:
  - **Notificações:** the title, summary and verb tag are plain text; the eye opens the target and marks the row read; the ⋯ menu holds "Marcar como lida" while the row is unread (focus moves to the eye once it goes); the chevron for the details stays, just before the pair.
  - **Disponibilidade:** the eye opens the check whether it is to answer or to review; its name says which ("Responder …" / "Revisar …") and the Pendente badge carries the call to answer.
  - **Escalas** (the one exception, #1487 P25): a row is a Schedule whose two screens are both daily work, so each row shows **two direct actions, one click each**, and no eye or ⋯: compact outline text buttons "Horários" then "Montar escala" (`xs`, last column, right-aligned, 44px on a phone, the same pair on the phone card), named for screen readers "Horários de {Ministry · Cycle}" and "Montar escala de …". A row with nothing to assemble (the Ministry doesn't serve in the Cycle, nobody is assigned and nobody is left to tell; the server's `canAssemble`) offers "Horários" alone, and keeps both while either is there, as after its Events are cancelled. Text, not icons: an icon pair was tried (a clock and a people glyph with tooltips) and rejected after critique, because neither glyph says which screen it opens without hovering, and a phone has no hover (PRODUCT.md: no hover-only affordances). A third action would go to a ⋯ menu after the pair. The guard allows it as the named entry `schedules` in `ROW_TEXT_ACTION_EXCEPTIONS` (`tests/setup/row-actions-standard.ts`), set with `RowActions exception="schedules"`; a new exception needs its own entry and reason there and here.
  - **Revisão do ciclo:** an Event's eye opens its day page (in a Draft or an Open Cycle, not on a cancelled Event or in a Past Cycle); its ⋯ menu holds Prever alteração de horário, Editar horários, Ocultar/Mostrar, then Cancelar evento last. A time block's ⋯ menu holds the same for the block, with Cancelar bloco and Excluir horário last (Excluir disabled on the day's only block). The dialogs live outside the menu.
- **List toolbar** (#1487): the filters and the page's action share one row, `FilterToolbar` (`src/components/filter-toolbar.tsx`, its own stylesheet): filters on the left, the action (Convidar pessoa, Novo ministério) on the right. The search has a fixed readable width (16rem) from md, so the selects fit beside it on a desktop; when the row is narrower the filters wrap to a second line and the action keeps the right column. On a phone the search spans the width, the selects pair up two per line, and the action sits right-aligned below them.
- **Selects open below their trigger:** the house `SelectContent` never lays the chosen item over the trigger (Base UI's `alignItemWithTrigger` is off by default), so every select in a toolbar opens the same way, downward.
- **Ministry select** (#1487): picking one Ministry from a list that grows uses `MinistrySelect` (`src/shared/components/ministry-select.tsx`), the house searchable select on the shadcn combobox recipe (`src/components/ui/combobox.tsx`): a Select-looking trigger whose list opens below it with a "Buscar ministério" field, accent- and case-insensitive. Broad choices ("Todos os ministérios", "Sem ministério" where the endpoint supports it) form their own group above the Ministries, set apart by a separator; the Ministries carry a "Ministérios" group label. The broad choices stay listed whatever is typed: the search filters only the Ministries, and "Nenhum ministério encontrado." speaks for that group alone, below a rule under the broad choices. It searches the options already loaded; a list too long to load whole needs a server search param first.
- **Ministry workspace:** the page you enter from Ministérios opens on the standard intro panel like every page: the Ministry's name, one line on what its space is for, and chips for what the Ministry holds: Líderes, Voluntários, Setores and Funções, plus "Funções sem ninguém" only when some active Role has no active member to serve it. A Ministry holds leaders and volunteers, so there is no Pessoas total. Every count comes from one server read (`GET /ministries/:ministryId/summary`) on every tab, refreshed by member, Sector and Role changes. The panel is informational only: "Guia de configuração" (reopening the setup guide) sits in the body below it, above the guide and the routed tabs, which follow right under the panel.
- **Ministry Membros tab:** a list page inside the Ministry workspace that follows the table standard: its counts are in the workspace's intro panel, then room for the page's add action in the body (never in the intro), a filter bar (search, "Entra como", "Função") kept in the URL and run on the server, and a `surface-panel` `DataTable` with Nome ("você" on the caller's row), Funções (badges, "Sem função"), Entra como and the row actions, one line per desktop row. The row actions follow **Row actions** above: the eye ("Ver {nome}"), then the ⋯ menu with Editar funções, Tornar líder or Tornar voluntário, and Remover do ministério (destructive), offered as the server's hints on the person's card allow and opening the person page's own dialogs, so nobody leaves the Ministry to change someone's place in it. The menu reads those hints when it opens ("Carregando ações…", or "Nenhuma ação disponível"). On a phone each member is one card that opens the person, with the email, and the ⋯ menu beside it (no eye: the card is the way in).
- **Pessoas intro counts:** the total, always; then Administradores, Financeiro, Líderes, Voluntários and Sem ministério, each only when above 0.

### Sheets & Overlays
- **Which window:** a short yes/no question is an `AlertDialog`, a small centred box on every screen, a phone included. Anything with a form, a tool or more to read is a `ResponsiveFormSurface`: a landscape dialog on a computer, a sheet from the bottom on a phone. A question that can also ask for more (a reason, a date, a list to sort out) is a form window. No window is built on `Dialog` or `Drawer` directly.
- **Confirmation (`AlertDialog`):** a 16px semibold title that asks the question and says what kind of thing it is, by name when it has one ("Arquivar o setor Kids?", "Excluir este horário?"), 14px text that says what happens, and two buttons: 44px on a phone, 32px on a computer. No ×: the outline button is the way out.
- **Window buttons:** the way out is `outline` and comes first; the main one names its action ("Arquivar setor", never "Confirmar" or "OK"). The way out reads "Cancelar"; "Fechar" when the window only shows something; "Manter …" when the action is itself a cancellation, so "Cancelar" would be unclear; "Continuar editando" when leaving loses changes. `destructive` marks what is lost, ended or taken away, nothing else.
- **Dialog:** floating radius, `popover` fill, `ring-1 ring-foreground/10`, `shadow-xl`, a 100ms fade-and-zoom in and out. Tab wraps from the last control to the first (and Shift+Tab back) immediately, so a fast second Tab can't escape to the page behind. When the footer already has its own "Close", the × takes a different accessible name (`closeLabel`). On a phone the dismiss button sits above the main one and the close button is 44px.
- **Desktop dialogs open in the middle of the screen:** none is pinned to the top, except a full review. When its content changes under tabs, the parts share one height (Pagar agora). On a phone such a sheet keeps its tallest height (`holdsPhoneHeight`), so the tabs stay under the finger.
- **Desktop dialogs are landscape:** at 1440x900 no dialog is taller than it is wide, in any state. Group fields into columns instead of stacking them (the place fields put the Ministry and level beside the Roles), show described options as equal cards in one row, and let a list that can grow (Roles, blockers) scroll inside a fixed-height region rather than stretch the dialog. Pick the width for the content: the default 24rem for a confirm or one field, `medium` (42rem) for one wrapping group such as the Roles, `wide` (64rem) for a form with two columns. On a desktop a growing list scrolls with an edge fade (`dialog-list-fade`, `components/dialog-list-fade.css`, loaded with its dialogs and out of the entry CSS budget), so a cut row reads as more to come; windows that carry a list (Cycle open, Template collision and precedences, removing template blocks, address in use, Event move preview, giving Ministry access, the Cycle form's refusal, Pedir disponibilidade) take 42rem with the list or body capped at 24rem (10rem for a short text list), and Aplicar modelos takes 64rem with its options in two columns, as do the address form (fields beside the map; its search step is 42rem) and the photo and logo crops (picture beside its controls). The three precedence answers sit in one row. The phone drawer and phone dialogs stay stacked. The people, invitation, J6 and J10 journeys assert the shape (`expectLandscapeDialog`).
- **Drawer (base-ui):** the mobile counterpart to `Dialog`, used through `ResponsiveFormSurface`. A window opened over it leaves it in place, dimmed. A picture that is dragged inside it carries `data-base-ui-swipe-ignore`, so the drag never closes the sheet. Bottom sheet by default (`swipeDirection="down"`), sheet-top corners, a pill grab handle, and no shadow (see Elevation & Depth).
- **ResponsiveFormSurface:** the standard shell for any form that must work on both a desktop admin screen and a mobile volunteer screen. It renders `Dialog` at `≥768px` and `Drawer` below it for the same `children`. The footer (Save/Cancel) renders outside the mobile scroll region so the primary action stays in thumb reach, and the mobile branch wraps its content in `FormControlSizeProvider size="touch"`. Desktop widths: the default, `medium` (42rem, Editar funções) and `wide` (64rem with a fixed header and footer and a scrolling body: Adicionar pessoa, Adicionar a um ministério, Convidar pessoa). The drawer's close affordance is a dedicated 44px ghost icon button, top-right, not the swipe handle alone. While a save is in flight, `closeDisabled` holds every way out (×, Escape, overlay click, swipe), so an edit can't be discarded mid-save. The template editor dialog also asks before leaving with unsaved changes. A scrolling body (the `wide` form and the review) is a `ScrollArea` with `observeContent`, so it shows the app's slim scrollbar, re-measures when a tab or filter changes its content, and holds its own absolute children: only the body scrolls, never the dialog around it.
- **Naming window** (`MinistryNameDialog`): the one window that names a Ministry, a Sector or a Role, new or renamed.
- **Add dialog with two fixed columns** (`AddMinistryMemberDialog`, the Ministry's "Adicionar pessoa"): a wide `ResponsiveFormSurface`. Choose on the left (a searched radio list at a fixed height: initials, name, email, a "você" badge), configure on the right with the Ministry place fields (below). The right column waits with a dashed "pick someone" panel, so nothing reflows on a pick. A row that cannot be picked stays listed, greyed, with an icon and its reason at readable contrast. On a phone the picked person collapses to a card with "Trocar". Its few layout rules live in the dialog's own stylesheet, out of the entry CSS budget.
- **Ministry place fields** (`MinistryPlaceFields`, `shared/ministry-membership/ministry-place-fields.tsx`): the one look for a person's place in a Ministry, in every surface that sets it (Adicionar pessoa, Adicionar a um ministério, Editar funções, Tornar voluntário, and the invite). In order: the Ministry (only where the context does not fix it), the level as two described options (or one line, "Entra como voluntário.", when the caller cannot choose; nothing when the level is not edited here), then "Funções na escala" ("Funções" while Escala de voluntários is off in the church, when the level hints don't speak of schedules either) as checkable pill chips (a checkbox and the name; checked chips take a `primary` border and a 6% `primary` tint), a "Selecionar todas as funções" ghost button when there are two or more, archived Roles still held shown as "Nome · Arquivada", and one rule line under them ("Marque pelo menos uma função." or the leader's "(opcional)"), which a disabled submit points to. Once its column is 44rem wide (a `wide` dialog) the Ministry and level sit on the left and the Roles on the wider right (1fr / 1.2fr), their label rows lined up; narrower (a phone, Adicionar pessoa's right side) everything stacks. On a desktop the chips scroll inside a fixed height that shows half of a sixth row, and an edge fades while there is more past it. Its few rules live in its own stylesheet, out of the entry CSS budget.
- **Invite dialog** (Convidar pessoa, `features/core/invitations/components/invite-dialog.tsx`): invites a person to the Church ("Convidar pessoa para a igreja"), one title whatever the choice. A `wide`, landscape dialog on a desktop. In order: E-mail, as wide as the Ministry column below it; "Entra como" as described options in one row of equal cards, like the place fields' level (Voluntário, Líder do ministério and, for an admin outside a Ministry, Administrador); then the Ministry place fields for a Volunteer or leader (Ministry with `MinistrySelect` on the left, Roles on the right), nothing more for an Administrador. While Escala de voluntários is off in the church, the Voluntário and Líder descriptions don't speak of schedules. A leader of Ministries gets no choice, only "Entra como voluntário.". When there are no Roles yet, an "Abrir funções" link opens them in a new tab. A refused send moves focus to the first field to fix, and a refusal from the server is an Alert under the fields, scrolled into view, so a phone drawer never hides it.
- **Ministry Access Level labels:** show the level as "Voluntário" / "Líder do ministério" (English "Volunteer" / "Ministry leader"), never a bare "Líder", which reads as a Role called "Líder".
- **Toasts (Sonner):** `bottom-right` on desktop, `top-center` on mobile, with the mobile offset pinned at 80px so a toast never lands under the sticky header.
- **Undo toast (`showUndoToast`, `shared/components/undo-toast.tsx`):** the one pattern for a change made with an undo window (UI: Desfazer). A success toast whose title says what changed ("Ana saiu e Bruno entrou."), whose description says who gets a notice and in how many seconds ("Ana recebe um aviso em 8 segundos.", or "Ninguém recebe aviso."), and whose one action is **Desfazer**. The seconds count down from the server's window end, never a fixed length, and the toast lasts exactly until that end: once it closes, the change stands and the notices go out. Desfazer calls the feature's own undo endpoint; a refusal (too late, or the spot changed since) is an error toast saying nothing was undone. Only the person who made the change sees it.

### Signed-out frame (`AuthShell`)
Sign-in, forgot-password and reset-password share one frame: a wide brand panel and a narrow form column (28rem from 1024px, 32rem from 1280px), but only on a screen that is both 1024px+ wide and landscape (the frame's rules live in `src/first-paint.css`, shared with the boot shell below). Everything else stacks: phones, landscape phones and every portrait tablet (iPad Mini, Surface Pro, iPad Pro 13), because a tall portrait panel crops the windows and inflates the lectern. Stacked, the form takes only the height it needs at the bottom of the screen (in thumb reach) and the scene band fills everything above it (at least 12rem), so there is no dead space below the form; the band keeps the brand mark top-left and the tagline bottom-left, as the panel does. From 640px the form widens to 28rem and centres horizontally. Bands up to 2.4:1 keep the close shot of the windows and the Bible; only a wider one (a landscape phone) switches to a framing of just the windows. Every control in the form is `touch`-sized. Sign-in failures render inline (`role="alert"`, `destructive`) above the submit button, never as a toast, and a successful sign-in shows no toast: arriving in the app is the confirmation.

The panel is always dark (it carries `.dark`; `.auth-panel.dark` restates the colour tokens because `@theme` resolves them at `:root`) and holds the brand mark, the tagline "Tudo o que a igreja organiza, em um só lugar." and `SanctuaryLightScene`: a WebGL2 church interior with three round-arched windows in a smooth plaster wall, warm sunlight falling through them onto an open Bible on a wooden lectern. One window mask and one sun direction drive the glass, the beams, the floor patches and the shadows, so light and windows always agree. The frames are neutral (one mullion, two transoms): no cross or other symbol beyond the Bible, so the scene suits any church tradition.

It is built to be light on any hardware: the scene and its light shafts are baked once (progressively, at an adaptive pixel ratio), and each frame only composites them with a slow light swell, drifting haze and dust, capped at 30fps and paused when hidden. The pointer never moves the scene; where it passes through a beam the air glows slightly and the dust swirls away. The panel paints a still image of the scene's real first frame first (one of four crops, picked by the panel's shape); only once that still is on screen and the page is idle does the live scene load, and it crossfades in over the still once it has drawn the same frame. Anything that makes the animation a poor bet keeps the still for good: reduced motion, no WebGL2, Save-Data, a slow connection (2G/3G), under 4 GB of memory or 4 CPU cores, or a scene not ready within 4 s. The tagline and brand mark sit on darkened corners to keep 4.5:1.

Before any script or stylesheet arrives, `index.html` paints a boot shell of this frame on the three signed-out routes: the theme's page background, the panel with its still, and the form outlined in soft bars (the form's own copy set in transparent text with a tinted background, outlined fields, a tinted button bar) that pulse gently and hold steady under reduced motion. It follows the theme and the locale the app will resolve, lands exactly where the real form will, and goes in the same frame AuthShell paints, so the form fills in rather than appears; a start that fails takes it away instead of leaving it over the page.

`GatheringScene` (people drifting into small groups) is kept dormant for the future cells feature and is not rendered.

### Navigation
- **Sidebar head:** the church's logo tile and name. For someone in more than one church it is a menu (`ChurchSwitcherMenu`) that switches churches; the same switcher leads the mobile header.
- **Sidebar shape:** the sidebar follows the church's Modules, not roles. Every role sees the same shape; only the items change with what the person can open. It starts with **Início**, then **IGREJA** (the Core: Ministérios and Pessoas, then, under its **Gerenciar** sub-heading, Identidade da igreja, Modelos de evento, Ciclos, Faturamento, Módulos), then one group per Module that is on (today only **ESCALA DE VOLUNTÁRIOS**). A group with no visible items is not shown. While Escala de voluntários is off, its group goes; no Core item moves, because Modelos de evento and Ciclos are the church's calendar and stay under IGREJA either way.
- **Inside a Module:** IGREJA and every Module share one shape. The items people use come first, with no label (Ministérios and Pessoas; Minha escala and Disponibilidade). The managing items follow under one indented **Gerenciar** sub-heading, in the order the work happens (Identidade da igreja, Modelos de evento, Ciclos, then Faturamento and, last, Módulos; Escalas). Someone with only one side in a group sees that side's items directly under its heading, with no sub-heading.
- **Two heading levels:** a top-level group heading is uppercase, semibold, `sidebar-foreground/72`, `text-xs` with wide tracking on desktop. Gerenciar is sentence case, regular, `sidebar-foreground/72` (lower fails AA contrast at 12px regular), `text-xs`, indented to the item text column, and its items sit behind a thin left guide line. Each group is a nested list labelled by its heading.
- **Folding:** every level folds: IGREJA, each Module and each Gerenciar. The heading is its group's fold button, with a chevron that turns right when folded, `aria-expanded` and `aria-controls` for its list. On desktop every group starts open the first time; after that the sidebar remembers, per browser, which groups are folded and whether it is on the icon rail, and a reload shows it as it was left. The phone drawer ignores that memory: each time it opens, only the groups on the path to the current page are open, and any other opens with one tap. A folded group that holds the current page shows a small `primary` dot after its heading, and screen readers hear "(contém a página atual)"; an open group shows neither.
- **Items:** the current item gets a `primary/11` row with a solid `primary` icon chip; hover is `sidebar-accent/60`, weaker than current. Inactive items are `sidebar-foreground/78`. Exactly one item is current.
- **Icons:** every item has its own icon. Escalas uses a clipboard list, not the people icon of Pessoas; Identidade da igreja uses a church icon, never the gear.
- **Icon rail:** collapsed (240px ↔ 64px), the sidebar shows every visible item with no headings, whatever is folded. A full-width line separates top-level groups, and a short line comes before the Gerenciar items; two lines never stack, and no line comes first. A Gerenciar item's tooltip reads "Gerenciar · Escalas" and its accessible name "Gerenciar: Escalas"; any other item keeps its plain label.
- **No Configurações entry** until Modules have feature toggles, the options inside a Module. A whole Module is turned on and off in Módulos, not there. When Configurações comes, it is the last item in Igreja, after Módulos.
- **Mobile:** a sticky top header (church switcher, search, menu) in the `sidebar` tone with 44px+ touch targets; the menu opens the same grouped navigation in a `MobileDrawer`. In the drawer, headings are 14px with normal tracking and 44px tall, and items keep their 48px rows and icon chips.
- **Tabs:** `Tabs` defaults to a segmented control on a `muted` rail at the control radius; the `line` variant drops the rail and fades a 2px `foreground` underline in under the active label.
- **Routed tabs:** a page holding two lists of different things (Pessoas: Membros and Convites) uses routed tabs, each with its own `DataTable`, filters and URL search params, in a `nav` like the Ministry workspace's; a tab may carry a count badge. The open tab is part of the URL, and the page keeps one sidebar entry: no list gets its own (Convites has no sidebar entry; it lives under Pessoas).
- **Breadcrumbs:** desktop-only, derived from the route path. Opaque IDs (UUIDs) are dropped from the trail unless the segment resolves to a real name through live data, such as a cycle ID rendering as the cycle's name once fetched.

### Home: priority line and cycle band
Home is ordered by what needs attention, not by widget type.

- **Priority line ("Agora" / "Now"):** the one thing Home asks for first, as a sentence and a single `touch` action, in the spotlight card described under Home below. When nothing is pending it collapses to a flat line: the heading and a muted check icon with a calm sentence, no fill, no ring. A volunteer who serves never sees the calm line, because their serving section already says it.
- **Cycle band:** a 10px `muted` timeline track at the control radius. The current cycle sits on it as a `primary/25` span filled to today in `primary/70`, the next cycle as a `primary/12` span with an inset `ring-primary/35` stroke, and today as a 2px `foreground` tick with a small "today" label above it. Below the track, one bar per schedule stage (to prepare, asking, assigning, published) in its stage colour (amber, red, violet, cyan, the same chips as the attention list, softened to 70%); an empty stage's bar is `muted`. Each bar's width grows with its count, each with its label and a Lead-size count, the whole row a link into Schedules filtered to that stage.
- **Counting numbers (`AnimatedNumber`):** a Home number that changes after first paint counts from the value on screen to the new one over 700ms. The count runs in an `aria-hidden` twin; the real text is always the final value, so a screen reader never hears an in-between number. Never animates on first load, never under reduced motion.

**The Final-Text Rule.** Animation decorates a value, it never stands in for it. The DOM text a reader or test sees is the settled value from the first frame; any counting, growing or morphing happens on an `aria-hidden` twin or on layout alone.

### Home: the "spotlight" dashboard
The volunteer's Home is a glance surface, not a task page: no task actions (asking for a swap lives on the shift page). Home greets the person by the hour in the Church's time zone ("Bom dia / Boa tarde / Boa noite, André"); the Church's name lives in the shell. Two columns on desktop: the next shift, "Próximas escalas" and "Sua participação" on the left; the availability request, what else to answer and "Notificações" on the right. A phone reads them in attention order (next shift, the request, what else to answer, notifications, agenda, participation). Every card always shows: an empty one holds a dashed panel with its icon, a title and one line on what will arrive there ("Nenhuma escala marcada · Quando seu líder publicar…"), so the page keeps its shape for a new volunteer.

- **Sections by role:** Home groups its cards into the caller's roles, in Home's own order and with Home's own names: Servindo (their own shifts), Liderança (the ministries they lead, or every ministry for an admin), Igreja (people and setup). For a caller who also leads or manages, Servindo moves below Liderança and Igreja while they have no shift, no request and nothing new, decided once those reads have answered. Each section opens with an icon, its name, a hairline and one plain line saying whose work it is. A caller with one role sees no section title (screen readers still hear it). The priority card ("Agora") shows inside the section it belongs to: an availability request opens Servindo, a staffing gap or unanswered requests sit beside "Escalas que precisam de atenção", setup or people without a ministry open Igreja. No card repeats its section's name.
- **Igreja:** two cards. "Pessoas": the total, one bar of who serves in some ministry, and a row per access level with its count, share ("<1%", ">99%" at the edges) and its own meter; levels overlap (an admin may also lead), so they are never stacked into one bar. "Precisa de atenção": only what waits, each a large amber count with the way in; everything at zero folds into one "Em dia: …" line, and nothing waiting is the card's empty state.

- **Next-shift card:** lit by a soft cyan-and-violet "spotlight" (blurred blooms behind the card that drift slowly; still under reduced motion). A light card in light mode; in dark mode a card on the app's own slate (hue 252), where its text and controls re-tune for the dark surface. It carries the date tile (solid header), the shift, any other shift that same day, who serves with you and the leader. "Ver escala" sits at the foot of the countdown tile.
- **Live countdown tile:** a frosted glass tile in its own 12rem column at the card's right (its foot on a phone). It stays in the layout flow, so the card grows with whichever state it shows and the in-progress ring never overflows. Days away it says "Faltam 3 dias"; on the day "2 h 15 min" counting every 30 s; during the shift a cyan-to-violet ring fills from start to end with the time left. Numbers count to new values.
- **Sua participação:** factual serving stats, never rewards: shifts in the last 6 months, the monthly average, shifts scheduled ahead, and a block chart per month (served blocks in a violet-to-cyan gradient with a soft glow, scheduled shifts hatched, the exact count on each column, the average as a dashed line). Each day is one rounded segment, its shifts split by hairlines, with a gap before the next day, so a busy month reads as days. A month opens its detail on hover or tap, grouped by day under a weekday-and-date heading marked served (filled) or ahead (hatched); it shows three days, then "Ver mais", and once longer it scrolls in a ScrollArea whose bar shows only while scrolling. With nothing served or scheduled the six empty months still show, with a note pill over them. No heatmaps, streaks, badges or rankings.
- **Priority ("Agora") for an availability request:** the same spotlight card, lit warmer (coral and violet; stronger red once overdue) because it needs the person. It says what is asked ("12 turnos em 8 dias", one small tile per open day with its weekday, day and month) and, in the frosted tile, how long is left ("15 dias para responder · até sexta-feira, 18 de dezembro"; "Último dia"; "Prazo passou · ainda dá para responder") above "Responder", which keeps the app's own button colour. It reads the request through the answer page's own query, so "Responder" opens already filled.
- **Priority ("Agora") for a leader or admin:** the same warm card. The sentence says what needs them (a Ministry's biggest gap, unanswered availability, unfinished setup, people without a Ministry); the frosted tile holds the share behind it ("8% preenchida", a meter, "14 de 164 vagas"; or "responderam") floored as Cobertura floors it, above the one action.
- **Leader and admin cards:** the attention list reads by stage colour (a chip per row: to prepare amber, asking red, assigning violet, published cyan), ministry in bold beside its Cycle, what is outstanding, a chevron; the cycle band's stage bars take the same colours. Cobertura shows the focus Cycle as a cyan-to-violet ring with its percent inside. "Últimos ciclos" is a paired column chart per Cycle (spots filled in the chart gradient, answers given in solid cyan, the exact percent on each column), its numbers listed for screen readers.
- **Type:** hero lines 24 px, card titles and rows 16 px, supporting facts 14 px; 12 px only for tags (date-tile caps, chart axes and column counts).
- **Header chips:** each card's title has a small icon on a 15% tint of its own colour (time cyan, participation violet, agenda blue, notifications amber, answer red); the agenda's day tiles, each notification's kind icon and the leader cards' stage chips use the same chips, so colour runs through the page in one vocabulary. The chip tones are shared app-wide (the Notifications page, the bell and the invitation page use them too), not Home's alone.

**The Spotlight exception.** The spotlight glow, the gradient chart blocks and the blocks' one-time rise on load are the deliberate exceptions to "gradients are page-background only" and "never animate on first load", confined to Home; the chip tones are not part of the exception and are shared app-wide. Tokens live on `.home-dash` (`--dash-*`, and `--chip` per `[data-tone]`) in `src/features/core/home/components/home-dash.css`, which loads with Home's route rather than the entry stylesheet.

### Board: read-only and phone
- **Title:** it names the Ministry and the Cycle.
- **Read-only:** while the Module is locked or the Cycle is past, nothing on the board changes, and that is said once, above the board. When no Shift takes changes there is no Volunteer list.
- **Person picker on a phone:** the bottom drawer (`ResponsiveFormSurface`).

### Board: Swap requests
How a Ministry leader, or a ChurchAdmin, works a Swap request on the Cycle's board. Its few one-off rules live in `swap-request.css`, which loads with the builder's route, out of the entry CSS budget.

- **Swap tag:** "Troca · em N dias" as the right half of the person's Assignment chip: a split chip, one outline around two buttons (the name opens the picker, the tag the request), the way "Líder do ministério" sits inside a leader's chip. The tag keeps the Staffing Meter's warning tone (a `meter-warning` 15% fill, `foreground` text) with a `meter-warning` 60% divider where it meets the name; 12px or larger and never wrapping its own text, with a 24px hit area (44px on a phone). On one line on a desktop lane; a lane too narrow for both puts the tag under the name, inside the same outline, rather than past the lane's edge. Focus rings stay inside the outline. When someone marked the request "Vou ver", an eye icon and their name ("você" for the caller) follow, and the tag's accessible name says who. Opening a tag scrolls the board only as far as needed, never sideways past the cell. The header's "Pedidos de troca · Ver próximo" is a real button carrying the server's open count; it steps through the requests in the server's order, soonest Shift first.
- **Request balloon:** a popover anchored on the Assignment, titled, with ×, trapping focus and returning it to the tag on close. It says who asked, when the Shift is, the reason as a quote, and "Você manteve um pedido anterior em …" when an earlier request was kept; the mark button reads "Vou ver" / "Estou vendo" / "Assumir", with who else is looking; then Manter and Trocar. Message drafts stay per request across steps. A request that is no longer open opens read-only, showing how it ended.
- **Covering strip:** Trocar shrinks the balloon to a one-line strip on the chip (the swap icon, "Escolha na lista ao lado quem entra no lugar de X" from xl or "…na lista abaixo…" where the rail stacks under the board, Voltar, Só tirar), at most 32rem wide, on a `primary` 8% tint with a `primary/45` ring. It stays above the chip, never flipping onto the chip's own picker, and within the board, never over the rail. It stops trapping focus so the cell's own picker and the rail stay usable, and Esc returns to the request. While covering, the picker offers no bare Remover or Mover: only the cover takes the requester off.
- **Rail's covering mode:** the volunteer rail on the right leads with "Quem entra no lugar de X?", the spot (Sector, Role, Event and time) and "Voltar ao pedido" on its own row, on the strip's tint, and stays sticky while the board scrolls. The rail gets a `primary` border with a 3px `primary/15` halo and is named by the question as a landmark. It lists the rail's existing ranking for that spot, best first, with Ideal, the unavailable warning and double-booked people disabled. "Escolher" replaces "Selecionar turno" and leads to the same confirm step as the cell's picker. The heading scrolls into view only as far as needed (nothing moves beside the board; below xl the list comes up), and focus lands on the best candidate with its focus ring showing even after a mouse click.
- **One outline per worked spot:** the spot being covered carries a single 2px `primary` ring on its chip; the cell's focus tint stays off while covering, so the leader never sees two outlines.
- **After a cover:** the undo toast (see Sheets & Overlays), and on the board either the new person's chip with a muted "trocado agora" beside it or, when the spot was left open, a dashed "Vaga aberta" pill (`muted-foreground` dashed border and text), until the spot is filled or the cover undone.
- **Phone:** below 768px (or when the spot is off the board) the tag opens a bottom sheet that holds the whole flow: the request, the mark, Manter, Trocar with the board's own rail inside it (titled "Trocar X"; no card frame, no halo, no drag grip, at most 20rem tall; focus on the best candidate) and Só tirar below, the confirm step and the read-only outcome. Targets are 44px and text 14px; focus moves into each new step and returns to the tag when the sheet closes.

### Notifications
The Notifications page follows the table standard: the intro panel, then one `surface-panel` card that opens on "N não lidas · Marcar todas como lidas" ("Tudo lido" with the button disabled) above the `DataTable` and "Carregar mais". Its one-off rules live in `notifications-page.css`, which loads with the page's route, out of the entry CSS budget.

- **Kind chip:** each category's icon on a 15% tint of its tone (Escalas agenda blue, Disponibilidade answer red, Trocas time cyan, Ministérios e convites serve violet, Eventos notice amber, Igreja a church icon on its own neutral slate `church` tone, which names no urgency; an unknown kind the bell on notice). One shared component and stylesheet (`kind-chip.css`), so a kind looks the same on the page, the bell, Home and the invitation page.
- **Tone chip (`ToneChip`):** the same chip for a thing that is not a Notification: Módulos gives each Module, screen and window region one. The icon is always beside the words it stands for.
- **Unread dot:** a `primary` dot on the chip's corner, ringed in the card colour; screen readers hear "Não lida" before the title.
- **Day-grouped row:** full-width day rows ("Hoje", "Ontem", "Terça, 1 de dez.", sentence case) on a `muted` band that holds in dark mode, grouping the server's order by the Church-Timezone day. From lg a row is one line: chip, then title, muted summary and verb tag as plain text, the time, then the chevron and the row actions (see **Row actions**: the eye opens the target and marks the row read, the ⋯ menu holds "Marcar como lida" while unread), last and right-aligned. A Notification with no place its reader may open (an Ownership Transfer the receiver is told of before it takes effect, or after it is cancelled) has no eye, its column kept empty; tapping it marks it read and stays on the page. The chevron shows only when there is more to read. A long title or summary is cut so the actions never leave the card; a cut row shows both whole in a tooltip on hover or keyboard focus. Below lg, and with a coarse pointer, which has no hover, they wrap in full instead of being cut, and the actions stay in the card; below lg the time has no column and sits under the text.
- **Verb tag:** "Responder", "Resolver", "Preparar", "Aceitar", "Pagar" as a `primary` 10% tag with an arrow, beside the summary, never a button of its own. It shows only while what it asks for is still open; the rest of the row stays.
- **Expanded detail:** a full-width row under its Notification, lined up with the title: one line per Shift or change, never cut short, with "Adicionado" (`meter-success`), "Removido" (`destructive`) and "Alterado" (`meter-warning`) labels in a column that appears only when a line is labelled, then any message in muted text. Lines that open a place of their own (an open availability check, a published Schedule) are links. Expanding marks the row read.
- **Phone card:** chip, title at 16px above a 14px summary, both wrapping in full, then one line with the time under the chip, the tag under the title and the row buttons at the right edge. With no room beside the tag (a 320px screen, large text), the buttons drop to a line of their own. A tap anywhere above the detail opens the Notification; the expanded detail follows under a divider.
- **Older "when":** a Notification from before today reads "Terça, 1 de dez., 19:00"; today's reads the time alone ("10:42"), yesterday's "Ontem, 21:10".
- **Filters:** on desktop a bar of "Só não lidas", Tipo, Ministério and Período (two house date pickers). On a phone "Só não lidas" stays in view and the rest sits behind a "Filtros" button with a count of the active ones, opening a drawer. The drawer's "Limpar" clears Tipo, Ministério and Período but keeps "Só não lidas".
- **Bell and Home row:** the shared row, unread only: chip with the dot, title and summary (two lines each), then when it arrived and the verb tag; the whole row is the click target.

### Staffing Meter (signature component)
A dedicated component with two renderings: a compact percentage `Badge` per event-time-block and a full `Progress` bar per event, both colored by the status vocabulary. The bar fills from `--meter-danger` under 50%, `--meter-warning` from 50–99% and `--meter-success` at 100% (`bg-meter-*`): `destructive`, `yellow-700` and `green-700` in light mode, `destructive`, `yellow-400` and `green-500` in dark, chosen so each fill measures at least 3:1 against the `muted` track and the `card`/`popover` surface (the lighter `yellow-500`/`green-600` fell to about 2:1 and 2.8:1 in light mode). A slot with no requirement shows a neutral `muted-foreground/30` bar. In the proposal review, the meter shows a change: it fills to the result, with a 2px notch where the board stands today. This is the main home of the Traffic-Light Exception. On the Home dashboard the meter runs softened: the same three hues at 60–70% opacity (bar and coverage ring alike), with the open-spot count as plain muted text, so a page of meters reads calm rather than loud.

## Do's and Don'ts

### Do:
- **Do** carry every UI surface in Atkinson Hyperlegible; it's the accessibility commitment the whole system is built on.
- **Do** keep `primary` to ≤10% of any screen; reach for opacity tints (`/8`–`/15`) before a solid fill.
- **Do** keep cards, panels and list rows flat with `ring-1 ring-foreground/10` or a `border`; reserve shadow for popovers, dropdowns, dialogs and the command palette.
- **Do** use green and amber only for staffing, availability confirmation and needs-attention notices, and take red from the `destructive` token.
- **Do** size touch targets at 44px+ on mobile and volunteer-facing controls, even when the desktop control is 32px. Use the `touch`/`icon-touch` size, wrap the region in `FormControlSizeProvider`, or extend the hit area the way `Switch` does.
- **Do** pick corners from the `.radius-*` role utilities.
- **Do** give `DropdownMenu` a higher z-index (`z-60`) than any dialog, drawer, popover, select or tooltip (`z-50`) it might be triggered from, per the Escalation Rule.
- **Do** reuse local `@/components/ui` primitives (Button, Card, Badge, Input, Switch, Dialog, Tabs) rather than one-off styled elements.
- **Do** build every new component on shadcn/ui, re-skinned onto this system's tokens and swapped to `@base-ui/react`.
- **Do** re-tune colors for dark mode rather than inverting them, and re-check AA contrast for any token you change (the `destructive` lightness change is the precedent).
- **Do** source every built-in label, including screen-reader-only text, from the i18n message catalogue.
- **Do** animate only value changes, with the shared 700ms `cubic-bezier(0.16, 1, 0.3, 1)` ease-out, and drop to instant under `prefers-reduced-motion`.

### Don't:
- **Don't** introduce a cream, sand or warm-tinted body background; the app background is a cool near-white.
- **Don't** use gradient text, hero-metric tiles, side-stripe colored borders or tiny uppercase eyebrow labels; the sidebar's top-level group headings (IGREJA and the Module headings) are the only uppercase labels, and they don't spread into page content. Gerenciar and other sub-headings are sentence case.
- **Don't** add a second display typeface "for hierarchy." One family, weight and size do the work.
- **Don't** put a resting shadow on an in-flow surface (card, panel, table row) or on a full-bleed bottom sheet.
- **Don't** use raw `red-*` classes or use status colors for anything decorative or unrelated to state.
- **Don't** ship a component with only a default state; every interactive control needs hover, focus-visible, disabled and, where relevant, loading and error states.
- **Don't** carry admin density (32px controls, `text-xs` everywhere) into volunteer-facing mobile flows without upsizing touch targets first.
- **Don't** use a pill radius on buttons or badges; pills are for toggles and handles.
- **Don't** build a bespoke mobile-vs-desktop form component; reuse `ResponsiveFormSurface` for the `Dialog`↔`Drawer` swap.
