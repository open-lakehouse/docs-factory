---
title: The agentic factory is a distributed system. Check it like one.
slug: agentic-factory
status: idea
tags: [agents, formal-methods, rust, unity-catalog, delta-lake]
author: Robert Pack
post_type: essay
audience: Engineers building agent orchestration or catalog servers, who know Rust and have heard of TLA+ but haven't used a model checker.
summary: Agents in a factory are wrong some of the time; its control plane can't be. We model it, check our Rust against it, and check other catalogs the same way.
---

This brief collects what the post could cover. It's early. Neither half is
built yet. The verification work is proposed in lakehouse-data PR #109, and
plans that settle the design are designed in PR #149, which leaves the
prompts and the amendment policy to follow-ups. The post waits for at least
the first model and its counterexample, and for one plan run with its
decisions settled up front.

## 1. Hook / thesis

- An agent factory is a distributed system. Its workers are LLM sessions that
  are nondeterministic and wrong some of the time. It's safe only if the
  deterministic control plane around them is right, and that's what we model
  and check.
- The control plane covers *how* work runs. The approved plan covers *what*
  gets built. We shift the design decisions left: the planner settles them,
  with research and spikes, before anything is dispatched, a person approves
  them with the plan, and the implementers only execute. A run may add work,
  but it may not add design without a person.

## 2. Audience

- People building agent orchestration (factories, multi-agent harnesses) or
  catalog servers.
- They know Rust and async, and they've heard of TLA+ and Jepsen. They haven't
  run a model checker themselves.

## 3. Tone / voice

- First person, opinionated. The stance is that prompts and evals don't make an
  agent system safe. Prompts steer the workers. The guarantees come from a small
  deterministic core, and that core should be held to distributed-systems
  standards.
- Honest about the gaps. The best material is our own documented limit: "run
  one reconciler per store".

## 4. Key takeaways

- Shift the decisions left. Planning is where the design happens: research,
  and spikes that compare alternatives on a metric declared up front. A
  person approves decisions as well as tasks, and implementation is
  execution.
- A run may add work but not design. New work that carries out the design
  is accepted. A change that adds or alters a decision goes to a person. The
  planner classifies, and a deterministic policy on decision nodes enforces
  it, so it can be checked like the rest.
- Keep the LLM out of scheduling. Executors are pure state machines
  (`next(cx) -> actions`). That's what makes the factory checkable at all.
- Write the guarantees down as invariants: one lease holder, one session per
  step, approval binds a revision, fail closed. Then check them by machine.
- Start cheap. Reference-model property tests catch most drift. Model checking
  goes to the protocol. Proofs are for a few pure functions.
- One executable model can check our own code and someone else's server.
  Catalog-managed Delta commits are the example.
- Agents can draft the models. A person approves the invariant list, and the
  checker decides.

## 5. Outline

1. **Your agents will be wrong, so where does safety live?** The factory loop
   in one diagram: plan, approve, reconcile, sessions, PRs, gates. Mark which
   parts are deterministic.
2. **Decide before you dispatch.** An implementing agent that makes a design
   choice makes it in code, where it's reviewed as code and never as a
   design. So the planner settles the one-way doors (APIs, formats,
   dependencies, boundaries) first. Spec-driven development and spec-kit's
   research phase got this far. Spikes become set-based design once agents
   make parallel experiments cheap, and the last responsible moment is the
   counterweight, because open decisions stay open on purpose. The other half
   is the amendment rule: a run may add work, not design. Shift left for
   decisions, shift right for the evidence that comes back from running.
3. **Executors are pure state machines.** The `NodeExecutor` trait and the
   reconciler pass. Code sample: the trait.
4. **The guarantees, written as invariants.** F1–F7 from the proposal: lease,
   one session per step, ready set, approved revision, retry once, watcher
   resume, fail-closed authz. F4 (only the approved revision runs) gets a
   design-level sibling: no design change runs without approval.
5. **The lease we knew was wrong.** `lease_run`'s own doc comment, the
   two-reconciler counterexample from the model, and the fencing fix checked by
   the same model. Code sample: the model's step and the trace. This section
   waits for V3.
6. **A ladder of checks.** Reference-model tests, then Quint and Apalache, then
   quint-connect into Rust, then shuttle and turmoil, then Kani. What each costs
   and what it caught.
7. **Checking catalogs we didn't write.** Catalog-managed commits: the RFC's
   invariants, mangrove's coordinator, the acceptance battery across our
   server, UC OSS Java and managed Databricks. What diverged. This section
   waits for V4.
8. **Agents write models, people approve invariants.** The 8.6% result, and
   the "model it" task kind.
9. **What's next.** Offering the commit model to delta-io, and the call to
   action.

## 6. Source material

