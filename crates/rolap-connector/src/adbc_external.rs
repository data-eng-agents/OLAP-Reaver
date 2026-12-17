//! Generic external ADBC connector (`adbc_driver_manager`, `T-ADB-01`).
//!
//! Dynamically loads any installed ADBC C/Go/Rust shared driver (e.g.
//! `adbc_driver_postgresql`, `adbc_driver_snowflake`, `adbc_driver_bigquery`,
//! `adbc_driver_databricks`, `adbc_driver_trino`, or a user-supplied `.so`/`.dll`)
//! and executes SQL through the Arrow Database Connectivity ABI.

use std::collections::{BTreeMap, HashMap};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use adbc_core::options::{AdbcVersion, OptionDatabase, OptionValue};
use adbc_core::{Connection as AdbcConnection, Database as AdbcDatabase, Driver as AdbcDriver, Statement as AdbcStatement, LOAD_FLAG_DEFAULT};
use adbc_driver_manager::ManagedDriver;
use arrow::record_batch::RecordBatch;
use async_trait::async_trait;

use super::{Capabilities, DatabaseConnector, Endpoint, Error};

/// Configuration for a dynamically loaded external ADBC database driver.
#[derive(Debug, Clone)]
pub struct AdbcExternalConfig {
    /// Shared library name or path (e.g. `"adbc_driver_postgresql"` or `"/opt/adbc/libadbc_driver_snowflake.so"`).
    pub driver: String,
    /// Optional C symbol entrypoint if different from the ADBC default (`AdbcDriverInit`).
    pub entrypoint: Option<String>,
    /// Canonical SQL dialect (`"postgres"`, `"snowflake"`, `"bigquery"`, `"databricks"`, `"trino"`, etc.).
    pub dialect_id: String,
    /// Additional driver-specific database options (`OptionDatabase::Other(key)`).
    pub options: BTreeMap<String, String>,
}

/// Normalize a backend/dialect string into a static `&'static str` dialect key
/// recognized by `rolap-sql`.
pub fn canonical_dialect_id(dialect: &str) -> &'static str {
    match dialect.trim().to_ascii_lowercase().as_str() {
        "clickhouse" => "clickhouse",
        "doris" => "doris",
        "starrocks" => "starrocks",
        "duckdb" | "iceberg_rest" | "delta" | "parquet_s3" | "ducklake" => "duckdb",
        "postgres" | "postgresql" | "redshift" | "greenplum" => "postgres",
        "snowflake" => "snowflake",
        "bigquery" => "bigquery",
        "databricks" => "databricks",
        "trino" | "presto" => "trino",
        _ => "postgres",
    }
}

/// Build an explicit [`Capabilities`] profile for any supported SQL dialect.
pub fn capabilities_for_dialect(dialect: &str) -> Capabilities {
    match canonical_dialect_id(dialect) {
        "clickhouse" => super::ClickHouseConnector::profile(),
        "doris" => super::DorisConnector::profile(),
        "starrocks" => super::StarRocksConnector::profile(),
        "duckdb" => super::DuckDBConnector::profile(),
        "snowflake" => Capabilities {
            exact_distinct_count: true,
            materialized_view_rewrite: true,
            approx_aggregations: true,
            supports_cte: true,
            supports_window_functions: true,
            supports_rollup_grouping_sets: true,
            supports_array_join: false,
            supports_query_comment_tags: true,
            supports_kill_query: false,
            supports_iceberg_external: true,
            dialect_id: "snowflake",
        },
        "bigquery" => Capabilities {
            exact_distinct_count: true,
            materialized_view_rewrite: true,
            approx_aggregations: true,
            supports_cte: true,
            supports_window_functions: true,
            supports_rollup_grouping_sets: true,
            supports_array_join: false,
            supports_query_comment_tags: true,
            supports_kill_query: false,
            supports_iceberg_external: true,
            dialect_id: "bigquery",
        },
        "databricks" => Capabilities {
            exact_distinct_count: true,
            materialized_view_rewrite: true,
            approx_aggregations: true,
            supports_cte: true,
            supports_window_functions: true,
            supports_rollup_grouping_sets: true,
            supports_array_join: false,
            supports_query_comment_tags: true,
            supports_kill_query: false,
            supports_iceberg_external: true,
            dialect_id: "databricks",
        },
        "trino" => Capabilities {
            exact_distinct_count: true,
            materialized_view_rewrite: false,
            approx_aggregations: true,
            supports_cte: true,
            supports_window_functions: true,
            supports_rollup_grouping_sets: true,
            supports_array_join: false,
            supports_query_comment_tags: true,
            supports_kill_query: false,
            supports_iceberg_external: true,
            dialect_id: "trino",
        },
        _ => Capabilities {
            exact_distinct_count: true,
            materialized_view_rewrite: false,
            approx_aggregations: false,
            supports_cte: true,
            supports_window_functions: true,
            supports_rollup_grouping_sets: true,
            supports_array_join: false,
            supports_query_comment_tags: true,
            supports_kill_query: false,
            supports_iceberg_external: false,
            dialect_id: "postgres",
        },
    }
}

