/**
 * Multi-format query result exporters (CSV, JSON, Apache Parquet).
 *
 * Kept dependency-free (no `@/` aliases or DOM globals) so `node --test`
 * verifies every serialized byte directly alongside Vite/Vue.
 */

import { buildCsv } from './csv.ts'

export type QueryExportFormat = 'csv' | 'json' | 'parquet'

export interface QueryExportColumn {
  name: string
  type?: string | null
}

export interface QueryExportPayload {
  filename: string
  mimeType: string
  data: string | Uint8Array
  rowCount: number
}

// ── Parquet Thrift Compact Protocol constants ────────────────────────────────

const PARQUET_MAGIC = [0x50, 0x41, 0x52, 0x31] as const // "PAR1"

const TType = {
  STOP: 0,
  I32: 5,
  I64: 6,
  BINARY: 8,
  LIST: 9,
  STRUCT: 12,
} as const

export const ParquetPhysicalType = {
  BOOLEAN: 0,
  INT32: 1,
  INT64: 2,
  INT96: 3,
  FLOAT: 4,
  DOUBLE: 5,
  BYTE_ARRAY: 6,
} as const

export type ParquetPhysicalTypeCode =
  (typeof ParquetPhysicalType)[keyof typeof ParquetPhysicalType]

const FieldRepetitionType = {
  REQUIRED: 0,
  OPTIONAL: 1,
} as const

const Encoding = {
  PLAIN: 0,
  RLE: 3,
} as const

const CompressionCodec = {
  UNCOMPRESSED: 0,
} as const

const PageType = {
  DATA_PAGE: 0,
} as const

const ConvertedType = {
  UTF8: 0,
} as const

// ── Format helpers ───────────────────────────────────────────────────────────

function sanitizeFilenameSlug(raw: string | undefined): string {
  const cleaned = (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || 'query-result'
}

export function buildExportFilename(
  format: QueryExportFormat,
  cubeName?: string,
  date = new Date(),
): string {
  const slug = sanitizeFilenameSlug(cubeName)
  const stamp = date.toISOString().replace(/[:.]/g, '-').slice(0, 19)
  return `${slug}-${stamp}.${format}`
}

export function dedupeColumnNames(columns: ReadonlyArray<QueryExportColumn>): string[] {
  const counts = new Map<string, number>()
  return columns.map((col, idx) => {
    const base = (col.name ?? '').trim() || `column_${idx + 1}`
    const prev = counts.get(base) ?? 0
    counts.set(base, prev + 1)
    return prev === 0 ? base : `${base}_${prev + 1}`
  })
}

export function buildCsvExport(
  columns: ReadonlyArray<QueryExportColumn>,
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): string {
  return buildCsv([...columns], rows as unknown[][])
}

export function buildJsonExport(
  columns: ReadonlyArray<QueryExportColumn>,
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): string {
  const names = dedupeColumnNames(columns)
  const records = rows.map((row) => {
    const obj: Record<string, unknown> = {}
    for (let i = 0; i < names.length; i++) {
      const val = row[i]
      obj[names[i]] = val === undefined ? null : typeof val === 'bigint' ? val.toString() : val
    }
    return obj
  })
  return JSON.stringify(
    records,
    (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value),
    2,
  )
}

// ── Parquet type inference ───────────────────────────────────────────────────

interface InferredColumn {
  name: string
  physicalType: ParquetPhysicalTypeCode
  isUtf8: boolean
}

function isIntegerHint(typeHint: string): boolean {
  const lower = typeHint.toLowerCase()
  return (
    /(^|[^a-z])(u?int(8|16|32|64)|smallint|bigint|integer)([^a-z]|$)/.test(lower)
  )
}

function isFloatHint(typeHint: string): boolean {
  const lower = typeHint.toLowerCase()
  return /(float|double|decimal|numeric|real)/.test(lower)
}

function isBooleanHint(typeHint: string): boolean {
  const lower = typeHint.toLowerCase()
  return /(bool|boolean)/.test(lower)
}

function isStringHint(typeHint: string): boolean {
  const lower = typeHint.toLowerCase()
  return /(string|varchar|char|text|uuid|date|time|timestamp)/.test(lower)
}

const INT64_MIN = -(1n << 63n)
const INT64_MAX = (1n << 63n) - 1n

function parseExactInt64(value: unknown): bigint | null {
  if (typeof value === 'bigint') {
    return value >= INT64_MIN && value <= INT64_MAX ? value : null
  }
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) ? BigInt(value) : null
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!/^-?\d+$/.test(trimmed)) return null
    try {
      const parsed = BigInt(trimmed)
      return parsed >= INT64_MIN && parsed <= INT64_MAX ? parsed : null
    } catch {
      return null
    }
  }
  return null
}

