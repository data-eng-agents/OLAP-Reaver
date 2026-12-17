/**
 * Pure XMLA metadata parser, workspace-schema normalizer, tree builder, and MDX
 * query builder for XmlaExplorer.vue. Dependency-free of `@/` aliases so
 * `node --test` verifies it directly.
 */
import {
  escapeMdxBracket,
  formatCubeMdx,
  formatDimensionLevelMdx,
  formatMeasureMdx,
  type CubeBridgeJoinMeta,
  type CubeMeta,
} from './mdxLanguage.ts'

export interface XmlaMeasureMetadata {
  catalog: string
  cubeName: string
  name: string
  uniqueName: string
  caption: string
  aggregator: string
  dataType: string
  measureGroup: string
  displayFolder: string
  formatString: string | null
  visible: boolean
  column?: string | null
  expression?: string | null
  offset?: string | null
  semiAdditive?: string | null
  description?: string | null
}

export interface XmlaLevelMetadata {
  name: string
  uniqueName: string
  caption: string
  levelNumber: number
  cardinality: number
  visible: boolean
  isAllLevel: boolean
  mdxMembersRef: string
  column?: string | null
  timePart?: string | null
  description?: string | null
}

export interface XmlaHierarchyMetadata {
  name: string
  uniqueName: string
  caption: string
  cardinality: number
  defaultMember: string | null
  allMember: string | null
  ordinal: number
  visible: boolean
  levels: XmlaLevelMetadata[]
}

export interface XmlaDimensionMetadata {
  catalog: string
  cubeName: string
  name: string
  uniqueName: string
  caption: string
  ordinal: number
  dimensionType: 'regular' | 'time'
  cardinality: number
  defaultHierarchy: string
  visible: boolean
  description?: string | null
  table?: string | null
  ref?: string | null
  isCalendar?: boolean
  join?: { fact_column?: string; dim_column?: string; relationship?: string } | null
  bridge?: CubeBridgeJoinMeta | null
  hierarchies: XmlaHierarchyMetadata[]
}

export interface XmlaCubeMetadata {
  catalog: string
  name: string
  caption: string
  cubeType: string
  description: string | null
  drillthroughEnabled: boolean
  factTable?: string | null
  datasource?: string | null
  grain?: string | null
  sourceFile?: string | null
  measures: XmlaMeasureMetadata[]
  dimensions: XmlaDimensionMetadata[]
}

export interface XmlaCatalogMetadata {
  name: string
  description?: string | null
  modifiedDate?: string | null
  cubes: XmlaCubeMetadata[]
}

export type XmlaTreeNodeKind =
  | 'catalog'
  | 'cube'
  | 'section'
  | 'folder'
  | 'measure'
  | 'dimension'
  | 'hierarchy'
  | 'level'

export type XmlaTreeFilterKind = 'all' | 'measures' | 'dimensions'

export interface XmlaTreeNode {
  id: string
  kind: XmlaTreeNodeKind
  label: string
  subtitle?: string
  mdxRef?: string
  catalogName: string
  cubeName?: string
  hidden?: boolean
  catalog?: XmlaCatalogMetadata
  cube?: XmlaCubeMetadata
  measure?: XmlaMeasureMetadata
  dimension?: XmlaDimensionMetadata
  hierarchy?: XmlaHierarchyMetadata
  level?: XmlaLevelMetadata
  children: XmlaTreeNode[]
}

const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
}

export function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&(amp|lt|gt|quot|apos);/g, (m) => ENTITY_MAP[m] ?? m)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
}

/**
 * Parse XMLA `<row>...</row>` blocks from a Discover SOAP XML payload into
 * normalized key/value objects.
 */
export function parseXmlaRowsetRows(xml: string): Array<Record<string, string>> {
  if (!xml || !xml.includes('<row')) return []
  const rows: Array<Record<string, string>> = []
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/gi
  let rowMatch: RegExpExecArray | null

  while ((rowMatch = rowRe.exec(xml)) !== null) {
    const body = rowMatch[1]
    const record: Record<string, string> = {}
    const tagRe = /<([A-Za-z_][A-Za-z0-9_]*)(?:\s+[^>]*)?(?:\/>|>([\s\S]*?)<\/\1>)/g
    let tagMatch: RegExpExecArray | null
    while ((tagMatch = tagRe.exec(body)) !== null) {
      const key = tagMatch[1]
      const rawVal = tagMatch[2] ?? ''
      record[key] = decodeXmlEntities(rawVal.trim())
    }
    rows.push(record)
  }

  return rows
}

