/** Sample journal for the Ink & Paper sheet. Nothing here is loaded from disk. */

export type PageTone = "ink" | "paper";

export type PlateStatus =
  | "pending"
  | "in review"
  | "in progress"
  | "done"
  | "cancelled";

export type DirNode = {
  id: string;
  label: string;
  count?: number;
  children?: DirNode[];
};

export type AtlasNode = {
  id: string;
  label: string;
  parent: string | null;
  x: number;
  y: number;
};

export type ChatRole = "user" | "bot";

export type ChatLine = {
  id: string;
  role: ChatRole;
  name: string;
  time: string;
  text: string;
};

export const journal = {
  kicker: "North Range Atlas",
  title: "The field journal",
  lede: "Notes from the high desert survey, set the way the printed book will read. Plates, walks, and the night log live on this page.",
  live: "Crew is on the ridge",
  toneLabel: "Page color",
  tones: [
    { id: "ink" as const, label: "Ink" },
    { id: "paper" as const, label: "Paper" },
  ],
};

export const buttonsCopy = {
  kicker: "Buttons",
  title: "From the desk",
  lede: "Save a caption, mark a plate, or leave the binding until the print meeting.",
  primary: "Save the caption",
  primaryBusy: "Saving the caption",
  secondary: "Keep a spare",
  ghost: "Leave it for later",
  iconLabel: "Where the plates are kept",
  tooltip: "The east cabinet, second shelf.",
  destructive: "Pull this plate",
  destructiveNote: "Plate 18 leaves the folio. The caption stays in the night log.",
  disabled: "Bind the field copy",
};

export const fieldsCopy = {
  kicker: "Inputs",
  title: "In the margin",
  titleLabel: "Plate title",
  titleValue: "East wash, late light",
  captionLabel: "Caption",
  captionValue:
    "Low cloud over the wash, the ridge still in sun. Shot before the wind turned.",
  keeperLabel: "Keeper",
  keepers: ["Mara Ellison", "Jonah Peck", "A. Voss"],
  searchLabel: "Search the places",
  searchPlaceholder: "A wash, a ridge, a camp",
  searchEmpty: "Nothing under that name.",
  places: [
    "East wash",
    "Ridge line",
    "Night camp",
    "The saddle",
    "West basin",
    "Print room",
  ],
  dateLabel: "Survey date",
  dateValue: "2 April",
  dateClear: "14 March",
  dateError: "That day is still ahead of the survey.",
};

export const marksCopy = {
  kicker: "Choices",
  title: "What comes along",
  checks: [
    { id: "spare", label: "Include the spare plates" },
    { id: "crew", label: "Leave a copy with the crew" },
  ],
  radioLabel: "Which reading",
  readings: [
    { id: "field", label: "Field copy" },
    { id: "proof", label: "Proof" },
    { id: "print", label: "Print" },
  ],
  switchLabel: "Show the margin notes",
  margin:
    "The wind picks up after four. Finish the ridge before then, and leave the west basin for another morning.",
  sliderLabel: "How much sky in the plate",
};

export const tabsCopy = {
  kicker: "Tabs",
  title: "The day",
  days: [
    {
      id: "morning",
      label: "Morning",
      body: "Walk the east wash while the light is still low. Plates 16 through 20, then the water cache.",
    },
    {
      id: "afternoon",
      label: "Afternoon",
      body: "Jonah reads the ridge markers. The cover essay stays with A. Voss until the print meeting.",
    },
    {
      id: "night",
      label: "Night",
      body: "The night log goes on the desk. Captions can still change after the plates are in.",
    },
  ],
};

export const segmentCopy = {
  kicker: "Segmented control",
  title: "How this reads",
  options: [
    { id: "journal", label: "Journal" },
    { id: "plates", label: "Plates" },
    { id: "crew", label: "Crew" },
  ],
  bodies: {
    journal: "A running account of the walk, in the order it happened.",
    plates: "The pictures, with the caption that will sit under each one.",
    crew: "Who is on the ridge, who has the essay, who keeps the desk.",
  } as Record<string, string>,
};

export const overlaysCopy = {
  kicker: "Overlays",
  title: "Notes that open",
  folioLabel: "Choose a folio",
  folios: [
    { id: "wash", label: "East wash plates" },
    { id: "ridge", label: "Ridge line" },
    { id: "night", label: "Night log" },
    { id: "brief", label: "Dawn brief" },
  ],
  popoverLabel: "A note in the margin",
  popoverTitle: "Before four",
  popoverBody:
    "The wind picks up after four. Finish the ridge, then come back to the desk with the night log.",
  dialogLabel: "Send the night log",
  dialogTitle: "Send the night log?",
  dialogBody:
    "Mara will have the east wash notes before the print meeting. The caption can still change after it goes.",
  dialogStay: "Keep editing",
  dialogSend: "Send it",
  toastLabel: "Mark plate 18 proofed",
  toast: "Plate 18 is marked proofed.",
};

