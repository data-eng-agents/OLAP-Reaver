//! Apache Arrow Flight SQL client connector (`T-ADB-01`).
//!
//! Speaks native gRPC Arrow Flight SQL to remote warehouses and SQL gateways
//! (PostgreSQL Flight SQL proxies, Trino/Dremio Flight SQL, InfluxDB, Ballista,
//! or upstream OLAP Reaver nodes) returning Arrow `RecordBatch` streams directly
//! with zero row-JSON marshaling.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use arrow::record_batch::RecordBatch;
use arrow_flight::sql::client::FlightSqlServiceClient;
use arrow_flight::utils::flight_data_to_batches;
use arrow_flight::FlightData;
use async_trait::async_trait;
use futures_util::StreamExt;
use tonic::transport::Endpoint as TonicEndpoint;

use super::adbc_external::capabilities_for_dialect;
use super::{Capabilities, DatabaseConnector, Endpoint, Error};

/// Normalize user-supplied Flight SQL endpoints (`host:port`, `grpc://...`,
/// `grpc+tls://...`, `http://...`, `https://...`) into a `tonic`-compatible URI.
pub fn normalize_flight_endpoint(raw: &str) -> Result<String, Error> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(Error::Connection(
            "FlightSqlClientConnector: endpoint must not be empty".to_string(),
        ));
    }
    let normalized = if let Some(rest) = trimmed.strip_prefix("grpc+tls://") {
        format!("https://{rest}")
    } else if let Some(rest) = trimmed.strip_prefix("grpc://") {
        format!("http://{rest}")
    } else if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("http://{trimmed}")
    };

    if let Some((_, rest)) = normalized.split_once("://") {
        let authority = rest.split('/').next().unwrap_or("");
        if authority.contains('@') {
            return Err(Error::Connection(
                "FlightSqlClientConnector: do not embed username or password directly in endpoint URI".to_string(),
            ));
        }
    }
    Ok(normalized)
}

/// Arrow Flight SQL client implementing [`DatabaseConnector`].
#[derive(Debug)]
pub struct FlightSqlClientConnector {
    pub endpoint: Endpoint,
    normalized_url: String,
    caps: Capabilities,
    in_flight: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl FlightSqlClientConnector {
    /// Create a Flight SQL client with default standard ANSI SQL (`postgres`) dialect capabilities.
    pub fn connect(
        endpoint: &str,
        username: &str,
        password: &str,
        database: &str,
    ) -> Result<Self, Error> {
        Self::connect_with_dialect(endpoint, username, password, database, "postgres")
    }

    /// Create a Flight SQL client compiling IR against `dialect_id` (e.g. `"trino"`, `"snowflake"`, `"postgres"`).
    pub fn connect_with_dialect(
        endpoint: &str,
        username: &str,
        password: &str,
        database: &str,
        dialect_id: &str,
    ) -> Result<Self, Error> {
        let validated = Endpoint::validated(
            "FlightSqlClientConnector",
            endpoint,
            username,
            password,
            database,
        )?;
        let normalized_url = normalize_flight_endpoint(&validated.endpoint)?;
        // Validate URI syntax up front so malformed URLs fail at connect() time.
        let _ = TonicEndpoint::from_shared(normalized_url.clone()).map_err(|e| {
            Error::Connection(format!(
                "FlightSqlClientConnector: invalid URI '{normalized_url}': {e}"
            ))
        })?;
        let caps = capabilities_for_dialect(dialect_id);
        Ok(Self {
            endpoint: validated,
            normalized_url,
            caps,
            in_flight: Mutex::new(HashMap::new()),
        })
    }

    /// Normalized HTTP/HTTPS transport URI used by `tonic`.
    pub fn transport_url(&self) -> &str {
        &self.normalized_url
    }
}

#[async_trait]
impl DatabaseConnector for FlightSqlClientConnector {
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

        let res = async {
            if flag.load(Ordering::Acquire) {
                return Err(Error::Execution("flight_sql: query cancelled".to_string()));
            }

            let tonic_ep = TonicEndpoint::from_shared(self.normalized_url.clone())
                .map_err(|e| Error::Connection(format!("flight_sql invalid endpoint: {e}")))?
                .connect_timeout(Duration::from_secs(10));

            let channel = tonic_ep
                .connect()
                .await
                .map_err(|e| Error::Connection(format!("flight_sql connect failed: {e}")))?;

            let mut client = FlightSqlServiceClient::new(channel);
            if !self.endpoint.username.trim().is_empty() {
                client
                    .handshake(&self.endpoint.username, &self.endpoint.password)
                    .await
                    .map_err(|e| Error::Connection(format!("flight_sql handshake failed: {e}")))?;
            }

            if flag.load(Ordering::Acquire) {
                return Err(Error::Execution("flight_sql: query cancelled".to_string()));
            }

            let info = client
                .execute(sql.to_string(), None)
                .await
                .map_err(|e| Error::Execution(format!("flight_sql execute failed: {e}")))?;

            let mut all_batches = Vec::new();
            for ep in info.endpoint {
                let Some(ticket) = ep.ticket else {
                    continue;
                };
                if flag.load(Ordering::Acquire) {
                    return Err(Error::Execution("flight_sql: query cancelled".to_string()));
                }
                let mut stream = client
                    .do_get(ticket)
                    .await
                    .map_err(|e| Error::Execution(format!("flight_sql do_get failed: {e}")))?;
                let mut frames: Vec<FlightData> = Vec::new();
                while let Some(item) = stream.next().await {
                    if flag.load(Ordering::Acquire) {
                        return Err(Error::Execution("flight_sql: query cancelled".to_string()));
                    }
                    let frame = item.map_err(|e| {
                        Error::Execution(format!("flight_sql stream frame error: {e}"))
                    })?;
                    frames.push(frame);
                }
                if !frames.is_empty() {
                    let mut batches = flight_data_to_batches(&frames).map_err(|e| {
                        Error::Execution(format!("flight_sql IPC decode failed: {e}"))
                    })?;
                    all_batches.append(&mut batches);
                }
            }

            Ok(all_batches)
        }
        .await;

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
    fn normalizes_grpc_and_bare_flight_endpoints() {
        assert_eq!(
            normalize_flight_endpoint("127.0.0.1:8815").unwrap(),
            "http://127.0.0.1:8815"
        );
        assert_eq!(
            normalize_flight_endpoint("grpc://flight.internal:8815").unwrap(),
            "http://flight.internal:8815"
        );
        assert_eq!(
            normalize_flight_endpoint("grpc+tls://warehouse.cloud:443").unwrap(),
            "https://warehouse.cloud:443"
        );
        assert!(FlightSqlClientConnector::connect("", "u", "p", "db").is_err());
        assert!(FlightSqlClientConnector::connect("http://user:secret@127.0.0.1:8815", "", "", "db").is_err());
    }

    #[tokio::test]
    async fn unreachable_flight_endpoint_fails_closed() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        drop(listener);

        let conn = FlightSqlClientConnector::connect_with_dialect(
            &format!("grpc://{addr}"),
            "alice",
            "secret",
            "analytics",
            "trino",
        )
        .unwrap();
        assert_eq!(conn.name(), "trino");
        let err = conn.execute("SELECT 1").await.unwrap_err();
        assert!(matches!(err, Error::Connection(_)), "unexpected error: {err:?}");
    }
}
