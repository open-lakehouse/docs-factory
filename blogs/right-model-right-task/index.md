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
summary: Put a gateway between agents and model providers, and choosing a model becomes configuration. Route each task to the model that fits it, and cap what it spends.
---

**Thesis:** an agent shouldn't be welded to one model. New models ship every
few weeks, and most of an agent's calls don't need the strongest one. A gateway
between agents and providers turns the choice of model into configuration:
switch providers without touching the agent, send each task to the cheapest
model that handles it, give a task or an agent a budget, and see every call's
cost against the identity that made it. These are the choice and cost of the
four Cs (see `STRATEGY-2027Q1.md`).

## What the post shows

- Casper's agents on one stack, with their models served through MLflow's AI
  Gateway (`uc-mlflow`) or a Databricks workspace (`uc-ontology`).
- **Choice:** the same agent on two providers, changed in the gateway and not
  in the agent.
- **The right model for the task:** a lookup-style task on a small model and a
  planning task on a large one, with the cost and quality of each.
- **Budgets:** a limit on a task or an agent, and what happens when a runaway
  task reaches it.
- **Attribution:** traces that put each call's tokens against a user, agent and
  task.

## Build status (verify before drafting)

- Built: MLflow's AI Gateway in `uc-mlflow`, Omnigent's model routing through
  it or a Databricks workspace in `uc-ontology`, MLflow tracing.
- To check at the pinned versions: per-task routing and fallback, rate limits
  and budgets in the gateway, and whether Omnigent picks a model per task.
  State only what runs.
- Per-agent budgets and attribution need workload identity
  (`trusted-lakehouse`). Until it lands, key them on the task or the API key
  and say so.

## Model hooks

- The gateway has no capability in the logical model yet. It's a deployment
  service only (`databricksAiGateway`, MLflow in `uc-mlflow`). Add the
  capability when drafting.

## Cross-links

- `agentic-context-stack`: a precise slice of context is also the cheapest.
- `one-pdp-three-decisions` and `trusted-lakehouse`: a budget is a policy over
  an identity.
- On Databricks, Unity Gateway is the managed equivalent. Name it only in a
  version for Databricks readers (naming rule in `STRATEGY-2027Q1.md`).

## Open questions

- One post for choice and cost, or a second on budgets once identity lands?
- Is the release target openlakehouse only, or also unitycatalog.io for
  the MLflow-on-UC angle?
