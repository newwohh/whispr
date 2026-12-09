import { Hono } from "hono";
import { findUserById } from "../db/sqlite";
import { chatSession } from "../services/chat";
import { billingSettings, checkoutUrl, currentSubscription, existingCustomer, subscriptionPlan } from "../services/billing";

export const billingRouter = new Hono();

billingRouter.use("/billing/*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});

async function billingUser(authorization: string | undefined) {
  const token = authorization?.match(/^Bearer (\S+)$/i)?.[1];
  const session = await chatSession(token);
  return session ? findUserById(session.account) : null;
}

billingRouter.get("/billing/status", async (c) => {
  const user = await billingUser(c.req.header("Authorization"));
  if (!user) return c.json({ error: "Sign in to manage billing." }, 401);
  const settings = billingSettings();
  if (!settings) return c.json({ configured: false, plan: null, subscription: null });
  try {
    const { stripe, priceId } = settings;
    const customer = existingCustomer(user.id);
    const [plan, subscription] = await Promise.all([
      subscriptionPlan(stripe, priceId).catch(() => null),
      currentSubscription(stripe, customer),
    ]);
    return c.json({ configured: true, plan, subscription, hasBillingHistory: Boolean(customer) });
  } catch {
    return c.json({ error: "Billing is temporarily unavailable." }, 502);
  }
});

billingRouter.post("/billing/checkout", async (c) => {
  const user = await billingUser(c.req.header("Authorization"));
  if (!user) return c.json({ error: "Sign in to subscribe." }, 401);
  const settings = billingSettings();
  if (!settings) return c.json({ error: "Billing is not configured." }, 503);
  try {
    const url = await checkoutUrl(settings, user);
    if (!url) return c.json({ error: "A subscription or checkout already exists. Check your billing status." }, 409);
    return c.json({ url });
  } catch {
    return c.json({ error: "Checkout is temporarily unavailable." }, 502);
  }
});

billingRouter.post("/billing/portal", async (c) => {
  const user = await billingUser(c.req.header("Authorization"));
  if (!user) return c.json({ error: "Sign in to manage billing." }, 401);
  const settings = billingSettings();
  if (!settings) return c.json({ error: "Billing is not configured." }, 503);
  const customer = existingCustomer(user.id);
  if (!customer) return c.json({ error: "This account has no billing history." }, 404);
  try {
    const portal = await settings.stripe.billingPortal.sessions.create({
      customer,
      return_url: settings.returnUrl,
    });
    return c.json({ url: portal.url });
  } catch {
    return c.json({ error: "The billing portal is temporarily unavailable." }, 502);
  }
});
