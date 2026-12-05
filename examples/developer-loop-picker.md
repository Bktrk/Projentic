# Developer loop picker

_Exported: 2026-09-03T01:25:36.000Z_
_Format: bpmanager-outline v2_
_Version: 1.0 · from Tom research 2026-09-02_

Self-ask tree. Start at the umbrella. Only open a child if that umbrella fits. Keep answers short — imply, don’t essay.

## Pick umbrella `g_dlpick`

### Ask what kind of pass `active` `t_dlkind`

One question only: what kind of pass is this?
- Testing as I go?
- Get it working, then clean?
- Exploring unknown tech?
- Thin path through the whole system?
- Spec or API first?
- Changing old code?
- Empty project, just growing?

Pick one umbrella. Then open that group.

## Test as you go `g_dltest`

### Ask the next test move `active` `t_dltest`

Short asks:
- What’s the next small behaviour?
- Can I write a failing check for it?
- What’s the smallest pass?
- Clean under green, or next test?

Named loops here: red-green-refactor, triangulation, baby steps, outside-in / BDD.

Exit: that behaviour is covered and green.

## Work then right `g_dlwork`

### Ask work-right-fast `active` `t_dlwork`

Short asks:
- Does it run at all yet?
- Is the shape honest yet?
- Do I need speed — measured?

Named loop: make it work → make it right → make it fast.

Exit: works; structure ok; speed only if needed.

## Explore then build `g_dlexplore`

### Ask explore or keep `active` `t_dlexplore`

Short asks:
- What question am I answering?
- Is this throwaway?
- Time box?
- Keep the learning, throw the code?

Named loops: spike; prototype (throwaway) vs tracer (keep).

Exit (spike): question answered — not “feature shipped.”

## Thin end to end `g_dlthin`

### Ask the thin path `active` `t_dlthin`

Short asks:
- What’s the thinnest path that still goes end to end?
- Does it stay in the real system?
- Can I demo one user-visible slice?
- Can I make the slice thinner?

Named loops: walking skeleton, tracer bullets, vertical / thin slice, elephant carpaccio.

Exit: something walks end to end and can grow.

## Spec first `g_dlspec`

### Ask the public shape `active` `t_dlspec`

Short asks:
- What’s the public use look like?
- Can I write that before the body?
- Contracts or examples first?

Named loops: README-driven, use-cases-before-implement, design by contract, contract-first API.

Exit: public shape clear enough to build against.

## Change legacy `g_dllegacy`

### Ask safety then change `active` `t_dllegacy`

Short asks:
- What does it do today, for real?
- Can I lock that down first?
- Expand then migrate then contract?
- Grow new at the edge instead of rewrite?

Named loops: characterization / approval; expand-contract; strangler fig.

Exit: safe to change; old path fading on purpose.

## Empty growing `g_dlscaffold`

### Ask first permanent move `active` `t_dlscaffold`

Short asks:
- Skeleton first, or spike first?
- Keep the first path, or throw it?
- First vertical feature next?
- Outside-in from a failing acceptance?

Folders grow from the path you keep — sources don’t demand a day-one folder recipe.

Exit: a permanent thin path exists, then features fatten it.

## Notes

### How to use `n_dlhow`

1. Answer `Ask what kind of pass` with one umbrella.
2. Open that group’s short asks only.
3. Stop when the exit for that loop is true.
4. If stuck, go back one level — don’t invent a mash-up loop.

This is for learning and self-steering. Research detail lives with Tom’s outline; this file is the question hierarchy only.

### Which when `n_dlwhen`

| If… | Prefer |
| --- | --- |
| Empty multi-part system | Thin end to end → skeleton |
| Aim unclear, keep the code | Tracer |
| Tech unknown | Explore (spike), then build |
| Public DX | Spec first |
| Features with tests | Test as you go / outside-in |
| Legacy | Change legacy |
| Slice smaller | Thin end to end / carpaccio |

### Provenance `n_dlprov`

Tom research outline 2026-09-02: `/workspace/research/developer-loops/OUTLINE.md`. Primary authors include Beck, Cockburn, Hunt/Thomas, Wells, North, Freeman/Pryce, Feathers, Fowler, Preston-Werner, Meyer, Bloch. Gaps: steel thread coining weak; no canonical day-one folder taxonomy; “MVP spike” is folk mash-up.

Linked tags: tag_dloops
