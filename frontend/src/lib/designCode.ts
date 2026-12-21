/** A saved design's code: 12 random letters and digits (about 71 bits), made here in the browser so
 *  the WhatsApp message and the share sheet can carry /d/<code>/ the moment they open. The design is
 *  saved under it at the same time (lib/designs.ts). Unguessable, so a design is only seen by
 *  whoever its owner sends the link to. */

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

export function newCode(random: (n: number) => ArrayLike<number> = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  let out = ''
  while (out.length < 12) {
    for (const b of Array.from(random(16))) {
      // 248 = 4 × 62: skipping 248–255 keeps every character equally likely.
      if (b < 248 && out.length < 12) out += ABC[b % 62]
    }
  }
  return out
}

export const designPath = (code: string) => `/d/${code}/`
