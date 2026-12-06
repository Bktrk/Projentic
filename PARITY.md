# Parity

Straight conversion of BPP-Old. Each row is one control or route: what it is, where the old app puts it, and the status in this app. `match` means the same control, in the same panel, in the same order, with the same action.

The shared view, dialog, row, and panel components are the old source. The shell (`App`) follows the old `AppShell`: search, project switcher, then progress, then the nav, with Settings and Export pinned at the bottom; empty-project state; mobile task sheet; Ctrl/Cmd+S; and the disk-change dialog.

| Item | Where | Status |
| --- | --- | --- |
| Route `/` projects workspace | App entry | match |
| Route `/stories` timeline workspace | Stories entry, also Settings → BPStories | match |
| Loading… | Full window until the store hydrates | match |
| Product title BPProjects | Sidebar, top | match |
| Open menu | Top bar, left, mobile only | match |
| Close sidebar | Sidebar header, mobile only | match |
| Search layers | Sidebar, first block under the title | match |
| Project switcher | Sidebar, directly under search | match |
| Progress (percent, bar, done count) | Sidebar, directly under the switcher | match |
| Nav Outline | Sidebar nav, 1st | match |
| Nav Board | Sidebar nav, 2nd | match |
| Nav Graph | Sidebar nav, 3rd | match |
| Nav Relationships | Sidebar nav, 4th | match |
| Nav Checklists | Sidebar nav, 5th | match |
| Nav Calendar | Sidebar nav, 6th | match |
| Nav Notes | Sidebar nav, 7th | match |
| Nav Gallery | Sidebar nav, 8th | match |
| Nav Pomodoro | Sidebar nav, 9th | match |
| Settings | Sidebar footer, pinned, above Export | match |
| Export project | Sidebar footer, pinned, last | match |
| New project | Switcher menu | match |
| Create project dialog | Switcher | match |
| Import projects | Switcher menu and empty state | match |
| Layer on/off | Switcher row | match |
| Delete project | Switcher row | match |
| Rename project | Switcher, double-click and dialog | match |
| Right-click project to select for merge | Switcher context menu | match |
| Group / Ungroup layers | Switcher menu | match |
| Merge on layers | Switcher menu and dialog | match |
| Layer folder collapse | Switcher | match |
| Rename layer group | Switcher dialog | match |
| Empty state Create project / Import projects | Main column when there are no projects | match |
| Note / Task | Top bar, right, view-dependent | match |
| Outline Import | Outline header, left of Edit outline | match |
| Outline Edit outline | Outline header, right | match |
| Group row Select | Outline group row, after the count | match |
| Group row Unselect | Outline group row, after Select | match |
| Group row Graph | Outline group row, after Unselect | match |
| Group row menu | Outline group row, last | match |
| Task row complete / select | Outline task row | match |
| Import overwrite dialog | Outline, after a file import with conflicts | match |
| Edit outline dialog | Centered, Escape except on Checklists | match |
| Edit outline project rail | Dialog, left column | match |
| Task groups column | Edit outline, first editor column | match |
| Tasks column | Edit outline, second editor column | match |
| Tags column | Edit outline, third editor column | match |
| Edit outline Done | Dialog footer | match |
| Group editor Add / Top-level / nest | Task groups column | match |
| Group menu Rename / Roll color / Delete group | Group row menu | match |
| Board columns | Board view | match |
| Graph Find node | Graph toolbar, left | match |
| Graph Reset layout | Graph toolbar | match |
| Graph Forces | Graph toolbar, opens force panel | match |
| Graph Jostle | Graph toolbar, opens jostle panel | match |
| Graph Edges | Graph toolbar, opens edge panel | match |
| Graph group legend | Graph overlay | match |
| Graph zoom out / zoom / zoom in | Graph corner | match |
| Graph previous / next task group | Graph toolbar | match |
| Force panel Default / Grow / Lock on move | Graph Forces popover | match |
| Jostle Kick / Dir | Graph Jostle popover | match |
| Edge Group color / Thick / Fade end | Graph Edges popover | match |
| Relationships Depends on / Precedes lanes | Relationships view, left to right | match |
| Relationships task list | Relationships view, right of the lanes | match |
| Drag tasks here to focus | Relationships focus well | match |
| Clear focus | Relationships header | match |
| Checklists picker | Checklists header | match |
| Create checklist dialog | Checklists, Escape | match |
| Calendar Today / month / Generate due dates | Calendar header and dialog | match |
| Calendar day dialog | Calendar, click a day | match |
| Notes list | Notes, left | match |
| New note / Import / Export .md / Delete | Notes header and row | match |
| Summarize / Linked | Notes editor | match |
| Delete note dialog | Notes | match |
| Gallery grid or empty state | Gallery main | match |
| Pomodoro Focus / Short break / Long break | Pomodoro, under the title | match |
| Start / Pause / Reset / Skip | Pomodoro timer | match |
| Focus on checklist / Durations | Pomodoro, below the timer | match |
| Settings Apps → BPStories | Settings, first section | match |
| Appearance Brightness / Theme / Chrome / Main color / HSL / Glass / Tint | Settings, under Apps | match |
| Graph layout and grow | Settings, under Appearance | match |
| Default view | Settings | match |
| Sidebar navigation reorder / Reset order | Settings | match |
| Deleted tasks Recover / Recover all / Delete all | Settings | match |
| Settings Task groups / Tags editors | Settings, lower | match |
| Settings Data Export project / Import project | Settings, last | match |
| Export project dialog Markdown (.md) | Modal from sidebar or Settings | match |
| Task details header | Side panel, right rail (bottom sheet on a narrow window) | match |
| View Task group / Relationships / Checklist | Side panel, under the title | match |
| Status / Auto priority / Due date / Task group | Side panel | match |
| Description Import .md / Export .md / Source | Side panel | match |
| Tags / Edit tags | Side panel | match |
| Relationships editor (depends, utilizes, may utilize, needed by) | Side panel, under tags | match |
| Created / Completed | Side panel | match |
| Completion image | Side panel, completed tasks | match |
| Delete task | Side panel, bottom | match |
| Multi-task Status / Due / Group / Shared tags / Relationships | Side panel when several tasks are selected | match |
| Uncomplete warning dialog | When a completed task still has work riding on it | match |
| File changed on disk (Keep editor / Import / Overwrite) | Modal when a bound file changes and the editor is dirty | match |
| Ctrl/Cmd+S save bound outlines | Window, any view | match |
| Escape Edit outline | Window, except Checklists (opens Create checklist) | match |
| Escape Edit timeline | Stories timeline | match |
| Ctrl/Cmd-click add or remove a task | Outline, calendar, graph | match |
| Stories Timeline / Index | Stories sidebar, top | match |
| Stories Settings / Export | Stories sidebar, bottom | match |
| Story switcher New / Import / Rename / Delete | Stories sidebar footer | match |
| Edit timeline dialog | Stories, Escape on the timeline | match |
| BPProjects card | Stories settings, returns to `/` | match |
| No stories / New story / Import save | Stories timeline and index empty states | match |