export const statusPills: { id: PlateStatus; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "in review", label: "In review" },
  { id: "in progress", label: "In progress" },
  { id: "done", label: "Done" },
  { id: "cancelled", label: "Cancelled" },
];

export const people = [
  { id: "mara", name: "Mara Ellison", initials: "ME", role: "Keeper of the plates" },
  { id: "jonah", name: "Jonah Peck", initials: "JP", role: "Ridge and water" },
  { id: "voss", name: "A. Voss", initials: "AV", role: "The printed book" },
];

export const badgesCopy = {
  kicker: "Badges",
  title: "Where things stand",
};

export const avatarsCopy = {
  kicker: "Avatars",
  title: "The crew",
};

export const cardsCopy = {
  kicker: "Cards",
  title: "Two pages",
  kept: "Kept on the desk",
  items: [
    {
      id: "wash",
      kicker: "Plate 18",
      title: "East wash, late light",
      body: "Low cloud, the ridge still bright. This is the plate the meeting will open on.",
      meta: "14 March",
    },
    {
      id: "log",
      kicker: "Night",
      title: "The wind after four",
      body: "Jonah’s note from the ridge, copied into the log before the desk was cleared.",
      meta: "Jonah Peck",
    },
  ],
};

export const accordionCopy = {
  kicker: "Accordion",
  title: "The order of the day",
  items: [
    {
      id: "before",
      title: "Before you leave",
      body: "Pack the plates and the spare pencil. Tell the desk you are taking the east wash, not the basin.",
    },
    {
      id: "ridge",
      title: "On the ridge",
      body: "Read the markers aloud and write the heights in the margin. The wind will cover the tracks by evening.",
    },
    {
      id: "desk",
      title: "Back at the desk",
      body: "Leave the night log open. Proof the captions that will sit under plates 16 through 20.",
    },
  ],
};

export const filesCopy = {
  kicker: "List",
  title: "Names on the folio",
  rows: [
    {
      id: "caption",
      name: "north-range-atlas-east-wash-late-light-plate-caption-revision-twelve-for-the-thursday-print-meeting-kept-by-mara.md",
      meta: "Plate caption",
    },
    {
      id: "ridge",
      name: "ridge-line-marker-heights-and-the-spare-pencil-notes-from-thursday-before-the-wind-covered-the-tracks-on-the-east-slope.txt",
      meta: "Ridge notes",
    },
    {
      id: "brief",
      name: "night-log-crew-brief-mara-ellison-and-jonah-peck-before-the-print-meeting-on-the-desk-at-dawn-with-the-plates-still-out.md",
      meta: "Dawn brief",
    },
    {
      id: "essay",
      name: "cover-essay-high-desert-survey-draft-for-a-voss-with-the-plate-list-attached-and-the-night-log-beside-it-for-thursday.md",
      meta: "Cover essay",
    },
  ],
};

export const directoryCopy = {
  kicker: "Directory",
  title: "The folio",
  open: "Open wider",
  close: "Fold back",
  groups: [
    {
      id: "field",
      label: "Field",
      count: 4,
      items: [
        {
          id: "wash",
          label: "East wash",
          count: 3,
          children: [
            { id: "markers", label: "Ridge markers", count: 2 },
            { id: "soil", label: "Soil notes" },
            { id: "water", label: "Water cache" },
          ],
        },
        { id: "saddle", label: "The saddle" },
      ],
    },
    {
      id: "press",
      label: "Press",
      count: 2,
      items: [
        { id: "essay", label: "Cover essay" },
        {
          id: "plates",
          label: "Plate list",
          count: 2,
          children: [
            { id: "captions", label: "Captions in review" },
            { id: "proofs", label: "Proofs for Thursday" },
          ],
        },
      ],
    },
    {
      id: "crew",
      label: "Crew",
      count: 3,
      items: [
        { id: "brief", label: "Dawn brief" },
        { id: "mara", label: "Mara Ellison" },
        { id: "jonah", label: "Jonah Peck" },
      ],
    },
  ] satisfies { id: string; label: string; count: number; items: DirNode[] }[],
};

export const metaCopy = {
  kicker: "Record",
  title: "Plate 18",
  rows: [
    { label: "Place", value: "East wash, mile 12" },
    { label: "Date", value: "14 March" },
    { label: "Light", value: "Overcast, low" },
    { label: "Plate", value: "18 of 40" },
    { label: "Keeper", value: "Mara Ellison" },
    { label: "Reading", value: "Field copy" },
  ],
};

export const boardCopy = {
  kicker: "Board",
  title: "In the field",
  cards: [
    {
      id: "walk",
      title: "Walk the east wash before noon",
      owner: "Mara Ellison",
      status: "in progress" as PlateStatus,
    },
    {
      id: "markers",
      title: "Set the ridge markers",
      owner: "Jonah Peck",
      status: "pending" as PlateStatus,
    },
    {
      id: "proof",
      title: "Proof the plate captions",
      owner: "A. Voss",
      status: "in review" as PlateStatus,
    },
  ],
};