- *Code (cross-repo):*
  - luminescent-lakehouse · crates/factory-core/src/factory.rs#L965-L1009 · 2c71fe1b1d63 — `lease_run`, "run one reconciler per store"
  - luminescent-lakehouse · crates/factory-core/src/driver/mod.rs#L10-L15 · 2c71fe1b1d63 — create-or-find by labels
  - luminescent-lakehouse · crates/factory-server/src/reconciler.rs#L1-L32 · 2c71fe1b1d63 — the pass, and executors as state machines
  - luminescent-lakehouse · docs/factory/execution.md · 2c71fe1b1d63 — "An LLM makes no scheduling decision"
  - mangrove · crates/delta-api/src/coordinator.rs#L1-L39 · 5c2d871710aa — the coordinator's six invariants, and the drift from the prose spec
  - mangrove · crates/delta-api/src/testing/coordinator_conformance.rs · 5c2d871710aa — one suite over every backend
  - mangrove · crates/acceptance · 5c2d871710aa — the battery across three targets
  - delta-kernel-rs · delta-kernel-unity-catalog/src/committer.rs · 68d50edf6b52 — a client of the same protocol
  - lakehouse-data · docs/proposals/formal-verification.md · PR #109 — invariants F1–F7 and C1–C7, the layers, the order
  - lakehouse-data · omnigent/docs/research/2026-11-formal-verification.md · PR #109 — tools and prior art, with sourcing marks
  - lakehouse-data · omnigent/docs/factory/plan.md#plans-settle-the-design · 50cd3b3 (PR #149) — decisions per one-way door, spikes, the design axis of amendments
  - lakehouse-data · omnigent/docs/research/2026-12-design-first-plans.md · 50cd3b3 (PR #149) — the design-first research baseline, with sourcing marks
  - luminescent-lakehouse · docs/factory/execution.md#amendments-a-plan-that-changes-while-it-runs · 8358ba2 — today's scope-only amendment policy
- *Prior art:*
  - Bornholt et al., "Using lightweight formal methods to validate a key-value storage node in Amazon S3", SOSP 2021: reference models, 16 issues stopped before production
  - Davis, Hirschhorn, Schvimer, "eXtreme Modelling in Practice", PVLDB 2020 (arXiv 2006.00915): test generation worked, trace-checking didn't
  - Jack Vanlightly, table-formats-tlaplus: Delta copy-on-write in TLA+, but nothing on catalog-managed commits
  - Our own posts: `omnigent-agent-scoping` (who owns an agent), `agentic-lakehouse`, `trusted-lakehouse`, `unity-catalog-delta-api`
  - How this post differs: agent-safety writing is mostly about prompts, sandboxes and evals. This post is about the control plane as a distributed protocol.
  - Böckeler, "Understanding Spec-Driven Development: Kiro, spec-kit, and Tessl", martinfowler.com, 2025-10-15: spec-first, spec-anchored, spec-as-source, and the review burden
  - github/spec-kit `templates/commands/plan.md`: research as a planning phase, every unknown resolved with decision, rationale and alternatives
  - Fowler, "Who Needs an Architect?", IEEE Software 2003: Johnson's "decisions that you wish you could get right early"
  - Bezos, 2015 shareholder letter: one-way and two-way doors
  - Poppendieck, *Lean Software Development* (2003): the last responsible moment
  - Ward, Liker, Cristiano, Sobek, "The Second Toyota Paradox", 1995: set-based design
  - Nygard, "Documenting Architecture Decisions", 2011: ADRs
- *External refs:*
  - Delta `protocol_rfcs/accepted/catalog-managed.md` (delta-io/delta b53f6dd3d65b), the commit protocol
  - Cirstea, Kuppe, Loillier, Merz, "Validating Traces of Distributed Programs Against TLA+ Specifications", arXiv 2404.16075
  - Bisharat et al., "Can LLMs Write Correct TLA+ Specifications?", arXiv 2606.05792
  - Quint (quint-co/quint), quint-connect (informalsystems/quint-connect), Kani, shuttle, turmoil, proptest-state-machine

## 7. Call to action

- Read the commit model, and run it against your own catalog.
- Tell us about invariants your agent system relies on that nobody checks.

## 8. Publishing target / format

- Probably `openlakehouse` as primary, with a cross-post to `unitycatalog` for
  the catalog section. Or split it in two (see open questions).
- Essay length, two code samples (the executor trait, a model step), one LikeC4
  view of the loop.

## 9. Verification / accuracy notes

- The design-first half describes a design, not a shipped feature. Say so,
  or wait until D1 and D2 from the baseline are built. Re-check the claims
  the design-first baseline marks as unread before citing them.
- Every factory claim must hold at the cited commit when the post is drafted.
  The lease gap may be fixed by then, which is the story, so cite both commits.
- Don't publish counterexamples or divergences in UC OSS or managed Databricks
  before they're filed upstream and acknowledged.
- The factory runs on internal services (Omnigent, factory-staging). Describe
  the framework (public, luminescent-lakehouse), not our deployment's names,
  hosts or identities.
- Tool versions and paper numbers come from the research doc. Re-check its 🔎
  claims before citing them.

## 10. Open questions / risks

- One post, two or three. The brief now carries three ideas: plans that
  settle the design, a checked control plane, and validating catalogs with
  one model. The first might stand alone as the opener of a series.
- Is "shift left" the right frame? It's borrowed from testing, and the
  readers may hear testing. "Decide before you dispatch" might carry it
  better.
- How much of the agent-safety literature (TraceFix, VMAO, SOTERIA) to engage.
  It's unread so far.
- Disclosure: we work on UC and Delta, and the post tests other
  implementations of them. Frame divergences as spec ambiguities found
  together, not scores.
