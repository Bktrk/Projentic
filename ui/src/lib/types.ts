import { hexToHsl, hslToHex, parseHex } from "./color";
import {
  normalizeForceParams,
  normalizeJostleParams,
} from "./graph-forces";
import {
  DEFAULT_GROUP_PHYSICS,
  DEFAULT_GROUP_PULL,
  normalizeGroupPull,
} from "./graph-group-physics";

export type TaskStatus = "active" | "completed";
export type ViewType =
  | "list"
  | "kanban"
  | "graph"
  | "deps"
  | "checklists"
  | "calendar"
  | "notes"
  | "gallery"
  | "pomodoro"
  | "settings";

export type StoriesView = "timeline" | "indexes" | "settings";

export type PomodoroPhase = "work" | "short_break" | "long_break";

export interface PomodoroSettings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  /** Work sessions before a long break */
  sessionsUntilLongBreak: number;
}

export interface PomodoroState {
  phase: PomodoroPhase;
  /** Seconds left in current phase */
  remainingSec: number;
  running: boolean;
  /** Absolute end time (ms) while running — keeps time honest in background */
  endsAt: number | null;
  /** Completed work sessions in the current cycle (0..sessionsUntilLongBreak-1) */
  workSessionsCompleted: number;
  /**
   * Goal task id of the checklist to focus on.
   * Work time credits the next incomplete step on that checklist.
   */
  linkedChecklistId: string | null;
}
export type AccentPalette = "slate" | "teal" | "indigo" | "rose" | "amber";
export type ThemeMode = "dark" | "light";
export type ChromeStyle = "classic" | "sheet";

/** Left AppSidebar base/max width in rem. */
export const SIDEBAR_RAIL_BASE_REM = 14;
export const SIDEBAR_RAIL_MAX_REM = 28;
/** Right SidePanel / DetailPanel base/max width in rem. */
export const SIDE_PANEL_RAIL_BASE_REM = 18;
export const SIDE_PANEL_RAIL_MAX_REM = 36;

export type GraphLayoutStyle = "force" | "placed";
export type GraphGrowDir = "right" | "left" | "down" | "up" | "free";

export type KanbanColumnId = "todo" | "in_progress" | "done";

export const KANBAN_COLUMNS: { id: KanbanColumnId; label: string }[] = [
  { id: "todo", label: "To Do" },
  { id: "in_progress", label: "In Progress" },
  { id: "done", label: "Complete" },
];

/**
 * Wide palette for groups & tags — spaced around the hue wheel so
 * small projects rarely share near-identical colors.
 */
export const GROUP_COLORS = [
  "#e05c5c", // red
  "#e07a3a", // orange
  "#d4a017", // gold
  "#a3b84a", // lime
  "#4caf7a", // green
  "#2db5a0", // teal
  "#2a9db8", // cyan
  "#3d7ee6", // blue
  "#5b6ee1", // indigo
  "#8b5cf6", // violet
  "#c44fd1", // purple
  "#e05aa8", // magenta
  "#e86b8a", // rose
  "#8d6e63", // brown
  "#6b8f71", // sage
  "#4a90a4", // steel
  "#c47b4a", // copper
  "#5c9e8f", // seafoam
  "#9b6b9e", // orchid
  "#d17b5a", // coral
  "#6a7fdb", // periwinkle
  "#b8a03a", // mustard
  "#3f9c8f", // jade
];

export const DEFAULT_NAV_ORDER: ViewType[] = [
  "list",
  "kanban",
  "graph",
  "deps",
  "checklists",
  "calendar",
  "notes",
  "gallery",
  "pomodoro",
  "settings",
];

