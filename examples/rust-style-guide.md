# Rust style guide

_Exported: 2026-09-03T02:18:14.596Z_
_Format: bpmanager-outline v2_

## Notes

### Guidelines `n_25a9758b`

How Berk wants Rust written. About shape and naming of code — not any one domain.

**Names**
- No abbreviations in names you invent. Prefer `player_health`, `account_balance`, `file_contents` over `hp`, `bal`, `fc`.
- Functions are actions with full words: `create_player`, `load_account`, `read_file_contents`.

**Functions**
- Break work into functions.
- If two small related functions are both simple, combine them.
- Pass what a function needs as parameters. Lean on parameter passing hard.
- Return tuples when a step produces more than one value.

```rust
fn create_player_body(
    name: String,
    starting_health: u32,
) -> (String, u32) {
    (name, starting_health)
}
```

**Structs**
- Structs hold the important variables — the real owned state.
- Shape the struct first, then fill it.
- Helpers return values or tuples; you assign into the struct.

```rust
struct Player {
    name: String,
    health: u32,
}

fn build_player(name: String, starting_health: u32) -> Player {
    let (name, health) = create_player_body(name, starting_health);
    Player { name, health }
}
```

**Shape**
- Long-lived clusters get their own struct when they share one job.
- Hot paths pull clear locals, then call a focused helper.
- Prefer readable full names over short aliases you invent just to save keystrokes.

### Build loop picture `n_7c7b2680`

```text
Idea
  → Plan project
  → Scaffold files + structs
  → Fill struct with needed variables  ←── return here
       → Shell functions (params + returns)
       → Fill function bodies
       → Test completed struct
       → (more structs?) yes → back to Fill struct…
                              no  → Exit
```