/// Default ADBC driver library names tried when no explicit `adbc_driver` option is set.
pub fn default_adbc_driver_for(dialect_or_kind: &str) -> &'static str {
    match canonical_dialect_id(dialect_or_kind) {
        "snowflake" => "adbc_driver_snowflake",
        "bigquery" => "adbc_driver_bigquery",
        "databricks" => "adbc_driver_databricks",
        "trino" => "adbc_driver_trino",
        "duckdb" => "duckdb",
        _ => "adbc_driver_postgresql",
    }
}

/// Generic ADBC-backed [`DatabaseConnector`] using `adbc_driver_manager`.
#[derive(Debug)]
pub struct AdbcExternalConnector {
    pub endpoint: Endpoint,
    pub config: AdbcExternalConfig,
    caps: Capabilities,
    in_flight: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl AdbcExternalConnector {
    /// Construct an ADBC connector validating non-empty endpoint URI and driver library name.
    pub fn connect(
        endpoint: &str,
        username: &str,
        password: &str,
        database: &str,
        config: AdbcExternalConfig,
    ) -> Result<Self, Error> {
        let validated = Endpoint::validated(
            "AdbcExternalConnector",
            endpoint,
            username,
            password,
            database,
        )?;
        if config.driver.trim().is_empty() || config.driver.contains('\0') {
            return Err(Error::Connection(
                "AdbcExternalConnector: ADBC driver name or path is invalid".to_string(),
            ));
        }
        if config
            .entrypoint
            .as_deref()
            .is_some_and(|e| e.contains('\0'))
        {
            return Err(Error::Connection(
                "AdbcExternalConnector: ADBC entrypoint must not contain null bytes".to_string(),
            ));
        }
        let caps = capabilities_for_dialect(&config.dialect_id);
        Ok(Self {
            endpoint: validated,
            config,
            caps,
            in_flight: Mutex::new(HashMap::new()),
        })
    }

    fn execute_sync(
        endpoint: &Endpoint,
        config: &AdbcExternalConfig,
        sql: &str,
        cancel_flag: &AtomicBool,
    ) -> Result<Vec<RecordBatch>, Error> {
        if cancel_flag.load(Ordering::Acquire) {
            return Err(Error::Execution("adbc: query cancelled".to_string()));
        }

        let entrypoint = config
            .entrypoint
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.as_bytes().to_vec());

        let mut driver = ManagedDriver::load_from_name(
            config.driver.trim(),
            entrypoint.as_deref(),
            AdbcVersion::default(),
            LOAD_FLAG_DEFAULT,
            None,
        )
        .map_err(|e| {
            Error::Connection(format!(
                "adbc: failed to load driver '{}': {e:?}",
                config.driver
            ))
        })?;

        let mut opts: Vec<(OptionDatabase, OptionValue)> = vec![(
            OptionDatabase::Uri,
            OptionValue::String(endpoint.endpoint.clone()),
        )];
        if !endpoint.username.is_empty() {
            opts.push((
                OptionDatabase::Username,
                OptionValue::String(endpoint.username.clone()),
            ));
        }
        if !endpoint.password.is_empty() {
            opts.push((
                OptionDatabase::Password,
                OptionValue::String(endpoint.password.clone()),
            ));
        }
        if !endpoint.database.trim().is_empty() {
            opts.push((
                OptionDatabase::Other("adbc.database".to_string()),
                OptionValue::String(endpoint.database.clone()),
            ));
        }
        for (k, v) in &config.options {
            let trimmed_k = k.trim();
            let lower_k = trimmed_k.to_ascii_lowercase();
            if trimmed_k.is_empty()
                || lower_k == "adbc_driver"
                || lower_k == "adbc_entrypoint"
                || lower_k == "transport"
                || lower_k == "uri"
                || lower_k == "username"
                || lower_k == "password"
                || lower_k == "adbc.database"
            {
                continue;
            }
            opts.push((
                OptionDatabase::Other(trimmed_k.to_string()),
                OptionValue::String(v.clone()),
            ));
        }

        let db = driver.new_database_with_opts(opts).map_err(|e| {
            Error::Connection(format!(
                "adbc: database open failed for driver '{}': {e:?}",
                config.driver
            ))
        })?;

        let mut conn = db
            .new_connection()
            .map_err(|e| Error::Connection(format!("adbc: connection failed: {e:?}")))?;
        let mut stmt = conn
            .new_statement()
            .map_err(|e| Error::Execution(format!("adbc: new_statement failed: {e:?}")))?;
        stmt.set_sql_query(sql)
            .map_err(|e| Error::Execution(format!("adbc: set_sql_query failed: {e:?}")))?;

        let reader = stmt
            .execute()
            .map_err(|e| Error::Execution(format!("adbc: execute failed: {e:?}")))?;

        let mut batches = Vec::new();
        for batch in reader {
            if cancel_flag.load(Ordering::Acquire) {
                return Err(Error::Execution("adbc: query cancelled".to_string()));
            }
            batches.push(batch.map_err(|e| Error::Execution(format!("adbc: batch error: {e:?}")))?);
        }
        Ok(batches)
    }
}

