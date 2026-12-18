---
title: The right model for the task
slug: right-model-right-task
status: idea
tags: [agents, observability, lakehouse]
series: Choice and Cost
series_order: 1
author: Robert Pack
target: [openlakehouse]
post_type: how-to
audience: Platform and AI engineers running several agents who want to switch model providers, match models to tasks, and keep spend under control without rewriting agents.
summary: A gateway before the providers and per-task routing make the model a setting. A budget policy caps spend by falling back to cheaper models.
---

**Thesis:** an agent shouldn't be welded to one model. New models ship every
few weeks, and most of an agent's calls don't need the strongest one. Put a
gateway between agents and providers, and let the agent harness choose the
model per task under a policy. Then choosing a model is configuration: switch
providers without touching the agent, send each task to the cheapest model that
handles it, cap what a session spends, and add up what a whole run of work
cost. These are the choice and cost of the four Cs (see `STRATEGY-2027Q1.md`).

## What the post shows

- Casper's agents on Omnigent, with models served through MLflow's AI Gateway
  (`uc-mlflow`) or a Databricks workspace (`uc-ontology`).
- **Choice:** the same agent on two providers, changed in the gateway and not
  in the agent.
- **The right model for the task:** Omnigent's smart routing ("Auto · smart
  routing") picks the harness and model from the task. It uses the AI
  Gateway's router when there is one, and a built-in LLM judge otherwise. Show a
  lookup task landing on a fast model and a planning task on a powerful one,
  with the cost of each.
- **Budgets as policy:** an Omnigent `cost_budget` on a session. ASK thresholds
  warn first; at the cap the policy denies the expensive models, so a runaway
  task keeps going on a cheaper model instead of failing. Per-user daily and
  period budgets and sub-agent budgets work the same way.
- **The cost of the work:** the agentic factory records each session's cost on
  its step and sums it per run, so a plan's runs show what they spent.

## Build status (checked 2026-12-18 against Omnigent 0.26 and luminescent-lakehouse)

- Built: smart routing and model intents (fast, balanced, powerful), the cost
  policies (in USD), `max_cost_usd` on scheduled tasks, MLflow's AI Gateway in
  `uc-mlflow`, the factory's per-step and per-run cost.
- Not built: token budgets (Omnigent tracks spend in USD only); enforcing a
  plan's `budget_usd` in the factory (recorded, not yet checked).
- Caveats to state: a turn can overshoot the cap before the policy fires; an
  unpriced model fails closed.
- Per-workload attribution needs workload identity (`trusted-lakehouse`).
  Until it lands, attribute per user and per session, and say so.
- Re-check routing config keys and the pinned Omnigent version at draft time.

## Model hooks

- The gateway and cost control have no capability in the logical model yet.
  The gateway appears only as a deployment service (`databricksAiGateway`,
  MLflow in `uc-mlflow`). Add the capabilities when drafting.

## Cross-links

- `agentic-context-stack`: a precise slice of context is also the cheapest.
- `one-pdp-three-decisions` and `trusted-lakehouse`: a budget is a policy over
  an identity, and in Omnigent it sits in the same policy engine as the
  guardrails.
- `agentic-factory`: cost per run, and plan budgets once they're enforced.
- On Databricks, Unity Gateway is the managed equivalent. Name it only in a
  version for Databricks readers (naming rule in `STRATEGY-2027Q1.md`).

## Open questions

- One post for choice and cost, or a second on plan budgets once the factory
  enforces them?
- Is the release target openlakehouse only, or also unitycatalog.io for
  the MLflow-on-UC angle?
