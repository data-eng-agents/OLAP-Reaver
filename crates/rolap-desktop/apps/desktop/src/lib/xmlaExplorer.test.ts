import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildXmlaCatalogsFromCubes,
  buildXmlaCatalogsFromRowsets,
  buildXmlaNodeMdxPreview,
  buildXmlaTreeNodes,
  countXmlaCatalogStats,
  defaultExpandedXmlaIds,
  filterXmlaTreeNodes,
  findXmlaNodeById,
  findXmlaNodePath,
  flattenXmlaVisibleRows,
  getNextXmlaTreeKeyAction,
  parseXmlaRowsetRows,
} from './xmlaExplorer.ts'
import type { CubeMeta } from './mdxLanguage.ts'

const SAMPLE_CATALOGS_XML = `<root>
  <row>
    <CATALOG_NAME>FoodMart</CATALOG_NAME>
    <DESCRIPTION>FoodMart Sample OLAP Catalog</DESCRIPTION>
    <DATE_MODIFIED>2026-11-01T12:00:00Z</DATE_MODIFIED>
  </row>
</root>`

const SAMPLE_CUBES_XML = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <DiscoverResponse xmlns="urn:schemas-microsoft-com:xml-analysis">
      <return>
        <root xmlns="urn:schemas-microsoft-com:xml-analysis:rowset">
          <row>
            <CATALOG_NAME>FoodMart</CATALOG_NAME>
            <CUBE_NAME>Sales</CUBE_NAME>
            <CUBE_TYPE>CUBE</CUBE_TYPE>
            <DESCRIPTION>Retail fact sales &amp; margin</DESCRIPTION>
            <IS_DRILLTHROUGH_ENABLED>true</IS_DRILLTHROUGH_ENABLED>
            <CUBE_CAPTION>Sales</CUBE_CAPTION>
          </row>
        </root>
      </return>
    </DiscoverResponse>
  </soap:Body>
</soap:Envelope>`

const SAMPLE_MEASURES_XML = `<root>
  <row>
    <CATALOG_NAME>FoodMart</CATALOG_NAME>
    <CUBE_NAME>Sales</CUBE_NAME>
    <MEASURE_NAME>Unit Sales</MEASURE_NAME>
    <MEASURE_UNIQUE_NAME>[Measures].[Unit Sales]</MEASURE_UNIQUE_NAME>
    <MEASURE_AGGREGATOR>1</MEASURE_AGGREGATOR>
    <MEASURE_DISPLAY_FOLDER>Volume</MEASURE_DISPLAY_FOLDER>
    <DEFAULT_FORMAT_STRING>#,##0</DEFAULT_FORMAT_STRING>
    <MEASURE_IS_VISIBLE>true</MEASURE_IS_VISIBLE>
    <DESCRIPTION>Total sold units</DESCRIPTION>
  </row>
  <row>
    <CATALOG_NAME>FoodMart</CATALOG_NAME>
    <CUBE_NAME>Sales</CUBE_NAME>
    <MEASURE_NAME>Unique Customers</MEASURE_NAME>
    <MEASURE_UNIQUE_NAME>[Measures].[Unique Customers]</MEASURE_UNIQUE_NAME>
    <MEASURE_AGGREGATOR>0</MEASURE_AGGREGATOR>
    <MEASURE_IS_VISIBLE>false</MEASURE_IS_VISIBLE>
  </row>
</root>`

const SAMPLE_DIMS_XML = `<root>
  <row>
    <CATALOG_NAME>FoodMart</CATALOG_NAME>
    <CUBE_NAME>Sales</CUBE_NAME>
    <DIMENSION_NAME>Measures</DIMENSION_NAME>
    <DIMENSION_UNIQUE_NAME>[Measures]</DIMENSION_UNIQUE_NAME>
    <DIMENSION_TYPE>2</DIMENSION_TYPE>
    <DIMENSION_ORDINAL>0</DIMENSION_ORDINAL>
  </row>
  <row>
    <CATALOG_NAME>FoodMart</CATALOG_NAME>
    <CUBE_NAME>Sales</CUBE_NAME>
    <DIMENSION_NAME>Product</DIMENSION_NAME>
    <DIMENSION_UNIQUE_NAME>[Product]</DIMENSION_UNIQUE_NAME>
    <DIMENSION_TYPE>3</DIMENSION_TYPE>
    <DIMENSION_ORDINAL>1</DIMENSION_ORDINAL>
    <DIMENSION_CARDINALITY>3</DIMENSION_CARDINALITY>
    <DESCRIPTION>SKU hierarchy</DESCRIPTION>
  </row>
