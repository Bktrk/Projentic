/** Harbor launch — sample copy for the Test canvas. Nothing here is loaded from disk. */

export const galleryCopy = {
  title: "Harbor launch",
  meta: "Spring opening  ·  18 still open",
  sections: {
    buttons: "Buttons",
    inputs: "Inputs",
    choices: "Choices",
    tabs: "Tabs",
    menus: "Menus",
    status: "Status",
    cards: "Cards",
    lists: "Lists",
    directory: "Directory",
    board: "Board",
    checklist: "Checklist",
    map: "Map",
    table: "Table",
    progress: "Progress",
    states: "States",
    conversation: "Conversation",
  },
  save: "Save changes",
  share: "Share with the crew",
  skip: "Skip for now",
  pin: "Pin this note",
  cancelHold: "Cancel the riverside hold",
  publish: "Publish the poster",
  publishWait: "Waiting on Maya's sign-off",
  sending: "Sending the call sheet",
  sendCall: "Send the call sheet",
  savedTitle: "Changes saved",
  savedBody: "Harbor launch is up to date.",
  holdTitle: "Riverside hold cancelled",
  holdBody: "The hall is free after Thursday.",
  callTitle: "Call sheet sent",
  callBody: "The crew has it for Thursday evening.",
  noteTitle: "Note left with the night",
  noteBody: "Priya will see it before doors.",
  leaveNote: "Leave a note",
  posterTitle: "Poster title",
  posterPlaceholder: "Name the poster",
  posterError: "Add a title before this can be saved.",
  crewNote: "Note to the crew",
  crewPlaceholder: "Doors at seven. Stage check at five.",
  room: "Room",
  search: "Search the night",
  searchPlaceholder: "Poster, venue, playlist…",
  searchEmpty: "Nothing under that name.",
  leads: "Who leads the walkthrough",
  notify: "Email the crew when a step is done",
  posters: "Posters to print",
  weekHint: "What the room is holding",
  moveTo: "Move to…",
  moved: "Sitting in",
  assign: "Assign",
  schedule: "Schedule the walkthrough",
  dialogTitle: "Schedule the walkthrough",
  dialogBody: "Riverside hall, before the doors open.",
  dialogNote: "Note for the door team",
  dialogPlaceholder: "Seating sketch on the table. Playlist still open.",
  dialogConfirm: "Add to the week",
  dialogDismiss: "Not now",
  dialogToast: "Walkthrough is on the week",
  dialogToastBody: "Thursday, before doors.",
  close: "Close",
  statusLine: "The poster is",
  people: "On the night",
  cardKicker: "Spring opening",
  cardTitle: "Harbor launch",
  cardBody: "Riverside hall, Thursday evening. The poster is still with Maya, and the seating sketch is the open piece.",
  cardMeta: "18 still open",
  cardStat: "Doors",
  cardStatValue: "7:00",
  cardStatNote: "Stage check at five",
  listHint: "Files for Thursday",
  boardColumn: "In progress",
  boardHint: "Drag a card to reorder the night.",
  walk: "Walk through",
  checklistTitle: "Opening week",
  mapHint: "Click a step to see how it connects.",
  progressLabel: "Posters sent to print",
  progressAction: "Update the count",
  skeletonShow: "Show the saved note",
  skeletonHide: "Hide the note",
  skeletonTitle: "Seating sketch",
  skeletonBody: "Jonah moved the round tables off the river windows.",
  emptyTitle: "Nothing for this week yet",
  emptyBody: "Notes from the walkthrough will land here.",
  emptyAction: "Add a note",
  emptyNote: "Walk the river side before the chairs go down.",
  errorTitle: "The venue file didn't open",
  errorBody: "The riverside agreement is still on Maya's desk.",
  errorAction: "Try again",
  errorBack: "The file is back.",
  composerPlaceholder: "Write to Harbor",
  send: "Send",
  you: "You",
  harbor: "Harbor",
} as const;

export type StatusId = "pending" | "review" | "progress" | "done" | "cancelled";

export const statuses: { id: StatusId; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "review", label: "In review" },
  { id: "progress", label: "In progress" },
  { id: "done", label: "Done" },
  { id: "cancelled", label: "Cancelled" },
];

export const people = [
  { id: "maya", name: "Maya Chen", role: "Poster", initials: "MC", color: "#4c8dff", ink: "#0e1a33" },
  { id: "jonah", name: "Jonah Adeyemi", role: "Venue", initials: "JA", color: "#e0a458", ink: "#2a2116" },
  { id: "priya", name: "Priya Shah", role: "Night", initials: "PS", color: "#4cc38a", ink: "#10241b" },
  { id: "ellis", name: "Ellis Ward", role: "Guests", initials: "EW", color: "#c7c1b4", ink: "#2a2824" },
] as const;

export const rooms = [
  { id: "riverside", label: "Riverside hall" },
  { id: "gallery", label: "Gallery two" },
  { id: "courtyard", label: "Courtyard" },
] as const;

export const prepChecks = [
  { id: "type", label: "Type sign-off from Maya" },
  { id: "seating", label: "Seating sketch on the table" },
  { id: "playlist", label: "Playlist still open" },
] as const;

export const weeks = [
  { id: "this", label: "This week", body: "Walk the hall, print the posters, and send the call sheet." },
  { id: "next", label: "Next week", body: "Door brief on Tuesday. Opening night on Thursday." },
  { id: "later", label: "Later", body: "Archive the winter salon once the launch is quiet." },
] as const;

