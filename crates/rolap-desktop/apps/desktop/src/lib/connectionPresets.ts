/**
 * Pure connection mapping, validation, and preset helpers shared between
 * `stores/connections.ts`, `Connections.vue`, and Node unit tests (`node --test`).
 *
 * Kept dependency-free (no Pinia / `@/` Tauri wrappers) so `node --test` can
 * execute it directly without Vite alias resolution.
 */

export type CredentialStorageMode = 'keychain' | 'env' | 'config' | 'none'

export interface Connection {
  /** Primary key, and what the Rust commands address an entry by. */
  name: string
  type: string
  host: string
  port: number
  user: string
  database: string
  schema_file: string
  options: Record<string, string>
  active: boolean
  has_password?: boolean
  credential_storage?: CredentialStorageMode
  password_in_config?: boolean
}

/** What the dialog edits. `password` is write-only: blank means "leave it alone". */
export interface ConnectionDraft {
  name: string
  type: string
  host: string
  port: number
  user: string
  password: string
  database: string
  schema_file: string
  options: Record<string, string>
}

/**
 * Backend types `AssistConfig::validate` accepts (`crates/rolap-desktop/src/config.rs`).
 */
export const DB_TYPES = [
  { value: 'clickhouse', label: 'ClickHouse' },
  { value: 'starrocks', label: 'StarRocks' },
  { value: 'doris', label: 'Apache Doris' },
  { value: 'iceberg_rest', label: 'Iceberg REST (DuckDB v2 Polaris)' },
  { value: 'duckdb', label: 'DuckDB' },
  { value: 'postgres', label: 'PostgreSQL / Redshift / Greenplum' },
  { value: 'snowflake', label: 'Snowflake' },
  { value: 'bigquery', label: 'Google BigQuery' },
  { value: 'databricks', label: 'Databricks SQL' },
  { value: 'trino', label: 'Trino / Presto' },
  { value: 'flight_sql', label: 'Arrow Flight SQL (Direct gRPC)' },
  { value: 'adbc', label: 'Generic External ADBC Driver' },
] as const

export type SupportedDbType = (typeof DB_TYPES)[number]['value']

export const DEFAULT_PORT_BY_TYPE: Record<SupportedDbType, number> = {
  clickhouse: 9000,
  starrocks: 8030,
  doris: 8030,
  iceberg_rest: 8181,
  duckdb: 0,
  postgres: 5432,
  snowflake: 443,
  bigquery: 443,
  databricks: 443,
  trino: 8080,
  flight_sql: 8815,
  adbc: 5432,
}

/** Option keys blocked from carrying inline credentials in OlapAssist.yaml. */
export const BLOCKED_SECRET_OPTION_KEYS = new Set([
  'password',
  'secret',
  's3_secret_key',
  'client_secret',
  'token',
  'access_token',
  'aws_secret_access_key',
  'private_key_pem',
  'oauth_client_secret',
  'pat_token',
  'service_account_json',
])

export interface ListedDatabase {
  name: string
  type: string
  host: string
  port: number
  user: string
  database: string
  schema: string | null
  options?: Record<string, string> | null
  has_password?: boolean
  credential_storage?: CredentialStorageMode
  password_in_config?: boolean
}

/** Trim keys/values and drop blank entries so OlapAssist.yaml stays clean. */
export function cleanConnectionOptions(
  options?: Record<string, string> | null,
): Record<string, string> {
  if (!options) return {}
  const cleaned: Record<string, string> = {}
  for (const [rawKey, rawVal] of Object.entries(options)) {
    const key = rawKey.trim()
    const val = typeof rawVal === 'string' ? rawVal.trim() : ''
    if (key && val) {
      cleaned[key] = val
    }
  }
  return cleaned
}

export function fromWire(db: ListedDatabase, activeName: string | null): Connection {
  return {
    name: db.name,
    type: db.type,
    host: db.host,
    port: db.port,
    user: db.user ?? '',
    database: db.database,
    schema_file: db.schema ?? '',
    options: cleanConnectionOptions(db.options),
    active: db.name === activeName,
    ...(db.has_password !== undefined ? { has_password: db.has_password } : {}),
    ...(db.credential_storage !== undefined ? { credential_storage: db.credential_storage } : {}),
    ...(db.password_in_config !== undefined ? { password_in_config: db.password_in_config } : {}),
  }
}

/** The exact shape `add_database` / `update_database` deserialize. */
export function toWire(draft: ConnectionDraft) {
  const cleanedOptions = cleanConnectionOptions(draft.options)
  return {
    name: draft.name,
    // `db_type` is renamed to `type` on the wire. Sending `db_type` would
    // deserialize to an empty type and then fail validation with a message about
    // the type rather than about the field name.
    type: draft.type,
    host: draft.host,
    port: Number(draft.port),
    user: draft.user,
    password: draft.password,
    database: draft.database,
    schema: draft.schema_file || null,
    ...(Object.keys(cleanedOptions).length > 0 ? { options: cleanedOptions } : {}),
  }
}

export function defaultPortForType(dbType: string): number {
  if (dbType in DEFAULT_PORT_BY_TYPE) {
    return DEFAULT_PORT_BY_TYPE[dbType as SupportedDbType]
  }
  return 9000
}

export function isKnownDefaultPort(port: number): boolean {
  return Object.values(DEFAULT_PORT_BY_TYPE).includes(port)
}

