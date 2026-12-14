---
title: Run the fixture page
summary: A page with every construct the review bundle keeps as a named element.
diataxis: how-to
project: demo
status: draft
---

A preamble before the first heading.

## Read a table

:::tip
A callout stays a `directive` element.
:::

```python file=./snippets/demo.py start=docs-read-start end=docs-read-end
```

```sql
SELECT 1;
```

## Follow the steps

::::journey

### Connect

Open a session.

### Query

Run the query.

::::

## See the architecture

```likec4 demoView
The demo view, in words
```

```trestle demo-env
The demo environment, in words
```

<!-- compat:asset:lakehouse.table -->
| Engine | Read |
| --- | --- |
| Spark | yes |
<!-- /compat:asset:lakehouse.table -->

### Read a table

A second heading with the same text gets a suffixed anchor.
