use projentic_markdown::{parse_outline, serialize_outline};
use projentic_model::{
    apply_extras, color_at, extract_extras, parse_extras, serialize_extras, Outline, Tag,
};

const SOURCE: &str = "# Rusty notes

_Format: bpmanager-outline v2_

## Cache `g_cache`

### Pad counters `active` · `thinkboard` · `cache` `t_pad`

Keep counters apart.

_Tags: tag_thinkboard, tag_cache_

May use: t_measure

### Measure waits `done` · `cache` `t_measure`

_Tags: tag_cache_

## Notes

### Most useful `n_useful`

Read this first.

Linked tasks: t_pad
Linked tags: tag_cache, tag_gpu
";

fn load(markdown: &str, sidecar: Option<&str>) -> Outline {
    let mut outline = parse_outline(markdown).unwrap();
    if let Some(text) = sidecar {
        apply_extras(&mut outline, &parse_extras(text).unwrap());
    }
    outline
}

fn save(outline: &Outline) -> (String, String) {
    (
        serialize_outline(outline),
        serialize_extras(&extract_extras(outline)),
    )
}

fn heading_ticks(markdown: &str) -> Vec<String> {
    markdown
        .lines()
        .filter(|line| line.starts_with('#'))
        .flat_map(|line| {
            line.split('`')
                .skip(1)
                .step_by(2)
                .map(str::to_string)
                .collect::<Vec<_>>()
        })
        .collect()
}

#[test]
fn tag_names_and_ids_survive_repeated_saves() {
    let mut first = load(SOURCE, None);
    // Tags the UI names that the markdown alone cannot carry: one only linked
    // from a note, one attached to nothing.
    first
        .tags
        .iter_mut()
        .find(|tag| tag.id == "tag_gpu")
        .unwrap()
        .name = "gpu".to_string();
    first.tags.push(Tag {
        id: "tag_a4f6b50b".to_string(),
        name: "later".to_string(),
        color: color_at(5),
    });
    let (md1, extras1) = save(&first);

    let second = load(&md1, Some(&extras1));
    let (md2, extras2) = save(&second);
    let third = load(&md2, Some(&extras2));
    let (md3, extras3) = save(&third);

    assert_eq!(md2, md1, "markdown changed on resave");
    assert_eq!(md3, md2);
    assert_eq!(extras2, extras1, "sidecar changed on resave");
    assert_eq!(extras3, extras2);

    let mut names: Vec<(String, String)> = third
        .tags
        .iter()
        .map(|tag| (tag.id.clone(), tag.name.clone()))
        .collect();
    names.sort();
    assert_eq!(
        names,
        vec![
            ("tag_a4f6b50b".to_string(), "later".to_string()),
            ("tag_cache".to_string(), "cache".to_string()),
            ("tag_gpu".to_string(), "gpu".to_string()),
            ("tag_thinkboard".to_string(), "thinkboard".to_string()),
        ]
    );

    let pad = third.tasks.iter().find(|task| task.id == "t_pad").unwrap();
    assert_eq!(pad.tag_ids, vec!["tag_thinkboard", "tag_cache"]);
    assert_eq!(pad.may_utilize_ids, vec!["t_measure"]);
    assert!(third.group("g_cache").is_some());
    assert_eq!(third.notes[0].id, "n_useful");
    assert_eq!(third.notes[0].tag_ids, vec!["tag_cache", "tag_gpu"]);

    for tick in heading_ticks(&md3) {
        assert!(
            !tick.starts_with("tag_"),
            "tag id written as a name: {tick}"
        );
    }
}
