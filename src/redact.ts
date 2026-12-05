/**
 * Deterministic redaction applied to event text before it reaches the compiler
 * or disk (ADR-0018). Rule-based on purpose: secret shapes are regular, and a
 * rule list is auditable and reproducible where an LLM pass is not.
 * @module ./redact.ts
 */

interface Rule {
  kind: string
  re: RegExp
}

const RULES: Rule[] = [
  { kind: 'private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { kind: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { kind: 'api-key', re: /\bsk-[A-Za-z0-9_-]{16,}\b/g },
  { kind: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g },
  { kind: 'aws-key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { kind: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { kind: 'bearer', re: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi },
  {
    kind: 'assigned-secret',
    // key/secret/token/password assigned to a value, e.g. `password: hunter2` or `API_KEY="..."`
    re: /\b(api[_-]?key|apikey|access[_-]?key|private[_-]?key|secret|access[_-]?token|auth[_-]?token|token|password|passwd|pwd|key)\b(\s*[:=]\s*)(["']?)[^\s"',;)}\]]{6,}\3/gi,
  },
]

/** Redact every known secret shape in `text`, replacing each hit with `[REDACTED:<kind>]`. */
export function redact(text: string): string {
  let out = text
  for (const rule of RULES) {
    out = out.replace(rule.re, () => `[REDACTED:${rule.kind}]`)
  }
  return out
}

/** True when `text` still contains something that looks like a secret. */
export function hasSecretShape(text: string): boolean {
  return RULES.some((rule) => {
    rule.re.lastIndex = 0
    return rule.re.test(text)
  })
}
