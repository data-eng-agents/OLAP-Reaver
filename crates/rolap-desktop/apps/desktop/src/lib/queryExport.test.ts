import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ParquetPhysicalType,
  buildExportFilename,
  buildJsonExport,
  buildParquetBytes,
  buildQueryExportPayload,
  dedupeColumnNames,
} from './queryExport.ts'

// ── Minimal Apache Parquet Thrift Compact Protocol Reader for verification ───

class CompactReader {
  private pos = 0
  private readonly bytes: Uint8Array
  private readonly decoder = new TextDecoder()

  constructor(bytes: Uint8Array, offset = 0) {
    this.bytes = bytes
    this.pos = offset
  }

  get offset(): number {
    return this.pos
  }

  readByte(): number {
    return this.bytes[this.pos++]
  }

  readUVarint(): bigint {
    let result = 0n
    let shift = 0n
    while (true) {
      const b = BigInt(this.readByte())
      result |= (b & 0x7fn) << shift
      if ((b & 0x80n) === 0n) return result
      shift += 7n
    }
  }

  readZigZagI32(): number {
    const n = Number(this.readUVarint())
    return (n >>> 1) ^ -(n & 1)
  }

  readZigZagI64(): bigint {
    const n = this.readUVarint()
    return (n >> 1n) ^ -(n & 1n)
  }

  readString(): string {
    const len = Number(this.readUVarint())
    const slice = this.bytes.subarray(this.pos, this.pos + len)
    this.pos += len
    return this.decoder.decode(slice)
  }

  readStruct(onField: (fieldId: number, typeId: number) => void): void {
    let lastId = 0
    while (true) {
      const header = this.readByte()
      if (header === 0) break
      const delta = (header >> 4) & 0x0f
      const typeId = header & 0x0f
      const fieldId = delta !== 0 ? lastId + delta : this.readZigZagI32()
      lastId = fieldId
      onField(fieldId, typeId)
    }
  }

  readList(onElement: (index: number, elemType: number) => void): void {
    const header = this.readByte()
    const hi = (header >> 4) & 0x0f
    const elemType = header & 0x0f
    const count = hi === 15 ? Number(this.readUVarint()) : hi
    for (let i = 0; i < count; i++) {
      onElement(i, elemType)
    }
  }
}

function decodeRleDefLevels(bytes: Uint8Array, start: number, totalValues: number): {
  levels: number[]
  nextOffset: number
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const byteLen = view.getUint32(start, true)
  const end = start + 4 + byteLen
  const reader = new CompactReader(bytes, start + 4)
  const levels: number[] = []
  while (reader.offset < end && levels.length < totalValues) {
    const header = Number(reader.readUVarint())
    assert.equal(header & 1, 0, 'expected RLE repeat run')
    const count = header >>> 1
    const val = reader.readByte()
    for (let i = 0; i < count && levels.length < totalValues; i++) {
      levels.push(val)
    }
  }
  return { levels, nextOffset: end }
}

test('dedupeColumnNames handles blanks and duplicate headers deterministically', () => {
  assert.deepEqual(
    dedupeColumnNames([{ name: 'Brand' }, { name: 'Brand' }, { name: '  ' }]),
    ['Brand', 'Brand_2', 'column_3'],
  )
})

test('buildExportFilename normalizes cube slug and extension', () => {
  const name = buildExportFilename(
    'parquet',
    'Sales & Revenue',
    new Date('2026-12-17T10:15:30.000Z'),
  )
  assert.equal(name, 'sales-revenue-2026-12-17T10-15-30.parquet')
})

test('buildJsonExport preserves types, nulls, and deduplicated keys', () => {
  const json = buildJsonExport(
    [
      { name: 'Brand', type: 'String' },
      { name: 'Units', type: 'Int64' },
      { name: 'Margin', type: 'Float64' },
      { name: 'Active', type: 'Bool' },
    ],
    [
      ['Acme', 42, 0.25, true],
      ['Beta', null, undefined, false],
    ],
  )
  assert.deepEqual(JSON.parse(json), [
    { Brand: 'Acme', Units: 42, Margin: 0.25, Active: true },
    { Brand: 'Beta', Units: null, Margin: null, Active: false },
  ])
})