</root>`

const SAMPLE_HIERS_XML = `<root>
  <row>
    <CATALOG_NAME>FoodMart</CATALOG_NAME>
    <CUBE_NAME>Sales</CUBE_NAME>
    <DIMENSION_UNIQUE_NAME>[Product]</DIMENSION_UNIQUE_NAME>
    <HIERARCHY_NAME>Product</HIERARCHY_NAME>
    <HIERARCHY_UNIQUE_NAME>[Product]</HIERARCHY_UNIQUE_NAME>
    <HIERARCHY_ORDINAL>1</HIERARCHY_ORDINAL>
    <ALL_MEMBER>[Product].[All Products]</ALL_MEMBER>
  </row>
</root>`

const SAMPLE_LEVELS_XML = `<root>
  <row>
    <CATALOG_NAME>FoodMart</CATALOG_NAME>
    <CUBE_NAME>Sales</CUBE_NAME>
    <DIMENSION_UNIQUE_NAME>[Product]</DIMENSION_UNIQUE_NAME>
    <HIERARCHY_UNIQUE_NAME>[Product]</HIERARCHY_UNIQUE_NAME>
    <LEVEL_NAME>(All)</LEVEL_NAME>
    <LEVEL_UNIQUE_NAME>[Product].[(All)]</LEVEL_UNIQUE_NAME>
    <LEVEL_NUMBER>0</LEVEL_NUMBER>
    <LEVEL_TYPE>1</LEVEL_TYPE>
  </row>
  <row>
    <CATALOG_NAME>FoodMart</CATALOG_NAME>
    <CUBE_NAME>Sales</CUBE_NAME>
    <DIMENSION_UNIQUE_NAME>[Product]</DIMENSION_UNIQUE_NAME>
    <HIERARCHY_UNIQUE_NAME>[Product]</HIERARCHY_UNIQUE_NAME>
    <LEVEL_NAME>Category</LEVEL_NAME>
    <LEVEL_UNIQUE_NAME>[Product].[Category]</LEVEL_UNIQUE_NAME>
    <LEVEL_NUMBER>1</LEVEL_NUMBER>
    <LEVEL_TYPE>0</LEVEL_TYPE>
    <DESCRIPTION>Top-level product category</DESCRIPTION>
  </row>
  <row>
    <CATALOG_NAME>FoodMart</CATALOG_NAME>
    <CUBE_NAME>Sales</CUBE_NAME>
    <DIMENSION_UNIQUE_NAME>[Product]</DIMENSION_UNIQUE_NAME>
    <HIERARCHY_UNIQUE_NAME>[Product]</HIERARCHY_UNIQUE_NAME>
    <LEVEL_NAME>Brand</LEVEL_NAME>
    <LEVEL_UNIQUE_NAME>[Product].[Brand]</LEVEL_UNIQUE_NAME>
    <LEVEL_NUMBER>2</LEVEL_NUMBER>
    <LEVEL_TYPE>0</LEVEL_TYPE>
  </row>
