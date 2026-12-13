//! The `rolap` CLI: a first-class operational control plane and GitOps CI
//! gatekeeper (`rolap cube validate`, `rolap cube list`, `rolap cube show`,
//! `rolap explain`, `rolap doctor`, `rolap query`). See `docs/CLI.md`.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use clap::{Parser, Subcommand, ValueEnum};
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, ValueEnum)]
enum OutputFormat {
    Text,
    Json,
}

#[derive(Parser)]
#[command(
    name = "rolap",
    version,
    about = "Rust ROLAP server & GitOps CLI for Excel/Power BI over ClickHouse/Doris/StarRocks"
)]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Scaffold a new rolap project (rolap.toml + starter sales_cube.yaml).
    Init {
        /// Target workspace directory (defaults to current directory).
        #[arg(long, default_value = ".")]
        dir: String,
        /// Overwrite existing rolap.toml and starter schema files.
        #[arg(long)]
        force: bool,
        /// Output format (text or json).
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
    /// Start the rolap-server process (delegates to `rolap-server run`).
    Start {
        /// Optional path to rolap.toml.
        #[arg(long)]
        config: Option<String>,
        /// Optional bind address override (defaults to 127.0.0.1:8081).
        #[arg(long)]
        bind: Option<String>,
        /// Run server in background and record PID under ~/.olap-assist/rolap-server.pid.
        #[arg(long)]
        background: bool,
    },
    /// Stop a background rolap-server process started with `rolap start --background`.
    Stop {
        /// Optional path to PID file (defaults to ~/.olap-assist/rolap-server.pid).
        #[arg(long)]
        pid_file: Option<String>,
    },
    /// Show running rolap-server health and capability status.
    Status {
        /// Running server base URL.
        #[arg(long, default_value = "http://127.0.0.1:8081")]
        server: String,
        /// Optional bearer token (or ROLAP_TOKEN env).
        #[arg(long)]
        token: Option<String>,
        /// Output format (text or json).
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
    /// Run idempotent control-plane schema migrations (Turso embedded DB).
    Migrate {
        /// Path to embedded Turso database file (defaults to ROLAP_DB_PATH or ./rolap.db).
        #[arg(long)]
        db_path: Option<String>,
        /// Output format (text or json).
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
    /// Manage data source connections in rolap.toml or via running control plane.
    Datasource {
        #[command(subcommand)]
        action: DatasourceAction,
    },
    /// Inspect and validate the semantic model (cubes).
    Cube {
        #[command(subcommand)]
        action: CubeAction,
    },
    /// Run an MDX query and print the result.
    Query {
        /// The MDX query text.
        mdx: String,
        /// Optional schema file or directory (defaults to ROLAP_SCHEMA or schemas/examples/sales_cube.yaml).
        #[arg(long)]
        schema: Option<String>,
    },
    /// Print the SQL an MDX query compiles to, without executing it.
    Explain {
        /// The MDX query text.
        mdx: String,
        /// Schema file or directory (defaults to ROLAP_SCHEMA or schemas/examples/sales_cube.yaml).
        #[arg(long)]
        schema: Option<String>,
        /// Target SQL dialect (clickhouse, doris, starrocks, duckdb).
        #[arg(long, default_value = "clickhouse")]
        dialect: String,
        /// Output format (text or json).
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
    /// License management (offline Ed25519 `.lic` tokens & structured activation keys).
    License {
        #[command(subcommand)]
        action: LicenseAction,
    },
    /// Self-check connectivity, config, and schema validity.
    Doctor {
        /// Schema file or directory (defaults to ROLAP_SCHEMA or schemas/examples/sales_cube.yaml).
        #[arg(long)]
        schema: Option<String>,
        /// Optional running server base URL to probe (/healthz), e.g. http://127.0.0.1:8081.
        #[arg(long)]
        server: Option<String>,
        /// Optional bearer token for authenticated server endpoints (or ROLAP_TOKEN env).
        #[arg(long)]
        token: Option<String>,
        /// Output format (text or json).
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
}

#[derive(Subcommand)]
enum DatasourceAction {
    /// Register a new secret-free [[datasources]] entry in rolap.toml (uses env:/keychain: refs).
    Add {
        #[arg(long)]
        name: String,
        #[arg(long)]
        kind: String,
        #[arg(long)]
        endpoint: String,
        #[arg(long, default_value = "")]
        database: String,
        #[arg(long, default_value = "")]
        username: String,
        /// Credential indirection reference (must begin with `env:` or `keychain:`).
        #[arg(long)]
        password_ref: Option<String>,
        #[arg(long, default_value = "rolap.toml")]
        config: String,
    },
    /// List configured datasources in rolap.toml or on a live server.
    List {
        #[arg(long, default_value = "rolap.toml")]
        config: String,
        #[arg(long)]
        server: Option<String>,
        #[arg(long)]
        token: Option<String>,
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
    /// Probe datasource TCP / server connectivity cleanly.
    Test {
        #[arg(long)]
        name: Option<String>,
        #[arg(long, default_value = "rolap.toml")]
        config: String,
        #[arg(long)]
        server: Option<String>,
        #[arg(long)]
        token: Option<String>,
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
}

#[derive(Subcommand)]
enum CubeAction {
    /// List cubes in a schema file or directory.
    List {
        #[arg(long)]
        schema: Option<String>,
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
    /// Show detailed measures, dimensions, and roles for one cube.
    Show {
        name: String,
        #[arg(long)]
        schema: Option<String>,
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
    /// Headless GitOps CI gatekeeper: validate schemas (L1-L3b, optional L4 via --server)
    /// and execute compile-time MDX corpus regressions (--mdx-dir).
    ///
    /// Exit codes: 0 = pass, 1 = validation or MDX regression failure, 2 = IO/config error.
    Validate {
        /// Schema YAML file or directory (defaults to ROLAP_SCHEMA or schemas/examples/sales_cube.yaml).
        #[arg(long)]
        schema: Option<String>,
        /// Optional directory of `.mdx` corpus files to parse, resolve, lower, and compile.
        #[arg(long)]
        mdx_dir: Option<String>,
        /// SQL dialect for MDX corpus compilation (clickhouse, doris, starrocks, duckdb).
        #[arg(long, default_value = "clickhouse")]
        dialect: String,
        /// Optional running server URL for live L4 physical schema validation (`POST /schema/validate`).
        #[arg(long)]
        server: Option<String>,
        /// Optional bearer token for `--server` authentication (or ROLAP_TOKEN env).
        #[arg(long)]
        token: Option<String>,
        /// Treat warnings (such as unreachable L4 server) as CI failure (exit code 1).
        #[arg(long)]
        fail_on_warning: bool,
        /// Output format (text or json).
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
}

#[derive(Subcommand)]
enum LicenseAction {
    /// Activate a structured key (OLAP-PRO-...) or offline Ed25519 OLAP1 token.
    Activate {
        key: String,
        #[arg(long)]
        licensed_to: Option<String>,
        #[arg(long)]
        seats: Option<u32>,
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
    /// Generate a secret-free installation fingerprint JSON for air-gapped licensing.
    Request {
        #[arg(long, default_value = "")]
        org: String,
        #[arg(long)]
        output_file: Option<String>,
    },
    /// Import and activate a signed `.lic` JSON or `OLAP1.` token file.
    Import {
        file: String,
        #[arg(long)]
        licensed_to: Option<String>,
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
    /// Show current offline/server edition, status, and expiration summary.
    Status {
        #[arg(long)]
        server: Option<String>,
        #[arg(long)]
        token: Option<String>,
        #[arg(long, short = 'o', value_enum, default_value = "text")]
        output: OutputFormat,
    },
}

#[derive(Debug, Clone, Serialize)]
struct ValidationDiagnostic {
    file: String,
    level: String,
    rule: String,
    path: String,
    line: usize,
    severity: String,
    message: String,
}

#[derive(Debug, Clone, Serialize)]
struct SchemaValidationReport {
    file: String,
    ok: bool,
    cubes: Vec<String>,
    diagnostics: Vec<ValidationDiagnostic>,
}

#[derive(Debug, Clone, Serialize)]
struct MdxCorpusCaseReport {
    file: String,
    dialect: String,
    ok: bool,
    sql_preview: Option<String>,
    error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
struct ValidateSummary {
    ok: bool,
    exit_code: u8,
    schemas_checked: usize,
    schemas_failed: usize,
    warnings: usize,
    mdx_checked: usize,
    mdx_failed: usize,
    schemas: Vec<SchemaValidationReport>,
    mdx_cases: Vec<MdxCorpusCaseReport>,
}

#[derive(Debug, Clone, Serialize)]
struct DoctorCheck {
    name: String,
    ok: bool,
    severity: String,
    detail: String,
}

#[derive(Debug, Clone, Serialize)]
struct DoctorReport {
    ok: bool,
    checks: Vec<DoctorCheck>,
}

#[tokio::main]
async fn main() -> ExitCode {
    tracing_subscriber::fmt::init();
    let cli = Cli::parse();

    match dispatch(cli).await {
        Ok(code) => code,
        Err(err) => {
            eprintln!("error: {err:#}");
            ExitCode::from(2)
        }
    }
}

async fn dispatch(cli: Cli) -> anyhow::Result<ExitCode> {
    match cli.command {
        Command::Init { dir, force, output } => run_init(Path::new(&dir), force, output),
        Command::Start {
            config,
            bind,
            background,
        } => run_start(config.as_deref(), bind.as_deref(), background),
        Command::Stop { pid_file } => run_stop(pid_file.as_deref()),
        Command::Status {
            server,
            token,
            output,
        } => run_status(&server, token.as_deref(), output).await,
        Command::Migrate { db_path, output } => {
            run_migrate(db_path.as_deref(), output).await
        }
        Command::Datasource { action } => match action {
            DatasourceAction::Add {
                name,
                kind,
                endpoint,
                database,
                username,
                password_ref,
                config,
            } => run_datasource_add(
                Path::new(&config),
                &name,
                &kind,
                &endpoint,
                &database,
                &username,
                password_ref.as_deref(),
            ),
            DatasourceAction::List {
                config,
                server,
                token,
                output,
            } => run_datasource_list(
                Path::new(&config),
                server.as_deref(),
                token.as_deref(),
                output,
            )
            .await,
            DatasourceAction::Test {
                name,
                config,
                server,
                token,
                output,
            } => run_datasource_test(
                Path::new(&config),
                name.as_deref(),
                server.as_deref(),
                token.as_deref(),
                output,
            )
            .await,
        },
        Command::License { action } => match action {
            LicenseAction::Activate {
                key,
                licensed_to,
                seats,
                output,
            } => run_license_activate(&key, licensed_to.as_deref(), seats, output),
            LicenseAction::Request { org, output_file } => {
                run_license_request(&org, output_file.as_deref())
            }
            LicenseAction::Import {
                file,
                licensed_to,
                output,
            } => run_license_import(Path::new(&file), licensed_to.as_deref(), output),
            LicenseAction::Status {
                server,
                token,
                output,
            } => run_license_status(server.as_deref(), token.as_deref(), output).await,
        },
        Command::Cube { action } => match action {
            CubeAction::List { schema, output } => run_cube_list(schema.as_deref(), output),
            CubeAction::Show {
                name,
                schema,
                output,
            } => run_cube_show(&name, schema.as_deref(), output),
            CubeAction::Validate {
                schema,
                mdx_dir,
                dialect,
                server,
                token,
                fail_on_warning,
                output,
            } => {
                run_cube_validate(
                    schema.as_deref(),
                    mdx_dir.as_deref(),
                    &dialect,
                    server.as_deref(),
                    token.as_deref(),
                    fail_on_warning,
                    output,
                )
                .await
            }
        },
        Command::Query { mdx, schema } => {
            run_query(&mdx, schema.as_deref()).await?;
            Ok(ExitCode::SUCCESS)
        }
        Command::Explain {
            mdx,
            schema,
            dialect,
            output,
        } => run_explain(&mdx, schema.as_deref(), &dialect, output),
        Command::Doctor {
            schema,
            server,
            token,
            output,
        } => run_doctor(schema.as_deref(), server.as_deref(), token.as_deref(), output).await,
    }
}

fn default_schema_path() -> String {
    std::env::var("ROLAP_SCHEMA")
        .unwrap_or_else(|_| "schemas/examples/sales_cube.yaml".to_string())
}

fn is_valid_dialect(dialect: &str) -> bool {
    matches!(
        dialect.trim().to_ascii_lowercase().as_str(),
        "clickhouse"
            | "doris"
            | "starrocks"
            | "duckdb"
            | "postgres"
            | "postgresql"
            | "snowflake"
            | "bigquery"
            | "databricks"
            | "trino"
            | "presto"
    )
}

fn capabilities_for(dialect: &str) -> rolap_connector::Capabilities {
    rolap_connector::capabilities_for_dialect(dialect)
}

fn collect_files_with_ext(root: &Path, exts: &[&str]) -> anyhow::Result<Vec<PathBuf>> {
    if !root.exists() {
        anyhow::bail!("path does not exist: {}", root.display());
    }
    let mut out = Vec::new();
    if root.is_file() {
        out.push(root.to_path_buf());
        return Ok(out);
    }
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let entries = std::fs::read_dir(&dir)
            .map_err(|e| anyhow::anyhow!("cannot read directory {}: {e}", dir.display()))?;
        for entry in entries {
            let entry = entry?;
            let path = entry.path();
            if path.is_dir() {
                stack.push(path);
            } else if path.is_file() {
                let matched = path
                    .extension()
                    .and_then(|s| s.to_str())
                    .map(|ext| exts.iter().any(|wanted| ext.eq_ignore_ascii_case(wanted)))
                    .unwrap_or(false);
                if matched {
                    out.push(path);
                }
            }
        }
    }
    out.sort();
    Ok(out)
}

fn load_merged_model(schema_arg: Option<&str>) -> anyhow::Result<rolap_semantic::SemanticModel> {
    let target = schema_arg
        .map(str::to_string)
        .unwrap_or_else(default_schema_path);
    let files = collect_files_with_ext(Path::new(&target), &["yaml", "yml"])?;
    if files.is_empty() {
        anyhow::bail!("no YAML schema files found under {target}");
    }
    let mut cubes = Vec::new();
    for path in files {
        let text = std::fs::read_to_string(&path)
            .map_err(|e| anyhow::anyhow!("cannot read schema {}: {e}", path.display()))?;
        let model = rolap_semantic::SemanticModel::load_str(&text, &path.display().to_string())
            .map_err(|e| anyhow::anyhow!("schema {} failed validation: {e}", path.display()))?;
        cubes.extend(model.cubes);
    }
    Ok(rolap_semantic::SemanticModel { cubes })
}

fn run_cube_list(schema_arg: Option<&str>, output: OutputFormat) -> anyhow::Result<ExitCode> {
    let model = load_merged_model(schema_arg)?;
    #[derive(Serialize)]
    struct CubeListItem<'a> {
        name: &'a str,
        datasource: &'a str,
        fact_table: &'a str,
        grain: &'a str,
        measures: usize,
        dimensions: usize,
        roles: usize,
    }
    let items: Vec<CubeListItem<'_>> = model
        .cubes()
        .iter()
        .map(|c| CubeListItem {
            name: &c.name,
            datasource: &c.datasource,
            fact_table: &c.fact_table,
            grain: &c.grain,
            measures: c.measures.len(),
            dimensions: c.dimensions.len(),
            roles: c.roles.len(),
        })
        .collect();
    match output {
        OutputFormat::Json => {
            println!("{}", serde_json::to_string_pretty(&items)?);
        }
        OutputFormat::Text => {
            if items.is_empty() {
                println!("No cubes found.");
            } else {
                println!(
                    "{:<24} {:<18} {:<28} {:>8} {:>10} {:>6}",
                    "CUBE", "DATASOURCE", "FACT TABLE", "MEASURES", "DIMENSIONS", "ROLES"
                );
                for item in &items {
                    println!(
                        "{:<24} {:<18} {:<28} {:>8} {:>10} {:>6}",
                        item.name,
                        item.datasource,
                        item.fact_table,
                        item.measures,
                        item.dimensions,
                        item.roles
                    );
                }
            }
        }
    }
    Ok(ExitCode::SUCCESS)
}

fn run_cube_show(
    name: &str,
    schema_arg: Option<&str>,
    output: OutputFormat,
) -> anyhow::Result<ExitCode> {
    let model = load_merged_model(schema_arg)?;
    let Some(cube) = model.cube(name) else {
        eprintln!("cube '{name}' not found");
        return Ok(ExitCode::from(1));
    };
    match output {
        OutputFormat::Json => {
            println!("{}", serde_json::to_string_pretty(cube)?);
        }
        OutputFormat::Text => {
            println!("Cube: {}", cube.name);
            println!("Datasource: {}", cube.datasource);
            println!("Fact table: {}", cube.fact_table);
            println!("Grain: {}", cube.grain);
            if let Some(dm) = &cube.default_measure {
                println!("Default measure: {dm}");
            }
            println!("\nMeasures ({}):", cube.measures.len());
            for m in &cube.measures {
                if m.calculated {
                    println!(
                        "  - {} [calculated]: {}",
                        m.name,
                        m.expression.as_deref().unwrap_or("")
                    );
                } else {
                    println!(
                        "  - {} [{:?}({})]",
                        m.name,
                        m.aggregation,
                        m.column.as_deref().unwrap_or("")
                    );
                }
            }
            println!("\nDimensions ({}):", cube.dimensions.len());
            for d in &cube.dimensions {
                let tbl = d.effective_table(&cube.fact_table);
                println!("  - {} (table: {tbl})", d.name);
                for h in &d.hierarchies {
                    let levels: Vec<&str> = h.levels.iter().map(|l| l.name.as_str()).collect();
                    println!("      hierarchy {}: {}", h.name, levels.join(" -> "));
                }
            }
            println!("\nRoles ({}):", cube.roles.len());
            for r in &cube.roles {
                match &r.row_security {
                    Some(rs) => println!(
                        "  - {} (RLS on {}: {})",
                        r.name, rs.dimension, rs.predicate
                    ),
                    None => println!("  - {} (unrestricted)", r.name),
                }
            }
        }
    }
    Ok(ExitCode::SUCCESS)
}

fn entity_line(source: &str, needle_path: &str) -> usize {
    let quoted = {
        let quotes: Vec<usize> = needle_path.match_indices('\'').map(|(i, _)| i).collect();
        if quotes.len() >= 2 {
            Some(&needle_path[quotes[quotes.len() - 2] + 1..quotes[quotes.len() - 1]])
        } else {
            None
        }
    };
    if let Some(name) = quoted {
        let target = format!("name: {name}");
        for (idx, line) in source.lines().enumerate() {
            let trimmed = line.trim();
            if trimmed == target
                || trimmed == format!("name: \"{name}\"")
                || trimmed == format!("name: '{name}'")
            {
                return idx + 1;
            }
        }
    }
    1
}

fn validate_schema_offline(
    path: &Path,
    text: &str,
) -> (SchemaValidationReport, Option<rolap_semantic::SemanticModel>) {
    let file_str = path.display().to_string();
    let mut diagnostics = Vec::new();

    if text.trim().is_empty() {
        diagnostics.push(ValidationDiagnostic {
            file: file_str.clone(),
            level: "L1".to_string(),
            rule: "non-empty-schema".to_string(),
            path: file_str.clone(),
            line: 1,
            severity: "error".to_string(),
            message: "schema file is empty".to_string(),
        });
        return (
            SchemaValidationReport {
                file: file_str,
                ok: false,
                cubes: Vec::new(),
                diagnostics,
            },
            None,
        );
    }

    if let Err(err) = serde_yaml::from_str::<serde_yaml::Value>(text) {
        let line = err.location().map(|l| l.line()).unwrap_or(1);
        diagnostics.push(ValidationDiagnostic {
            file: file_str.clone(),
            level: "L2".to_string(),
            rule: "yaml-syntax".to_string(),
            path: file_str.clone(),
            line,
            severity: "error".to_string(),
            message: format!("invalid YAML: {err}"),
        });
        return (
            SchemaValidationReport {
                file: file_str,
                ok: false,
                cubes: Vec::new(),
                diagnostics,
            },
            None,
        );
    }

    let model = match rolap_semantic::SemanticModel::load_str(text, &file_str) {
        Ok(m) => m,
        Err(rolap_semantic::Error::Validation(vals)) => {
            for v in vals {
                let line = entity_line(text, &v.path);
                diagnostics.push(ValidationDiagnostic {
                    file: file_str.clone(),
                    level: "L3".to_string(),
                    rule: v.rule.to_string(),
                    path: v.path,
                    line,
                    severity: "error".to_string(),
                    message: v.message,
                });
            }
            return (
                SchemaValidationReport {
                    file: file_str,
                    ok: false,
                    cubes: Vec::new(),
                    diagnostics,
                },
                None,
            );
        }
        Err(other) => {
            diagnostics.push(ValidationDiagnostic {
                file: file_str.clone(),
                level: "L3".to_string(),
                rule: "schema-structure".to_string(),
                path: file_str.clone(),
                line: 1,
                severity: "error".to_string(),
                message: other.to_string(),
            });
            return (
                SchemaValidationReport {
                    file: file_str,
                    ok: false,
                    cubes: Vec::new(),
                    diagnostics,
                },
                None,
            );
        }
    };

    // L3b: calculated measure expressions + ADR-0001 session-attr/subquery guards + RBAC predicates
    for cube in model.cubes() {
        for m in cube.measures() {
            if !m.calculated {
                continue;
            }
            let expr = m.expression.as_deref().unwrap_or("");
            let line = entity_line(text, &format!("measure '{}'", m.name));
            if expr.contains("$user.") || expr.contains("$session.") {
                diagnostics.push(ValidationDiagnostic {
                    file: file_str.clone(),
                    level: "L3b".to_string(),
                    rule: "adr-0001-no-session-in-calculated-member".to_string(),
                    path: format!("cube {} > measure '{}'", cube.name, m.name),
                    line,
                    severity: "error".to_string(),
                    message: format!(
                        "calculated measure '{}' must not reference session attributes (ADR-0001)",
                        m.name
                    ),
                });
            }
            if expr.to_ascii_lowercase().contains("select ") {
                diagnostics.push(ValidationDiagnostic {
                    file: file_str.clone(),
                    level: "L3b".to_string(),
                    rule: "no-subquery-in-calculated-member".to_string(),
                    path: format!("cube {} > measure '{}'", cube.name, m.name),
                    line,
                    severity: "error".to_string(),
                    message: format!("calculated measure '{}' must not contain a subquery", m.name),
                });
            }
            if let Err(e) = rolap_mdx::expr::parse(expr) {
                diagnostics.push(ValidationDiagnostic {
                    file: file_str.clone(),
                    level: "L3b".to_string(),
                    rule: "calculated-member-expression".to_string(),
                    path: format!("cube {} > measure '{}'", cube.name, m.name),
                    line,
                    severity: "error".to_string(),
                    message: format!("calculated measure '{}': {e}", m.name),
                });
            }
        }
        for r in cube.roles() {
            let Some(rs) = &r.row_security else {
                continue;
            };
            let line = entity_line(text, &format!("role '{}'", r.name));
            if let Err(e) = rolap_semantic::rbac::parse_predicate(&rs.predicate) {
                diagnostics.push(ValidationDiagnostic {
                    file: file_str.clone(),
                    level: "L3b".to_string(),
                    rule: "role-predicate-parse".to_string(),
                    path: format!("cube {} > role '{}'", cube.name, r.name),
                    line,
                    severity: "error".to_string(),
                    message: format!("role '{}' predicate invalid: {e}", r.name),
                });
            }
        }
    }

    let ok = !diagnostics.iter().any(|d| d.severity == "error");
    let cube_names = model.cubes().iter().map(|c| c.name.clone()).collect();
    (
        SchemaValidationReport {
            file: file_str,
            ok,
            cubes: cube_names,
            diagnostics,
        },
        Some(model),
    )
}

async fn validate_schema_remote_l4(
    server: &str,
    token: Option<&str>,
    path: &str,
    content: &str,
) -> Vec<ValidationDiagnostic> {
    let url = format!("{}/schema/validate", server.trim_end_matches('/'));
    let client = match reqwest::Client::builder().no_proxy().build() {
        Ok(c) => c,
        Err(e) => {
            return vec![ValidationDiagnostic {
                file: path.to_string(),
                level: "L4".to_string(),
                rule: "server-client".to_string(),
                path: path.to_string(),
                line: 1,
                severity: "warning".to_string(),
                message: format!("could not construct HTTP client for {url}: {e}"),
            }];
        }
    };
    let mut req = client
        .post(&url)
        .json(&serde_json::json!({ "path": path, "content": content }));
    if let Some(tok) = token
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .or_else(|| {
            std::env::var("ROLAP_TOKEN")
                .ok()
                .filter(|s| !s.trim().is_empty())
        })
    {
        req = req.bearer_auth(tok);
    }

    match req.send().await {
        Ok(resp) if resp.status().is_success() => {
            let body: serde_json::Value = match resp.json().await {
                Ok(v) => v,
                Err(e) => {
                    return vec![ValidationDiagnostic {
                        file: path.to_string(),
                        level: "L4".to_string(),
                        rule: "server-response".to_string(),
                        path: path.to_string(),
                        line: 1,
                        severity: "warning".to_string(),
                        message: format!("invalid JSON from {url}: {e}"),
                    }];
                }
            };
            let mut diags = Vec::new();
            if let Some(checks) = body.get("checks").and_then(|c| c.as_array()) {
                for chk in checks {
                    if chk.get("level").and_then(|l| l.as_str()) != Some("L4") {
                        continue;
                    }
                    if let Some(errs) = chk.get("errors").and_then(|e| e.as_array()) {
                        for err in errs {
                            let line = err.get("line").and_then(|v| v.as_u64()).unwrap_or(1) as usize;
                            let severity = err
                                .get("severity")
                                .and_then(|v| v.as_str())
                                .unwrap_or("error")
                                .to_string();
                            let message = err
                                .get("message")
                                .and_then(|v| v.as_str())
                                .unwrap_or("L4 check failed")
                                .to_string();
                            diags.push(ValidationDiagnostic {
                                file: path.to_string(),
                                level: "L4".to_string(),
                                rule: "physical-schema".to_string(),
                                path: path.to_string(),
                                line,
                                severity,
                                message,
                            });
                        }
                    }
                }
            }
            diags
        }
        Ok(resp) => vec![ValidationDiagnostic {
            file: path.to_string(),
            level: "L4".to_string(),
            rule: "server-http".to_string(),
            path: path.to_string(),
            line: 1,
            severity: "warning".to_string(),
            message: format!("L4 endpoint {url} returned HTTP {}", resp.status()),
        }],
        Err(e) => vec![ValidationDiagnostic {
            file: path.to_string(),
            level: "L4".to_string(),
            rule: "server-unreachable".to_string(),
            path: path.to_string(),
            line: 1,
            severity: "warning".to_string(),
            message: format!("server unreachable at {url}: {e}"),
        }],
    }
}

fn compile_mdx_case(
    model: &rolap_semantic::SemanticModel,
    file: &Path,
    mdx: &str,
    dialect: &str,
) -> MdxCorpusCaseReport {
    let file_str = file.display().to_string();
    let trimmed = mdx.trim();
    let stmt = match rolap_mdx::parse_mdx_statement(trimmed) {
        Ok(s) => s,
        Err(errs) => {
            return MdxCorpusCaseReport {
                file: file_str,
                dialect: dialect.to_string(),
                ok: false,
                sql_preview: None,
                error: Some(format!("parse error: {errs:?}")),
            };
        }
    };
    let ir = match rolap_ir::Resolver::new(model).resolve_statement(&stmt, None) {
        Ok(ir) => ir,
        Err(err) => {
            return MdxCorpusCaseReport {
                file: file_str,
                dialect: dialect.to_string(),
                ok: false,
                sql_preview: None,
                error: Some(format!("resolve error: {err}")),
            };
        }
    };
    let session = BTreeMap::new();
    let plan = match rolap_ir::lower(&ir, model, &session) {
        Ok(p) => p,
        Err(err) => {
            return MdxCorpusCaseReport {
                file: file_str,
                dialect: dialect.to_string(),
                ok: false,
                sql_preview: None,
                error: Some(format!("lower error: {err}")),
            };
        }
    };
    let caps = capabilities_for(dialect);
    match rolap_sql::explain(&plan.root, dialect, &caps) {
        Ok(explained) => {
            let preview = explained.sql.lines().take(2).collect::<Vec<_>>().join(" ");
            MdxCorpusCaseReport {
                file: file_str,
                dialect: dialect.to_string(),
                ok: true,
                sql_preview: Some(preview),
                error: None,
            }
        }
        Err(err) => MdxCorpusCaseReport {
            file: file_str,
            dialect: dialect.to_string(),
            ok: false,
            sql_preview: None,
            error: Some(format!("SQL compile error: {err}")),
        },
    }
}

async fn evaluate_validation(
    schema_arg: Option<&str>,
    mdx_dir: Option<&str>,
    dialect: &str,
    server: Option<&str>,
    token: Option<&str>,
    fail_on_warning: bool,
) -> anyhow::Result<ValidateSummary> {
    if !is_valid_dialect(dialect) {
        anyhow::bail!(
            "unsupported dialect '{dialect}' (expected clickhouse, doris, starrocks, duckdb, postgres, snowflake, bigquery, databricks, or trino)"
        );
    }

    let schema_target = schema_arg
        .map(str::to_string)
        .unwrap_or_else(default_schema_path);
    let schema_files = collect_files_with_ext(Path::new(&schema_target), &["yaml", "yml"])?;
    if schema_files.is_empty() {
        anyhow::bail!("no YAML schema files found under {schema_target}");
    }

    let mdx_files = if let Some(dir) = mdx_dir {
        collect_files_with_ext(Path::new(dir), &["mdx"])?
    } else {
        Vec::new()
    };

    let mut reports = Vec::with_capacity(schema_files.len());
    let mut all_cubes = Vec::new();
    let mut seen_cubes: BTreeSet<String> = BTreeSet::new();

    for path in &schema_files {
        let text = std::fs::read_to_string(path)
            .map_err(|e| anyhow::anyhow!("cannot read schema {}: {e}", path.display()))?;
        let (mut rep, opt_model) = validate_schema_offline(path, &text);
        if let Some(m) = opt_model {
            for c in m.cubes {
                if !seen_cubes.insert(c.name.clone()) {
                    rep.diagnostics.push(ValidationDiagnostic {
                        file: rep.file.clone(),
                        level: "L3".to_string(),
                        rule: "unique-cube-names".to_string(),
                        path: format!("cube {}", c.name),
                        line: entity_line(&text, &format!("cube '{}'", c.name)),
                        severity: "error".to_string(),
                        message: format!("duplicate cube name '{}' across schema files", c.name),
                    });
                    rep.ok = false;
                } else {
                    all_cubes.push(c);
                }
            }
        }
        if let Some(srv) = server {
            let l4_diags = validate_schema_remote_l4(srv, token, &rep.file, &text).await;
            if l4_diags.iter().any(|d| d.severity == "error") {
                rep.ok = false;
            }
            rep.diagnostics.extend(l4_diags);
        }
        reports.push(rep);
    }

    let merged_model = rolap_semantic::SemanticModel { cubes: all_cubes };
    let mut mdx_cases = Vec::with_capacity(mdx_files.len());
    for mdx_path in &mdx_files {
        let text = std::fs::read_to_string(mdx_path)
            .map_err(|e| anyhow::anyhow!("cannot read MDX file {}: {e}", mdx_path.display()))?;
        mdx_cases.push(compile_mdx_case(&merged_model, mdx_path, &text, dialect));
    }

    let schemas_failed = reports.iter().filter(|r| !r.ok).count();
    let warnings = reports
        .iter()
        .flat_map(|r| r.diagnostics.iter())
        .filter(|d| d.severity == "warning")
        .count();
    let mdx_failed = mdx_cases.iter().filter(|m| !m.ok).count();
    let ok = schemas_failed == 0 && mdx_failed == 0 && (!fail_on_warning || warnings == 0);
    let exit_code = if ok { 0 } else { 1 };

    Ok(ValidateSummary {
        ok,
        exit_code,
        schemas_checked: reports.len(),
        schemas_failed,
        warnings,
        mdx_checked: mdx_cases.len(),
        mdx_failed,
        schemas: reports,
        mdx_cases,
    })
}

async fn run_cube_validate(
    schema_arg: Option<&str>,
    mdx_dir: Option<&str>,
    dialect: &str,
    server: Option<&str>,
    token: Option<&str>,
    fail_on_warning: bool,
    output: OutputFormat,
) -> anyhow::Result<ExitCode> {
    let summary =
        evaluate_validation(schema_arg, mdx_dir, dialect, server, token, fail_on_warning).await?;
    match output {
        OutputFormat::Json => {
            println!("{}", serde_json::to_string_pretty(&summary)?);
        }
        OutputFormat::Text => {
            for s in &summary.schemas {
                let status = if s.ok { "PASS" } else { "FAIL" };
                println!("[{status}] {} (cubes: {})", s.file, s.cubes.join(", "));
                for d in &s.diagnostics {
                    println!(
                        "  [{} {} line {}] {}: {} ({})",
                        d.level,
                        d.severity.to_ascii_uppercase(),
                        d.line,
                        d.rule,
                        d.message,
                        d.path
                    );
                }
            }
            if !summary.mdx_cases.is_empty() {
                println!(
                    "\nMDX Corpus Regression ({} dialect):",
                    dialect
                );
                for m in &summary.mdx_cases {
                    if m.ok {
                        println!("  [PASS] {}", m.file);
                    } else {
                        println!(
                            "  [FAIL] {} — {}",
                            m.file,
                            m.error.as_deref().unwrap_or("failed")
                        );
                    }
                }
            }
            println!(
                "\nSummary: {}/{} schema(s) ok, {} warning(s), {}/{} MDX case(s) ok",
                summary.schemas_checked - summary.schemas_failed,
                summary.schemas_checked,
                summary.warnings,
                summary.mdx_checked - summary.mdx_failed,
                summary.mdx_checked
            );
        }
    }
    Ok(ExitCode::from(summary.exit_code))
}

fn run_explain(
    mdx: &str,
    schema_arg: Option<&str>,
    dialect: &str,
    output: OutputFormat,
) -> anyhow::Result<ExitCode> {
    if !is_valid_dialect(dialect) {
        anyhow::bail!(
            "unsupported dialect '{dialect}' (expected clickhouse, doris, starrocks, duckdb, postgres, snowflake, bigquery, databricks, or trino)"
        );
    }
    let model = load_merged_model(schema_arg)?;
    let stmt = rolap_mdx::parse_mdx_statement(mdx.trim())
        .map_err(|e| anyhow::anyhow!("parse failed: {e:?}"))?;
    let ir = rolap_ir::Resolver::new(&model)
        .resolve_statement(&stmt, None)
        .map_err(|e| anyhow::anyhow!("resolve failed: {e}"))?;
    let session = BTreeMap::new();
    let plan =
        rolap_ir::lower(&ir, &model, &session).map_err(|e| anyhow::anyhow!("lower failed: {e}"))?;
    let caps = capabilities_for(dialect);
    let explained = rolap_sql::explain(&plan.root, dialect, &caps)
        .map_err(|e| anyhow::anyhow!("compile failed: {e}"))?;

    match output {
        OutputFormat::Json => {
            #[derive(Serialize)]
            struct ExplainOutput<'a> {
                backend: &'a str,
                sql: &'a str,
                capabilities_used: &'a [String],
                axis_columns: usize,
                measure_columns: &'a [String],
            }
            let payload = ExplainOutput {
                backend: &explained.backend,
                sql: &explained.sql,
                capabilities_used: &explained.capabilities_used,
                axis_columns: plan.axis_columns.len(),
                measure_columns: &plan.measure_columns,
            };
            println!("{}", serde_json::to_string_pretty(&payload)?);
        }
        OutputFormat::Text => {
            println!("{}", explained.sql);
        }
    }
    Ok(ExitCode::SUCCESS)
}

async fn run_doctor(
    schema_arg: Option<&str>,
    server: Option<&str>,
    token: Option<&str>,
    output: OutputFormat,
) -> anyhow::Result<ExitCode> {
    let mut checks = Vec::new();
    let schema_path = schema_arg
        .map(str::to_string)
        .unwrap_or_else(default_schema_path);

    match evaluate_validation(Some(&schema_path), None, "clickhouse", None, token, false).await {
        Ok(rep) => {
            let detail = if rep.ok {
                format!("validated {} schema file(s) with 0 errors", rep.schemas_checked)
            } else {
                format!(
                    "{}/{} schema file(s) failed validation",
                    rep.schemas_failed, rep.schemas_checked
                )
            };
            checks.push(DoctorCheck {
                name: "schema_validation".to_string(),
                ok: rep.ok,
                severity: if rep.ok { "info" } else { "error" }.to_string(),
                detail,
            });
        }
        Err(e) => {
            checks.push(DoctorCheck {
                name: "schema_validation".to_string(),
                ok: false,
                severity: "error".to_string(),
                detail: e.to_string(),
            });
        }
    }

    let endpoint = std::env::var("ROLAP_CLICKHOUSE_ENDPOINT")
        .unwrap_or_else(|_| "127.0.0.1:9000".to_string());
    checks.push(DoctorCheck {
        name: "clickhouse_endpoint_config".to_string(),
        ok: !endpoint.starts_with("localhost:"),
        severity: if endpoint.starts_with("localhost:") {
            "warning"
        } else {
            "info"
        }
        .to_string(),
        detail: if endpoint.starts_with("localhost:") {
            format!("endpoint '{endpoint}' uses 'localhost'; prefer 127.0.0.1:9000 on Windows native hosts (ADR-0010)")
        } else {
            format!("configured endpoint: {endpoint}")
        },
    });

    if let Some(srv) = server {
        let url = format!("{}/healthz", srv.trim_end_matches('/'));
        let client = reqwest::Client::builder().no_proxy().build()?;
        let mut req = client.get(&url);
        if let Some(tok) = token
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .or_else(|| {
                std::env::var("ROLAP_TOKEN")
                    .ok()
                    .filter(|s| !s.trim().is_empty())
            })
        {
            req = req.bearer_auth(tok);
        }
        match req.send().await {
            Ok(resp) => {
                let ok = resp.status().is_success();
                checks.push(DoctorCheck {
                    name: "server_healthz".to_string(),
                    ok,
                    severity: if ok { "info" } else { "error" }.to_string(),
                    detail: format!("{url} -> HTTP {}", resp.status()),
                });
            }
            Err(e) => {
                checks.push(DoctorCheck {
                    name: "server_healthz".to_string(),
                    ok: false,
                    severity: "error".to_string(),
                    detail: format!("{url} unreachable: {e}"),
                });
            }
        }
    }

    let ok = checks.iter().all(|c| c.ok || c.severity != "error");
    let report = DoctorReport { ok, checks };
    match output {
        OutputFormat::Json => println!("{}", serde_json::to_string_pretty(&report)?),
        OutputFormat::Text => {
            for c in &report.checks {
                let tag = if c.ok { "OK" } else { "FAIL" };
                println!("[{tag}] {}: {}", c.name, c.detail);
            }
        }
    }
    Ok(if ok { ExitCode::SUCCESS } else { ExitCode::from(1) })
}

async fn run_query(mdx: &str, schema_arg: Option<&str>) -> anyhow::Result<()> {
    let model = load_merged_model(schema_arg)?;
    let endpoint = std::env::var("ROLAP_CLICKHOUSE_ENDPOINT")
        .unwrap_or_else(|_| "127.0.0.1:9000".to_string());
    let user = std::env::var("ROLAP_CLICKHOUSE_USER").unwrap_or_else(|_| "rolap".to_string());
    let password =
        std::env::var("ROLAP_CLICKHOUSE_PASSWORD").unwrap_or_else(|_| "rolap".to_string());
    let database =
        std::env::var("ROLAP_CLICKHOUSE_DATABASE").unwrap_or_else(|_| "foodmart".to_string());
    let connector =
        rolap_connector::ClickHouseConnector::connect(&endpoint, &user, &password, &database)?;
    let session = BTreeMap::new();
    let result = rolap_xmla::execute::run_mdx(&model, &connector, mdx.trim(), None, &session)
        .await
        .map_err(|e| anyhow::anyhow!("query failed: {e}"))?;
    for (ordinal, cell) in result.cellset.cells.iter().enumerate() {
        let value = cell
            .value
            .map_or_else(|| "NULL".to_string(), |n| format!("{n}"));
        println!("cell {ordinal} (measure {}): {value}", cell.measure);
    }
    Ok(())
}

fn resolved_bearer_token(token: Option<&str>) -> Option<String> {
    token
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .or_else(|| {
            std::env::var("ROLAP_TOKEN")
                .ok()
                .filter(|s| !s.trim().is_empty())
        })
}

fn run_init(dir: &Path, force: bool, output: OutputFormat) -> anyhow::Result<ExitCode> {
    std::fs::create_dir_all(dir)?;
    let schemas_dir = dir.join("schemas");
    std::fs::create_dir_all(&schemas_dir)?;

    let toml_path = dir.join("rolap.toml");
    let schema_path = schemas_dir.join("sales_cube.yaml");

    if !force && (toml_path.exists() || schema_path.exists()) {
        anyhow::bail!(
            "workspace already contains {} or {} (pass --force to overwrite)",
            toml_path.display(),
            schema_path.display()
        );
    }

    let starter_toml = concat!(
        "# OLAP Reaver server configuration (secret-free; pass ROLAP_USERNAME / ROLAP_PASSWORD via env)\n",
        "bind = \"127.0.0.1:8081\"\n",
        "db_path = \"rolap.db\"\n",
        "schema = \"schemas/sales_cube.yaml\"\n",
        "backend = \"clickhouse\"\n",
        "\n",
        "# Optional Arrow Flight SQL DirectQuery listener:\n",
        "# flight_bind = \"127.0.0.1:8815\"\n",
    );
    let starter_schema = include_str!("../../../schemas/examples/sales_cube.yaml");
    std::fs::write(&toml_path, starter_toml)?;
    std::fs::write(&schema_path, starter_schema)?;

    #[derive(Serialize)]
    struct InitResult {
        ok: bool,
        config: String,
        schema: String,
    }
    let payload = InitResult {
        ok: true,
        config: toml_path.display().to_string(),
        schema: schema_path.display().to_string(),
    };
    match output {
        OutputFormat::Json => println!("{}", serde_json::to_string_pretty(&payload)?),
        OutputFormat::Text => {
            println!("Initialized OLAP Reaver workspace:");
            println!("  config: {}", payload.config);
            println!("  schema: {}", payload.schema);
            println!("Next steps: set ROLAP_USERNAME/ROLAP_PASSWORD and run `rolap start` or `rolap-server run`.");
        }
    }
    Ok(ExitCode::SUCCESS)
}

fn default_pid_file() -> PathBuf {
    rolap_license::default_license_state_dir().join("rolap-server.pid")
}

fn locate_server_binary() -> PathBuf {
    let exe_name = if cfg!(windows) {
        "rolap-server.exe"
    } else {
        "rolap-server"
    };
    if let Ok(cur) = std::env::current_exe() {
        if let Some(dir) = cur.parent() {
            let sibling = dir.join(exe_name);
            if sibling.exists() {
                return sibling;
            }
        }
    }
    PathBuf::from(exe_name)
}

fn run_start(
    config: Option<&str>,
    bind: Option<&str>,
    background: bool,
) -> anyhow::Result<ExitCode> {
    let server_bin = locate_server_binary();
    let mut cmd = std::process::Command::new(&server_bin);
    cmd.arg("run");
    if let Some(cfg) = config {
        cmd.args(["--config", cfg]);
    }
    if let Some(b) = bind {
        cmd.args(["--bind", b]);
    }

    if background {
        let pid_path = default_pid_file();
        if let Some(parent) = pid_path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let child = cmd.spawn().map_err(|e| {
            anyhow::anyhow!(
                "failed to launch '{}': {e} (ensure rolap-server is on PATH or alongside `rolap`)",
                server_bin.display()
            )
        })?;
        let pid = child.id();
        std::fs::write(&pid_path, pid.to_string())?;
        println!("Started rolap-server (PID {pid}; pidfile: {})", pid_path.display());
        return Ok(ExitCode::SUCCESS);
    }

    let status = cmd.status().map_err(|e| {
        anyhow::anyhow!(
            "failed to run '{}': {e} (ensure rolap-server is on PATH or alongside `rolap`)",
            server_bin.display()
        )
    })?;
    Ok(if status.success() {
        ExitCode::SUCCESS
    } else {
        ExitCode::from(status.code().unwrap_or(1).clamp(1, 255) as u8)
    })
}

fn run_stop(pid_file: Option<&str>) -> anyhow::Result<ExitCode> {
    let path = pid_file
        .map(PathBuf::from)
        .unwrap_or_else(default_pid_file);
    if !path.exists() {
        eprintln!(
            "No PID file at {} — if running under systemd or Windows SCM, stop the service with systemctl / sc.exe.",
            path.display()
        );
        return Ok(ExitCode::from(1));
    }
    let pid_raw = std::fs::read_to_string(&path)?;
    let pid = pid_raw.trim();
    if pid.is_empty() || !pid.chars().all(|c| c.is_ascii_digit()) {
        anyhow::bail!("invalid PID '{}' in {}", pid, path.display());
    }

    let status = if cfg!(windows) {
        std::process::Command::new("taskkill")
            .args(["/PID", pid, "/T", "/F"])
            .status()?
    } else {
        std::process::Command::new("kill")
            .args(["-TERM", pid])
            .status()?
    };

    let _ = std::fs::remove_file(&path);
    if status.success() {
        println!("Stopped rolap-server (PID {pid})");
        Ok(ExitCode::SUCCESS)
    } else {
        eprintln!("Process PID {pid} was not running (stale PID file cleaned up).");
        Ok(ExitCode::from(1))
    }
}

async fn run_status(
    server: &str,
    token: Option<&str>,
    output: OutputFormat,
) -> anyhow::Result<ExitCode> {
    let base = server.trim_end_matches('/');
    let client = reqwest::Client::builder().no_proxy().build()?;
    let tok = resolved_bearer_token(token);

    let health_resp = client.get(format!("{base}/healthz")).send().await;
    let (healthy, health_detail) = match health_resp {
        Ok(r) => (r.status().is_success(), format!("HTTP {}", r.status())),
        Err(e) => (false, format!("unreachable: {e}")),
    };

    let mut info_json: Option<serde_json::Value> = None;
    if healthy {
        let mut req = client.get(format!("{base}/server/info"));
        if let Some(ref t) = tok {
            req = req.bearer_auth(t);
        }
        if let Ok(r) = req.send().await {
            if r.status().is_success() {
                info_json = r.json::<serde_json::Value>().await.ok();
            }
        }
    }

    #[derive(Serialize)]
    struct StatusReport {
        ok: bool,
        server: String,
        healthz: String,
        info: Option<serde_json::Value>,
    }
    let report = StatusReport {
        ok: healthy,
        server: base.to_string(),
        healthz: health_detail.clone(),
        info: info_json.clone(),
    };

    match output {
        OutputFormat::Json => println!("{}", serde_json::to_string_pretty(&report)?),
        OutputFormat::Text => {
            println!(
                "Server: {} [{}] ({})",
                report.server,
                if report.ok { "ONLINE" } else { "OFFLINE" },
                report.healthz
            );
            if let Some(ref info) = report.info {
                if let Some(ver) = info.get("version").and_then(|v| v.as_str()) {
                    println!("  version: {ver}");
                }
                if let Some(tier) = info
                    .get("license")
                    .and_then(|l| l.get("tier"))
                    .and_then(|v| v.as_str())
                {
                    println!("  license_tier: {tier}");
                }
                if let Some(caps) = info.get("capabilities").and_then(|v| v.as_array()) {
                    let cap_list: Vec<&str> = caps.iter().filter_map(|c| c.as_str()).collect();
                    println!("  capabilities: {}", cap_list.join(", "));
                }
            }
        }
    }
    Ok(if healthy {
        ExitCode::SUCCESS
    } else {
        ExitCode::from(1)
    })
}

async fn run_migrate(db_path: Option<&str>, output: OutputFormat) -> anyhow::Result<ExitCode> {
    let resolved = db_path
        .map(str::to_string)
        .or_else(|| std::env::var("ROLAP_DB_PATH").ok())
        .unwrap_or_else(|| "rolap.db".to_string());
    let _sink = rolap_audit::TursoSink::open(&resolved).await?;

    #[derive(Serialize)]
    struct MigrateReport {
        ok: bool,
        backend: &'static str,
        db_path: String,
        tables: [&'static str; 5],
    }
    let report = MigrateReport {
        ok: true,
        backend: "turso",
        db_path: resolved,
        tables: [
            "query_log",
            "system_events",
            "durable_tasks",
            "shared_reports",
            "license_trial_ledger",
        ],
    };
    match output {
        OutputFormat::Json => println!("{}", serde_json::to_string_pretty(&report)?),
        OutputFormat::Text => {
            println!("Applied Turso control-plane migrations at {}", report.db_path);
            println!("  tables: {}", report.tables.join(", "));
        }
    }
    Ok(ExitCode::SUCCESS)
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
struct CliDatasourceEntry {
    name: String,
    kind: String,
    endpoint: String,
    #[serde(default)]
    database: String,
    #[serde(default)]
    username: String,
    #[serde(default)]
    password_ref: Option<String>,
}

fn read_datasources_from_toml(config_path: &Path) -> anyhow::Result<Vec<CliDatasourceEntry>> {
    if !config_path.exists() {
        return Ok(Vec::new());
    }
    let raw = std::fs::read_to_string(config_path)?;
    let doc: toml::Value = toml::from_str(&raw)?;
    let Some(arr) = doc.get("datasources").and_then(|v| v.as_array()) else {
        return Ok(Vec::new());
    };
    let mut out = Vec::with_capacity(arr.len());
    for item in arr {
        out.push(item.clone().try_into()?);
    }
    Ok(out)
}

fn is_valid_datasource_kind_str(kind: &str) -> bool {
    matches!(
        kind.trim().to_ascii_lowercase().as_str(),
        "clickhouse"
            | "doris"
            | "starrocks"
            | "duckdb"
            | "iceberg_rest"
            | "delta"
            | "parquet_s3"
            | "ducklake"
            | "postgres"
            | "postgresql"
            | "snowflake"
            | "bigquery"
            | "databricks"
            | "trino"
            | "presto"
            | "adbc"
            | "flight_sql"
            | "flightsql"
    )
}

fn run_datasource_add(
    config_path: &Path,
    name: &str,
    kind: &str,
    endpoint: &str,
    database: &str,
    username: &str,
    password_ref: Option<&str>,
) -> anyhow::Result<ExitCode> {
    if !is_valid_datasource_kind_str(kind) {
        anyhow::bail!("unsupported datasource kind '{kind}'");
    }
    if let Some(pref) = password_ref {
        if !pref.starts_with("env:") && !pref.starts_with("keychain:") {
            anyhow::bail!(
                "--password-ref must use an indirection prefix ('env:VAR_NAME' or 'keychain:db:<name>'), never a raw secret"
            );
        }
    }
    let existing = read_datasources_from_toml(config_path)?;
    if existing.iter().any(|d| d.name.eq_ignore_ascii_case(name)) {
        anyhow::bail!("datasource '{name}' already exists in {}", config_path.display());
    }

    let mut content = if config_path.exists() {
        std::fs::read_to_string(config_path)?
    } else {
        String::new()
    };
    if !content.is_empty() && !content.ends_with('\n') {
        content.push('\n');
    }
    content.push_str("\n[[datasources]]\n");
    content.push_str(&format!("name = {:?}\n", name));
    content.push_str(&format!("kind = {:?}\n", kind.to_ascii_lowercase()));
    content.push_str(&format!("endpoint = {:?}\n", endpoint));
    if !database.is_empty() {
        content.push_str(&format!("database = {:?}\n", database));
    }
    if !username.is_empty() {
        content.push_str(&format!("username = {:?}\n", username));
    }
    if let Some(pref) = password_ref {
        content.push_str(&format!("password_ref = {:?}\n", pref));
    }
    std::fs::write(config_path, content)?;
    println!("Added datasource '{name}' ({kind}) to {}", config_path.display());
    Ok(ExitCode::SUCCESS)
}

async fn run_datasource_list(
    config_path: &Path,
    server: Option<&str>,
    token: Option<&str>,
    output: OutputFormat,
) -> anyhow::Result<ExitCode> {
    if let Some(srv) = server {
        let url = format!("{}/datasources", srv.trim_end_matches('/'));
        let client = reqwest::Client::builder().no_proxy().build()?;
        let mut req = client.get(&url);
        if let Some(tok) = resolved_bearer_token(token) {
            req = req.bearer_auth(tok);
        }
        let body = req.send().await?.error_for_status()?.json::<serde_json::Value>().await?;
        match output {
            OutputFormat::Json => println!("{}", serde_json::to_string_pretty(&body)?),
            OutputFormat::Text => println!("{body}"),
        }
        return Ok(ExitCode::SUCCESS);
    }

    let items = read_datasources_from_toml(config_path)?;
    match output {
        OutputFormat::Json => println!("{}", serde_json::to_string_pretty(&items)?),
        OutputFormat::Text => {
            if items.is_empty() {
                println!("No [[datasources]] configured in {}.", config_path.display());
            } else {
                println!(
                    "{:<18} {:<14} {:<32} {:<14}",
                    "NAME", "KIND", "ENDPOINT", "DATABASE"
                );
                for d in &items {
                    println!(
                        "{:<18} {:<14} {:<32} {:<14}",
                        d.name, d.kind, d.endpoint, d.database
                    );
                }
            }
        }
    }
    Ok(ExitCode::SUCCESS)
}

async fn run_datasource_test(
    config_path: &Path,
    name: Option<&str>,
    server: Option<&str>,
    token: Option<&str>,
    output: OutputFormat,
) -> anyhow::Result<ExitCode> {
    if let Some(srv) = server {
        let url = format!("{}/datasources", srv.trim_end_matches('/'));
        let client = reqwest::Client::builder().no_proxy().build()?;
        let mut req = client.get(&url);
        if let Some(tok) = resolved_bearer_token(token) {
            req = req.bearer_auth(tok);
        }
        let body = req.send().await?.error_for_status()?.json::<serde_json::Value>().await?;
        match output {
            OutputFormat::Json => println!("{}", serde_json::to_string_pretty(&body)?),
            OutputFormat::Text => println!("Live server datasources reachable via {url}"),
        }
        return Ok(ExitCode::SUCCESS);
    }

    let items = read_datasources_from_toml(config_path)?;
    let filtered: Vec<_> = items
        .into_iter()
        .filter(|d| name.is_none_or(|n| d.name.eq_ignore_ascii_case(n)))
        .collect();
    if filtered.is_empty() {
        anyhow::bail!("no matching datasource found in {}", config_path.display());
    }

    #[derive(Serialize)]
    struct ProbeRow {
        name: String,
        kind: String,
        endpoint: String,
        reachable: bool,
        detail: String,
    }
    let mut results = Vec::new();
    let mut all_ok = true;
    for d in filtered {
        let host_port = d
            .endpoint
            .strip_prefix("https://")
            .or_else(|| d.endpoint.strip_prefix("http://"))
            .or_else(|| d.endpoint.strip_prefix("grpc+tls://"))
            .or_else(|| d.endpoint.strip_prefix("grpc://"))
            .unwrap_or(&d.endpoint)
            .split('/')
            .next()
            .unwrap_or(&d.endpoint)
            .to_string();
        let res = tokio::time::timeout(
            std::time::Duration::from_secs(3),
            tokio::net::TcpStream::connect(&host_port),
        )
        .await;
        let (reachable, detail) = match res {
            Ok(Ok(_)) => (true, format!("TCP connected to {host_port}")),
            Ok(Err(e)) => {
                all_ok = false;
                (false, format!("TCP connect failed ({host_port}): {e}"))
            }
            Err(_) => {
                all_ok = false;
                (false, format!("TCP connect timed out ({host_port})"))
            }
        };
        results.push(ProbeRow {
            name: d.name,
            kind: d.kind,
            endpoint: d.endpoint,
            reachable,
            detail,
        });
    }
    match output {
        OutputFormat::Json => println!("{}", serde_json::to_string_pretty(&results)?),
        OutputFormat::Text => {
            for r in &results {
                println!(
                    "[{}] {} ({}): {}",
                    if r.reachable { "OK" } else { "FAIL" },
                    r.name,
                    r.kind,
                    r.detail
                );
            }
        }
    }
    Ok(if all_ok {
        ExitCode::SUCCESS
    } else {
        ExitCode::from(1)
    })
}

fn run_license_activate(
    key: &str,
    licensed_to: Option<&str>,
    seats: Option<u32>,
    output: OutputFormat,
) -> anyhow::Result<ExitCode> {
    let state_dir = rolap_license::default_license_state_dir();
    let (stored, _trial_lock) = rolap_license::activate_license_input(
        &state_dir,
        key,
        licensed_to,
        seats,
        false,
        rolap_license::current_unix_seconds(),
    )
    .map_err(|e| anyhow::anyhow!("license activation failed: {e}"))?;

    match output {
        OutputFormat::Json => println!("{}", serde_json::to_string_pretty(&stored)?),
        OutputFormat::Text => {
            println!("Activated OLAP Reaver license:");
            println!("  tier: {}", stored.tier);
            println!("  licensed_to: {}", stored.licensed_to);
            println!("  seats: {}", stored.seats);
            if let Some(m) = stored.masked_key {
                println!("  key: {m}");
            }
        }
    }
    Ok(ExitCode::SUCCESS)
}

fn run_license_import(
    file: &Path,
    licensed_to: Option<&str>,
    output: OutputFormat,
) -> anyhow::Result<ExitCode> {
    let raw = std::fs::read_to_string(file)?;
    run_license_activate(&raw, licensed_to, None, output)
}

fn run_license_request(org: &str, output_file: Option<&str>) -> anyhow::Result<ExitCode> {
    let state_dir = rolap_license::default_license_state_dir();
    let fingerprint = rolap_license::compute_install_fingerprint(&state_dir);
    let payload = serde_json::json!({
        "product": "OLAP Reaver",
        "version": env!("CARGO_PKG_VERSION"),
        "organization": org,
        "install_fingerprint": fingerprint,
        "generated_at_unix": rolap_license::current_unix_seconds(),
    });
    let pretty = serde_json::to_string_pretty(&payload)?;
    if let Some(out) = output_file {
        std::fs::write(out, &pretty)?;
        println!("Wrote license request to {out}");
    } else {
        println!("{pretty}");
    }
    Ok(ExitCode::SUCCESS)
}

async fn run_license_status(
    server: Option<&str>,
    token: Option<&str>,
    output: OutputFormat,
) -> anyhow::Result<ExitCode> {
    if let Some(srv) = server {
        let url = format!("{}/license", srv.trim_end_matches('/'));
        let client = reqwest::Client::builder().no_proxy().build()?;
        let mut req = client.get(&url);
        if let Some(tok) = resolved_bearer_token(token) {
            req = req.bearer_auth(tok);
        }
        let snap: rolap_license::LicenseSnapshot =
            req.send().await?.error_for_status()?.json().await?;
        match output {
            OutputFormat::Json => println!("{}", serde_json::to_string_pretty(&snap)?),
            OutputFormat::Text => {
                println!(
                    "Edition: {} ({}) · status={} · seats={}",
                    snap.edition_label, snap.tier, snap.status, snap.seats
                );
            }
        }
        return Ok(ExitCode::SUCCESS);
    }

    let state_dir = rolap_license::default_license_state_dir();
    let env_eval = rolap_license::evaluate_from_env();
    let (_eval, snap) = rolap_license::evaluate_license_snapshot(
        &state_dir,
        &env_eval,
        false,
        rolap_license::current_unix_seconds(),
    );
    match output {
        OutputFormat::Json => println!("{}", serde_json::to_string_pretty(&snap)?),
        OutputFormat::Text => {
            println!(
                "Edition: {} ({}) · status={} · seats={}",
                snap.edition_label, snap.tier, snap.status, snap.seats
            );
            if let Some(ref who) = snap.licensed_to {
                println!("  licensed_to: {who}");
            }
            if let Some(ref mask) = snap.masked_key {
                println!("  key: {mask}");
            }
        }
    }
    Ok(ExitCode::SUCCESS)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_temp_file(dir: &Path, name: &str, content: &str) -> PathBuf {
        let path = dir.join(name);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        std::fs::write(&path, content).unwrap();
        path
    }

    #[tokio::test]
    async fn validate_catches_invalid_schema_and_succeeds_on_valid_corpus() {
        let root = std::env::temp_dir().join(format!("rolap-cli-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();

        let schema_yaml = include_str!("../../../schemas/examples/sales_cube.yaml");
        let schema_path = write_temp_file(&root, "schemas/sales.yaml", schema_yaml);
        let mdx_dir = root.join("mdx");
        write_temp_file(
            &mdx_dir,
            "01_sales.mdx",
            "SELECT {[Measures].[Sales Amount]} ON COLUMNS FROM [Sales]",
        );

        let pass = evaluate_validation(
            Some(schema_path.to_str().unwrap()),
            Some(mdx_dir.to_str().unwrap()),
            "clickhouse",
            None,
            None,
            false,
        )
        .await
        .unwrap();
        assert!(pass.ok, "{pass:?}");
        assert_eq!(pass.exit_code, 0);
        assert_eq!(pass.mdx_checked, 1);
        assert_eq!(pass.mdx_failed, 0);

        // Broken MDX regression must yield exit_code 1.
        write_temp_file(
            &mdx_dir,
            "02_bad.mdx",
            "SELECT {[Measures].[Does Not Exist]} ON COLUMNS FROM [Sales]",
        );
        let fail_mdx = evaluate_validation(
            Some(schema_path.to_str().unwrap()),
            Some(mdx_dir.to_str().unwrap()),
            "duckdb",
            None,
            None,
            false,
        )
        .await
        .unwrap();
        assert!(!fail_mdx.ok);
        assert_eq!(fail_mdx.exit_code, 1);
        assert_eq!(fail_mdx.mdx_failed, 1);

        // Invalid YAML must report L2 failure with exit_code 1.
        let bad_schema = write_temp_file(&root, "bad.yaml", "cube: [unclosed");
        let fail_schema = evaluate_validation(
            Some(bad_schema.to_str().unwrap()),
            None,
            "clickhouse",
            None,
            None,
            false,
        )
        .await
        .unwrap();
        assert!(!fail_schema.ok);
        assert_eq!(fail_schema.exit_code, 1);
        assert_eq!(fail_schema.schemas[0].diagnostics[0].level, "L2");

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn offline_validation_enforces_adr_0001_calculated_member_guard() {
        let bad = r#"
cube:
  name: Sales
  datasource: ch_prod
  fact_table: analytics.fact_sales
  grain: one row per line
  measures:
    - name: Leaky
      calculated: true
      expression: "[Measures].[Sales Amount] + $user.secret"
    - name: Sales Amount
      column: net_amount
      aggregation: sum
  dimensions: []
"#;
        let (rep, _model) = validate_schema_offline(Path::new("leaky.yaml"), bad);
        assert!(!rep.ok);
        assert!(rep
            .diagnostics
            .iter()
            .any(|d| d.level == "L3b" && d.rule == "adr-0001-no-session-in-calculated-member"));
    }

    #[tokio::test]
    async fn init_migrate_and_datasource_add_reject_plaintext_secrets() {
        let root = std::env::temp_dir().join(format!("rolap-cli-init-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);

        let code = run_init(&root, false, OutputFormat::Json).unwrap();
        assert_eq!(code, ExitCode::SUCCESS);
        assert!(root.join("rolap.toml").exists());
        assert!(root.join("schemas/sales_cube.yaml").exists());

        let db_file = root.join("control.db");
        let mcode = run_migrate(Some(db_file.to_str().unwrap()), OutputFormat::Json)
            .await
            .unwrap();
        assert_eq!(mcode, ExitCode::SUCCESS);
        assert!(db_file.exists());

        let cfg_path = root.join("rolap.toml");
        assert!(run_datasource_add(
            &cfg_path,
            "pg_dw",
            "postgres",
            "127.0.0.1:5432",
            "analytics",
            "bi_reader",
            Some("raw_secret_should_fail"),
        )
        .is_err());

        let dcode = run_datasource_add(
            &cfg_path,
            "pg_dw",
            "postgres",
            "127.0.0.1:5432",
            "analytics",
            "bi_reader",
            Some("env:PG_ANALYTICS_PASSWORD"),
        )
        .unwrap();
        assert_eq!(dcode, ExitCode::SUCCESS);
        let parsed = read_datasources_from_toml(&cfg_path).unwrap();
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].name, "pg_dw");
        assert_eq!(
            parsed[0].password_ref.as_deref(),
            Some("env:PG_ANALYTICS_PASSWORD")
        );

        let _ = std::fs::remove_dir_all(&root);
    }
}