function inferColumnSpec(
  name: string,
  typeHint: string | null | undefined,
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
  colIndex: number,
): InferredColumn {
  const hint = (typeHint ?? '').trim()
  const nonNullValues: unknown[] = []
  for (const row of rows) {
    const v = row[colIndex]
    if (v !== null && v !== undefined) {
      nonNullValues.push(v)
    }
  }

  if (nonNullValues.length === 0) {
    if (isBooleanHint(hint)) {
      return { name, physicalType: ParquetPhysicalType.BOOLEAN, isUtf8: false }
    }
    if (isIntegerHint(hint)) {
      return { name, physicalType: ParquetPhysicalType.INT64, isUtf8: false }
    }
    if (isFloatHint(hint)) {
      return { name, physicalType: ParquetPhysicalType.DOUBLE, isUtf8: false }
    }
    return { name, physicalType: ParquetPhysicalType.BYTE_ARRAY, isUtf8: true }
  }

  if (nonNullValues.every((v) => typeof v === 'boolean')) {
    return { name, physicalType: ParquetPhysicalType.BOOLEAN, isUtf8: false }
  }

  if (nonNullValues.every((v) => parseExactInt64(v) !== null && typeof v !== 'string')) {
    if (!isFloatHint(hint)) {
      return { name, physicalType: ParquetPhysicalType.INT64, isUtf8: false }
    }
    return { name, physicalType: ParquetPhysicalType.DOUBLE, isUtf8: false }
  }

  const allNumbers = nonNullValues.every(
    (v) => typeof v === 'number' && Number.isFinite(v),
  )
  if (allNumbers) {
    const nums = nonNullValues as number[]
    if (
      !isFloatHint(hint) &&
      nums.every((n) => Number.isSafeInteger(n))
    ) {
      return { name, physicalType: ParquetPhysicalType.INT64, isUtf8: false }
    }
    return { name, physicalType: ParquetPhysicalType.DOUBLE, isUtf8: false }
  }

  // Coerce numeric strings only when an explicit numeric column type hint exists.
  // For integer-hinted columns, keep exact signed 64-bit integer precision via BigInt
  // instead of silently downcasting large IDs (>2^53) to lossy IEEE-754 DOUBLE.
  if (!isStringHint(hint) && (isIntegerHint(hint) || isFloatHint(hint))) {
    if (isIntegerHint(hint) && nonNullValues.every((v) => parseExactInt64(v) !== null)) {
      return { name, physicalType: ParquetPhysicalType.INT64, isUtf8: false }
    }
    if (isFloatHint(hint)) {
      const parsed = nonNullValues.map((v) =>
        typeof v === 'number'
          ? v
          : typeof v === 'string' && v.trim() !== ''
            ? Number(v)
            : Number.NaN,
      )
      if (parsed.every((n) => Number.isFinite(n))) {
        return { name, physicalType: ParquetPhysicalType.DOUBLE, isUtf8: false }
      }
    }
  }

  return { name, physicalType: ParquetPhysicalType.BYTE_ARRAY, isUtf8: true }
}

// ── Byte & Thrift Compact Protocol Writer ────────────────────────────────────

const utf8Encoder = new TextEncoder()

class ByteWriter {
  private buf: Uint8Array
  private len = 0

  constructor(initialCapacity = 256) {
    this.buf = new Uint8Array(initialCapacity)
  }

  private ensure(extra: number): void {
    const needed = this.len + extra
    if (needed <= this.buf.length) return
    let nextCap = this.buf.length * 2
    while (nextCap < needed) nextCap *= 2
    const next = new Uint8Array(nextCap)
    next.set(this.buf.subarray(0, this.len))
    this.buf = next
  }

  writeByte(b: number): void {
    this.ensure(1)
    this.buf[this.len++] = b & 0xff
  }

  writeBytes(bytes: ReadonlyArray<number> | Uint8Array): void {
    this.ensure(bytes.length)
    this.buf.set(bytes, this.len)
    this.len += bytes.length
  }

