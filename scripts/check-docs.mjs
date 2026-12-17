#!/usr/bin/env node
/**
 * Fast structural verifier for the mdBook documentation tree (`docs/book.toml`
 * + `docs/src/SUMMARY.md` + relative chapter links). Runs in Node without
 * requiring Rust or `mdbook` binaries, making it ideal for fast local and CI gates.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const docsRoot = join(repoRoot, 'docs')
const bookTomlPath = join(docsRoot, 'book.toml')
const srcRoot = join(docsRoot, 'src')
const summaryPath = join(srcRoot, 'SUMMARY.md')

const errors = []

if (!existsSync(bookTomlPath)) {
  errors.push('Missing docs/book.toml')
} else {
  const toml = readFileSync(bookTomlPath, 'utf8')
  if (!/src\s*=\s*"src"/.test(toml)) {
    errors.push('docs/book.toml must declare src = "src"')
  }
}

if (!existsSync(summaryPath)) {
  errors.push('Missing docs/src/SUMMARY.md')
} else {
  const summary = readFileSync(summaryPath, 'utf8')
  const chapterLinkRe = /\[[^\]]+\]\(([^)]+\.md)\)/g
  const chapters = []
  for (const m of summary.matchAll(chapterLinkRe)) {
    chapters.push(m[1])
  }

  if (chapters.length === 0) {
    errors.push('docs/src/SUMMARY.md contains no chapter markdown links')
  }

  for (const rel of chapters) {
    const abs = resolve(srcRoot, rel)
    if (!existsSync(abs)) {
      errors.push(`SUMMARY.md references missing chapter: docs/src/${rel}`)
      continue
    }

    // Verify all internal relative markdown links inside the chapter resolve cleanly
    const content = readFileSync(abs, 'utf8')
    // Strip fenced code blocks before scanning markdown links
    const withoutCode = content.replace(/```[\s\S]*?```/g, '')
    const linkRe = /\[[^\]]+\]\(([^)\s]+?)(?:\s+"[^"]*")?\)/g
    for (const lm of withoutCode.matchAll(linkRe)) {
      const rawTarget = lm[1]
      if (
        !rawTarget ||
        rawTarget.startsWith('#') ||
        rawTarget.startsWith('http://') ||
        rawTarget.startsWith('https://') ||
        rawTarget.startsWith('mailto:') ||
        // Build-time rustdoc output mounted into target/book/api/
        rawTarget.includes('/api/') ||
        rawTarget.startsWith('../api/')
      ) {
        continue
      }
      const cleanPath = rawTarget.split('#')[0]
      if (!cleanPath) continue
      const targetAbs = resolve(dirname(abs), cleanPath)
      if (!existsSync(targetAbs)) {
        errors.push(`Broken link in docs/src/${rel}: (${rawTarget})`)
      }
    }
  }
}

if (errors.length > 0) {
  console.error('Documentation check failed:')
  for (const err of errors) {
    console.error(`  - ${err}`)
  }
  process.exit(1)
}

console.log('Documentation check passed: book.toml, SUMMARY.md, chapters, and relative links verified.')