export function dbTypeLabel(dbType: string): string {
  return DB_TYPES.find((item) => item.value === dbType)?.label ?? dbType
}

export type ConnectionPresetKind =
  | 'starrocks'
  | 'iceberg_rest'
  | 'postgres'
  | 'snowflake'
  | 'bigquery'
  | 'databricks'
  | 'trino'
  | 'flight_sql'
  | 'adbc'

/** Quick-fill template drafts aligned with `templates/connections/*.yaml` and cloud ADBC presets. */
export function templatePresetFor(preset: ConnectionPresetKind): ConnectionDraft {
  switch (preset) {
    case 'starrocks':
      return {
        name: 'StarRocks Local',
        type: 'starrocks',
        host: '127.0.0.1',
        port: 8030,
        user: 'root',
        password: '',
        database: 'rolap_sales',
        schema_file: 'templates/connections/starrocks_cube.yaml',
        options: {
          protocol: 'http',
          fe_http_port: '8030',
          catalog: 'default_catalog',
        },
      }
    case 'iceberg_rest':
      return {
        name: 'Iceberg REST (Polaris + RustFS)',
        type: 'iceberg_rest',
        host: '127.0.0.1',
        port: 8181,
        user: 'root',
        password: '',
        database: 'rustfs_catalog',
        schema_file: 'templates/connections/iceberg_cube.yaml',
        options: {
          catalog_uri: 'http://127.0.0.1:8181/api/catalog',
          warehouse: 'rustfs_catalog',
          catalog_alias: 'lake',
          s3_endpoint: '127.0.0.1:9005',
          s3_region: 'us-east-1',
          s3_access_key_ref: 'env:RUSTFS_ACCESS_KEY',
          s3_secret_key_ref: 'env:RUSTFS_SECRET_KEY',
        },
      }
    case 'postgres':
      return {
        name: 'PostgreSQL Analytics',
        type: 'postgres',
        host: '127.0.0.1',
        port: 5432,
        user: 'rolap_ro',
        password: '',
        database: 'analytics',
        schema_file: 'schemas/examples/sales_cube.yaml',
        options: {
          transport: 'adbc',
          adbc_driver: 'adbc_driver_postgresql',
          auth_mode: 'password',
        },
      }
    case 'snowflake':
      return {
        name: 'Snowflake Warehouse',
        type: 'snowflake',
        host: 'org-account.snowflakecomputing.com',
        port: 443,
        user: 'ROLAP_BI',
        password: '',
        database: 'ANALYTICS',
        schema_file: 'schemas/examples/sales_cube.yaml',
        options: {
          transport: 'adbc',
          adbc_driver: 'adbc_driver_snowflake',
          auth_mode: 'key_pair',
          adbc_snowflake_sql_warehouse: 'COMPUTE_WH',
          private_key_pem_ref: 'env:SNOWFLAKE_PRIVATE_KEY_PEM',
        },
      }
    case 'bigquery':
      return {
        name: 'Google BigQuery',
        type: 'bigquery',
        host: 'bigquery.googleapis.com',
        port: 443,
        user: 'bigquery-sa',
        password: '',
        database: 'my-gcp-project',
        schema_file: 'schemas/examples/sales_cube.yaml',
        options: {
          transport: 'adbc',
          adbc_driver: 'adbc_driver_bigquery',
          auth_mode: 'service_account',
          bigquery_dataset: 'analytics',
          service_account_json_ref: 'env:GOOGLE_APPLICATION_CREDENTIALS',
        },
      }
    case 'databricks':
      return {
        name: 'Databricks SQL',
        type: 'databricks',
        host: 'adb-0000000000000000.0.azuredatabricks.net',
        port: 443,
        user: 'token',
        password: '',
        database: 'main',
        schema_file: 'schemas/examples/sales_cube.yaml',
        options: {
          transport: 'adbc',
          adbc_driver: 'adbc_driver_databricks',
          auth_mode: 'pat',
          http_path: '/sql/1.0/warehouses/example',
          pat_token_ref: 'env:DATABRICKS_TOKEN',
        },
      }
    case 'trino':
      return {
        name: 'Trino Coordinator',
        type: 'trino',
        host: '127.0.0.1',
        port: 8080,
        user: 'trino_ro',
        password: '',
        database: 'hive',
        schema_file: 'schemas/examples/sales_cube.yaml',
        options: {
          transport: 'adbc',
          adbc_driver: 'adbc_driver_trino',
          auth_mode: 'oauth_m2m',
          oauth_client_secret_ref: 'env:TRINO_OAUTH_SECRET',
        },
      }
    case 'flight_sql':
      return {
        name: 'Arrow Flight SQL Server',
        type: 'flight_sql',
        host: '127.0.0.1',
        port: 8815,
        user: 'alice',
        password: '',
        database: 'analytics',
        schema_file: 'schemas/examples/sales_cube.yaml',
        options: {
          transport: 'flight_sql',
          dialect: 'postgres',
          auth_mode: 'password',
        },
      }
    case 'adbc':
      return {
        name: 'Custom ADBC Driver',
        type: 'adbc',
        host: '127.0.0.1',
        port: 5432,
        user: 'rolap',
        password: '',
        database: 'analytics',
        schema_file: 'schemas/examples/sales_cube.yaml',
        options: {
          transport: 'adbc',
          adbc_driver: 'adbc_driver_postgresql',
          dialect: 'postgres',
          auth_mode: 'password',
        },
      }
  }
}
