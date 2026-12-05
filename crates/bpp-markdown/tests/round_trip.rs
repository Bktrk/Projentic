use std::fs;
use std::path::PathBuf;

use bpp_markdown::{parse_outline, serialize_outline};
use bpp_model::{FlowProgram, FlowStep, KanbanColumn, TaskStatus};

fn example_directory() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join("examples")
}

#[test]
fn sample_outlines_round_trip() {
    let directory = example_directory();
    let mut paths: Vec<_> = fs::read_dir(&directory)
        .unwrap_or_else(|error| panic!("read {}: {error}", directory.display()))
        .map(|entry| entry.unwrap().path())
        .filter(|path| path.extension().and_then(|ext| ext.to_str()) == Some("md"))
        .collect();
    paths.sort();
    assert!(
        paths.len() >= 8,
        "expected bpproj.md and the Data outlines, found {}",
        paths.len()
    );

    for path in paths {
        let source = fs::read_to_string(&path).unwrap();
        let parsed =
            parse_outline(&source).unwrap_or_else(|error| panic!("{}: {error}", path.display()));
        let written = serialize_outline(&parsed);
        let again = parse_outline(&written)
            .unwrap_or_else(|error| panic!("reparse {}: {error}", path.display()));
        assert_eq!(parsed, again, "round-trip {}", path.display());
        assert!(again.flow.is_none());
    }
}

#[test]
fn bpproj_keeps_groups_tasks_and_edges() {
    let source = fs::read_to_string(example_directory().join("bpproj.md")).unwrap();
    let outline = parse_outline(&source).unwrap();
    assert_eq!(outline.project_name, "BPP desktop");
    assert_eq!(
        outline.exported_at.as_deref(),
        Some("2026-08-30T00:58:33.000Z")
    );
    assert_eq!(outline.groups.len(), 7);
    assert_eq!(outline.tasks.len(), 23);
    assert!(outline.notes.is_empty());

    let watch = outline.task("t_bpwatch").unwrap();
    assert_eq!(watch.status, TaskStatus::Completed);
    assert_eq!(watch.utilize_ids, vec!["t_bpos".to_string()]);

    let local = outline.task("t_bplocal").unwrap();
    assert_eq!(local.depends_on_ids, vec!["t_bpregion".to_string()]);

    let open = outline.task("t_bpnoelectron").unwrap();
    assert_eq!(open.status, TaskStatus::Active);
    assert_eq!(open.kanban_column, KanbanColumn::Todo);

    let written = serialize_outline(&outline);
    assert!(written.contains("_Format: bpmanager-outline v2_"));
    assert!(written.contains("Depends: t_bpregion"));
    assert!(written.contains("Uses: t_bpkeep"));
}

#[test]
fn engine_direction_keeps_nesting_notes_and_a_done_task() {
    let source = fs::read_to_string(example_directory().join("engine-direction.md")).unwrap();
    let outline = parse_outline(&source).unwrap();
    let mesh = outline.group("g_53608cb1").unwrap();
    assert_eq!(mesh.parent_id.as_deref(), Some("g_569ee3bc"));
    assert_eq!(mesh.name, "Dec mesh");

    let stamp = outline.task("t_c5fd1e13").unwrap();
    assert_eq!(stamp.status, TaskStatus::Completed);
    assert_eq!(stamp.kanban_column, KanbanColumn::Done);
    assert_eq!(stamp.depends_on_ids, vec!["t_2692ac6e".to_string()]);

    let crumbs = outline
        .notes
        .iter()
        .find(|note| note.id == "n_e1d5a63e")
        .unwrap();
    assert_eq!(crumbs.tag_ids, vec!["tag_5990f0a7".to_string()]);
    assert!(outline.tags.iter().any(|tag| tag.id == "tag_5990f0a7"));
}