test('buildQueryExportPayload produces formula-safe CSV', () => {
  const out = buildQueryExportPayload(
    'csv',
    [{ name: 'Brand' }, { name: 'Unit Sales' }],
    [['=HYPERLINK("bad")', 120]],
    { cubeName: 'Sales' },
  )
  assert.equal(out.mimeType, 'text/csv;charset=utf-8')
  assert.match(out.filename, /^sales-.*\.csv$/)
  assert.equal(typeof out.data, 'string')
  assert.equal(out.data, '"Brand","Unit Sales"\n"\'=HYPERLINK(""bad"")","120"')
})

test('buildParquetBytes writes valid PAR1 header, footer metadata, and round-trips typed columns with nulls', () => {
  const cols = [
    { name: 'Brand', type: 'String' },
    { name: 'Unit_Sales', type: 'Int64' },
    { name: 'Margin', type: 'Float64' },
    { name: 'Flagship', type: 'Boolean' },
  ]
  const rows = [
    ['Buchanan', 100, 12.5, true],
    ['Club', null, 8.25, false],
    ['Washington', 250, null, true],
  ]

  const bytes = buildParquetBytes(cols, rows)
  const ascii = new TextDecoder()
  assert.equal(ascii.decode(bytes.subarray(0, 4)), 'PAR1')
  assert.equal(ascii.decode(bytes.subarray(bytes.length - 4)), 'PAR1')

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const footerLen = dv.getUint32(bytes.length - 8, true)
  const footerStart = bytes.length - 8 - footerLen
  assert.ok(footerStart > 4)

  const reader = new CompactReader(bytes, footerStart)
  let version = 0
  let numRows = -1n
  let createdBy = ''
  const schema: Array<{ name: string; type?: number; numChildren?: number }> = []
  const chunks: Array<{ type: number; dataPageOffset: number; numValues: number }> = []

  reader.readStruct((fieldId) => {
    if (fieldId === 1) version = reader.readZigZagI32()
    else if (fieldId === 2) {
      reader.readList(() => {
        const el: { name: string; type?: number; numChildren?: number } = { name: '' }
        reader.readStruct((sf) => {
          if (sf === 1) el.type = reader.readZigZagI32()
          else if (sf === 3) reader.readZigZagI32()
          else if (sf === 4) el.name = reader.readString()
          else if (sf === 5) el.numChildren = reader.readZigZagI32()
          else if (sf === 6) reader.readZigZagI32()
        })
        schema.push(el)
      })
    } else if (fieldId === 3) numRows = reader.readZigZagI64()
    else if (fieldId === 4) {
      reader.readList(() => {
        reader.readStruct((rgField) => {
          if (rgField === 1) {
            reader.readList(() => {
              let dataPageOffset = 0
              let colType = -1
              let numValues = 0
              reader.readStruct((ccField) => {
                if (ccField === 2) reader.readZigZagI64()
                else if (ccField === 3) {
                  reader.readStruct((mField) => {
                    if (mField === 1) colType = reader.readZigZagI32()
                    else if (mField === 2) reader.readList(() => { reader.readZigZagI32() })
                    else if (mField === 3) reader.readList(() => { reader.readString() })
                    else if (mField === 4) reader.readZigZagI32()
                    else if (mField === 5) numValues = Number(reader.readZigZagI64())
                    else if (mField === 6 || mField === 7) reader.readZigZagI64()
                    else if (mField === 9) dataPageOffset = Number(reader.readZigZagI64())
                  })
                }
              })
              chunks.push({ type: colType, dataPageOffset, numValues })
            })
          } else if (rgField === 2 || rgField === 3) {
            reader.readZigZagI64()
          }
        })
      })
    } else if (fieldId === 6) {
      createdBy = reader.readString()
    }
  })

  assert.equal(version, 1)
  assert.equal(numRows, 3n)
  assert.equal(createdBy, 'OLAP Reaver Studio')
  assert.equal(schema.length, 5)
  assert.equal(schema[0].name, 'schema')
  assert.equal(schema[0].numChildren, 4)
  assert.equal(schema[1].type, ParquetPhysicalType.BYTE_ARRAY)
  assert.equal(schema[2].type, ParquetPhysicalType.INT64)
  assert.equal(schema[3].type, ParquetPhysicalType.DOUBLE)
  assert.equal(schema[4].type, ParquetPhysicalType.BOOLEAN)
  assert.equal(chunks.length, 4)

  // Decode INT64 column chunk (#1) including null definition level check
  const intChunk = chunks[1]
  const pageReader = new CompactReader(bytes, intChunk.dataPageOffset)
  let pageNumValues = 0
  pageReader.readStruct((f) => {
    if (f === 1 || f === 2 || f === 3) pageReader.readZigZagI32()
    else if (f === 5) {
      pageReader.readStruct((df) => {
        if (df === 1) pageNumValues = pageReader.readZigZagI32()
        else pageReader.readZigZagI32()
      })
    }
  })
  assert.equal(pageNumValues, 3)
  const { levels, nextOffset } = decodeRleDefLevels(bytes, pageReader.offset, 3)
  assert.deepEqual(levels, [1, 0, 1])
  assert.equal(dv.getBigInt64(nextOffset, true), 100n)
  assert.equal(dv.getBigInt64(nextOffset + 8, true), 250n)

  // Decode BOOLEAN column chunk (#3)
  const boolChunk = chunks[3]
  const boolPageReader = new CompactReader(bytes, boolChunk.dataPageOffset)
  boolPageReader.readStruct((f) => {
    if (f === 1 || f === 2 || f === 3) boolPageReader.readZigZagI32()
    else if (f === 5) {
      boolPageReader.readStruct(() => {
        boolPageReader.readZigZagI32()
      })
    }
  })
  const boolDefs = decodeRleDefLevels(bytes, boolPageReader.offset, 3)
  assert.deepEqual(boolDefs.levels, [1, 1, 1])
  // LSB-first bits: true (1), false (0), true (1) => 0b101 = 5
  assert.equal(bytes[boolDefs.nextOffset], 0b101)
})

