import Stripe from "stripe";
import { CONFIG } from "../config";
import { getSqliteDb } from "../db/sqlite";
import type { UserRecord } from "../types";

type BillingAccount = {
  account_key: string;
  customer_id: string | null;
  checkout_key: string | null;
  checkout_started: number | null;
};

export function billingSettings() {
  const origin = URL.parse(CONFIG.APP_ORIGIN);
  const loopback = origin?.hostname === "localhost" || origin?.hostname === "127.0.0.1";
  if (!origin || CONFIG.APP_ORIGIN.replace(/\/$/, "") !== origin.origin ||
      (origin.protocol !== "https:" && !(loopback && origin.protocol === "http:")) ||
      !CONFIG.STRIPE_SECRET_KEY || !/^price_[a-zA-Z0-9]+$/.test(CONFIG.STRIPE_PRICE_ID)) return null;

  return {
    stripe: new Stripe(CONFIG.STRIPE_SECRET_KEY, {
      httpClient: Stripe.createFetchHttpClient(),
      timeout: 8000,
      maxNetworkRetries: 1,
    }),
    returnUrl: origin.origin + "/billing",
    priceId: CONFIG.STRIPE_PRICE_ID,
  };
}

function billingAccount(userId: number): BillingAccount {
  const db = getSqliteDb();
  db.run("INSERT INTO app_billing (user_id, account_key) VALUES (?, ?) ON CONFLICT(user_id) DO NOTHING", [
    userId, crypto.randomUUID(),
  ]);
  return db.query<BillingAccount, [number]>("SELECT * FROM app_billing WHERE user_id = ?").get(userId)!;
}

function checkoutKey(userId: number) {
  const db = getSqliteDb();
  const now = Date.now();
  // Stripe retains idempotency keys for at least 24 hours.
  const cutoff = now - 23 * 3600_000;
  db.run(`UPDATE app_billing SET checkout_key = ?, checkout_started = ?
    WHERE user_id = ? AND (checkout_started IS NULL OR checkout_started <= ?)`, [
    crypto.randomUUID(), now, userId, cutoff,
  ]);
  return db.query<BillingAccount, [number]>("SELECT * FROM app_billing WHERE user_id = ?").get(userId)!.checkout_key!;
}

export async function billingCustomer(stripe: Stripe, user: UserRecord) {
  const mapping = billingAccount(user.id);
  if (mapping.customer_id) return mapping.customer_id;

  const customer = await stripe.customers.create(
    { email: user.email, name: user.name },
    { idempotencyKey: `whispr-customer-${mapping.account_key}` }
  );
  const db = getSqliteDb();
  db.run("UPDATE app_billing SET customer_id = ? WHERE user_id = ? AND customer_id IS NULL", [customer.id, user.id]);
  return billingAccount(user.id).customer_id!;
}

export function existingCustomer(userId: number) {
  return getSqliteDb().query<Pick<BillingAccount, "customer_id">, [number]>(
    "SELECT customer_id FROM app_billing WHERE user_id = ?"
  ).get(userId)?.customer_id ?? null;
}

export async function currentSubscription(stripe: Stripe, customer: string | null) {
  if (!customer) return null;
  for await (const subscription of stripe.subscriptions.list({ customer, status: "all", limit: 100 })) {
    if (subscription.status !== "canceled" && subscription.status !== "incomplete_expired") {
      return { status: subscription.status, cancelAtPeriodEnd: subscription.cancel_at_period_end };
    }
  }
  return null;
}

export async function subscriptionPlan(stripe: Stripe, priceId: string) {
  const price = await stripe.prices.retrieve(priceId, { expand: ["product"] });
  const product = typeof price.product === "object" && !price.product.deleted ? price.product : null;
  if (!price.active || !product?.active || !price.recurring || price.recurring.usage_type !== "licensed" ||
      price.unit_amount === null || price.billing_scheme !== "per_unit" ||
      price.custom_unit_amount || price.transform_quantity || price.currency_options) return null;
  return {
    name: product.name,
    amount: price.unit_amount,
    currency: price.currency,
    interval: price.recurring.interval,
    intervalCount: price.recurring.interval_count,
  };
}

export async function checkoutUrl(settings: NonNullable<ReturnType<typeof billingSettings>>, user: UserRecord, retry = true): Promise<string | null> {
  const { stripe, priceId, returnUrl } = settings;
  if (!await subscriptionPlan(stripe, priceId)) return null;
  const customer = await billingCustomer(stripe, user);
  if (await currentSubscription(stripe, customer)) return null;
  const open = await stripe.checkout.sessions.list({ customer, status: "open", limit: 1 });
  if (open.data[0]?.url) {
    return open.data[0].metadata?.priceId === priceId ? open.data[0].url : null;
  }

  const attempt = checkoutKey(user.id);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    line_items: [{ price: priceId, quantity: 1 }],
    metadata: { priceId },
    success_url: returnUrl + "?checkout=returned",
    cancel_url: returnUrl,
  }, { idempotencyKey: `whispr-checkout-${attempt}-${priceId}` });

  // An idempotent replay may return an already completed or expired session.
  const current = await stripe.checkout.sessions.retrieve(session.id);
  if (current.status === "open") return current.url;
  if (!retry) return null;
  if (current.status === "complete") {
    if (typeof current.subscription !== "string") return null;
    const subscription = await stripe.subscriptions.retrieve(current.subscription);
    if (subscription.status !== "canceled" && subscription.status !== "incomplete_expired") return null;
  }

  getSqliteDb().run(
    "UPDATE app_billing SET checkout_key = NULL, checkout_started = NULL WHERE user_id = ? AND checkout_key = ?",
    [user.id, attempt]
  );
  return checkoutUrl(settings, user, false);
}