function mapXmlaAggregatorCode(code: string | undefined): string {
  switch ((code ?? '').trim()) {
    case '0':
      return 'distinct_count'
    case '1':
      return 'sum'
    case '2':
      return 'count'
    case '3':
      return 'min'
    case '4':
      return 'max'
    case '8':
      return 'calculated'
    default:
      return code?.trim() || 'sum'
  }
}

export interface RawXmlaDiscoverBundle {
  catalogsXml?: string
  cubesXml: string
  measuresXml?: string
  dimensionsXml?: string
  hierarchiesXml?: string
  levelsXml?: string
}

/**
 * Correlate XMLA DBSCHEMA_CATALOGS + MDSCHEMA_* rowset payloads into structured
 * `Catalog -> Cube -> Measures & Dimensions -> Hierarchies -> Levels`.
 */
export function buildXmlaCatalogsFromRowsets(bundle: RawXmlaDiscoverBundle): XmlaCatalogMetadata[] {
  const catalogRows = parseXmlaRowsetRows(bundle.catalogsXml ?? '')
  const cubeRows = parseXmlaRowsetRows(bundle.cubesXml)
  const measureRows = parseXmlaRowsetRows(bundle.measuresXml ?? '')
  const dimRows = parseXmlaRowsetRows(bundle.dimensionsXml ?? '')
  const hierRows = parseXmlaRowsetRows(bundle.hierarchiesXml ?? '')
  const levelRows = parseXmlaRowsetRows(bundle.levelsXml ?? '')

  const catalogMetaMap = new Map<string, { description: string | null; modifiedDate: string | null }>()
  const catalogsMap = new Map<string, Map<string, XmlaCubeMetadata>>()

  for (const r of catalogRows) {
    const name = r.CATALOG_NAME
    if (!name) continue
    if (!catalogsMap.has(name)) {
      catalogsMap.set(name, new Map())
    }
    catalogMetaMap.set(name, {
      description: r.DESCRIPTION || null,
      modifiedDate: r.DATE_MODIFIED || null,
    })
  }

  const ensureCube = (catalogRaw: string, cubeRaw: string): XmlaCubeMetadata => {
    const catalog = catalogRaw || 'Default'
    const cubeName = cubeRaw || 'Cube'
    let cubeMap = catalogsMap.get(catalog)
    if (!cubeMap) {
      cubeMap = new Map()
      catalogsMap.set(catalog, cubeMap)
    }
    let existing = cubeMap.get(cubeName)
    if (!existing) {
      existing = {
        catalog,
        name: cubeName,
        caption: cubeName,
        cubeType: 'CUBE',
        description: null,
        drillthroughEnabled: true,
        measures: [],
        dimensions: [],
      }
      cubeMap.set(cubeName, existing)
    }
    return existing
  }

  for (const r of cubeRows) {
    const cube = ensureCube(r.CATALOG_NAME || 'Default', r.CUBE_NAME)
    cube.caption = r.CUBE_CAPTION || cube.name
    cube.cubeType = r.CUBE_TYPE || 'CUBE'
    cube.description = r.DESCRIPTION || null
    cube.drillthroughEnabled = (r.IS_DRILLTHROUGH_ENABLED ?? 'true').toLowerCase() !== 'false'
  }

  for (const r of measureRows) {
    if (!r.MEASURE_NAME) continue
    const cube = ensureCube(r.CATALOG_NAME || 'Default', r.CUBE_NAME)
    cube.measures.push({
      catalog: cube.catalog,
      cubeName: cube.name,
      name: r.MEASURE_NAME,
      uniqueName: r.MEASURE_UNIQUE_NAME || formatMeasureMdx(r.MEASURE_NAME),
      caption: r.MEASURE_CAPTION || r.MEASURE_NAME,
      aggregator: mapXmlaAggregatorCode(r.MEASURE_AGGREGATOR),
      dataType: r.DATA_TYPE || '5',
      measureGroup: r.MEASUREGROUP_NAME || cube.name,
      displayFolder: r.MEASURE_DISPLAY_FOLDER || '',
      formatString: r.DEFAULT_FORMAT_STRING || null,
      visible: (r.MEASURE_IS_VISIBLE ?? 'true').toLowerCase() !== 'false' && r.MEASURE_VISIBILITY !== '2',
      description: r.DESCRIPTION || null,
    })
  }

  // Group dimensions per `(catalog::cube::dimUniqueName)`
  const dimLookup = new Map<string, XmlaDimensionMetadata>()
  for (const r of dimRows) {
    const dimName = r.DIMENSION_NAME
    const dimUnique = r.DIMENSION_UNIQUE_NAME || (dimName ? escapeMdxBracket(dimName) : '')
    if (!dimName || dimUnique.toLowerCase() === '[measures]' || r.DIMENSION_TYPE === '2') {
      continue
    }
    const cube = ensureCube(r.CATALOG_NAME || 'Default', r.CUBE_NAME)
    const dim: XmlaDimensionMetadata = {
      catalog: cube.catalog,
      cubeName: cube.name,
      name: dimName,
      uniqueName: dimUnique,
      caption: r.DIMENSION_CAPTION || dimName,
      ordinal: Number(r.DIMENSION_ORDINAL || cube.dimensions.length + 1),
      dimensionType: r.DIMENSION_TYPE === '1' ? 'time' : 'regular',
      cardinality: Number(r.DIMENSION_CARDINALITY || 0),
      defaultHierarchy: r.DEFAULT_HIERARCHY || dimUnique,
      visible: (r.DIMENSION_IS_VISIBLE ?? 'true').toLowerCase() !== 'false',
      description: r.DESCRIPTION || null,
      hierarchies: [],
    }
    cube.dimensions.push(dim)
    dimLookup.set(`${cube.catalog}::${cube.name}::${dimUnique.toLowerCase()}`, dim)
  }

  const hierLookup = new Map<string, { dim: XmlaDimensionMetadata; hier: XmlaHierarchyMetadata }>()
  for (const r of hierRows) {
    const dimUnique = r.DIMENSION_UNIQUE_NAME || ''
    if (!dimUnique || dimUnique.toLowerCase() === '[measures]' || r.DIMENSION_TYPE === '2') {
      continue
    }
    const cube = ensureCube(r.CATALOG_NAME || 'Default', r.CUBE_NAME)
    const key = `${cube.catalog}::${cube.name}::${dimUnique.toLowerCase()}`
    let dim = dimLookup.get(key)
    if (!dim) {
      const inferredName = dimUnique.replace(/^\[|\]$/g, '')
      dim = {
        catalog: cube.catalog,
        cubeName: cube.name,
        name: inferredName,
        uniqueName: dimUnique,
        caption: inferredName,
        ordinal: Number(r.HIERARCHY_ORDINAL || cube.dimensions.length + 1),
        dimensionType: r.DIMENSION_TYPE === '1' ? 'time' : 'regular',
        cardinality: 0,
        defaultHierarchy: dimUnique,
        visible: true,
        hierarchies: [],
      }
      cube.dimensions.push(dim)
      dimLookup.set(key, dim)
    }

    const hierUnique = r.HIERARCHY_UNIQUE_NAME || dimUnique
    const hier: XmlaHierarchyMetadata = {
      name: r.HIERARCHY_NAME || dim.name,
      uniqueName: hierUnique,
      caption: r.HIERARCHY_CAPTION || r.HIERARCHY_NAME || dim.name,
      cardinality: Number(r.HIERARCHY_CARDINALITY || 0),
      defaultMember: r.DEFAULT_MEMBER || null,
      allMember: r.ALL_MEMBER || null,
      ordinal: Number(r.HIERARCHY_ORDINAL || dim.hierarchies.length + 1),
      visible: (r.HIERARCHY_IS_VISIBLE ?? 'true').toLowerCase() !== 'false',
      levels: [],
    }
    dim.hierarchies.push(hier)
    hierLookup.set(`${cube.catalog}::${cube.name}::${hierUnique.toLowerCase()}`, { dim, hier })
  }

  for (const r of levelRows) {
    const dimUnique = r.DIMENSION_UNIQUE_NAME || ''
    if (!dimUnique || dimUnique.toLowerCase() === '[measures]') continue
    const catalog = r.CATALOG_NAME || 'Default'
    const cubeName = r.CUBE_NAME || 'Cube'
    const hierUnique = (r.HIERARCHY_UNIQUE_NAME || dimUnique).toLowerCase()
    const target = hierLookup.get(`${catalog}::${cubeName}::${hierUnique}`)
    if (!target) continue

    const levelName = r.LEVEL_NAME || ''
    const isAll = r.LEVEL_TYPE === '1' || levelName === '(All)'
    if (isAll) continue

    const lvlUnique = r.LEVEL_UNIQUE_NAME || `${target.hier.uniqueName}.${escapeMdxBracket(levelName)}`
    target.hier.levels.push({
      name: levelName,
      uniqueName: lvlUnique,
      caption: r.LEVEL_CAPTION || levelName,
      levelNumber: Number(r.LEVEL_NUMBER || target.hier.levels.length + 1),
      cardinality: Number(r.LEVEL_CARDINALITY || 0),
      visible: (r.LEVEL_IS_VISIBLE ?? 'true').toLowerCase() !== 'false',
      isAllLevel: false,
      mdxMembersRef: `${lvlUnique}.Members`,
      description: r.DESCRIPTION || null,
    })
  }

  // Sort dimensions & levels by ordinal/levelNumber
  for (const cubeMap of catalogsMap.values()) {
    for (const cube of cubeMap.values()) {
      cube.dimensions.sort((a, b) => a.ordinal - b.ordinal)
      for (const dim of cube.dimensions) {
        dim.hierarchies.sort((a, b) => a.ordinal - b.ordinal)
        for (const h of dim.hierarchies) {
          h.levels.sort((a, b) => a.levelNumber - b.levelNumber)
        }
      }
    }
  }

  return Array.from(catalogsMap.entries()).map(([name, cubeMap]) => {
    const meta = catalogMetaMap.get(name)
    return {
      name,
      description: meta?.description ?? null,
      modifiedDate: meta?.modifiedDate ?? null,
      cubes: Array.from(cubeMap.values()),
    }
  })
}