  writeUint32LE(value: number): void {
    this.ensure(4)
    const view = new DataView(this.buf.buffer, this.buf.byteOffset + this.len, 4)
    view.setUint32(0, value >>> 0, true)
    this.len += 4
  }

  writeInt64LE(value: bigint): void {
    this.ensure(8)
    const view = new DataView(this.buf.buffer, this.buf.byteOffset + this.len, 8)
    view.setBigInt64(0, value, true)
    this.len += 8
  }

  writeFloat64LE(value: number): void {
    this.ensure(8)
    const view = new DataView(this.buf.buffer, this.buf.byteOffset + this.len, 8)
    view.setFloat64(0, value, true)
    this.len += 8
  }

  writeUVarint(n: number | bigint): void {
    let v = typeof n === 'bigint' ? n : BigInt(n >>> 0)
    while (v >= 0x80n) {
      this.writeByte(Number((v & 0x7fn) | 0x80n))
      v >>= 7n
    }
    this.writeByte(Number(v))
  }

  writeZigZagI32(n: number): void {
    const i32 = n | 0
    const zz = ((i32 << 1) ^ (i32 >> 31)) >>> 0
    this.writeUVarint(zz)
  }

  writeZigZagI64(n: bigint): void {
    const zz = (n << 1n) ^ (n >> 63n)
    this.writeUVarint(BigInt.asUintN(64, zz))
  }

  toUint8Array(): Uint8Array {
    return this.buf.slice(0, this.len)
  }
}

class CompactThriftWriter {
  readonly raw = new ByteWriter(128)
  private lastFieldIdStack: number[] = [0]

  beginStruct(): void {
    this.lastFieldIdStack.push(0)
  }

  endStruct(): void {
    this.raw.writeByte(TType.STOP)
    this.lastFieldIdStack.pop()
  }

  private writeFieldHeader(fieldId: number, typeId: number): void {
    const lastId = this.lastFieldIdStack[this.lastFieldIdStack.length - 1]
    const delta = fieldId - lastId
    if (delta > 0 && delta <= 15) {
      this.raw.writeByte((delta << 4) | typeId)
    } else {
      this.raw.writeByte(typeId)
      this.raw.writeZigZagI32(fieldId)
    }
    this.lastFieldIdStack[this.lastFieldIdStack.length - 1] = fieldId
  }

  writeFieldI32(fieldId: number, value: number): void {
    this.writeFieldHeader(fieldId, TType.I32)
    this.raw.writeZigZagI32(value)
  }

  writeFieldI64(fieldId: number, value: number | bigint): void {
    this.writeFieldHeader(fieldId, TType.I64)
    this.raw.writeZigZagI64(typeof value === 'bigint' ? value : BigInt(Math.trunc(value)))
  }

  writeFieldString(fieldId: number, value: string): void {
    this.writeFieldHeader(fieldId, TType.BINARY)
    const encoded = utf8Encoder.encode(value)
    this.raw.writeUVarint(encoded.length)
    this.raw.writeBytes(encoded)
  }

  writeFieldStruct(fieldId: number, fn: () => void): void {
    this.writeFieldHeader(fieldId, TType.STRUCT)
    this.beginStruct()
    fn()
    this.endStruct()
  }

  writeFieldList(fieldId: number, elemType: number, count: number, fn: () => void): void {
    this.writeFieldHeader(fieldId, TType.LIST)
    if (count < 15) {
      this.raw.writeByte((count << 4) | elemType)
    } else {
      this.raw.writeByte(0xf0 | elemType)
      this.raw.writeUVarint(count)
    }
    fn()
  }

  writeStringValue(value: string): void {
    const encoded = utf8Encoder.encode(value)
    this.raw.writeUVarint(encoded.length)
    this.raw.writeBytes(encoded)
  }

  toUint8Array(): Uint8Array {
    return this.raw.toUint8Array()
  }
}

// ── Parquet Column Page & File Serializer ────────────────────────────────────

