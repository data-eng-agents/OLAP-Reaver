# Visual Cube Designer & Profiler

Desktop Studio combines visual schema modeling with live SQL inspection and table profiling:

## Visual Cube Designer (`ADR-0020`)

- View and edit star/snowflake join topology interactively as a node graph (**XMLA Studio → Cube Graph** or **Visual Cube Designer**).
- Changes stay bidirectionally synchronized with the underlying YAML semantic schema (`get_cube_graph`).

## Schema Explorer & Value Filter Builder

- **Explorer (`/explorer`):** Inspect loaded schemas, column types, join cardinality, and measure definitions.
- **Filter Builder (`/filter`):** Compose explicit draft filter predicates over semantic columns before applying them cleanly once (`Apply`), keeping query cost predictable.

## Profiler & Lakehouse Maintenance

- **Data Profiler (`/profile`):** Sample distinct counts, null rates, and distributions directly from connected warehouse tables.
- **Lakehouse Maintenance (`/lakehouse`):** Monitor Iceberg / StarRocks maintenance tasks, snapshots, and compaction runs.
