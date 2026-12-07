use projentic_markdown::{parse_outline, serialize_outline};

const SOURCE: &str = "# Groups

_Format: bpmanager-outline v2_

## Empty root `g_empty`

## Full `g_full`

### Task `active` `t_one`

### Empty child `g_child`
";

#[test]
fn empty_groups_stay_groups_through_a_save() {
    let first = parse_outline(SOURCE).unwrap();
    let mut groups: Vec<(&str, Option<&str>)> = first
        .groups
        .iter()
        .map(|g| (g.id.as_str(), g.parent_id.as_deref()))
        .collect();
    groups.sort();
    assert_eq!(
        groups,
        vec![
            ("g_child", Some("g_full")),
            ("g_empty", None),
            ("g_full", None)
        ]
    );
    let tasks: Vec<&str> = first.tasks.iter().map(|t| t.id.as_str()).collect();
    assert_eq!(tasks, vec!["t_one"]);
    let text = serialize_outline(&first);
    let again = serialize_outline(&parse_outline(&text).unwrap());
    assert_eq!(again, text);
}