export const segments = [
  { id: "poster", label: "Poster", body: "Spring poster is in review with Maya." },
  { id: "venue", label: "Venue", body: "Riverside seating sketch is the open piece." },
  { id: "guests", label: "Guests", body: "Invite list is with Ellis, still short four names." },
] as const;

export const moves = [
  { id: "this", label: "This week" },
  { id: "next", label: "Next week" },
  { id: "later", label: "After opening" },
] as const;

export const files = [
  {
    id: "poster",
    name: "harbor/print/spring-opening-night-riverside-hall-final-poster.pdf",
    kind: "Poster",
  },
  {
    id: "contract",
    name: "contracts/riverside-hall-seating-and-catering-agreement-march.pdf",
    kind: "Venue",
  },
  {
    id: "show",
    name: "notes/opening-night-run-of-show-door-and-stage-v7.md",
    kind: "Night",
  },
  {
    id: "audio",
    name: "audio/harbor-opening-playlist-rehearsal-pass.wav",
    kind: "Night",
  },
] as const;

export const directory = [
  {
    id: "launch",
    label: "Launch",
    count: 16,
    groups: [
      {
        id: "poster",
        name: "Poster",
        count: 3,
        children: [
          { id: "print", name: "Spring poster, print" },
          { id: "type", name: "Type sign-off" },
        ],
      },
      {
        id: "venue",
        name: "Venue",
        count: 5,
        children: [
          { id: "seating", name: "Riverside seating sketch" },
          { id: "agreement", name: "Hall agreement, March" },
        ],
      },
      {
        id: "guests",
        name: "Guests",
        count: 8,
        children: [{ id: "invites", name: "Invite list for the crew" }],
      },
    ],
  },
  {
    id: "archive",
    label: "Archive",
    count: 2,
    groups: [
      {
        id: "winter",
        name: "Winter salon",
        count: 2,
        children: [{ id: "winter-notes", name: "Closing notes" }],
      },
    ],
  },
] as const;

export const notes = [
  {
    id: "venue",
    title: "Venue walkthrough",
    body: "Start at the river windows. The round tables need to come off the glass before the chairs go down.",
  },
  {
    id: "poster",
    title: "Poster sign-off",
    body: "Maya still has the type. Nothing goes to print until she sends it back.",
  },
  {
    id: "crew",
    title: "Crew call",
    body: "Stage check at five, doors at seven. Priya has the run of show.",
  },
] as const;

export const boardCards = [
  { id: "seating", title: "Riverside seating sketch", owner: "Jonah", tag: "Venue" },
  { id: "show", title: "Opening-night run of show", owner: "Priya", tag: "Night" },
  { id: "invites", title: "Invite list for the crew", owner: "Ellis", tag: "Guests" },
  { id: "door", title: "Door team brief", owner: "Maya", tag: "Crew" },
] as const;

export const checklistSteps = [
  { id: "walk", label: "Confirm the venue walkthrough" },
  { id: "print", label: "Print the spring posters" },
  { id: "call", label: "Send the crew call sheet" },
  { id: "door", label: "Brief the door team" },
  { id: "playlist", label: "Lock the opening playlist" },
] as const;

export const mapNodes = [
  { id: "launch", label: "Harbor launch", x: 200, y: 32 },
  { id: "poster", label: "Poster", x: 64, y: 118 },
  { id: "venue", label: "Venue", x: 200, y: 118 },
  { id: "crew", label: "Crew", x: 336, y: 118 },
  { id: "night", label: "Opening night", x: 200, y: 208 },
] as const;

export const mapEdges = [
  { from: "launch", to: "poster" },
  { from: "launch", to: "venue" },
  { from: "launch", to: "crew" },
  { from: "poster", to: "night" },
  { from: "venue", to: "night" },
  { from: "crew", to: "night" },
] as const;

export const tableRows = [
  { id: "poster", task: "Spring poster", owner: "Maya Chen", status: "review" as StatusId, due: "2026-03-12", dueLabel: "Mar 12" },
  { id: "seating", task: "Seating sketch", owner: "Jonah Adeyemi", status: "progress" as StatusId, due: "2026-03-14", dueLabel: "Mar 14" },
  { id: "invites", task: "Invite list", owner: "Ellis Ward", status: "pending" as StatusId, due: "2026-03-16", dueLabel: "Mar 16" },
  { id: "show", task: "Run of show", owner: "Priya Shah", status: "progress" as StatusId, due: "2026-03-18", dueLabel: "Mar 18" },
  { id: "playlist", task: "Opening playlist", owner: "Priya Shah", status: "done" as StatusId, due: "2026-03-11", dueLabel: "Mar 11" },
] as const;

export const chatSeed = [
  {
    id: "m1",
    role: "user" as const,
    text: "Can you hold the poster until Maya signs off on the type?",
  },
  {
    id: "m2",
    role: "harbor" as const,
    text: "I'll keep the poster parked until Maya signs off. The riverside seating sketch is still the open piece.",
  },
];

export const chatReplies = [
  "Noted. I'll put that with the opening-night run of show.",
  "Jonah still has the seating sketch. I'll leave the poster with Maya.",
  "The door team brief can wait until the call sheet goes out Thursday.",
] as const;

export const mapSize = { width: 400, height: 250 } as const;

export const posterCount = { min: 20, max: 200, start: 80 } as const;

export function statusLabel(id: StatusId): string {
  return statuses.find((status) => status.id === id)?.label ?? id;
}
