# Modern computer scientist

_Exported: 2026-09-03T02:03:43.000Z_
_Format: bpmanager-outline v2_
_Version: 1.0 · guided walks + loops_

Walk this file top to bottom for the main path. Inner loops mean: stay until the exit, then continue. Tasks are things you **do**. Notes hold the bigger “need to know.”

## Start `g_csstart`

### Pick your entry `active` `t_csentry`

Choose where you are: Foundations if the basics are shaky; Practices if you can already build and need modern habits; Systems if code runs but machines are fuzzy. Then enter that walk. Revisit Start whenever a later walk exposes a hole.

## Foundations walk `g_csfound`

### Learn big O thinking `active` `t_csbigo`

Get fluent in time/space growth, not micro-benchmark theater. Know common classes and what “dominates.” Exit: you can compare two approaches by growth, not vibes.

### Practice core structures `active` `t_csstructs`

Arrays/slices, hash maps, trees, heaps, graphs, queues/stacks. For each: what it’s for, ops cost, when not to use it. Exit: you can pick a structure for a real need.

Depends: t_csbigo

### Practice core algorithms `active` `t_csalgos`

Search, sort, traversal (BFS/DFS), shortest path basics, recursion vs iteration. Exit: you can implement and explain one of each family without a tutorial open.

Depends: t_csstructs

### Prove it simply `active` `t_csproof`

Invariants, induction sketches, “what must stay true.” Exit: you can state a loop invariant for a small algorithm you wrote.

Depends: t_csalgos

### Return or advance `active` `t_csfoundexit`

If a later topic breaks because of Foundations, return to the weak task. Else advance to Systems or Practices.

Depends: t_csproof
May use: t_csentry

## Systems walk `g_cssys`

### Learn the memory model `active` `t_csmem`

Stack vs heap, pointers/references, cache locality, allocation cost. Exit: you can explain where a value lives and why that matters.

Uses: t_csstructs

### Learn processes and concurrency `active` `t_csconc`

Threads vs async vs processes; races; locks; message passing; deadlock. Exit: you can name a race in a tiny example and one way to fix it.

Depends: t_csmem

### Learn the network basics `active` `t_csnet`

TCP vs UDP, HTTP, latency vs bandwidth, failure is normal. Exit: you can sketch a request path and where it fails.

May use: t_csconc

### Learn OS touchpoints `active` `t_csos`

Files, syscalls, virtual memory, scheduling at a working level. Exit: you know what your program asks the OS for in a normal app.

Depends: t_csmem

### Return or advance `active` `t_cssysexit`

Hole in Foundations? Return. Else continue Practices or Domains.

Depends: t_csconc, t_csnet, t_csos

## Practices walk `g_csprac`

### Use version control daily `active` `t_csgit`

Commits that say why; branches with purpose; reviewable diffs. Exit: clean history on a small personal project.

### Write tests that protect behaviour `active` `t_cstest`

Unit vs integration; one failing case first when learning; characterization for legacy. Exit: a change you make is caught by a test you wrote.

Uses: t_csfoundexit

### Automate the boring path `active` `t_csci`

Format, lint, test, build on every push when it earns it. Exit: you trust CI more than “works on my machine.”

Depends: t_csgit, t_cstest

### Review and be reviewed `active` `t_csreview`

Small PRs; say what changed and how to try it; take notes from review. Exit: one solid review cycle given and received.

Depends: t_csgit

### Design for change `active` `t_csdesign`

Boundaries, modules, explicit data, avoid god objects. Prefer clear over clever. Exit: you can point at a seam you’d change next.

Uses: t_csstructs, t_cstest

### Keep security basics `active` `t_cssec`

Least privilege, don’t trust input, secrets out of source, deps updated. Exit: you have a short personal checklist and use it.

Depends: t_csdesign

### Return or advance `active` `t_cspracexit`

Practices are a loop for every project: git → test → automate → review → design → security. Re-enter when starting something new.

Depends: t_csci, t_csreview, t_cssec

## Learning loop `g_cslearn`

### Pick one thin path `active` `t_csthin`

One concept end to end (read → tiny program → explain). Not ten tabs. Exit: you shipped the tiny program.

### Teach it back `active` `t_csteach`

Write a short note or explain aloud. Exit: gaps show up; send yourself back to the weak walk task.

Depends: t_csthin

### Update the map `active` `t_csmap`

Mark what you own vs what’s open. Return to Start to pick the next hole. This loop never fully exits — only pauses.

Depends: t_csteach
May use: t_csentry

## Domains walk `g_csdom`

### Sample systems programming `active` `t_csdomsys`

Languages close to the machine, tooling, undefined behaviour awareness. Optional branch after Systems.

Uses: t_cssysexit

### Sample distributed thinking `active` `t_csdomdist`

Consistency tradeoffs, retries, idempotency, clocks lie. Optional after Network.

Uses: t_csnet

### Sample data and ML literacy `active` `t_csdomdata`

What a model is/isn’t; eval beats vibes; data quality. Optional — literacy, not “become ML engineer overnight.”

May use: t_csbigo

### Return to Learning loop `active` `t_csdomexit`

Domains are side walks. Always re-enter Learning loop after a sample.

Depends: t_csdomsys, t_csdomdist, t_csdomdata
May use: t_csthin

## Notes

### How to walk this `n_cshow`

1. Start → pick an entry walk.
2. Do tasks in order inside a walk; honor **Depends** / **Uses**.
3. **Return or advance** tasks are junctions — loop back on holes, don’t fake mastery.
4. **Practices** and **Learning** are standing loops for every project.
5. **Domains** are optional side walks after the core.

Task names are actions. Notes below are the “need to know” layer.

### Need to know map `n_csneed`

**Foundations:** complexity classes; structures and their costs; algorithmic families; simple invariants.

**Systems:** memory; concurrency hazards; networks fail; OS is the real platform.

**Practices (modern defaults):** version control; automated tests; CI; code review; modular design; basic security hygiene.

**Learning habit:** thin path → make something → teach back → update the map.

**Modern extras (literacy):** containers/deploy basics, observability (logs/metrics/traces), API contracts, dependency/supply-chain awareness — weave into Practices when you ship real software.

### Resources (starting set) `n_csres`

Use primary / durable references; replace as better ones appear.

- Algorithms & structures: CLRS; *Algorithms* (Sedgewick); VisuAlgo for intuition.
- Systems: *Computer Systems: A Programmer’s Perspective* (CSAPP); *Operating Systems: Three Easy Pieces*.
- Concurrency: *The Little Book of Semaphores*; language docs for your stack’s model.
- Networks: *Computer Networks* (Tanenbaum) or Kurose/Ross; MDN for HTTP.
- Practices: Beck *TDD*; Feathers *Working Effectively with Legacy Code*; Google Eng Practices (review); OWASP Top 10 (security baseline).
- Design: *A Philosophy of Software Design* (Ousterhout); *Designing Data-Intensive Applications* (Kleppmann) when data/distribution shows up.

Linked tags: tag_csguide

### Exit criteria cheat `n_csexit`

| Walk | You’re ready to leave when… |
| --- | --- |
| Foundations | You choose structures/algorithms by cost and can state a simple invariant |
| Systems | You can explain memory, a race, a failed request, and an OS touchpoint |
| Practices | Your personal project has git + tests + some automation + review habit |
| Learning | You finished one thin path and a teach-back this week |
| Domains | You sampled one branch and returned to Learning |

Linked groups: g_csfound, g_cssys, g_csprac, g_cslearn, g_csdom
