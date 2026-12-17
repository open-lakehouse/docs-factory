---
title: How a Kernel becomes a (AS)Tree
slug: kernel-becomes-tree
status: idea
tags: [delta-lake, delta-kernel, table-formats, rust, datafusion]
series: Open Formats for Agents
series_order: 1
author: Robert Pack
target: delta
---

![Disk Defragmentation](./assets/disk-defragment.png)

Looking at the picture above I and many others get that warm fuzzy feeling from
childhood memories. The knowledge that over potentially several hours 
windows was laying out data on-disk in perfect order and would leave your
hard-drive in impeccable state was incredibly [satisfying][defrag-reddit].
And while we eventually have to accept that entropy is real and time
is inevitably moving forward, there is a chance we can all relive this
feeling.

The Delta ecosystem is currently undergoing a transformation, a defragmentation if you will,
which aims to address one of the longest standing and in my opinion most annoyinmg issues
that has been plagueing the entire data ecosystem for some decades now - fragmentation.
And the vehicle by which this happens, is the [delta-kernel-rs] library.

Since we are talking about [Delta](delta.io), we'll use it as an example to see how
this affects the community. Column Mapping is a table feature defined in the
[delta protocol][delta-protocol] which allows freely renaming columns
and even using names that would not be valid when used directly with a parquet file. It achieves this
by separating logical (what the query engine sees) from physical (what is stored on disk) column names.
Implementing this feature can have a significnat blast radius as it touches all code where
column or field names are referenced. Not all integrations have the bandwidth to implement this feature,
so as a result, some tables can only be read by a subset of engines, which support the relevant feature
making the table illegible to engines which do not support this feature.

We observed the same when Apache Parquet intoduced new encodings or when Apache Iceberg introduces
new format versions. The reason this issue is so pervasive is because it is not as simple to
solve as one might think.

## How Delta-Kernel de-fragments the ecosystem

- C-shaped kernel api

## The Good, The Bad, and the Ugly

- Good: level of abstraction
- Bad: Spawn blocking chokepoint
- Ugly: the resulting code in delta-rs

## How Delta-Kernel actuallty de-fragments the ecosystem

- Plans + State Machine
- recent experience: wasm query engine

<!-- OUTLINE UPDATE (2026-12-17). The arc is past -> present -> proof:
1. Past: the C-shaped kernel API and its spawn-blocking chokepoint (the Good,
   the Bad, and the Ugly section above).
2. Present: declarative plans. The kernel describes its work as a plan and the
   engine executes it with its own operators. "Where the ecosystem stands":
   merged (behind the declarative-plans flag) are the plan IR and PlanExecutor
   (delta-kernel-rs#2590, #2613), PlanBasedEngine (#2621), the FFI-backed
   executor (#2685), the proto wire format (#2629, #2802) with a java_package
   option (#2817), the fluent PlanBuilder (#2772), and checkpoint-shape
   resolution through plans (#2779). Open on 2026-12-17: v2 checkpoint writes
   (#3853, #3930), CRC (#4558), duplicate-file and DV checks (#4513), an SSA
   variant (#2780). Re-read every item at draft time.
3. Proof: the Unified Kernel. Java 17 bindings (delta.io.unified) over the
   kernel's C ABI, imported and open-sourced in delta-kernel-rs#4358
   (2026-12-05), JMH benchmarks in #4499. It pins the kernel commit it builds
   (unified-kernel/rust-kernel-revision). The point: a plan IR with a wire
   format and a stable ABI is what lets a second language host the same
   kernel. Adoption claims (Spark or other JVM engines) need sign-off from
   the engineering team before the post states them.
4. Second example: the wasm query engine (the bullet above).
Close with one paragraph linking back to agentic-context-stack: one protocol
implementation in every runtime is what lets an agent read the same table
correctly wherever it runs. Keep the agent framing to that paragraph. -->

[defrag-reddit]: https://www.reddit.com/r/oddlysatisfying/comments/17zrhy6/disk_defragment_on_old_pc_was_incredibly/
[delta-protocol]: https://github.com/delta-io/delta/blob/master/PROTOCOL.md
[delta-kernel-rs]: https://github.com/delta-io/delta-kernel-rs
