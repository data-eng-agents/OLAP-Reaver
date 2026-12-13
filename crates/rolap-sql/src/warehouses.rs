//! Shared cloud warehouse and distributed SQL engine aggregate rules (`T-ADB-02`).
//!
//! Covers PostgreSQL/Redshift/Greenplum, Snowflake, BigQuery, Databricks SQL,
//! and Trino/Presto using the capability-aware compiler contract.

use rolap_connector::Capabilities;
use rolap_ir::{AggExpr, Aggregation};

use super::{mark_used, Dialect, SqlError};

pub(crate) fn render_agg_in_ctes(
    dialect: Dialect,
    agg: &AggExpr,
    caps: &Capabilities,
    used: &mut Vec<String>,
    cte_names: &[String],
) -> Result<String, SqlError> {
    let col_of = || {
        agg.column
            .as_ref()
            .map(|c| super::render_col_ref(dialect, c, cte_names))
    };
    let require_col = || -> Result<String, SqlError> {
        col_of().ok_or_else(|| {
            SqlError::UnsupportedShape(format!(
                "{:?} without a column has no SQL form for {:?}",
                agg.aggregation, dialect
            ))
        })
    };

    match agg.aggregation {
        Aggregation::Sum => Ok(format!("sum({})", require_col()?)),
        Aggregation::Count => Ok(match col_of() {
            Some(c) => format!("count({c})"),
            None => "count(*)".to_string(),
        }),
        Aggregation::CountDistinct => {
            let col = require_col()?;
            if !caps.exact_distinct_count && caps.approx_aggregations {
                mark_used(used, "approx_aggregations");
                let approx_fn = match dialect {
                    Dialect::Trino => format!("approx_distinct({col})"),
                    Dialect::Snowflake | Dialect::BigQuery | Dialect::Databricks => {
                        format!("approx_count_distinct({col})")
                    }
                    _ => format!("count(DISTINCT {col})"),
                };
                Ok(approx_fn)
            } else {
                mark_used(used, "exact_distinct_count");
                Ok(format!("count(DISTINCT {col})"))
            }
        }
        Aggregation::Min => Ok(format!("min({})", require_col()?)),
        Aggregation::Max => Ok(format!("max({})", require_col()?)),
        Aggregation::Avg => Ok(format!("avg({})", require_col()?)),
    }
}
