# Semantic Modeling & Cube YAML

Semantic models live in declarative YAML files under `schemas/` and define cubes, fact tables, dimensions, hierarchies, calculated measures, OLAP shorthands, and RBAC security roles.

## Anatomy of a Cube Definition

```yaml
cubes:
  - name: Sales
    datasource: clickhouse_prod
    fact_table: foodmart.sales_fact_1997
    grain: one row per transaction line item
    measures:
      - name: Unit Sales
        column: unit_sales
        aggregation: sum
        format_string: "#,##0"
      - name: Net Margin
        aggregation: calculated
        expression: "[Measures].[Store Sales] - [Measures].[Store Cost]"
        format_string: "$#,##0.00"
      - name: Unit Sales YoY
        offset: prior_year
        offset_key: Time.Calendar.Year
    dimensions:
      - name: Product
        table: foodmart.product
        join:
          fact_column: product_id
          dim_column: product_id
          relationship: many_to_one
        hierarchies:
          - name: Product
            levels:
              - name: Product Family
                column: product_family
              - name: Brand
                column: brand_name
```

## Declarative OLAP Shorthands (`ADR-0023`)

OLAP Reaver compiles high-level YAML shorthands directly inside `rolap-ir` before lowering to backend SQL:

- `folder` / `hidden`: Organize measures into display folders or hide intermediate helper metrics from BI field lists.
- `offset` / `offset_key`: Prior-period comparisons (`prior_year`, `prior_quarter`, `prior_month`) lowered to aligned window/self-join SQL.
- `exclude_dimensions`: Prevent invalid slicing along non-meaningful dimensions.
- `semi_additive`: Time-balance aggregation behaviors (`last_non_empty`, `first_non_empty`, `average`) over snapshot facts.

## Schema Studio & Validation

In Desktop Studio (**Schema** `/schema`):

- Edit cube YAML in Monaco with live YAML schema validation and archival snapshots.
- Import an existing SQL `SELECT ... JOIN ...` query cleanly via the **Cube Wizard** (`Import SQL SELECT`).
- Deploy validated models to the live server or revert to any archived snapshot cleanly.
