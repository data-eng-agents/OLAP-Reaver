# XMLA Endpoints & Connection Strings

OLAP Reaver exposes a standards-compliant SOAP/XMLA endpoint at `/xmla` alongside specialized client views inside **XMLA Studio** (`/xmla`).

## Tabs Inside XMLA Studio

| Tab | Purpose |
|---|---|
| **Discover** | Send ad-hoc XMLA `Discover` requests (`DISCOVER_DATASOURCES`, `MDSCHEMA_CUBES`, etc.) and inspect raw SOAP/XML payloads |
| **XMLA Explorer** | Keyboard-accessible tree view browsing catalogs, cubes, dimensions, hierarchies, levels, and measures with quick MDX snippet insertion |
| **Tabular Endpoint** | Configure and probe XMLA Level 3 tabular compatibility (`TMSCHEMA_MODELS`, `DISCOVER_CSDL_METADATA`) for Power BI & DAX Studio |
| **Endpoints & Strings** | Manage multiple named XMLA endpoint profiles (`Local Dev`, `Staging`, `Prod`), parse/sanitize existing connection strings, probe discovery latency, and copy MSOLAP / ADOMD.NET / URL / `curl` snippets |
| **Cube Graph / Flight Latency / BI Endpoints** | Inspect cube join graphs, Arrow Flight SQL latency probes, `.odc` / `.pbids` / `.pq` onboarding downloads, MCP config, and PG-wire URIs |

## Managing Multiple XMLA Endpoints & Connection Strings

In **XMLA Studio → Endpoints & Strings** (`/xmla?tab=endpoints`, or `Ctrl+K` → `XMLA Endpoints & Connection Strings`):

1. **Create, Duplicate & Switch Profiles:** Maintain up to 25 named endpoint profiles stored locally (`olapreaver.xmla_endpoints.v1`).
2. **Import & Sanitize Existing Strings:** Paste an existing `Provider=MSOLAP;Data Source=...;Password=...` string or HTTP(S) URL into the importer bar and click **Parse & Apply**. Embedded `Password=`, `PWD=`, tokens, and `user:pass@` URL credentials are automatically stripped before updating the profile.
3. **Test Endpoint & Apply Active:** Click **Test Endpoint** to measure roundtrip latency against `DISCOVER_DATASOURCES` / `MDSCHEMA_CATALOGS` (`Esc` cancels in-flight probes), then **Apply Active** to bind Studio to that target.
4. **Copy Secret-Free Client Strings:** Copy formatted `MSOLAP Tabular`, `Excel PivotTable (MSOLAP.8)`, `ADOMD.NET`, SOAP URL, or `curl` smoke-probe commands (all enforcing `Persist Security Info=False`), or download an `.odc` workbook link.

## Troubleshooting Excel MSOLAP Connections

- **Power Query crash (`0xC0000005`):** Always include `http://` or `https://` in the Server box (`http://127.0.0.1:8081/xmla`).
- **Missing MSOLAP registration:** Run `reg query "HKCR\MSOLAP\CLSID"`; register `msolap.dll` with elevated `regsvr32` if absent.
- **No requests reaching `/xmla`:** Clear stale cached credentials in Windows Credential Manager before retrying.