#[async_trait]
impl DatabaseConnector for AdbcExternalConnector {
    async fn execute(&self, sql: &str) -> Result<Vec<RecordBatch>, Error> {
        let qid = uuid::Uuid::new_v4().to_string();
        self.execute_with_id(sql, &qid).await
    }

    async fn execute_with_id(&self, sql: &str, query_id: &str) -> Result<Vec<RecordBatch>, Error> {
        let flag = Arc::new(AtomicBool::new(false));
        {
            let mut map = self
                .in_flight
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            map.insert(query_id.to_string(), Arc::clone(&flag));
        }

        let endpoint = self.endpoint.clone();
        let config = self.config.clone();
        let sql_owned = sql.to_string();
        let flag_for_task = Arc::clone(&flag);

        let res = tokio::task::spawn_blocking(move || {
            Self::execute_sync(&endpoint, &config, &sql_owned, &flag_for_task)
        })
        .await
        .map_err(|e| Error::Execution(format!("adbc worker join failed: {e}")))?;

        let mut map = self
            .in_flight
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        map.remove(query_id);
        res
    }

    fn capabilities(&self) -> Capabilities {
        self.caps.clone()
    }

    fn name(&self) -> &'static str {
        self.caps.dialect_id
    }

    async fn cancel(&self, query_id: &str) -> Result<(), Error> {
        let map = self
            .in_flight
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        if let Some(flag) = map.get(query_id) {
            flag.store(true, Ordering::Release);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_endpoint_or_driver_is_rejected() {
        let empty_drv = AdbcExternalConfig {
            driver: "   ".to_string(),
            entrypoint: None,
            dialect_id: "postgres".to_string(),
            options: BTreeMap::new(),
        };
        assert!(AdbcExternalConnector::connect("postgresql://localhost/db", "", "", "", empty_drv)
            .is_err());

        let valid_drv = AdbcExternalConfig {
            driver: "adbc_driver_postgresql".to_string(),
            entrypoint: None,
            dialect_id: "postgres".to_string(),
            options: BTreeMap::new(),
        };
        assert!(AdbcExternalConnector::connect("  ", "", "", "", valid_drv.clone()).is_err());

        let null_drv = AdbcExternalConfig {
            driver: "adbc\0bad".to_string(),
            ..valid_drv
        };
        assert!(AdbcExternalConnector::connect("postgresql://localhost/db", "", "", "", null_drv)
            .is_err());
    }

    #[test]
    fn dialect_capability_profiles_match_analytical_warehouses() {
        assert_eq!(capabilities_for_dialect("postgresql").dialect_id, "postgres");
        assert_eq!(capabilities_for_dialect("snowflake").dialect_id, "snowflake");
        assert!(capabilities_for_dialect("snowflake").approx_aggregations);
        assert_eq!(capabilities_for_dialect("bigquery").dialect_id, "bigquery");
        assert_eq!(capabilities_for_dialect("databricks").dialect_id, "databricks");
        assert_eq!(capabilities_for_dialect("presto").dialect_id, "trino");
    }

    #[tokio::test]
    async fn missing_shared_driver_fails_closed() {
        let conn = AdbcExternalConnector::connect(
            "postgresql://127.0.0.1:5432/foodmart",
            "u",
            "p",
            "foodmart",
            AdbcExternalConfig {
                driver: "nonexistent_adbc_driver_for_test".to_string(),
                entrypoint: None,
                dialect_id: "postgres".to_string(),
                options: BTreeMap::new(),
            },
        )
        .unwrap();
        let err = conn.execute("SELECT 1").await.unwrap_err();
        assert!(matches!(err, Error::Connection(_)), "unexpected error: {err:?}");
    }
}