#[test]
fn game_engine_keeps_preamble_may_use_and_linked_groups() {
    let source = fs::read_to_string(example_directory().join("game-engine-framework.md")).unwrap();
    let outline = parse_outline(&source).unwrap();
    assert!(outline.preamble.contains("vertical slice"));
    assert_eq!(
        outline.version_note.as_deref(),
        Some("1.0 · supersedes game-engine-architecture.md")
    );

    let audio = outline.task("t_gefaudio").unwrap();
    assert_eq!(audio.may_utilize_ids, vec!["t_gefinput".to_string()]);

    let physics = outline.task("t_gefphys").unwrap();
    assert_eq!(physics.depends_on_ids, vec!["t_gefscene".to_string()]);
    assert_eq!(physics.utilize_ids, vec!["t_gefloop".to_string()]);
    assert!(
        physics.description.contains("```text")
            || outline
                .task("t_gefdeps")
                .unwrap()
                .description
                .contains("```text")
    );

    let exit = outline
        .notes
        .iter()
        .find(|note| note.id == "n_gefexit")
        .unwrap();
    assert_eq!(
        exit.group_ids,
        vec![
            "g_geffloor".to_string(),
            "g_gefthin".to_string(),
            "g_gefsub".to_string(),
            "g_gefcontent".to_string(),
            "g_geffull".to_string(),
        ]
    );
    assert!(exit.content.contains("| Walk |"));
    assert!(!exit.content.to_lowercase().contains("linked groups"));
}

#[test]
fn code_fences_stay_inside_the_task_or_note() {
    let vulkan =
        parse_outline(&fs::read_to_string(example_directory().join("vulkan-rust.md")).unwrap())
            .unwrap();
    let entry = vulkan.task("t_vrentry").unwrap();
    assert!(entry.description.contains("LibloadingLoader"));
    assert!(entry.description.contains("```rust"));
    assert_eq!(entry.depends_on_ids, vec!["t_vradddep".to_string()]);
    assert_eq!(entry.utilize_ids, vec!["t_vrvalid".to_string()]);

    let style = parse_outline(
        &fs::read_to_string(example_directory().join("rust-style-guide.md")).unwrap(),
    )
    .unwrap();
    assert!(style.groups.is_empty());
    assert!(style.tasks.is_empty());
    assert_eq!(style.notes.len(), 2);
    assert!(style.notes[0].content.contains("fn create_player_body"));
    assert!(style.notes[1].content.contains("Fill struct"));
}

#[test]
fn in_progress_tick_round_trips_and_flow_is_not_written() {
    let source = "\
# Board

_Format: bpmanager-outline v2_

## Build `g_main`

### Paint the mesh `in_progress` `t_paint`

Stamp from the ray.

Depends: t_open
Uses: t_open
May use: t_later

### Open the crate `done` `t_open`

### Later `active` `t_later`

## Notes

### Why `n_why`

Because the first slice is the stamp.

Linked tasks: t_paint
Linked groups: g_main
";
    let mut outline = parse_outline(source).unwrap();
    let paint = outline.task("t_paint").unwrap();
    assert_eq!(paint.kanban_column, KanbanColumn::InProgress);
    assert_eq!(paint.status, TaskStatus::Active);
    assert_eq!(paint.depends_on_ids, vec!["t_open".to_string()]);
    assert_eq!(paint.utilize_ids, vec!["t_open".to_string()]);
    assert_eq!(paint.may_utilize_ids, vec!["t_later".to_string()]);

    outline.flow = Some(FlowProgram {
        name: "stamp bot".to_string(),
        steps: vec![
            FlowStep::OnAwake,
            FlowStep::Do {
                action: "open the crate".to_string(),
            },
            FlowStep::Wait,
            FlowStep::IfUserSays {
                phrase: "paint".to_string(),
                then_steps: vec![FlowStep::Ask {
                    prompt: "which mesh?".to_string(),
                }],
            },
        ],
    });

    let written = serialize_outline(&outline);
    assert!(written.contains("`in_progress` `t_paint`"));
    assert!(!written.contains("stamp bot"));
    assert!(!written.contains("which mesh"));
    let again = parse_outline(&written).unwrap();
    assert!(again.flow.is_none());
    again.task("t_paint").unwrap();
    let mut without_flow = outline.clone();
    without_flow.flow = None;
    assert_eq!(again, without_flow);
}
