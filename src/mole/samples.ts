/** Made-up changes for demo mode, in the style of the work the three demo agents do. */
import { parseDiff, type Line } from './plant.ts';

export interface Sample {
  /** Demo session whose agent wrote it. */
  by: 'demo-frontend' | 'demo-backend' | 'demo-qa';
  file: string;
  title: string;
  /** What the agent was asked for: enough to judge every line by. */
  asked: string;
  /** Number of the first line. */
  from: number;
  lines: Line[];
}

const sample = (by: Sample['by'], file: string, title: string, asked: string, from: number, diff: string): Sample => ({ by, file, title, asked, from, lines: parseDiff(diff) });

export const SAMPLES: readonly Sample[] = [
  sample('demo-frontend', 'src/checkout/total.ts', 'Free delivery and voucher codes at checkout', 'Orders of 50 or more are delivered free. A voucher works until it expires, needs its minimum order or more, and never takes off more than the goods cost.', 12, `
 export function orderTotal(cart: Cart, voucher: Voucher | null): Total {
   const goods = cart.lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
-  return { goods, delivery: DELIVERY_FEE, total: goods + DELIVERY_FEE };
+  const discount = voucherDiscount(goods, voucher);
+  const paid = goods - discount;
+  const delivery = paid >= FREE_DELIVERY_FROM ? 0 : DELIVERY_FEE;
+  return { goods, discount, delivery, total: paid + delivery };
 }

+function voucherDiscount(goods: number, voucher: Voucher | null): number {
+  if (!voucher) return 0;
+  if (voucher.expiresAt <= Date.now()) return 0;
+  if (goods < voucher.minimumOrder) return 0;
+  return Math.min(goods, voucher.amount);
+}
`),
  sample('demo-frontend', 'src/catalog/ProductGrid.tsx', 'Page through the product grid', 'Show the products one page at a time, starting at page 1. The buttons stop at the first and the last page.', 8, `
 export function ProductGrid({ products }: Props) {
-  return <Grid items={products} />;
+  const [page, setPage] = useState(1);
+  const pages = Math.max(1, Math.ceil(products.length / PAGE_SIZE));
+  const start = (page - 1) * PAGE_SIZE;
+  const visible = products.slice(start, start + PAGE_SIZE);
+
+  // A filter can leave fewer pages than the one we are on.
+  useEffect(() => setPage((p) => Math.min(p, pages)), [pages]);
+
+  return (
+    <>
+      <Grid items={visible} />
+      <Pager
+        page={page}
+        pages={pages}
+        canGoBack={page > 1}
+        canGoOn={page < pages}
+        onNext={() => setPage(page + 1)}
+        onBack={() => setPage(page - 1)}
+      />
+    </>
+  );
 }
`),
  sample('demo-frontend', 'src/account/AddressForm.tsx', 'Save the address form only once', 'Pressing the button twice must save once. Show what is wrong with the address, and only say it is saved when it is.', 31, `
   const [saving, setSaving] = useState(false);
   const [error, setError] = useState<string | null>(null);

   async function onSubmit(address: Address) {
-    api.saveAddress(address);
-    onSaved();
+    if (saving) return;
+    const problem = validateAddress(address);
+    if (problem !== null) {
+      setError(problem);
+      return;
+    }
+    setSaving(true);
+    try {
+      await api.saveAddress(address);
+      onSaved();
+    } catch {
+      setError('The address was not saved. Try again.');
+    } finally {
+      setSaving(false);
+    }
   }
`),
  sample('demo-backend', 'src/routes/orders.ts', 'Add an endpoint to cancel an order', 'Customers can cancel their own order within the hour, while it is paid and not yet shipped or cancelled. Refund first, then mark it as cancelled.', 44, `
 router.post('/orders/:id/cancel', requireUser, async (req, res) => {
-  res.status(501).end();
+  const order = await orders.find(req.params.id);
+  if (!order) return res.status(404).json({ error: 'not_found' });
+  if (order.customerId !== req.user.id) return res.status(403).json({ error: 'not_yours' });
+
+  const age = Date.now() - order.createdAt;
+  if (order.status !== 'paid' || age > CANCEL_WINDOW_MS) {
+    return res.status(409).json({ error: 'too_late' });
+  }
+
+  // Refund first: a cancelled order that was never refunded is worse than the reverse.
+  await payments.refund(order.paymentId);
+  await orders.update(order.id, { status: 'cancelled' });
+  res.json({ status: 'cancelled' });
 });
`),
  sample('demo-backend', 'src/middleware/rateLimit.ts', 'Limit how often one address can call the API', 'Each address gets 100 calls a minute. The health check is never limited.', 5, `
+const WINDOW_MS = 60_000;
+const MAX_CALLS = 100;
+const calls = new Map<string, { since: number; count: number }>();
+
 export function rateLimit(req: Request, res: Response, next: Next) {
-  next();
+  if (req.path === '/health') return next();
+
+  const now = Date.now();
+  const seen = calls.get(req.ip);
+  if (!seen || now - seen.since >= WINDOW_MS) {
+    calls.set(req.ip, { since: now, count: 1 });
+    return next();
+  }
+
+  seen.count += 1;
+  if (seen.count > MAX_CALLS) {
+    res.setHeader('Retry-After', String(Math.ceil((seen.since + WINDOW_MS - now) / 1000)));
+    return res.status(429).end();
+  }
+  next();
 }
`),
  sample('demo-backend', 'src/webhooks/payment.ts', 'Check the signature on payment webhooks', 'Refuse webhooks that are unsigned, badly signed or too old. Handle each event once, and answer only when it is done.', 17, `
 export async function onPaymentWebhook(req: Request, res: Response) {
-  const event = JSON.parse(req.body);
-  await handle(event);
+  const signature = req.header('x-signature');
+  const sentAt = Number(req.header('x-timestamp'));
+  if (!signature || !sentAt) return res.status(400).end();
+  if (Math.abs(Date.now() - sentAt) > MAX_AGE_MS) return res.status(400).end();
+  if (!verify(req.body, sentAt, signature)) return res.status(401).end();
+
+  const event = JSON.parse(req.body);
+  // The provider sends the same event again until we answer.
+  if (await events.has(event.id)) return res.status(200).end();
+  await handle(event);
+  await events.add(event.id);
   res.status(200).end();
 }
`),
  sample('demo-qa', 'tests/helpers/retry.ts', 'Retry the flaky login step', 'Try three times, wait a little longer after each failure, and pass on the last error if none of them works.', 3, `
+/** Runs a step up to \`attempts\` times and passes on the last error. */
 export async function retry<T>(step: () => Promise<T>, attempts = 3): Promise<T> {
-  return step();
+  let lastError: unknown;
+  for (let n = 1; n <= attempts; n++) {
+    try {
+      return await step();
+    } catch (error) {
+      lastError = error;
+      // No pause after the last attempt.
+      if (n < attempts) await sleep(200 * n);
+    }
+  }
+  throw lastError;
 }
`),
  sample('demo-qa', 'tests/helpers/stock.ts', 'Reserve test stock and give it back afterwards', 'Fail for unknown products and when stock goes below zero; zero itself is fine. Always put the old stock back.', 9, `
 export async function withStock(sku: string, quantity: number, run: () => Promise<void>) {
-  await run();
+  const before = await stock.level(sku);
+  if (before === null) throw new Error('Unknown product: ' + sku);
+  await stock.set(sku, quantity);
+  try {
+    await run();
+    const left = await stock.level(sku);
+    if (left === null || left < 0) throw new Error('Stock went below zero');
+  } finally {
+    // Other tests share this product.
+    await stock.set(sku, before);
+  }
 }
`),
];
