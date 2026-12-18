/**
 * Normalises Kenyan phone numbers to the international format WhatsApp and M-Pesa expect.
 * "0712 345 678", "+254712345678", "712345678" → "254712345678".
 * Numbers that are not recognisably Kenyan are returned as digits only.
 */
export function normalizeKenyanPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`
  if (/^[17]\d{8}$/.test(digits)) return `254${digits}`
  return digits
}

/** Click-to-chat link with an optional pre-filled message. */
export function whatsappHref(phone: string, message?: string): string {
  const base = `https://wa.me/${normalizeKenyanPhone(phone)}`
  return message ? `${base}?text=${encodeURIComponent(message)}` : base
}
