# XMLA Rowsets & Protocols

OLAP Reaver implements eMondrian / MSOLAP byte-shape positional XMLA `Discover` and `Execute` contracts (`crates/rolap-xmla`) alongside Tabular Level 3 metadata for Power BI.

## Positional Schema & Cellset Contracts

MSOLAP reads XMLA rowsets positionally according to declared `xsd:sequence` elements:

- Every column in `discover.rs` matches the captured eMondrian oracle order and exact `sql:field` naming.
- `DBSCHEMA_COLUMNS` matches the 13-column oracle layout (`COLUMN_HAS_DEFAULT`, `T-DBSCHEMA-COLS-01`).
- Multi-measure axes maintain strict parity between `AxesInfo` tuple coordinates (`axis 0` varies fastest) and dense `CellOrdinal` entries, emitting `(All)` root members rather than empty strings for partial crossjoins.
- `MDSCHEMA_PROPERTIES` filters strictly on `PROPERTY_TYPE` (`1` = member properties, `2` = cell properties).

## Key Supported Rowsets

| RequestType | Surface | Notes |
|---|---|---|
| `DISCOVER_DATASOURCES`, `DISCOVER_PROPERTIES`, `DISCOVER_SCHEMA_ROWSETS`, `DISCOVER_ENUMERATORS`, `DISCOVER_KEYWORDS`, `DISCOVER_LITERALS` | Server handshake | Emits `ProviderType=MDP`, `AuthenticationMode=Authenticated` |
| `DBSCHEMA_CATALOGS`, `DBSCHEMA_SCHEMATA`, `DBSCHEMA_TABLES`, `DBSCHEMA_COLUMNS`, `DBSCHEMA_PROVIDER_TYPES` | Schema / SQL bridge | Reconciled against eMondrian oracle (`rowset-diff.ps1`) |
| `MDSCHEMA_CUBES`, `MDSCHEMA_DIMENSIONS`, `MDSCHEMA_HIERARCHIES`, `MDSCHEMA_LEVELS`, `MDSCHEMA_MEASURES`, `MDSCHEMA_MEMBERS`, `MDSCHEMA_PROPERTIES`, `MDSCHEMA_SETS` | OLAP multidimensional discovery | Full bracketed `[Dim].[Hier].[Level].[Member]` `UNIQUE_NAME` joins |
| `TMSCHEMA_MODELS`, `TMSCHEMA_TABLES`, `TMSCHEMA_COLUMNS`, `TMSCHEMA_MEASURES`, `DISCOVER_CSDL_METADATA` | Tabular Level 3 (`ROLAP_XMLA_TABULAR=true`) | Power BI, Tabular Editor, and DAX Studio compatibility |

See `/docs/EMONDRIAN-XMLA-ROWSET-REFERENCE.md` in the repository for the complete field-by-field rowset specification.