/**
 * Convert workspace semantic `CubeMeta[]` definitions into the unified
 * `XmlaCatalogMetadata[]` shape so the explorer works seamlessly offline.
 */
export function buildXmlaCatalogsFromCubes(
  cubes: CubeMeta[],
  catalogName = 'Workspace',
): XmlaCatalogMetadata[] {
  if (cubes.length === 0) return []
  const normalized: XmlaCubeMetadata[] = cubes.map((cube) => ({
    catalog: catalogName,
    name: cube.name,
    caption: cube.name,
    cubeType: 'CUBE',
    description: cube.description ?? null,
    drillthroughEnabled: true,
    factTable: cube.fact_table ?? null,
    datasource: cube.datasource ?? null,
    grain: cube.grain ?? null,
    sourceFile: cube.source_file ?? null,
    measures: (cube.measures ?? []).map((m) => ({
      catalog: catalogName,
      cubeName: cube.name,
      name: m.name,
      uniqueName: formatMeasureMdx(m.name),
      caption: m.name,
      aggregator:
        m.aggregation === 'calculated' || (m.expression && !m.column)
          ? 'calculated'
          : m.aggregation || 'sum',
      dataType: '5',
      measureGroup: cube.name,
      displayFolder: m.folder ?? '',
      formatString: m.format_string ?? null,
      visible: m.hidden !== true,
      column: m.column ?? null,
      expression: m.expression ?? null,
      offset: m.offset ?? null,
      semiAdditive: m.semi_additive ?? null,
    })),
    dimensions: (cube.dimensions ?? []).map((d, dIdx) => ({
      catalog: catalogName,
      cubeName: cube.name,
      name: d.name,
      uniqueName: escapeMdxBracket(d.name),
      caption: d.name,
      ordinal: dIdx + 1,
      dimensionType: d.is_calendar ? 'time' : 'regular',
      cardinality: (d.hierarchies?.[0]?.levels?.length ?? 0) + 1,
      defaultHierarchy: escapeMdxBracket(d.name),
      visible: true,
      table: d.table ?? null,
      ref: d.ref ?? null,
      isCalendar: d.is_calendar === true,
      join: d.join ?? null,
      bridge: d.bridge ?? null,
      hierarchies: (d.hierarchies ?? []).map((h, hIdx) => {
        const hierUnique =
          hIdx === 0 && h.name.toLowerCase() === d.name.toLowerCase()
            ? escapeMdxBracket(d.name)
            : `${escapeMdxBracket(d.name)}.${escapeMdxBracket(h.name)}`
        return {
          name: h.name,
          uniqueName: hierUnique,
          caption: h.name,
          cardinality: h.levels.length + 1,
          defaultMember: `${escapeMdxBracket(d.name)}.[All ${d.name}]`,
          allMember: `${escapeMdxBracket(d.name)}.[All ${d.name}]`,
          ordinal: hIdx + 1,
          visible: true,
          levels: (h.levels ?? []).map((l, lIdx) => ({
            name: l.name,
            uniqueName: `${hierUnique}.${escapeMdxBracket(l.name)}`,
            caption: l.name,
            levelNumber: lIdx + 1,
            cardinality: h.levels.length + 1,
            visible: true,
            isAllLevel: false,
            mdxMembersRef: formatDimensionLevelMdx(d.name, h.name, l.name),
            column: l.column ?? null,
            timePart: l.time_part ?? null,
          })),
        }
      }),
    })),
  }))

  return [{ name: catalogName, cubes: normalized }]
}