function encodeDefinitionLevelsRle(levels: ReadonlyArray<0 | 1>): Uint8Array {
  const payload = new ByteWriter(Math.max(8, levels.length))
  let i = 0
  while (i < levels.length) {
    const bit = levels[i]
    let run = 1
    while (i + run < levels.length && levels[i + run] === bit) {
      run++
    }
    // RLE run header: (count << 1) | 0; bit_width=1 -> 1 value byte
    payload.writeUVarint(run << 1)
    payload.writeByte(bit)
    i += run
  }
  const encodedBody = payload.toUint8Array()
  const framed = new ByteWriter(4 + encodedBody.length)
  framed.writeUint32LE(encodedBody.length)
  framed.writeBytes(encodedBody)
  return framed.toUint8Array()
}

function encodePlainValues(
  spec: InferredColumn,
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
  colIndex: number,
): { defLevels: Array<0 | 1>; plainBytes: Uint8Array } {
  const defLevels: Array<0 | 1> = []
  const valuesWriter = new ByteWriter(Math.max(16, rows.length * 8))

  let boolByte = 0
  let boolBit = 0

  for (const row of rows) {
    const raw = row[colIndex]
    if (raw === null || raw === undefined) {
      defLevels.push(0)
      continue
    }
    defLevels.push(1)

    switch (spec.physicalType) {
      case ParquetPhysicalType.BOOLEAN: {
        const truthy = raw === true || raw === 'true' || raw === 1
        if (truthy) {
          boolByte |= 1 << boolBit
        }
        boolBit++
        if (boolBit === 8) {
          valuesWriter.writeByte(boolByte)
          boolByte = 0
          boolBit = 0
        }
        break
      }
      case ParquetPhysicalType.INT64: {
        const exact = parseExactInt64(raw)
        if (exact !== null) {
          valuesWriter.writeInt64LE(exact)
        } else {
          const num = typeof raw === 'number' ? raw : Number(raw)
          valuesWriter.writeInt64LE(BigInt(Math.trunc(num)))
        }
        break
      }
      case ParquetPhysicalType.DOUBLE: {
        const num = typeof raw === 'number' ? raw : Number(raw)
        valuesWriter.writeFloat64LE(num)
        break
      }
      case ParquetPhysicalType.BYTE_ARRAY:
      default: {
        const text =
          typeof raw === 'object' ? JSON.stringify(raw) : String(raw)
        const encoded = utf8Encoder.encode(text)
        valuesWriter.writeUint32LE(encoded.length)
        valuesWriter.writeBytes(encoded)
        break
      }
    }
  }

  if (spec.physicalType === ParquetPhysicalType.BOOLEAN && boolBit > 0) {
    valuesWriter.writeByte(boolByte)
  }

  return { defLevels, plainBytes: valuesWriter.toUint8Array() }
}

function encodePageHeader(numValues: number, pageByteSize: number): Uint8Array {
  const tw = new CompactThriftWriter()
  tw.beginStruct()
  tw.writeFieldI32(1, PageType.DATA_PAGE)
  tw.writeFieldI32(2, pageByteSize)
  tw.writeFieldI32(3, pageByteSize)
  tw.writeFieldStruct(5, () => {
    tw.writeFieldI32(1, numValues)
    tw.writeFieldI32(2, Encoding.PLAIN)
    tw.writeFieldI32(3, Encoding.RLE)
    tw.writeFieldI32(4, Encoding.RLE)
  })
  tw.endStruct()
  return tw.toUint8Array()
}

interface EncodedChunkMeta {
  spec: InferredColumn
  dataPageOffset: number
  totalSize: number
  numValues: number
}