export const checklistCopy = {
  kicker: "Checklist",
  title: "The walk",
  begin: "Walk them off",
  walking: "Walking",
  steps: [
    { id: "pack", label: "Pack the plates and the spare pencil" },
    { id: "wash", label: "Walk the east wash before the wind picks up" },
    { id: "read", label: "Read the ridge markers aloud" },
    { id: "log", label: "Leave the night log on the desk" },
  ],
};

export const graphCopy = {
  kicker: "Map",
  title: "How the work connects",
  lede: "Choose a place. The path back to the atlas lights in sand.",
  nodes: [
    { id: "atlas", label: "North Range Atlas", parent: null, x: 50, y: 16 },
    { id: "field", label: "Field notes", parent: "atlas", x: 22, y: 40 },
    { id: "press", label: "Press", parent: "atlas", x: 50, y: 40 },
    { id: "crew", label: "Crew", parent: "atlas", x: 78, y: 40 },
    { id: "wash", label: "East wash", parent: "field", x: 22, y: 66 },
    { id: "essay", label: "Cover essay", parent: "press", x: 50, y: 66 },
    { id: "brief", label: "Dawn brief", parent: "crew", x: 78, y: 66 },
    { id: "ridge", label: "Ridge markers", parent: "wash", x: 22, y: 82 },
  ] satisfies AtlasNode[],
};

export const tableCopy = {
  kicker: "Table",
  title: "The plate list",
  columns: [
    { id: "title" as const, label: "Plate" },
    { id: "keeper" as const, label: "Keeper" },
    { id: "when" as const, label: "Date" },
    { id: "status" as const, label: "Standing" },
  ],
  rows: [
    {
      id: "p18",
      title: "East wash, late light",
      keeper: "Mara Ellison",
      when: "14 Mar",
      status: "in progress" as PlateStatus,
    },
    {
      id: "p12",
      title: "Ridge markers",
      keeper: "Jonah Peck",
      when: "15 Mar",
      status: "pending" as PlateStatus,
    },
    {
      id: "essay",
      title: "Cover essay",
      keeper: "A. Voss",
      when: "12 Mar",
      status: "in review" as PlateStatus,
    },
    {
      id: "brief",
      title: "Dawn brief",
      keeper: "Mara Ellison",
      when: "11 Mar",
      status: "done" as PlateStatus,
    },
    {
      id: "basin",
      title: "West basin plates",
      keeper: "Jonah Peck",
      when: "9 Mar",
      status: "cancelled" as PlateStatus,
    },
  ],
};

export const progressCopy = {
  kicker: "Progress",
  title: "Plates proofed",
  next: "Mark the next plate",
  done: "The folio is proofed",
  total: 40,
  start: 18,
};

export const spinnerCopy = {
  kicker: "Spinner",
  title: "Still coming in",
  body: "Bringing the night log over from the desk.",
};

export const skeletonCopy = {
  kicker: "Skeleton",
  title: "The caption, still setting",
};

export const emptyCopy = {
  kicker: "Empty",
  title: "No plates in this folio",
  body: "The west basin was left for another morning.",
  action: "Add the first plate",
  added: "Plate 1 · East wash, first light",
};

export const errorCopy = {
  kicker: "Error",
  title: "The night log didn’t come through",
  body: "The desk copy is still the one from Tuesday. Try once more before the meeting.",
  action: "Try again",
  trying: "Asking the desk again",
  ok: "The Tuesday copy is back on the desk.",
};

export const chatCopy = {
  kicker: "Conversation",
  title: "The night log",
  placeholder: "Write to the night log",
  send: "Send",
  lines: [
    {
      id: "c1",
      role: "user" as const,
      name: "Mara Ellison",
      time: "06:40",
      text: "The east wash is walkable this morning. I’ll take plates 16 through 20 before the wind.",
    },
    {
      id: "c2",
      role: "bot" as const,
      name: "Atlas",
      time: "06:41",
      text: "Noted. The ridge markers from Thursday are still unchecked, and the cover essay is with A. Voss.",
    },
    {
      id: "c3",
      role: "user" as const,
      name: "Mara Ellison",
      time: "06:44",
      text: "Leave the essay. Ask Jonah to read the markers on his way to the water cache.",
    },
  ] satisfies ChatLine[],
  replies: [
    "Jonah has the ridge. I’ll keep the night log open until you’re back at the desk.",
    "Plate 18 is the one with the low cloud. The caption still says late light, which matches what you wrote on Thursday.",
    "The print meeting is at four. The field copy can go without the west basin plates.",
  ],
};

export function statusLabel(id: PlateStatus): string {
  return statusPills.find((s) => s.id === id)?.label ?? id;
}