export function mergeNavOrder(order?: ViewType[] | null): ViewType[] {
  const seen = new Set<ViewType>();
  const out: ViewType[] = [];
  for (const id of order ?? []) {
    if (!DEFAULT_NAV_ORDER.includes(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  for (const id of DEFAULT_NAV_ORDER) {
    if (seen.has(id)) continue;
    out.push(id);
  }
  return out;
}

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = {
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsUntilLongBreak: 4,
};

export const DEFAULT_POMODORO_STATE: PomodoroState = {
  phase: "work",
  remainingSec: 25 * 60,
  running: false,
  endsAt: null,
  workSessionsCompleted: 0,
  linkedChecklistId: null,
};

function hashHue(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

export function colorFromId(id: string): string {
  return GROUP_COLORS[hashHue(id) % GROUP_COLORS.length]!;
}

/**
 * Next palette color for a new root group / project / tag.
 * Prefers maximum hue distance from colors already in use (not “next on the wheel”).
 * When nothing is used yet, seeds from `seedId` (same hash fallback groups use).
 */
export function pickDistinctColor(
  used: Array<string | null | undefined>,
  seedId?: string,
): string {
  const takenList = used
    .filter((c): c is string => !!c)
    .map((c) => (c.startsWith("#") ? c : `#${c}`).toLowerCase());
  const taken = new Set(takenList);

  const unused = GROUP_COLORS.filter((c) => !taken.has(c.toLowerCase()));
  const pool = unused.length ? unused : [...GROUP_COLORS];

  if (takenList.length === 0) {
    if (seedId) return colorFromId(seedId);
    return pool[0]!;
  }

  const usedHues = takenList
    .map((c) => hexToHsl(c)?.h)
    .filter((h): h is number => typeof h === "number");

  const hueDist = (a: number, b: number) => {
    let d = Math.abs(a - b) % 360;
    if (d > 180) d = 360 - d;
    return d;
  };

  let best = pool[0]!;
  let bestScore = -1;
  for (const c of pool) {
    const h = hexToHsl(c)?.h;
    if (h == null) continue;
    const score =
      usedHues.length === 0
        ? 180
        : Math.min(...usedHues.map((uh) => hueDist(h, uh)));
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

export function rollGroupColor(
  current: string | null | undefined,
  avoid: Array<string | null | undefined>,
): string {
  const taken = new Set(
    avoid.filter((c): c is string => !!c).map((c) => c.toLowerCase()),
  );
  const start = current
    ? Math.max(
        0,
        GROUP_COLORS.findIndex((c) => c.toLowerCase() === current.toLowerCase()),
      )
    : -1;
  for (let i = 1; i <= GROUP_COLORS.length; i++) {
    const c = GROUP_COLORS[(start + i + GROUP_COLORS.length) % GROUP_COLORS.length];
    if (!taken.has(c.toLowerCase())) return c;
  }
  return GROUP_COLORS[(start + 1 + GROUP_COLORS.length) % GROUP_COLORS.length];
}

export type ColorOffset = { h: number; s: number; l: number };

export function applyHslOffset(hex: string, offset?: ColorOffset | null): string {
  if (!offset) return hex;
  const hsl = hexToHsl(hex);
  if (!hsl) return hex;
  return hslToHex(hsl.h + offset.h, hsl.s + offset.s, hsl.l + offset.l);
}

export function hslOffsetBetween(parentHex: string, childHex: string): ColorOffset {
  const a = hexToHsl(parentHex);
  const b = hexToHsl(childHex);
  if (!a || !b) return { h: 0, s: 0, l: 0 };
  let dh = b.h - a.h;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  return { h: dh, s: b.s - a.s, l: b.l - a.l };
}

/** Shade of a parent color that stays distinct from sibling hexes. */
export function pickChildGroupColor(
  parentHex: string,
  siblingHexes: Array<string | null | undefined>,
): string {
  const base = hexToHsl(parentHex) ?? { h: 200, s: 40, l: 50 };
  const used = new Set(
    siblingHexes.filter((c): c is string => !!c).map((c) => c.toLowerCase()),
  );
  const steps: ColorOffset[] = [
    { h: 12, s: 6, l: 8 },
    { h: -14, s: -4, l: 10 },
    { h: 22, s: 8, l: -6 },
    { h: -20, s: 4, l: -8 },
    { h: 8, s: -10, l: 12 },
    { h: -8, s: 10, l: -10 },
    { h: 28, s: 0, l: 6 },
    { h: -26, s: 2, l: -4 },
  ];
  for (const step of steps) {
    const hex = hslToHex(base.h + step.h, base.s + step.s, base.l + step.l);
    if (!used.has(hex.toLowerCase()) && hex.toLowerCase() !== parentHex.toLowerCase()) {
      return hex;
    }
  }
  return hslToHex(base.h + 18, base.s + 4, Math.min(72, base.l + 10));
}

type GroupColorInput = {
  id: string;
  parentId?: string | null;
  color?: string | null;
  colorOffset?: ColorOffset | null;
};

function resolveGroupHex(group: GroupColorInput, byId: Map<string, GroupColorInput>): string {
  const seen = new Set<string>();
  const walk = (g: GroupColorInput): string => {
    if (seen.has(g.id)) return g.color || colorFromId(g.id);
    seen.add(g.id);
    if (!g.parentId) return g.color || colorFromId(g.id);
    const parent = byId.get(g.parentId);
    const base = parent ? walk(parent) : colorFromId(g.parentId);
    return applyHslOffset(base, g.colorOffset);
  };
  return walk(group);
}

/**
 * Resolve a group's display color.
 * - (id) hash fallback
 * - (id, hex) explicit color
 * - (id, groups) walk parent + colorOffset
 */
export function groupColor(
  groupId: string,
  groupsOrColor?: GroupColorInput[] | string | null,
): string {
  if (typeof groupsOrColor === "string" && parseHex(groupsOrColor)) {
    return groupsOrColor.startsWith("#") ? groupsOrColor : `#${groupsOrColor}`;
  }
  if (Array.isArray(groupsOrColor)) {
    const byId = new Map(groupsOrColor.map((g) => [g.id, g]));
    const g = byId.get(groupId);
    if (g) return resolveGroupHex(g, byId);
  }
  return colorFromId(groupId);
}

export function migrateGroupColorOffsets<
  T extends {
    id: string;
    parentId?: string | null;
    color?: string | null;
    colorOffset?: ColorOffset | null;
  },
>(groups: T[]): T[] {
  const byId = new Map(groups.map((g) => [g.id, g]));
  return groups.map((g) => {
    if (!g.parentId) return { ...g, colorOffset: null };
    const parent = byId.get(g.parentId);
    if (!parent) return g;
    if (g.colorOffset) return { ...g, color: null };
    const parentHex = groupColor(parent.id, groups);
    const childHex = g.color || parentHex;
    return {
      ...g,
      color: null,
      colorOffset: hslOffsetBetween(parentHex, childHex),
    };
  });
}

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  /**
   * Tint for root projects (not in a layer folder).
   * Nested projects ignore this and use colorOffset from the folder — same as child task groups.
   */
  color?: string | null;
  /** When nested in a layer folder, shade relative to the folder color. */
  colorOffset?: ColorOffset | null;
  /** Graph, nav, pomodoro — per project (theme/chrome are app-wide only). */
  settings?: AppSettings;
  /**
   * Layer visibility. On layers are unioned in the main views.
   * Focus (activeProjectId) still owns new writes. Default true when alone / focused.
   */
  layerOn?: boolean;
  /** Optional folder this layer sits in (switcher grouping). */
  layerFolderId?: string | null;
  /** Sort among siblings (root list or inside a folder). */
  order?: number;
  /** Absolute path of the outline/save this project was opened from (watch bind). */
  sourcePath?: string | null;
  /** `_Exported:` line. Kept so a save does not invent or drop the date. Not shown. */
  markdownExportedAt?: string | null;
  /** `_Version:` line. Not shown. */
  markdownVersion?: string | null;
}

/** Folder of project layers in the switcher — drag layers in, toggle all. */
export interface LayerFolder {
  id: string;
  name: string;
  order: number;
  /** Root color for the group. Members follow via colorOffset (like parent task groups). */
  color?: string | null;
  /** Collapse the folder body in the switcher. */
  collapsed?: boolean;
}

export function layerFolderColor(
  folder: Pick<LayerFolder, "id" | "color"> | null | undefined,
): string {
  if (!folder) return GROUP_COLORS[0]!;
  return folder.color || colorFromId(folder.id);
}

export function projectColor(
  project:
    | Pick<Project, "id" | "color" | "layerFolderId" | "colorOffset">
    | null
    | undefined,
  folders?: Array<Pick<LayerFolder, "id" | "color">> | null,
): string {
  if (!project) return GROUP_COLORS[0]!;
  if (project.layerFolderId && folders?.length) {
    const folder = folders.find((f) => f.id === project.layerFolderId);
    if (folder) {
      return applyHslOffset(layerFolderColor(folder), project.colorOffset);
    }
  }
  return project.color || colorFromId(project.id);
}

/** Bake a project into a folder's shared color (child-group style). */
export function nestProjectUnderFolder(
  project: Project,
  folder: Pick<LayerFolder, "id" | "color">,
  _folders: Array<Pick<LayerFolder, "id" | "color">> = [],
): Project {
  return {
    ...project,
    layerFolderId: folder.id,
    color: null,
    // Same as a child group with no offset: display = parent color.
    colorOffset: null,
  };
}

/** Leave a folder — restore an absolute color from the resolved tint. */
export function unnestProjectFromFolder(
  project: Project,
  folders: Array<Pick<LayerFolder, "id" | "color">>,
): Project {
  const hex = projectColor(project, folders);
  return {
    ...project,
    layerFolderId: null,
    color: hex,
    colorOffset: null,
  };
}

/** Assign distinct tint colors to projects missing one (same rules as root groups). */
export function ensureProjectColors(projects: Project[]): Project[] {
  const assigned: string[] = [];
  return projects.map((p) => {
    if (p.layerFolderId) {
      // Nested: color lives on the folder; keep offset, clear absolute color.
      return { ...p, color: p.colorOffset ? null : p.color };
    }
    if (p.color) {
      assigned.push(p.color);
      return { ...p, colorOffset: null };
    }
    const color = pickDistinctColor(assigned, p.id);
    assigned.push(color);
    return { ...p, color, colorOffset: null };
  });
}

export function ensureLayerFolderColors(
  folders: LayerFolder[],
  projects: Project[],
): LayerFolder[] {
  const used = projects
    .filter((p) => !p.layerFolderId)
    .map((p) => p.color || colorFromId(p.id));
  const assigned = [...used];
  return folders.map((f) => {
    if (f.color) {
      assigned.push(f.color);
      return f;
    }
    const color = pickDistinctColor(assigned, f.id);
    assigned.push(color);
    return { ...f, color };
  });
}

export interface Story {
  id: string;
  name: string;
  createdAt: string;
}

export type IndexKind = "place" | "creature" | "object";

export const INDEX_KINDS: { id: IndexKind; label: string }[] = [
  { id: "place", label: "Place" },
  { id: "creature", label: "Creature" },
  { id: "object", label: "Important object" },
];

export interface StoryEvent {
  id: string;
  storyId: string;
  name: string;
  description: string;
  /** Age / period name — display only */
  era: string;
  /** In-world year — this is what sorts the timeline */
  year: number | null;
  month: number | null;
  day: number | null;
  order: number;
  indexIds: string[];
  createdAt: string;
}

export interface StoryIndexEntry {
  id: string;
  storyId: string;
  name: string;
  kind: IndexKind;
  description: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  id: string;
  projectId: string;
  name: string;
  color: string;
}

/** Max groups (incl. subgroups) per project */
export const MAX_GROUPS_PER_PROJECT = 256;
/** Max nesting depth (root = 0) */
export const MAX_GROUP_DEPTH = 8;

export interface TaskGroup {
  id: string;
  projectId: string;
  name: string;
  /** null = top-level group; otherwise nested under another group */
  parentId: string | null;
  /** Root group color. Children ignore this and use colorOffset from the parent. */
  color: string | null;
  /** Child-only HSL delta from the parent’s resolved color. */
  colorOffset?: ColorOffset | null;
  /** Dependencies on tasks or other groups */
  dependsOnIds: string[];
  order: number;
  /** Free-move position when this group appears as a node on its parent graph */
  graphX: number | null;
  graphY: number | null;
  /** Prose under the group heading. Not shown; a save must keep it. */
  body?: string;
}

export interface Task {
  id: string;
  projectId: string;
  name: string;
  description: string;
  status: TaskStatus;
  tagIds: string[];
  /** Required — every task belongs to a group layer */
  groupId: string;
  dependsOnIds: string[];
  /** Solid non-blocking links — keep edges the chain would strip. */
  utilizeIds: string[];
  /** Soft links — dashed on the graph. Do not block work. */
  mayUtilizeIds: string[];
  createdAt: string;
  completedAt: string | null;
  dueDate: string | null;
  order: number;
  kanbanColumn: KanbanColumnId;
  /** Base64 / data URL image attached on completion */
  completionImage: string | null;
  /** Free-move graph position (null = auto-place once) */
  graphX: number | null;
  graphY: number | null;
  /** Accumulated Pomodoro focus time (seconds) while this task was linked */
  focusSeconds: number;
}

export interface Note {
  id: string;
  projectId: string;
  title: string;
  content: string;
  taskIds: string[];
  groupIds: string[];
  tagIds: string[];
  createdAt: string;
  updatedAt: string;
}

/** User-authored checklist — ordered steps stored explicitly (not derived from deps). */
export interface CustomChecklist {
  id: string;
  projectId: string;
  name: string;
  taskIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface DeletedTask extends Task {
  deletedAt: string;
}

export interface AppSettings {
  theme: ThemeMode;
  accent: AccentPalette;
  customAccent: string | null;
  tintStrength: number;
  /** Surface brightness 0–100. 50 = neutral. */
  brightness: number;
  /** Floating glass / overlay fill opacity 5–100 (higher = less see-through). */
  glassOpacity: number;
  /** classic = locked flat chrome; sheet = quiet Feel restyle. Default sheet. */
  chromeStyle: ChromeStyle;
  /** Persisted left rail width in rem (base..2x). */
  sidebarWidth: number;
  /** Persisted right rail width in rem (base..2x). */
  sidePanelWidth: number;
  privacyNoticeDismissed: boolean;
  defaultView: ViewType;
  navOrder: ViewType[];
  pomodoro: PomodoroSettings;
  graphLayout: GraphLayoutStyle;
  graphGrow: GraphGrowDir;
  graphLockOnMove: boolean;
  /** All-nodes: live family circles instead of frozen project boxes. */
  graphGroupPhysics: boolean;
  /** 0–100 pull of each node toward its family centroid. */
  graphGroupPull: number;
  graphEdgeWidth: number;
  graphEdgeFade: number;
  graphEdgeGroupColor: boolean;
  graphForces: {
    push: number;
    pull: number;
    spacing: number;
    center: number;
    flow: number;
    mult: number;
  };
  graphJostle: {
    kick: number;
    dir: GraphGrowDir;
  };
  /** Graph all-nodes depth camera floor (z-slice). */
  graphViewLayer: number;
  /** Show upper floors fading down to the viewed Z (off = current floor only). */
  graphDepthShowStack: boolean;
  /** Hide depth layers above the viewed Z (card_layer < graphViewLayer). */
  graphDepthHidePrevious: boolean;
  /** Floors toward Z=0 kept around focus. 0 = focus only (replaces Hide prev / Stack). */
  graphDepthReachBack: number;
  /** Floors deeper than focus. 0 = focus is deepest drawn. */
  graphDepthReachAhead: number;
  collapsedGroupIds: string[];
  collapsedProjectIds: string[];
}

export interface AppData {
  version: number;
  projects: Project[];
  /** Switcher folders for grouping project layers. */
  layerFolders: LayerFolder[];
  tags: Tag[];
  groups: TaskGroup[];
  tasks: Task[];
  deletedTasks: DeletedTask[];
  notes: Note[];
  customChecklists: CustomChecklist[];
  stories: Story[];
  storyEvents: StoryEvent[];
  storyIndexEntries: StoryIndexEntry[];
  settings: AppSettings;
  activeProjectId: string | null;
  activeStoryId: string | null;
  activeView: ViewType;
  storiesView: StoriesView;
  selectedTaskId: string | null;
  selectedNoteId: string | null;
  selectedIndexId: string | null;
  sidebarOpen: boolean;
  pomodoro: PomodoroState;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  accent: "slate",
  customAccent: null,
  tintStrength: 28,
  brightness: 50,
  glassOpacity: 40,
  chromeStyle: "sheet",
  sidebarWidth: SIDEBAR_RAIL_BASE_REM,
  sidePanelWidth: SIDE_PANEL_RAIL_BASE_REM,
  privacyNoticeDismissed: false,
  defaultView: "list",
  navOrder: [...DEFAULT_NAV_ORDER],
  pomodoro: { ...DEFAULT_POMODORO_SETTINGS },
  graphLayout: "force",
  graphGrow: "free",
  graphLockOnMove: false,
  graphGroupPhysics: DEFAULT_GROUP_PHYSICS,
  graphGroupPull: DEFAULT_GROUP_PULL,
  graphEdgeWidth: 36,
  graphEdgeFade: 72,
  graphEdgeGroupColor: true,
  graphForces: {
    push: 50,
    pull: 5,
    spacing: 15,
    center: 1,
    flow: 50,
    mult: 1,
  },
  graphJostle: {
    kick: 78,
    dir: "free",
  },
  graphViewLayer: 0,
  graphDepthShowStack: true,
  graphDepthHidePrevious: false,
  graphDepthReachBack: 64,
  graphDepthReachAhead: 0,
  collapsedGroupIds: [],
  collapsedProjectIds: [],
};

const ACCENT_IDS = new Set<AccentPalette>([
  "slate",
  "teal",
  "indigo",
  "rose",
  "amber",
]);

export function normalizeAppearance(
  raw?: Partial<AppSettings> | null,
  fallback: AppSettings = DEFAULT_SETTINGS,
): Pick<
  AppSettings,
  | "theme"
  | "accent"
  | "customAccent"
  | "tintStrength"
  | "brightness"
  | "glassOpacity"
  | "chromeStyle"
  | "sidebarWidth"
  | "sidePanelWidth"
> {
  const theme =
    raw?.theme === "light" || raw?.theme === "dark" ? raw.theme : fallback.theme;
  const accent =
    raw?.accent && ACCENT_IDS.has(raw.accent) ? raw.accent : fallback.accent;
  let customAccent = raw?.customAccent ?? fallback.customAccent ?? null;
  if (customAccent) {
    const hex = customAccent.startsWith("#")
      ? customAccent
      : `#${customAccent}`;
    customAccent = parseHex(hex) ? hex.toLowerCase() : null;
  }
  const tintRaw = raw?.tintStrength;
  const tintStrength =
    typeof tintRaw === "number" && Number.isFinite(tintRaw)
      ? Math.max(0, Math.min(100, Math.round(tintRaw)))
      : fallback.tintStrength;
  const brightRaw = raw?.brightness;
  const brightness =
    typeof brightRaw === "number" && Number.isFinite(brightRaw)
      ? Math.max(0, Math.min(100, Math.round(brightRaw)))
      : (fallback.brightness ?? 50);
  const glassRaw = raw?.glassOpacity;
  const glassOpacity =
    typeof glassRaw === "number" && Number.isFinite(glassRaw)
      ? Math.max(5, Math.min(100, Math.round(glassRaw)))
      : (fallback.glassOpacity ?? 40);
  const chromeStyle: ChromeStyle =
    raw?.chromeStyle === "classic" || raw?.chromeStyle === "sheet"
      ? raw.chromeStyle
      : (fallback.chromeStyle ?? "sheet");
  const clampRem = (v: unknown, min: number, max: number, fb: number) => {
    if (typeof v !== "number" || !Number.isFinite(v)) return fb;
    return Math.max(min, Math.min(max, Math.round(v * 100) / 100));
  };
  const sidebarWidth = clampRem(
    raw?.sidebarWidth,
    SIDEBAR_RAIL_BASE_REM,
    SIDEBAR_RAIL_MAX_REM,
    fallback.sidebarWidth ?? SIDEBAR_RAIL_BASE_REM,
  );
  const sidePanelWidth = clampRem(
    raw?.sidePanelWidth,
    SIDE_PANEL_RAIL_BASE_REM,
    SIDE_PANEL_RAIL_MAX_REM,
    fallback.sidePanelWidth ?? SIDE_PANEL_RAIL_BASE_REM,
  );
  // Soften widths left at old bases, or pinned at max by the fullscreen layout bug.
  const soften = (v: number, oldBase: number, base: number, max: number) => {
    if (Math.abs(v - oldBase) < 0.05) return base;
    if (v >= max - 0.05) return base;
    return v;
  };
  return {
    theme,
    accent,
    customAccent,
    tintStrength,
    brightness,
    glassOpacity,
    chromeStyle,
    sidebarWidth: soften(
      sidebarWidth,
      17.5,
      SIDEBAR_RAIL_BASE_REM,
      SIDEBAR_RAIL_MAX_REM,
    ),
    sidePanelWidth: soften(
      sidePanelWidth,
      22,
      SIDE_PANEL_RAIL_BASE_REM,
      SIDE_PANEL_RAIL_MAX_REM,
    ),
  };
}

/** Appearance / chrome — app-wide only, never stored on a project. */
export type AppAppearance = ReturnType<typeof normalizeAppearance>;

/** Force-panel prefs — app-wide like appearance, not per project. */
export function persistAppGraphForces(settings: Partial<AppSettings> | AppSettings) {
  const grow = settings.graphGrow;
  return {
    graphForces: normalizeForceParams(settings.graphForces),
    graphGrow:
      grow === "right" ||
      grow === "left" ||
      grow === "down" ||
      grow === "up" ||
      grow === "free"
        ? grow
        : ("right" as const),
    graphLockOnMove: !!settings.graphLockOnMove,
    graphGroupPhysics: !!settings.graphGroupPhysics,
    graphGroupPull: normalizeGroupPull(
      settings.graphGroupPull ?? DEFAULT_GROUP_PULL,
    ),
  };
}

export type AppGraphForces = ReturnType<typeof persistAppGraphForces>;

/** Drop theme/chrome + force prefs so they are not written into project.settings. */
export function stripAppAppearance(
  settings: AppSettings,
): Omit<AppSettings, keyof AppAppearance | keyof AppGraphForces> {
  const {
    theme: _t,
    accent: _a,
    customAccent: _c,
    tintStrength: _ts,
    brightness: _b,
    glassOpacity: _go,
    chromeStyle: _ch,
    sidebarWidth: _sw,
    sidePanelWidth: _sp,
    graphForces: _gf,
    graphGrow: _gg,
    graphLockOnMove: _glm,
    graphGroupPhysics: _ggp,
    graphGroupPull: _gpu,
    ...rest
  } = settings;
  return rest;
}

/** Full app settings: project fields + appearance + force prefs from raw. */
export function normalizeAppSettings(
  raw?: Partial<AppSettings> | null,
  fallback: AppSettings = DEFAULT_SETTINGS,
): AppSettings {
  return {
    ...normalizeProjectSettings(raw, fallback),
    ...normalizeAppearance(raw, fallback),
    ...persistAppGraphForces(raw ?? fallback),
  };
}

const GROW_DIRS = new Set<GraphGrowDir>([
  "right",
  "left",
  "down",
  "up",
  "free",
]);

export function normalizeProjectSettings(
  raw?: Partial<AppSettings> | null,
  fallback: AppSettings = DEFAULT_SETTINGS,
): AppSettings {
  // Theme/chrome always come from the app (fallback), never from project raw.
  const appearance = normalizeAppearance(fallback, fallback);
  return {
    ...fallback,
    ...appearance,
    privacyNoticeDismissed: fallback.privacyNoticeDismissed,
    defaultView: DEFAULT_NAV_ORDER.includes(raw?.defaultView as ViewType)
      ? (raw!.defaultView as ViewType)
      : fallback.defaultView,
    navOrder: mergeNavOrder(raw?.navOrder ?? fallback.navOrder),
    pomodoro: {
      ...DEFAULT_POMODORO_SETTINGS,
      ...(fallback.pomodoro ?? {}),
      ...(raw?.pomodoro ?? {}),
    },
    graphLayout:
      raw?.graphLayout === "placed" || raw?.graphLayout === "force"
        ? raw.graphLayout
        : fallback.graphLayout,
    graphGrow:
      raw?.graphGrow && GROW_DIRS.has(raw.graphGrow)
        ? raw.graphGrow
        : fallback.graphGrow,
    graphLockOnMove:
      typeof raw?.graphLockOnMove === "boolean"
        ? raw.graphLockOnMove
        : fallback.graphLockOnMove,
    graphGroupPhysics:
      typeof raw?.graphGroupPhysics === "boolean"
        ? raw.graphGroupPhysics
        : fallback.graphGroupPhysics,
    graphGroupPull: normalizeGroupPull(
      raw?.graphGroupPull ?? fallback.graphGroupPull,
    ),
    graphEdgeWidth:
      typeof raw?.graphEdgeWidth === "number" && Number.isFinite(raw.graphEdgeWidth)
        ? Math.max(0, Math.min(100, Math.round(raw.graphEdgeWidth)))
        : fallback.graphEdgeWidth,
    graphEdgeFade:
      typeof raw?.graphEdgeFade === "number" && Number.isFinite(raw.graphEdgeFade)
        ? Math.max(0, Math.min(100, Math.round(raw.graphEdgeFade)))
        : fallback.graphEdgeFade,
    graphEdgeGroupColor:
      typeof raw?.graphEdgeGroupColor === "boolean"
        ? raw.graphEdgeGroupColor
        : fallback.graphEdgeGroupColor,
    graphForces: normalizeForceParams(
      raw?.graphForces ?? fallback.graphForces,
    ),
    graphJostle: normalizeJostleParams(
      raw?.graphJostle ?? fallback.graphJostle,
    ),
    graphViewLayer:
      typeof raw?.graphViewLayer === "number" && Number.isFinite(raw.graphViewLayer)
        ? Math.max(0, Math.round(raw.graphViewLayer))
        : fallback.graphViewLayer,
    graphDepthShowStack:
      typeof raw?.graphDepthShowStack === "boolean"
        ? raw.graphDepthShowStack
        : typeof (raw as { graphDepthHideAboveView?: boolean } | null | undefined)
              ?.graphDepthHideAboveView === "boolean"
          ? !(raw as { graphDepthHideAboveView: boolean }).graphDepthHideAboveView
          : fallback.graphDepthShowStack,
    graphDepthHidePrevious:
      typeof raw?.graphDepthHidePrevious === "boolean"
        ? raw.graphDepthHidePrevious
        : fallback.graphDepthHidePrevious,
    graphDepthReachBack:
      typeof raw?.graphDepthReachBack === "number" &&
      Number.isFinite(raw.graphDepthReachBack)
        ? Math.max(0, Math.min(64, Math.round(raw.graphDepthReachBack)))
        : fallback.graphDepthReachBack,
    graphDepthReachAhead:
      typeof raw?.graphDepthReachAhead === "number" &&
      Number.isFinite(raw.graphDepthReachAhead)
        ? Math.max(0, Math.min(64, Math.round(raw.graphDepthReachAhead)))
        : fallback.graphDepthReachAhead,
    collapsedGroupIds: Array.isArray(raw?.collapsedGroupIds)
      ? raw.collapsedGroupIds.filter((id): id is string => typeof id === "string")
      : Array.isArray(fallback.collapsedGroupIds)
        ? fallback.collapsedGroupIds
        : [],
    collapsedProjectIds: Array.isArray(raw?.collapsedProjectIds)
      ? raw.collapsedProjectIds.filter((id): id is string => typeof id === "string")
      : Array.isArray(fallback.collapsedProjectIds)
        ? fallback.collapsedProjectIds
        : [],
  };
}