function encodeFileMetaData(
  specs: ReadonlyArray<InferredColumn>,
  numRows: number,
  chunks: ReadonlyArray<EncodedChunkMeta>,
): Uint8Array {
  const tw = new CompactThriftWriter()
  tw.beginStruct()
  tw.writeFieldI32(1, 1) // version = 1

  // Field 2: schema (root group element + N leaf columns)
  tw.writeFieldList(2, TType.STRUCT, 1 + specs.length, () => {
    tw.beginStruct()
    tw.writeFieldString(4, 'schema')
    tw.writeFieldI32(5, specs.length)
    tw.endStruct()

    for (const col of specs) {
      tw.beginStruct()
      tw.writeFieldI32(1, col.physicalType)
      tw.writeFieldI32(3, FieldRepetitionType.OPTIONAL)
      tw.writeFieldString(4, col.name)
      if (col.isUtf8) {
        tw.writeFieldI32(6, ConvertedType.UTF8)
      }
      tw.endStruct()
    }
  })

  tw.writeFieldI64(3, numRows)

  // Field 4: row_groups
  const rowGroupCount = numRows > 0 && chunks.length > 0 ? 1 : 0
  tw.writeFieldList(4, TType.STRUCT, rowGroupCount, () => {
    if (rowGroupCount === 0) return
    const totalByteSize = chunks.reduce((sum, ch) => sum + ch.totalSize, 0)
    tw.beginStruct()
    tw.writeFieldList(1, TType.STRUCT, chunks.length, () => {
      for (const ch of chunks) {
        tw.beginStruct()
        tw.writeFieldI64(2, ch.dataPageOffset)
        tw.writeFieldStruct(3, () => {
          tw.writeFieldI32(1, ch.spec.physicalType)
          tw.writeFieldList(2, TType.I32, 2, () => {
            tw.raw.writeZigZagI32(Encoding.PLAIN)
            tw.raw.writeZigZagI32(Encoding.RLE)
          })
          tw.writeFieldList(3, TType.BINARY, 1, () => {
            tw.writeStringValue(ch.spec.name)
          })
          tw.writeFieldI32(4, CompressionCodec.UNCOMPRESSED)
          tw.writeFieldI64(5, ch.numValues)
          tw.writeFieldI64(6, ch.totalSize)
          tw.writeFieldI64(7, ch.totalSize)
          tw.writeFieldI64(9, ch.dataPageOffset)
        })
        tw.endStruct()
      }
    })
    tw.writeFieldI64(2, totalByteSize)
    tw.writeFieldI64(3, numRows)
    tw.endStruct()
  })

  tw.writeFieldString(6, 'OLAP Reaver Studio')
  tw.endStruct()
  return tw.toUint8Array()
}

/**
 * Serialize tabular query results into an Apache Parquet v1 binary file
 * (`PAR1` header + uncompressed `PLAIN` column data pages + `FileMetaData` +
 * 4-byte footer length + `PAR1` trailer).
 */
export function buildParquetBytes(
  columns: ReadonlyArray<QueryExportColumn>,
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): Uint8Array {
  const uniqueNames = dedupeColumnNames(columns)
  const specs: InferredColumn[] = uniqueNames.map((name, idx) =>
    inferColumnSpec(name, columns[idx]?.type, rows, idx),
  )

  const file = new ByteWriter(512 + rows.length * Math.max(1, specs.length) * 16)
  file.writeBytes(PARQUET_MAGIC)

  let cursor = PARQUET_MAGIC.length
  const chunks: EncodedChunkMeta[] = []

  if (rows.length > 0 && specs.length > 0) {
    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i]
      const { defLevels, plainBytes } = encodePlainValues(spec, rows, i)
      const defBytes = encodeDefinitionLevelsRle(defLevels)
      const pagePayloadSize = defBytes.length + plainBytes.length
      const pageHeader = encodePageHeader(rows.length, pagePayloadSize)

      const dataPageOffset = cursor
      file.writeBytes(pageHeader)
      file.writeBytes(defBytes)
      file.writeBytes(plainBytes)

      const totalSize = pageHeader.length + pagePayloadSize
      cursor += totalSize
      chunks.push({
        spec,
        dataPageOffset,
        totalSize,
        numValues: rows.length,
      })
    }
  }

  const footer = encodeFileMetaData(specs, rows.length, chunks)
  file.writeBytes(footer)
  file.writeUint32LE(footer.length)
  file.writeBytes(PARQUET_MAGIC)

  return file.toUint8Array()
}

export function buildQueryExportPayload(
  format: QueryExportFormat,
  columns: ReadonlyArray<QueryExportColumn>,
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
  options: { cubeName?: string; date?: Date } = {},
): QueryExportPayload {
  const filename = buildExportFilename(format, options.cubeName, options.date)
  switch (format) {
    case 'csv':
      return {
        filename,
        mimeType: 'text/csv;charset=utf-8',
        data: buildCsvExport(columns, rows),
        rowCount: rows.length,
      }
    case 'json':
      return {
        filename,
        mimeType: 'application/json;charset=utf-8',
        data: buildJsonExport(columns, rows),
        rowCount: rows.length,
      }
    case 'parquet':
      return {
        filename,
        mimeType: 'application/vnd.apache.parquet',
        data: buildParquetBytes(columns, rows),
        rowCount: rows.length,
      }
  }
}
