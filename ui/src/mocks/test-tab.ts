/** Sample launch-notes content for the Test canvas. Local only. */

export type StatusId = "pending" | "review" | "progress" | "done" | "cancelled";

export type Person = {
  id: string;
  name: string;
  initials: string;
  role: string;
  tint: string;
};

export const PEOPLE: Person[] = [
  { id: "maya", name: "Maya Chen", initials: "MC", role: "Editor", tint: "#c5d8ff" },
  { id: "jonah", name: "Jonah Hale", initials: "JH", role: "Design", tint: "#f6d7b0" },
  { id: "priya", name: "Priya Shah", initials: "PS", role: "Schools", tint: "#bfe8d0" },
  { id: "luis", name: "Luis Ortega", initials: "LO", role: "Production", tint: "#f3c6d4" },
  { id: "nora", name: "Nora Blake", initials: "NB", role: "Research", tint: "#ddd4f6" },
  { id: "sam", name: "Sam Ito", initials: "SI", role: "Photos", tint: "#bfe4ea" },
];

export const STATUSES: { id: StatusId; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "review", label: "In review" },
  { id: "progress", label: "In progress" },
  { id: "done", label: "Done" },
  { id: "cancelled", label: "Cancelled" },
];

export function personById(id: string): Person {
  return PEOPLE.find((person) => person.id === id) ?? PEOPLE[0]!;
}

export function statusLabel(id: StatusId): string {
  return STATUSES.find((status) => status.id === id)?.label ?? id;
}

export const SEARCH_ITEMS = [
  "Homepage intro",
  "Harbor parents evening",
  "Partner pricing",
  "Thursday team read",
  "Classroom photo selects",
  "Northwind interview notes",
];

export const PRIORITIES = [
  { id: "low", label: "Low" },
  { id: "normal", label: "Normal" },
  { id: "high", label: "High" },
];

export const WHEN_OPTIONS = [
  { id: "week", label: "This week" },
  { id: "next", label: "Next" },
  { id: "later", label: "Later" },
];

export const DESTINATIONS = [
  { id: "reading", label: "Reading" },
  { id: "drafting", label: "Drafting" },
  { id: "team", label: "With the team" },
  { id: "done", label: "Done" },
];

export const TAB_PANELS = [
  {
    id: "notes",
    label: "Notes",
    body: "The intro should lead with the spring reading list. Partners get one quiet line at the end.",
  },
  {
    id: "files",
    label: "Files",
    body: "Interview notes, the pricing sheet, and the photo selects are in the launch folder.",
  },
  {
    id: "activity",
    label: "Activity",
    body: "Maya edited the intro this morning. Priya asked for this year's print numbers.",
  },
];

export const NOTE_CARDS = [
  {
    id: "voice",
    title: "Voice",
    body: "Short sentences. Sound like a school partner, not a catalog.",
  },
  {
    id: "leave",
    title: "Leave out",
    body: "The old summer page and the hallway photo.",
  },
];

export const ACCORDION = [
  {
    id: "kickoff",
    title: "Kickoff",
    body: "The spring packet covers the reading list, pricing, and a short note for schools. Maya owns the voice.",
  },
  {
    id: "research",
    title: "Research",
    body: "Interviews with Northwind and Harbor are in. Parents asked for a clearer first page and fewer partner logos.",
  },
  {
    id: "draft",
    title: "Draft",
    body: "The homepage intro is on its third pass. Pricing still needs this year's print numbers from Priya.",
  },
  {
    id: "read",
    title: "Team read",
    body: "Thursday before noon. Jonah collects comments, and Luis sends the packet once the read is done.",
  },
];

export const FILES = [
  {
    id: "f1",
    name: "Launch notes — Northwind spring reading interviews and parent evening.md",
    meta: "Notes",
  },
  {
    id: "f2",
    name: "Homepage intro draft for the April school packet — third pass.md",
    meta: "Draft",
  },
  {
    id: "f3",
    name: "Pricing worksheet — regional discounts, partner tiers, and print run.xlsx",
    meta: "Sheet",
  },
  {
    id: "f4",
    name: "Site audit — navigation, search, and the old summer landing page.pdf",
    meta: "Audit",
  },
  {
    id: "f5",
    name: "Team read schedule — Thursday packet and who signs off.md",
    meta: "Plan",
  },
];

export type FolderNode = {
  id: string;
  label: string;
  count?: number;
  kind: "section" | "folder" | "file";
  children?: FolderNode[];
};

