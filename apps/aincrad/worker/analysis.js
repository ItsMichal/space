// Reading the AI analysis of an interview log.

/**
 * The numbered or bulleted lines under the analysis's "Fix next" heading, without list markers or markdown.
 * @param {string} text
 * @returns {string[]}
 */
export function fixNext(text) {
  const lines = String(text || '').split('\n')
  const at = lines.findIndex((l) => /^[#*\s]*fix next\b/i.test(l))
  if (at < 0) return []
  const out = []
  for (const raw of lines.slice(at + 1)) {
    const l = raw.trim()
    if (!l) {
      if (out.length) break
      continue
    }
    const m = l.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/)
    if (!m) break
    out.push(m[1].replace(/\*\*|__|`/g, '').trim())
  }
  return out.slice(0, 5)
}
