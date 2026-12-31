import { formatPhone, paymentMethodLabels } from '#/lib/order'
import { formatKes, site } from '#/lib/site'

import type { PaymentMethod } from '#/lib/order'

/** The owner is told when a product falls to this many bottles or fewer. */
export const LOW_STOCK_LEVEL = 5

/**
 * Emails the owner through Resend. It never throws: an order must go through
 * even when an email cannot be sent. Without the email settings it does nothing.
 *
 * Plain text on purpose, so nothing a customer types can act as HTML.
 */
async function emailOwner(subject: string, lines: Array<string>) {
  const key = process.env.RESEND_API_KEY
  const from = process.env.EMAIL_FROM
  const to = process.env.ADMIN_EMAIL
  if (!key || !from || !to) return

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ from, to, subject, text: lines.join('\n') }),
      // The customer is waiting for this request, so don't wait long.
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) {
      console.error(`Email not sent: Resend answered ${response.status}`)
    }
  } catch (error) {
    console.error(
      'Email not sent:',
      error instanceof Error ? error.name : 'unknown error',
    )
  }
}

/**
 * Where to go in the admin. Links only to the configured SITE_URL, never to the
 * address of the request: a visitor can fake that, and it would put a link to
 * someone else's sign-in page in the owner's inbox.
 */
function adminLink(path: string, fallback: string) {
  const origin = process.env.SITE_URL?.trim().replace(/\/+$/, '')
  return origin ? `${origin}${path}` : fallback
}

export function emailPaymentSubmitted(order: {
  id: number
  orderNumber: string
  customerName: string
  phone: string
  totalKes: number
  paymentMethod: PaymentMethod
  mpesaCode: string
}) {
  return emailOwner(`Check payment for order ${order.orderNumber}`, [
    'A customer has sent an M-PESA code. Check that the money arrived, then confirm the payment in the admin.',
    '',
    `Order: ${order.orderNumber}`,
    `M-PESA code: ${order.mpesaCode}`,
    `Amount to expect: ${formatKes(order.totalKes)}`,
    `Paid by: ${paymentMethodLabels[order.paymentMethod]}`,
    `Customer: ${order.customerName}`,
    `Phone: ${formatPhone(order.phone)}`,
    '',
    adminLink(`/admin/orders/${order.id}`, 'Open it in Admin → Orders.'),
  ])
}

export type StockChange = { name: string; before: number; after: number }

/**
 * True only for the sale that takes a product to the low level, or to zero, so
 * the owner gets one email for each and not one for every sale in between.
 */
export function needsStockAlert({ before, after }: StockChange) {
  return (
    (before > LOW_STOCK_LEVEL && after <= LOW_STOCK_LEVEL) ||
    (before > 0 && after === 0)
  )
}

export async function emailLowStock(changes: Array<StockChange>) {
  const low = changes.filter(needsStockAlert)
  if (low.length === 0) return
  const soldOut = low.some((change) => change.after === 0)
  await emailOwner(
    `${soldOut ? 'Out of stock' : 'Low stock'} at ${site.name}`,
    [
      'An order has just brought these products down:',
      '',
      ...low.map(({ name, after }) =>
        after === 0 ? `- ${name}: out of stock` : `- ${name}: ${after} left`,
      ),
      '',
      adminLink('/admin/products', 'Update the stock in Admin → Products.'),
    ],
  )
}