/** Build the tree node hierarchy for rendering in `XmlaExplorer.vue`. */
export function buildXmlaTreeNodes(
  catalogs: XmlaCatalogMetadata[],
  options: { includeHidden?: boolean } = {},
): XmlaTreeNode[] {
  const includeHidden = options.includeHidden === true
  return catalogs.map((catalog) => {
    const cubeNodes: XmlaTreeNode[] = catalog.cubes.map((cube) => {
      const visibleMeasures = includeHidden ? cube.measures : cube.measures.filter((m) => m.visible)

      // Group measures into folders when displayFolder is defined
      const rootMeasures: XmlaTreeNode[] = []
      const folderMap = new Map<string, XmlaTreeNode[]>()
      for (const m of visibleMeasures) {
        const mNode: XmlaTreeNode = {
          id: `xmla:${catalog.name}:${cube.name}:m:${m.name}`,
          kind: 'measure',
          label: m.name,
          subtitle: m.aggregator,
          mdxRef: m.uniqueName,
          catalogName: catalog.name,
          cubeName: cube.name,
          hidden: !m.visible,
          cube,
          measure: m,
          children: [],
        }
        if (m.displayFolder.trim()) {
          const arr = folderMap.get(m.displayFolder) ?? []
          arr.push(mNode)
          folderMap.set(m.displayFolder, arr)
        } else {
          rootMeasures.push(mNode)
        }
      }

      const folderNodes: XmlaTreeNode[] = Array.from(folderMap.entries()).map(([folder, items]) => ({
        id: `xmla:${catalog.name}:${cube.name}:folder:${folder}`,
        kind: 'folder',
        label: folder,
        subtitle: `${items.length}`,
        catalogName: catalog.name,
        cubeName: cube.name,
        cube,
        children: items,
      }))

      const measureSection: XmlaTreeNode = {
        id: `xmla:${catalog.name}:${cube.name}:sec:measures`,
        kind: 'section',
        label: 'Measures',
        subtitle: `${visibleMeasures.length}`,
        catalogName: catalog.name,
        cubeName: cube.name,
        cube,
        children: [...folderNodes, ...rootMeasures],
      }

      const dimensionNodes: XmlaTreeNode[] = cube.dimensions.map((dim) => {
        const hierNodes: XmlaTreeNode[] = dim.hierarchies.map((hier) => ({
          id: `xmla:${catalog.name}:${cube.name}:h:${dim.name}:${hier.name}`,
          kind: 'hierarchy',
          label: hier.name,
          subtitle: `${hier.levels.length} lvl`,
          mdxRef: `${hier.uniqueName}.Members`,
          catalogName: catalog.name,
          cubeName: cube.name,
          cube,
          dimension: dim,
          hierarchy: hier,
          children: hier.levels.map((lvl) => ({
            id: `xmla:${catalog.name}:${cube.name}:l:${dim.name}:${hier.name}:${lvl.name}`,
            kind: 'level',
            label: lvl.name,
            subtitle: `L${lvl.levelNumber}`,
            mdxRef: lvl.mdxMembersRef,
            catalogName: catalog.name,
            cubeName: cube.name,
            cube,
            dimension: dim,
            hierarchy: hier,
            level: lvl,
            children: [],
          })),
        }))

        const collapseSingleHier =
          hierNodes.length === 1 &&
          (dim.hierarchies[0].name.toLowerCase() === dim.name.toLowerCase() ||
            dim.hierarchies[0].uniqueName.toLowerCase() === dim.uniqueName.toLowerCase())

        return {
          id: `xmla:${catalog.name}:${cube.name}:d:${dim.name}`,
          kind: 'dimension',
          label: dim.name,
          subtitle: `${dim.hierarchies.reduce((n, h) => n + h.levels.length, 0)} lvl`,
          mdxRef: dim.hierarchies[0]?.levels[0]?.mdxMembersRef ?? `${dim.uniqueName}.Members`,
          catalogName: catalog.name,
          cubeName: cube.name,
          cube,
          dimension: dim,
          children: collapseSingleHier ? hierNodes[0].children : hierNodes,
        }
      })

      const dimSection: XmlaTreeNode = {
        id: `xmla:${catalog.name}:${cube.name}:sec:dimensions`,
        kind: 'section',
        label: 'Dimensions',
        subtitle: `${cube.dimensions.length}`,
        catalogName: catalog.name,
        cubeName: cube.name,
        cube,
        children: dimensionNodes,
      }

      return {
        id: `xmla:${catalog.name}:cube:${cube.name}`,
        kind: 'cube',
        label: cube.name,
        subtitle: `${visibleMeasures.length}M · ${cube.dimensions.length}D`,
        mdxRef: formatCubeMdx(cube.name),
        catalogName: catalog.name,
        cubeName: cube.name,
        cube,
        children: [measureSection, dimSection],
      }
    })

    return {
      id: `xmla:catalog:${catalog.name}`,
      kind: 'catalog',
      label: catalog.name,
      subtitle: `${cubeNodes.length} cube${cubeNodes.length === 1 ? '' : 's'}`,
      catalogName: catalog.name,
      catalog,
      children: cubeNodes,
    }
  })
}