export const DIRECTORY: FolderNode[] = [
  {
    id: "launch",
    label: "Launch",
    kind: "section",
    count: 8,
    children: [
      {
        id: "notes",
        label: "Notes",
        kind: "folder",
        count: 4,
        children: [
          { id: "n1", label: "Northwind spring reading interviews.md", kind: "file" },
          { id: "n2", label: "Harbor parents evening.md", kind: "file" },
        ],
      },
      {
        id: "drafts",
        label: "Drafts",
        kind: "folder",
        count: 2,
        children: [
          { id: "d1", label: "Homepage intro — third pass.md", kind: "file" },
          { id: "d2", label: "Pricing for schools.md", kind: "file" },
        ],
      },
    ],
  },
  {
    id: "people",
    label: "People",
    kind: "section",
    count: 4,
    children: [
      { id: "maya", label: "Maya Chen", kind: "file" },
      { id: "jonah", label: "Jonah Hale", kind: "file" },
      { id: "priya", label: "Priya Shah", kind: "file" },
      { id: "luis", label: "Luis Ortega", kind: "file" },
    ],
  },
];

export const BOARD_CARDS = [
  {
    id: "k1",
    title: "Homepage intro",
    owner: "maya",
    note: "Third pass, waiting on the reading-list line.",
  },
  {
    id: "k2",
    title: "Pricing table",
    owner: "priya",
    note: "Partner tiers still use last spring.",
  },
  {
    id: "k3",
    title: "Photo selects",
    owner: "sam",
    note: "Classroom and library, not the hallway.",
  },
  {
    id: "k4",
    title: "Thursday read",
    owner: "jonah",
    note: "The packet goes to the team before noon.",
  },
];

export const CHECKLIST = [
  {
    id: "s1",
    title: "Collect the interview notes",
    owner: "Nora Blake",
    detail: "Northwind and Harbor are both in. Nora is checking the parent quotes.",
  },
  {
    id: "s2",
    title: "Sketch the homepage sections",
    owner: "Jonah Hale",
    detail: "Hero, reading list, and a quiet pricing link. No hallway photo.",
  },
  {
    id: "s3",
    title: "Write the pricing draft",
    owner: "Priya Shah",
    detail: "Partner tiers and the print run. Last spring's numbers come out.",
  },
  {
    id: "s4",
    title: "Ask the team for a read",
    owner: "Maya Chen",
    detail: "Thursday before noon. Comments stay on the packet.",
  },
  {
    id: "s5",
    title: "Send the packet to schools",
    owner: "Luis Ortega",
    detail: "Goes out after the read. Luis writes the cover note.",
  },
];

export const MAP_NODES = [
  { id: "brief", label: "Brief", x: 48, y: 118 },
  { id: "talks", label: "Interviews", x: 168, y: 52 },
  { id: "audit", label: "Site audit", x: 168, y: 186 },
  { id: "outline", label: "Outline", x: 292, y: 52 },
  { id: "pricing", label: "Pricing", x: 292, y: 186 },
  { id: "read", label: "Team read", x: 412, y: 118 },
];

export const MAP_EDGES: [string, string][] = [
  ["brief", "talks"],
  ["brief", "audit"],
  ["talks", "outline"],
  ["audit", "pricing"],
  ["outline", "read"],
  ["pricing", "read"],
];

export const TABLE_ROWS: {
  id: string;
  task: string;
  owner: string;
  status: StatusId;
  due: string;
}[] = [
  { id: "t1", task: "Rewrite the homepage intro", owner: "Maya Chen", status: "progress", due: "Thu" },
  { id: "t2", task: "Update partner pricing", owner: "Priya Shah", status: "review", due: "Fri" },
  { id: "t3", task: "File the interview notes", owner: "Nora Blake", status: "pending", due: "Wed" },
  { id: "t4", task: "Pick the classroom photos", owner: "Sam Ito", status: "progress", due: "Thu" },
  { id: "t5", task: "Send the school packet", owner: "Luis Ortega", status: "pending", due: "Fri" },
  { id: "t6", task: "Retire the summer page", owner: "Jonah Hale", status: "cancelled", due: "—" },
  { id: "t7", task: "Confirm the print run", owner: "Priya Shah", status: "done", due: "Tue" },
];

export const READY_TASKS = [
  "Homepage intro",
  "Classroom photos",
  "Thursday read",
];

export const CHAT_THREAD = [
  {
    id: "c1",
    role: "user" as const,
    author: "You",
    text: "Can you tighten the homepage intro so it sounds like us?",
  },
  {
    id: "c2",
    role: "bot" as const,
    author: "Ada",
    text: "Here's a shorter intro. It keeps the spring reading list and drops the extra line about partners.",
  },
  {
    id: "c3",
    role: "user" as const,
    author: "You",
    text: "Share that with Maya before Thursday.",
  },
  {
    id: "c4",
    role: "bot" as const,
    author: "Ada",
    text: "I'll leave it with Maya, and a note that Thursday is the read.",
  },
];

export const CHAT_REPLIES = [
  "Added to the packet. Maya has it for Thursday.",
  "The pricing page still uses last spring's numbers. Want me to flag that for Priya?",
  "Done. The homepage intro now leads with the reading list.",
];

export const SHARE_NOTE =
  "The homepage intro is ready. Please read it before Thursday noon.";