</root>`

test('parseXmlaRowsetRows decodes entities and extracts row fields', () => {
  const rows = parseXmlaRowsetRows(SAMPLE_CUBES_XML)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].CATALOG_NAME, 'FoodMart')
  assert.equal(rows[0].CUBE_NAME, 'Sales')
  assert.equal(rows[0].DESCRIPTION, 'Retail fact sales & margin')
})

test('buildXmlaCatalogsFromRowsets correlates catalogs, cubes, measures, dimensions, hierarchies, and levels', () => {
  const catalogs = buildXmlaCatalogsFromRowsets({
    catalogsXml: SAMPLE_CATALOGS_XML,
    cubesXml: SAMPLE_CUBES_XML,
    measuresXml: SAMPLE_MEASURES_XML,
    dimensionsXml: SAMPLE_DIMS_XML,
    hierarchiesXml: SAMPLE_HIERS_XML,
    levelsXml: SAMPLE_LEVELS_XML,
  })
  assert.equal(catalogs.length, 1)
  assert.equal(catalogs[0].name, 'FoodMart')
  assert.equal(catalogs[0].description, 'FoodMart Sample OLAP Catalog')
  assert.equal(catalogs[0].modifiedDate, '2026-11-01T12:00:00Z')

  const sales = catalogs[0].cubes[0]
  assert.equal(sales.name, 'Sales')
  assert.equal(sales.measures.length, 2)
  assert.equal(sales.measures[0].aggregator, 'sum')
  assert.equal(sales.measures[0].displayFolder, 'Volume')
  assert.equal(sales.measures[0].description, 'Total sold units')
  assert.equal(sales.measures[1].aggregator, 'distinct_count')
  assert.equal(sales.measures[1].visible, false)
  // Pseudo [Measures] dimension excluded from dimensions array
  assert.equal(sales.dimensions.length, 1)
  assert.equal(sales.dimensions[0].name, 'Product')
  assert.equal(sales.dimensions[0].description, 'SKU hierarchy')
  assert.deepEqual(
    sales.dimensions[0].hierarchies[0].levels.map((l) => l.name),
    ['Category', 'Brand'],
  )
  assert.equal(sales.dimensions[0].hierarchies[0].levels[0].description, 'Top-level product category')

  assert.deepEqual(countXmlaCatalogStats(catalogs), {
    catalogs: 1,
    cubes: 1,
    measures: 2,
    dimensions: 1,
  })
})

test('buildXmlaCatalogsFromCubes, tree builder, filtering, and MDX preview generation work cleanly', () => {
  const cubes: CubeMeta[] = [
    {
      name: 'Orders',
      datasource: 'clickhouse_local',
      fact_table: 'dw.fact_orders',
      measures: [
        { name: 'Revenue', column: 'amount', aggregation: 'sum', folder: 'Finance' },
        { name: 'HelperCount', column: 'id', aggregation: 'count', hidden: true },
      ],
      dimensions: [
        {
          name: 'Customer',
          table: 'dw.dim_customer',
          join: { fact_column: 'customer_id', dim_column: 'id', relationship: 'many_to_one' },
          hierarchies: [
            { name: 'Customer', levels: [{ name: 'Segment', column: 'segment' }] },
          ],
        },
      ],
    },
  ]

  const catalogs = buildXmlaCatalogsFromCubes(cubes, 'LocalSchema')
  const treeDefault = buildXmlaTreeNodes(catalogs, { includeHidden: false })
  const ordersNode = treeDefault[0].children[0]
  assert.equal(ordersNode.subtitle, '1M · 1D')

  const filteredMeasures = filterXmlaTreeNodes(treeDefault, 'revenue', 'measures')
  const secMeasures = filteredMeasures[0].children[0].children[0]
  assert.equal(secMeasures.label, 'Measures')
  assert.equal(secMeasures.children[0].label, 'Finance')
  assert.equal(secMeasures.children[0].children[0].label, 'Revenue')

  const mdx = buildXmlaNodeMdxPreview(secMeasures.children[0].children[0])
  assert.match(mdx ?? '', /\[Measures\]\.\[Revenue\]/)
  assert.match(mdx ?? '', /\[Customer\]\.\[Segment\]\.Members/)
  assert.match(mdx ?? '', /FROM \[Orders\]/)
})

test('flattenXmlaVisibleRows, findXmlaNodeById, and findXmlaNodePath compute ARIA hierarchy', () => {
  const catalogs = buildXmlaCatalogsFromRowsets({
    catalogsXml: SAMPLE_CATALOGS_XML,
    cubesXml: SAMPLE_CUBES_XML,
    measuresXml: SAMPLE_MEASURES_XML,
    dimensionsXml: SAMPLE_DIMS_XML,
    hierarchiesXml: SAMPLE_HIERS_XML,
    levelsXml: SAMPLE_LEVELS_XML,
  })
  const tree = buildXmlaTreeNodes(catalogs, { includeHidden: false })
  const expanded = defaultExpandedXmlaIds(tree)
  const rows = flattenXmlaVisibleRows(tree, expanded, false)

  // Default expanded shows: Catalog -> Cube -> Measures section -> Volume folder -> Dimensions section -> Product dim
  assert.equal(rows[0].node.kind, 'catalog')
  assert.equal(rows[0].depth, 0)
  assert.equal(rows[0].setSize, 1)
  assert.equal(rows[0].posInSet, 1)
  assert.equal(rows[0].parentId, null)

  const cubeRow = rows.find((r) => r.node.kind === 'cube')
  assert.ok(cubeRow)
  assert.equal(cubeRow.depth, 1)
  assert.equal(cubeRow.parentId, 'xmla:catalog:FoodMart')

  const measureId = 'xmla:FoodMart:Sales:m:Unit Sales'
  const found = findXmlaNodeById(tree, measureId)
  assert.equal(found?.label, 'Unit Sales')

  const path = findXmlaNodePath(tree, measureId)
  assert.deepEqual(
    path.map((n) => n.kind),
    ['catalog', 'cube', 'section', 'folder', 'measure'],
  )

  const allExpanded = flattenXmlaVisibleRows(tree, new Set(), true)
  assert.ok(allExpanded.some((r) => r.node.id === measureId))
  assert.ok(allExpanded.every((r) => !r.hasChildren || r.expanded))
})

test('getNextXmlaTreeKeyAction handles WAI-ARIA keyboard navigation', () => {
  const catalogs = buildXmlaCatalogsFromRowsets({
    cubesXml: SAMPLE_CUBES_XML,
    measuresXml: SAMPLE_MEASURES_XML,
    dimensionsXml: SAMPLE_DIMS_XML,
    hierarchiesXml: SAMPLE_HIERS_XML,
    levelsXml: SAMPLE_LEVELS_XML,
  })
  const tree = buildXmlaTreeNodes(catalogs, { includeHidden: false })
  const expanded = defaultExpandedXmlaIds(tree)
  const rows = flattenXmlaVisibleRows(tree, expanded, false)

  const firstId = rows[0].node.id
  const lastId = rows[rows.length - 1].node.id
  assert.deepEqual(getNextXmlaTreeKeyAction(rows, expanded, null, 'Home'), {
    type: 'select',
    targetId: firstId,
  })
  assert.deepEqual(getNextXmlaTreeKeyAction(rows, expanded, firstId, 'End'), {
    type: 'select',
    targetId: lastId,
  })
  assert.deepEqual(getNextXmlaTreeKeyAction(rows, expanded, firstId, 'ArrowDown'), {
    type: 'select',
    targetId: rows[1].node.id,
  })
  assert.deepEqual(getNextXmlaTreeKeyAction(rows, expanded, rows[1].node.id, 'ArrowUp'), {
    type: 'select',
    targetId: firstId,
  })

  // ArrowRight on expanded catalog descends into first child (Cube)
  assert.deepEqual(getNextXmlaTreeKeyAction(rows, expanded, firstId, 'ArrowRight'), {
    type: 'select',
    targetId: rows[1].node.id,
  })

  // ArrowRight on collapsed folder expands it
  const folderRow = rows.find((r) => r.node.kind === 'folder')
  assert.ok(folderRow)
  assert.deepEqual(getNextXmlaTreeKeyAction(rows, expanded, folderRow.node.id, 'ArrowRight'), {
    type: 'expand',
    targetId: folderRow.node.id,
  })

  // ArrowLeft on expanded catalog collapses it; on collapsed child jumps to parent
  assert.deepEqual(getNextXmlaTreeKeyAction(rows, expanded, firstId, 'ArrowLeft'), {
    type: 'collapse',
    targetId: firstId,
  })
  assert.deepEqual(getNextXmlaTreeKeyAction(rows, expanded, folderRow.node.id, 'ArrowLeft'), {
    type: 'select',
    targetId: folderRow.parentId,
  })

  // During active search (forceExpand=true), ArrowLeft jumps to parent instead of collapsing
  assert.deepEqual(
    getNextXmlaTreeKeyAction(rows, expanded, rows[1].node.id, 'ArrowLeft', true),
    {
      type: 'select',
      targetId: firstId,
    },
  )

  // Enter / Space activate
  assert.deepEqual(getNextXmlaTreeKeyAction(rows, expanded, rows[1].node.id, 'Enter'), {
    type: 'activate',
    targetId: rows[1].node.id,
  })
  assert.deepEqual(getNextXmlaTreeKeyAction(rows, expanded, rows[1].node.id, ' '), {
    type: 'activate',
    targetId: rows[1].node.id,
  })

  assert.equal(getNextXmlaTreeKeyAction([], expanded, null, 'ArrowDown'), null)
})