export function filterXmlaTreeNodes(
  nodes: XmlaTreeNode[],
  search: string,
  filterKind: XmlaTreeFilterKind = 'all',
): XmlaTreeNode[] {
  const q = search.trim().toLowerCase()

  const walk = (items: XmlaTreeNode[]): XmlaTreeNode[] => {
    const out: XmlaTreeNode[] = []
    for (const node of items) {
      if (filterKind === 'measures' && node.kind === 'section' && node.label === 'Dimensions') {
        continue
      }
      if (filterKind === 'dimensions' && node.kind === 'section' && node.label === 'Measures') {
        continue
      }

      const filteredChildren = walk(node.children)
      const selfHay = [
        node.label,
        node.subtitle,
        node.mdxRef,
        node.measure?.displayFolder,
        node.measure?.column,
        node.dimension?.table,
        node.level?.column,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()

      const selfMatches = !q || selfHay.includes(q)
      if (node.kind === 'section') {
        if (filteredChildren.length > 0 || (q && selfMatches)) {
          out.push({ ...node, children: filteredChildren })
        }
        continue
      }

      if (selfMatches || filteredChildren.length > 0) {
        out.push({
          ...node,
          children: q && selfMatches && filteredChildren.length === 0 ? node.children : filteredChildren,
        })
      }
    }
    return out
  }

  return walk(nodes)
}

export function collectExpandableXmlaIds(nodes: XmlaTreeNode[]): Set<string> {
  const ids = new Set<string>()
  const walk = (list: XmlaTreeNode[]) => {
    for (const n of list) {
      if (n.children.length > 0) {
        ids.add(n.id)
        walk(n.children)
      }
    }
  }
  walk(nodes)
  return ids
}

export function defaultExpandedXmlaIds(nodes: XmlaTreeNode[]): Set<string> {
  const ids = new Set<string>()
  for (const cat of nodes) {
    ids.add(cat.id)
    const firstCube = cat.children[0]
    if (firstCube) {
      ids.add(firstCube.id)
      for (const sec of firstCube.children) {
        ids.add(sec.id)
      }
    }
  }
  return ids
}

/** Generate an executable MDX preview query tailored to any selected XMLA node. */
export function buildXmlaNodeMdxPreview(node: XmlaTreeNode): string | null {
  const cube = node.cube
  if (!cube) return null
  const cubeRef = formatCubeMdx(cube.name)
  const defaultMeasures = cube.measures
    .filter((m) => m.visible)
    .slice(0, 2)
    .map((m) => m.uniqueName)
  const fallbackMeasure = defaultMeasures[0] ?? cube.measures[0]?.uniqueName ?? '[Measures].[Unit Sales]'
  const firstLevel = cube.dimensions[0]?.hierarchies[0]?.levels[0]?.mdxMembersRef

  if (node.kind === 'measure' && node.measure) {
    if (firstLevel) {
      return `SELECT\n  {${node.measure.uniqueName}} ON COLUMNS,\n  NON EMPTY {${firstLevel}} ON ROWS\nFROM ${cubeRef}`
    }
    return `SELECT\n  {${node.measure.uniqueName}} ON COLUMNS\nFROM ${cubeRef}`
  }

  if (node.kind === 'level' && node.level) {
    return `SELECT\n  {${fallbackMeasure}} ON COLUMNS,\n  NON EMPTY {${node.level.mdxMembersRef}} ON ROWS\nFROM ${cubeRef}`
  }

  if (node.kind === 'hierarchy' && node.hierarchy) {
    const targetRef = node.hierarchy.levels[0]?.mdxMembersRef ?? `${node.hierarchy.uniqueName}.Members`
    return `SELECT\n  {${fallbackMeasure}} ON COLUMNS,\n  NON EMPTY {${targetRef}} ON ROWS\nFROM ${cubeRef}`
  }

  if (node.kind === 'dimension' && node.dimension) {
    const targetRef =
      node.dimension.hierarchies[0]?.levels[0]?.mdxMembersRef ?? `${node.dimension.uniqueName}.Members`
    return `SELECT\n  {${fallbackMeasure}} ON COLUMNS,\n  NON EMPTY {${targetRef}} ON ROWS\nFROM ${cubeRef}`
  }

  const colList = defaultMeasures.length > 0 ? defaultMeasures : [fallbackMeasure]
  if (firstLevel) {
    return `SELECT\n  {${colList.join(', ')}} ON COLUMNS,\n  NON EMPTY {${firstLevel}} ON ROWS\nFROM ${cubeRef}`
  }
  return `SELECT\n  {${colList.join(', ')}} ON COLUMNS\nFROM ${cubeRef}`
}

export interface XmlaCatalogStats {
  catalogs: number
  cubes: number
  measures: number
  dimensions: number
}

export function countXmlaCatalogStats(catalogs: XmlaCatalogMetadata[]): XmlaCatalogStats {
  let cubes = 0
  let measures = 0
  let dimensions = 0
  for (const cat of catalogs) {
    cubes += cat.cubes.length
    for (const c of cat.cubes) {
      measures += c.measures.length
      dimensions += c.dimensions.length
    }
  }
  return {
    catalogs: catalogs.length,
    cubes,
    measures,
    dimensions,
  }
}

export interface XmlaVisibleTreeRow {
  node: XmlaTreeNode
  depth: number
  hasChildren: boolean
  expanded: boolean
  parentId: string | null
  setSize: number
  posInSet: number
}

/**
 * Flatten an XMLA tree into currently visible rows with WAI-ARIA metadata
 * (`aria-level`, `aria-setsize`, `aria-posinset`, and `parentId`).
 */
export function flattenXmlaVisibleRows(
  nodes: XmlaTreeNode[],
  expandedIds: Set<string>,
  forceExpand = false,
): XmlaVisibleTreeRow[] {
  const rows: XmlaVisibleTreeRow[] = []
  const walk = (list: XmlaTreeNode[], depth: number, parentId: string | null) => {
    const setSize = list.length
    list.forEach((node, idx) => {
      const hasChildren = node.children.length > 0
      const expanded = hasChildren && (forceExpand || expandedIds.has(node.id))
      rows.push({
        node,
        depth,
        hasChildren,
        expanded,
        parentId,
        setSize,
        posInSet: idx + 1,
      })
      if (expanded) {
        walk(node.children, depth + 1, node.id)
      }
    })
  }
  walk(nodes, 0, null)
  return rows
}

export function findXmlaNodeById(
  nodes: XmlaTreeNode[],
  id: string | null | undefined,
): XmlaTreeNode | null {
  if (!id) return null
  for (const n of nodes) {
    if (n.id === id) return n
    const child = findXmlaNodeById(n.children, id)
    if (child) return child
  }
  return null
}

export function findXmlaNodePath(
  nodes: XmlaTreeNode[],
  id: string | null | undefined,
): XmlaTreeNode[] {
  if (!id) return []
  for (const n of nodes) {
    if (n.id === id) return [n]
    const sub = findXmlaNodePath(n.children, id)
    if (sub.length > 0) return [n, ...sub]
  }
  return []
}

export type XmlaTreeKeyAction =
  | { type: 'select'; targetId: string }
  | { type: 'expand'; targetId: string }
  | { type: 'collapse'; targetId: string }
  | { type: 'activate'; targetId: string }

/**
 * Pure WAI-ARIA Tree View keyboard navigation handler (`ArrowUp`, `ArrowDown`,
 * `ArrowLeft`, `ArrowRight`, `Home`, `End`, `Enter`, Space).
 */
export function getNextXmlaTreeKeyAction(
  rows: XmlaVisibleTreeRow[],
  expandedIds: Set<string>,
  currentId: string | null,
  key: string,
  forceExpand = false,
): XmlaTreeKeyAction | null {
  if (rows.length === 0) return null

  const currentIdx = currentId ? rows.findIndex((r) => r.node.id === currentId) : -1

  if (key === 'Home') {
    return { type: 'select', targetId: rows[0].node.id }
  }
  if (key === 'End') {
    return { type: 'select', targetId: rows[rows.length - 1].node.id }
  }
  if (key === 'ArrowDown') {
    if (currentIdx === -1) return { type: 'select', targetId: rows[0].node.id }
    if (currentIdx + 1 < rows.length) {
      return { type: 'select', targetId: rows[currentIdx + 1].node.id }
    }
    return null
  }
  if (key === 'ArrowUp') {
    if (currentIdx === -1) return { type: 'select', targetId: rows[rows.length - 1].node.id }
    if (currentIdx > 0) {
      return { type: 'select', targetId: rows[currentIdx - 1].node.id }
    }
    return null
  }

  if (currentIdx === -1) {
    return { type: 'select', targetId: rows[0].node.id }
  }

  const row = rows[currentIdx]
  const isExpanded = row.hasChildren && (forceExpand || expandedIds.has(row.node.id))

  if (key === 'ArrowRight') {
    if (row.hasChildren && !isExpanded) {
      return { type: 'expand', targetId: row.node.id }
    }
    if (isExpanded && currentIdx + 1 < rows.length && rows[currentIdx + 1].parentId === row.node.id) {
      return { type: 'select', targetId: rows[currentIdx + 1].node.id }
    }
    return null
  }

  if (key === 'ArrowLeft') {
    if (row.hasChildren && isExpanded && !forceExpand) {
      return { type: 'collapse', targetId: row.node.id }
    }
    if (row.parentId) {
      return { type: 'select', targetId: row.parentId }
    }
    return null
  }

  if (key === 'Enter' || key === ' ') {
    return { type: 'activate', targetId: row.node.id }
  }

  return null
}

