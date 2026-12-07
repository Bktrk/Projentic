---
name: Projentic
spec: The old app is the design spec. No visual changes unless Berk asks.
sources:
  - src/styles/theme.css
  - src/styles/tokens.css
  - src/styles/base.css
  - src/styles/skins.css
  - src/styles.css
  - src/lib/types.ts
  - src/lib/color.ts
  - src/components/settings/appearance-settings.tsx
  - src/components/ui/*
  - src/components/layout/*
  - index.html
theme:
  mechanism: data-theme, data-accent, and data-chrome on the document element
  defaultTheme: dark
  defaultAccent: slate
  defaultChrome: sheet
  defaultTintStrength: 28
  defaultBrightness: 50
  defaultGlassOpacity: 40
colors:
  dark:
    source: src/styles/theme.css
    background: "#0b0c0e"
    elevated: "#12141a"
    card: "#151820"
    subtle: "#1c1f28"
    foreground: "#eceef2"
    muted: "#9399a8"
    faint: "#6b7280"
    accent: "#8fa3b8"
    accentForeground: "#0b0c0e"
    success: "#5d9b7a"
    warning: "#c4a35a"
    danger: "#c47474"
    canceled: "#3a3d46"
    border: "color-mix(in oklab, #eceef2 12%, transparent)"
    borderStrong: "color-mix(in oklab, #eceef2 22%, transparent)"
  light:
    source: src/styles/theme.css
    background: "#f4f5f7"
    elevated: "#ffffff"
    card: "#ffffff"
    subtle: "#ebecef"
    foreground: "#14161c"
    muted: "#5c6370"
    faint: "#8b919c"
    accent: "#4a647c"
    accentForeground: "#f7f8fa"
    success: "#3d7a5c"
    warning: "#9a7a2e"
    danger: "#b05454"
    canceled: "#d4d6db"
    border: "color-mix(in oklab, #14161c 12%, transparent)"
    borderStrong: "color-mix(in oklab, #14161c 20%, transparent)"
  accents:
    source: src/styles/theme.css
    slate: { dark: "#8fa3b8", light: "#4a647c" }
    teal: { dark: "#6fad9e", light: "#2f6f62" }
    indigo: { dark: "#7b8fc4", light: "#3f5080" }
    rose: { dark: "#c48a94", light: "#8f4d58" }
    amber: { dark: "#c4a86a", light: "#8a6b24" }
    darkForeground: "#0b0c0e"
    lightForeground: "#f7f8fa"
  semantic:
    source: src/styles/tokens.css
    destructiveForeground: "#fafafa"
    selection: "color-mix(in oklab, var(--app-accent) 35%, transparent)"
  priorityFallback:
    source: src/styles/skins.css
    danger: "#e07070"
    warning: "#c4a86a"
    muted: "#8a94a6"
  groupPalette:
    source: src/lib/types.ts GROUP_COLORS
    values:
      - "#e05c5c"
      - "#e07a3a"
      - "#d4a017"
      - "#a3b84a"
      - "#4caf7a"
      - "#2db5a0"
      - "#2a9db8"
      - "#3d7ee6"
      - "#5b6ee1"
      - "#8b5cf6"
      - "#c44fd1"
      - "#e05aa8"
      - "#e86b8a"
      - "#8d6e63"
      - "#6b8f71"
      - "#4a90a4"
      - "#c47b4a"
      - "#5c9e8f"
      - "#9b6b9e"
      - "#d17b5a"
      - "#6a7fdb"
      - "#b8a03a"
      - "#3f9c8f"
typography:
  source: src/styles/tokens.css and src/styles/base.css
  sans: '"Segoe UI", system-ui, -apple-system, sans-serif'
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'
  lineHeight: 1.5
  scale:
    "2xs": 0.625rem
    xs: 0.75rem
    sm: 0.875rem
    base: 1rem
    lg: 1.125rem
  chrome:
    classic:
      product: 0.875rem
      view: 0.875rem
      panel: 0.75rem
    sheet:
      product: 1.375rem
      view: 1.125rem
      panel: 0.8125rem
  componentSizes:
    source: src/components/ui/button.tsx, src/components/ui/badge.tsx, src/components/views/graph-floating-panel.tsx
    button: 0.875rem
    buttonSm: 0.75rem
    buttonXs: 10px
    badge: 11px
    graphPanelTitle: 11px
    dateField: 0.75rem
spacing:
  source: src/styles/tokens.css, src/lib/types.ts, src/components/layout/*, src/components/ui/button.tsx
  headerPadY:
    classic: 0.5rem
    sheet: 0.75rem
  sidebarRailBase: 14rem
  sidebarRailMax: 28rem
  sidePanelRailBase: 18rem
  sidePanelRailMax: 36rem
  sidebarDrawer: "min(100%, 17.5rem)"
  button:
    default: "h-9 px-3.5 py-2"
    sm: "h-8 px-2.5"
    xs: "h-6 px-1.5"
    lg: "h-10 px-5"
  topbar: "gap-2 px-3 sm:px-4"
  sidebarItem: "gap-2.5 px-2.5 py-2"
  dialog: "p-5 gap-4"
  graphPanelBody: "p-2"
  graphPanelHeader: "px-1.5 py-1"
radii:
  source: src/styles/tokens.css
  sm: 6px
  md: 10px
  lg: 14px
  xl: 18px
  "2xl": 22px
  full: 999px
shadows:
  source: src/styles/tokens.css
  dialog: "0 18px 40px rgb(0 0 0 / 28%)"
  classicPanel: "0 1px 2px rgb(0 0 0 / 6%)"
  sheetLight: "inset 0 1px 0 rgb(255 255 255 / 6%), 0 1px 0 rgb(0 0 0 / 4%), 0 8px 24px rgb(0 0 0 / 6%)"
  sheetDark: "inset 0 1px 0 rgb(255 255 255 / 4%), 0 8px 28px rgb(0 0 0 / 35%)"
  sliderThumb: "0 1px 3px rgb(0 0 0 / 25%)"
  miniSliderThumb: "0 1px 2px rgb(0 0 0 / 25%)"
zIndex:
  source: src/styles/tokens.css
  sidebar: 40
  sheet: 45
  dialog: 50
  toast: 60
---

# Projentic style

The old app is the design spec. No visual changes unless Berk asks.

Every token below is copied from that app. Paths below are from the old app tree (`src/...`). The rewrite uses the same files.

## Overview

Projentic is a dark, quiet desktop shell. The default appearance, from `src/lib/types.ts` `DEFAULT_SETTINGS`, is theme `dark`, accent `slate`, chrome `sheet`, tint strength `28`, brightness `50`, glass opacity `40`.

Color lives on `--app-*` in `src/styles/theme.css`. `src/styles/tokens.css` maps those onto Tailwind v4 `@theme` names (`--color-background`, `--color-primary`, and the rest) and sets type, radius, shadow, and z-index. `src/styles.css` imports Tailwind, `tw-animate-css`, then `tokens.css`, `theme.css`, `base.css`, `skins.css`, and `codemirror-markdown.css`.

`src/components/app-shell.tsx` writes `data-theme`, `data-accent`, and `data-chrome` on `<html>`. `src/lib/color.ts` `applyThemeColors` then mixes the accent into the surfaces when tint or brightness is off the neutral point. Custom accent hex is set inline on `--app-accent` (`theme.css` says so). There is no separate Tailwind config file; the theme block in `tokens.css` is the config.

The first paint in `index.html` is `#0b0c0e` so the window does not flash white.

## Colors

Roles, dark then light, from `src/styles/theme.css`:

| Role | Token | Dark | Light |
| --- | --- | --- | --- |
| Page | `--app-bg` | `#0b0c0e` | `#f4f5f7` |
| Raised surface | `--app-elevated` | `#12141a` | `#ffffff` |
| Card | `--app-card` | `#151820` | `#ffffff` |
| Secondary fill | `--app-subtle` | `#1c1f28` | `#ebecef` |
| Text | `--app-fg` | `#eceef2` | `#14161c` |
| Muted text | `--app-muted` | `#9399a8` | `#5c6370` |
| Faint text | `--app-faint` | `#6b7280` | `#8b919c` |
| Accent | `--app-accent` | `#8fa3b8` | `#4a647c` |
| Accent text | `--app-accent-fg` | `#0b0c0e` | `#f7f8fa` |
| Success | `--app-success` | `#5d9b7a` | `#3d7a5c` |
| Warning | `--app-warning` | `#c4a35a` | `#9a7a2e` |
| Danger | `--app-danger` | `#c47474` | `#b05454` |
| Canceled | `--app-canceled` | `#3a3d46` | `#d4d6db` |

Borders are `color-mix` of the foreground at 12% (and 22% dark / 20% light for `--app-border-strong`).

Accent palettes in the same file, dark / light: slate `#8fa3b8` / `#4a647c`, teal `#6fad9e` / `#2f6f62`, indigo `#7b8fc4` / `#3f5080`, rose `#c48a94` / `#8f4d58`, amber `#c4a86a` / `#8a6b24`. Dark accent text is `#0b0c0e`. Light accent text is `#f7f8fa`.

`tokens.css` maps `--color-primary` to the accent, `--color-secondary` and `--color-muted` and `--color-accent` to `--app-subtle`, `--color-destructive` to danger, and `--color-destructive-foreground` to `#fafafa`. Selection in `base.css` is the accent at 35%.

`skins.css` priority fallbacks, used only when the app token is missing: danger `#e07070`, warning `#c4a86a`, muted `#8a94a6`.

Group and tag dots use `GROUP_COLORS` in `src/lib/types.ts`, in order: `#e05c5c`, `#e07a3a`, `#d4a017`, `#a3b84a`, `#4caf7a`, `#2db5a0`, `#2a9db8`, `#3d7ee6`, `#5b6ee1`, `#8b5cf6`, `#c44fd1`, `#e05aa8`, `#e86b8a`, `#8d6e63`, `#6b8f71`, `#4a90a4`, `#c47b4a`, `#5c9e8f`, `#9b6b9e`, `#d17b5a`, `#6a7fdb`, `#b8a03a`, `#3f9c8f`.

Tint and brightness do not add new hex values. `applyThemeColors` mixes the existing surface hex with the accent pigment, and lifts toward `#ffffff` or `#000000` by at most 0.38.

## Typography

From `tokens.css` and `base.css`.

Sans is `"Segoe UI", system-ui, -apple-system, sans-serif`. Mono is `ui-monospace, "SF Mono", Menlo, Consolas, monospace`. Body line-height is `1.5`. Antialiased.

The scale is `--text-2xs` `0.625rem`, `--text-xs` `0.75rem`, `--text-sm` `0.875rem`, `--text-base` `1rem`, `--text-lg` `1.125rem`.

Chrome type, same file:

- Classic (also the fallback before `data-chrome` is set): product `0.875rem`, view `0.875rem`, panel `0.75rem`.
- Sheet: product `1.375rem`, view `1.125rem`, panel `0.8125rem`.

`app-sidebar.tsx` sets the product name with `--text-product`, semibold, tight leading. `app-topbar.tsx` sets the view title with `--text-view`, semibold, tight tracking, and the project name at `text-sm` normal muted. Graph panel titles are `text-[11px]` medium (`graph-floating-panel.tsx`). Badges are `text-[11px]` (`badge.tsx`). Buttons are `text-sm`, small buttons `text-xs`, extra-small `text-[10px]` (`button.tsx`). Date fields are `text-xs` / `0.75rem` (`date-field.tsx`, `skins.css` `.task-date-field`).

## Layout

The shell is a full viewport column (`h-dvh`) from `app-shell.tsx`: left rail, top bar, main view, optional right detail rail. Rails use `react-resizable-panels` (`resizable-rails.tsx`). Widths come from `src/lib/types.ts`: sidebar base `14rem` max `28rem`, side panel base `18rem` max `36rem`. The mobile drawer in `app-sidebar.tsx` is `w-[min(100%,17.5rem)]`, fixed, `z-40`, border-right, elevated background.

Sheet header padding is `0.75rem`; classic is `0.5rem` (`--header-pad-y`). The top bar is a flex row, `gap-2`, `px-3` (`sm:px-4`), bottom border, elevated at 80% opacity, backdrop blur (`app-topbar.tsx`). Sidebar items are `gap-2.5`, `px-2.5`, `py-2`, `rounded-lg`, `text-sm`. Active item is `bg-secondary` and medium foreground. Idle item is muted and hovers `bg-secondary/60`.

Z-index from `tokens.css`: sidebar 40, sheet 45, dialog 50, toast 60. The task sheet in `app-shell.tsx` also uses `z-[70]`.

Default chrome is sheet, so the panel shadow is the dark sheet stack: an inset 4% white hairline plus `0 8px 28px rgb(0 0 0 / 35%)`.

## Components

**Buttons** (`src/components/ui/button.tsx`). Inline flex, `gap-2`, `rounded-md`, `text-sm`, medium, 150ms transition, focus ring `ring-2` at 60% of `--color-ring`, disabled opacity 50, active scale `0.98`. Variants: default is primary fill; secondary is secondary fill; outline is a border and transparent fill; ghost has no fill until hover; destructive uses the danger color; link is underlined primary text. Heights: default `h-9`, sm `h-8`, xs `h-6`, lg `h-10`, icon `h-9 w-9`, icon-sm `h-8 w-8`, icon-xs `h-6 w-6`. `IconButton` is a ghost icon-sm unless told otherwise.

**Inputs** (`input.tsx`, `textarea.tsx`, `date-field.tsx`, `field.tsx`, `label.tsx`). Date shell is `h-8`, mono `text-xs`, border, `bg-secondary/40`, horizontal padding `0.625rem` (`px-2.5`). `.task-date-field` in `skins.css` is `2.25rem` tall and `0.75rem` type. Labels sit with the field helper in `field.tsx`.

**Rows** (`list-row.tsx`, `group-header.tsx`, `task-row.tsx`). A row is transparent-bordered, `select-none`. Selected is `border-primary/40` and `bg-primary/10`. Locked is opacity `0.70`. Completed text is muted. Dragging a task or kanban card is opacity `0.5` (`skins.css`). A drop target is a 1px dashed accent outline, offset `-1px`. Canceled tasks are opacity `0.55`, grayscale `0.85`, title struck through at 1px.

**Panels** (`panel.tsx`, `detail-panel.tsx`, `side-panel.tsx`, `sheet.tsx`). Surfaces use card or elevated, the border token, and the panel shadow. The right rail is the task detail.

**Sidebar and top bar.** See Layout. Product name uses `--text-product`. View title uses `--text-view` plus the project after a slash.

**Dialogs** (`dialog.tsx`). Overlay is `bg-black/55`, z-50. Content is centered, `w-[calc(100%-2rem)]`, `max-w-md`, `gap-4`, `rounded-xl`, border, `bg-card`, `p-5`, `shadow-xl`. Tokens also define `--shadow-dialog` as `0 18px 40px rgb(0 0 0 / 28%)`.

**Badges** (`badge.tsx`). Pill, `rounded-full`, `px-2`, `py-0.5`, `text-[11px]`, medium, wide tracking. Default is `bg-primary/15` and primary text. Secondary, outline, success, warning, and danger follow the same 15% fill pattern.

**Graph panels** (`graph-floating-panel.tsx`, `skins.css`). A panel is absolute, `z-30`, `w-44` (`sm:w-48`), `rounded-lg`, border, shadow-lg, a 60% border ring, and `backdrop-blur-[3px]`. Fill is `--app-card` mixed with `--app-glass` (default 40%) over transparent. Header is `text-[11px]`, grab cursor, grip icon `h-3.5 w-3.5`. Body padding is `p-2`. Default position is `{ left: 12, top: 12 }`, clamped with a 4px pad. Nodes use `.graph-node`: 150ms transform and filter, hover `brightness(1.08)`, easing `cubic-bezier(0.22, 1, 0.36, 1)`. Zoom thumbs are 28px; hue thumbs are 16px; mini thumbs are 14px (`skins.css`).

## Do's and Don'ts

Do keep `--app-*` as the color source and the `@theme` aliases pointed at them. Do keep sheet as the default chrome and dark slate as the default theme. Do use `Button`, `ListRow`, `AppSidebar`, `AppTopbar`, and `GraphFloatingPanel` instead of new controls. Do let group color come from `GROUP_COLORS`.

Don't introduce a new palette, a serif wordmark, or a copper accent. Don't restyle classic chrome; sheet is the default and classic stays the locked flat look in `tokens.css`. Don't put theme, tint, brightness, or chrome into the outline markdown (`appearance-settings.tsx` says appearance is app settings, not the outline). Don't change radii, type scale, rail widths, or graph-panel glass unless Berk asks.
