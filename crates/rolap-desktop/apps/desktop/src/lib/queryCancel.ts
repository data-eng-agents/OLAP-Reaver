/**
 * Pure helpers for matching an in-flight MDX tab against active server queries
 * so cancelling in the Query Console also aborts the running backend query.
 *
 * Kept dependency-free of `@/` aliases so `node --test` executes natively.
 */

export interface ActiveServerQueryCandidate {
  request_id?: string
  requestId?: string
  cube?: string
  elapsed_ms?: number
  elapsedMs?: number
}

/**
 * Extract the target cube name from an MDX statement's `FROM` clause.
 * Handles `[Sales]`, `[FoodMart].[Sales]`, unbracketed `Sales`, and leading comments.
 */
export function extractMdxCubeName(mdx: string): string | null {
  if (!mdx || typeof mdx !== 'string') return null
  const stripped = mdx
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/\/\/[^\r\n]*/g, ' ')

  const bracketed = stripped.match(
    /\bFROM\s+(?:\[[^\]]+\]\s*\.\s*)*\[([^\]]+)\]/i,
  )
  if (bracketed?.[1]?.trim()) {
    return bracketed[1].trim()
  }

  const bare = stripped.match(/\bFROM\s+([A-Za-z_][A-Za-z0-9_]*)\b/i)
  if (bare?.[1]?.trim()) {
    return bare[1].trim()
  }
  return null
}

/**
 * Pick the best server `request_id` to cancel for a running console MDX query.
 *
 * Strategy:
 * 1. Filter to candidates with a non-empty `request_id` / `requestId`.
 * 2. If `FROM [Cube]` is known, prefer candidates whose `cube` matches (case-insensitive),
 *    ordered by smallest `elapsed_ms` (most recently submitted).
 * 3. Otherwise, only fall back when there is a single unambiguous active request.
 */
export function pickActiveRequestForMdx(
  active: ReadonlyArray<ActiveServerQueryCandidate> | null | undefined,
  mdx: string,
): string | null {
  if (!Array.isArray(active) || active.length === 0) return null

  const normalized = active
    .map((q) => ({
      requestId: String(q?.requestId ?? q?.request_id ?? '').trim(),
      cube: String(q?.cube ?? '').trim().toLowerCase(),
      elapsedMs: Number(q?.elapsedMs ?? q?.elapsed_ms ?? Number.MAX_SAFE_INTEGER),
    }))
    .filter((q) => q.requestId.length > 0)

  if (normalized.length === 0) return null

  const cubeName = extractMdxCubeName(mdx)?.toLowerCase() ?? null
  if (cubeName) {
    const matches = normalized
      .filter((q) => q.cube === cubeName)
      .sort((a, b) => a.elapsedMs - b.elapsedMs)
    if (matches.length > 0) {
      return matches[0].requestId
    }
  }

  if (normalized.length === 1) {
    return normalized[0].requestId
  }

  return null
}