test('buildParquetBytes handles 0-row results cleanly', () => {
  const bytes = buildParquetBytes([{ name: 'Brand', type: 'String' }], [])
  const ascii = new TextDecoder()
  assert.equal(ascii.decode(bytes.subarray(0, 4)), 'PAR1')
  assert.equal(ascii.decode(bytes.subarray(bytes.length - 4)), 'PAR1')
  assert.ok(bytes.length > 16)
})

test('buildJsonExport and buildParquetBytes preserve exact 64-bit integer precision', () => {
  const bigStr = '9007199254740993'
  const bigVal = 9007199254740995n
  const json = buildJsonExport(
    [
      { name: 'id_str', type: 'Int64' },
      { name: 'id_big', type: 'BigInt' },
    ],
    [[bigStr, bigVal]],
  )
  assert.deepEqual(JSON.parse(json), [{ id_str: bigStr, id_big: '9007199254740995' }])

  const bytes = buildParquetBytes(
    [{ name: 'snowflake_id', type: 'BIGINT' }],
    [[bigStr], [bigVal]],
  )
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const pageReader = new CompactReader(bytes, 4)
  pageReader.readStruct((f) => {
    if (f === 1 || f === 2 || f === 3) pageReader.readZigZagI32()
    else if (f === 5) {
      pageReader.readStruct(() => {
        pageReader.readZigZagI32()
      })
    }
  })
  const { levels, nextOffset } = decodeRleDefLevels(bytes, pageReader.offset, 2)
  assert.deepEqual(levels, [1, 1])
  assert.equal(dv.getBigInt64(nextOffset, true), 9007199254740993n)
  assert.equal(dv.getBigInt64(nextOffset + 8, true), 9007199254740995n)
})
