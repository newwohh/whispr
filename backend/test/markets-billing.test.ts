import { expect, spyOn, test } from "bun:test";
import { handleHttpRequest } from "../src/app";
import { CONFIG } from "../src/config";
import { createUser } from "../src/db/sqlite";
import { getTokensForUser } from "../src/services/auth";

function request(path: string, method = "GET", token?: string) {
  return handleHttpRequest(new Request("http://localhost/api/" + path, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }));
}

async function read<T>(response: Response) {
  return await response.json() as T;
}

function mockFetch(handler: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>) {
  return spyOn(globalThis, "fetch").mockImplementation(Object.assign(handler, { preconnect: fetch.preconnect }));
}

test("market feeds validate provider data, cache concurrent refreshes, and work independently of keys", async () => {
  const original = { ...CONFIG };
  const timestamp = Math.floor(Date.now() / 1000);
  const publishedAt = new Date(timestamp * 1000).toISOString();
  let quoteProviderAvailable = true;
  const fetchProvider = mockFetch(async (input, options) => {
    const url = new URL(String(input));
    const headers = new Headers(options?.headers);
    if (url.hostname === "api.twelvedata.com") {
      if (!quoteProviderAvailable) return new Response(null, { status: 503 });
      expect(headers.get("Authorization")).toBe("apikey fixture");
      expect(url.searchParams.has("apikey")).toBe(false);
      const symbols = url.searchParams.get("symbol")!.split(",");
      return Response.json({
        [symbols[0]]: { timestamp, close: "123.45", percent_change: "1.25" },
        [symbols[1]]: { timestamp, close: "unavailable" },
      });
    }
    expect(url.hostname).toBe("newsapi.org");
    expect(headers.get("X-Api-Key")).toBe("fixture-news");
    const article = { title: "Markets update", source: { name: "Fixture" }, url: "https://example.org/story", publishedAt };
    return Response.json({ status: "ok", articles: [article, article, { ...article, url: "javascript:void(0)" }] });
  });

  try {
    CONFIG.TWELVE_DATA_API_KEY = "";
    CONFIG.NEWS_API_KEY = "fixture-news";
    expect((await request("markets/stocks/quotes")).status).toBe(503);
    expect((await request("markets/metals/news")).status).toBe(404);
    const news = await read<{ data: { title: string; publishedAt: string }[] }>(await request("markets/stocks/news"));
    expect(news.data.map((article) => article.title)).toEqual(["Markets update"]);
    expect(news.data[0].publishedAt).toBe(publishedAt);

    CONFIG.TWELVE_DATA_API_KEY = "fixture";
    for (const category of ["stocks", "forex", "crypto"]) {
      const results = await Promise.all([
        request(`markets/${category}/quotes`),
        request(`markets/${category}/quotes`),
      ]);
      for (const result of results) {
        const snapshot = await read<{ stale: boolean; data: { price: number | null; asOf: string | null }[] }>(result);
        expect(snapshot.stale).toBe(false);
        expect(snapshot.data[0].asOf).toBe(publishedAt);
        expect(snapshot.data[0].price).toBe(123.45);
        expect(snapshot.data[1].price).toBeNull();
      }
    }
    expect(fetchProvider).toHaveBeenCalledTimes(4);
    quoteProviderAvailable = false;
    const clock = spyOn(Date, "now").mockReturnValue(Date.now() + 61_000);
    try {
      expect(await read(await request("markets/stocks/quotes"))).toMatchObject({
        stale: true, data: [{ price: 123.45 }, { price: null }, { price: null }, { price: null }],
      });
    } finally {
      clock.mockRestore();
    }
  } finally {
    fetchProvider.mockRestore();
    Object.assign(CONFIG, original);
  }
});

test("billing checks account ownership and uses Stripe for checkout, status, and portal", async () => {
  const original = { ...CONFIG };
  const user = createUser(`billing-${crypto.randomUUID()}@example.com`, "Billing Test", "!");
  const outsider = createUser(`billing-${crypto.randomUUID()}@example.com`, "Other Account", "!");
  const { access, refresh } = await getTokensForUser(user);
  const otherAccess = (await getTokensForUser(outsider)).access;
  let subscribed = false;
  let created = 0;
  let checkoutCreated = false;
  const checkout = { id: "cs_test_example", status: "open", url: "https://checkout.stripe.com/example", metadata: { priceId: "price_test" } };
  const fetchStripe = mockFetch(async (input, options) => {
    const url = new URL(String(input));
    expect(url.hostname).toBe("api.stripe.com");
    const method = options?.method;
    const form = new URLSearchParams(String(options?.body ?? ""));
    switch (url.pathname) {
      case "/v1/prices/price_test":
        return Response.json({ active: true, unit_amount: 1200, currency: "usd", billing_scheme: "per_unit",
          recurring: { interval: "month", interval_count: 1, usage_type: "licensed" }, product: { active: true, name: "Whispr" } });
      case "/v1/customers":
        expect(form.get("email")).toBe(user.email);
        return Response.json({ id: "cus_example" });
      case "/v1/subscriptions":
        expect(url.searchParams.get("customer")).toBe("cus_example");
        return Response.json({ data: subscribed ? [{ status: "active", cancel_at_period_end: false }] : [], has_more: false });
      case "/v1/checkout/sessions":
        if (method === "GET") return Response.json({ data: checkoutCreated ? [checkout] : [], has_more: false });
        expect(form.get("customer")).toBe("cus_example");
        expect(form.get("line_items[0][price]")).toBe("price_test");
        expect(form.get("success_url")).toBe("http://127.0.0.1:3000/billing?checkout=returned");
        expect(new Headers(options?.headers).get("Idempotency-Key")).toStartWith("whispr-checkout-");
        created++;
        checkoutCreated = true;
        return Response.json(checkout);
      case "/v1/checkout/sessions/cs_test_example":
        return Response.json(checkout);
      case "/v1/billing_portal/sessions":
        expect(form.get("customer")).toBe("cus_example");
        return Response.json({ url: "https://billing.stripe.com/example" });
      default:
        throw new Error("Unexpected Stripe endpoint");
    }
  });

  try {
    CONFIG.STRIPE_SECRET_KEY = "";
    expect((await request("billing/status")).status).toBe(401);
    expect((await request("billing/status", "GET", refresh)).status).toBe(401);
    expect(await read(await request("billing/status", "GET", access))).toMatchObject({ configured: false });
    CONFIG.STRIPE_SECRET_KEY = "test-fixture";
    CONFIG.STRIPE_PRICE_ID = "price_test";
    CONFIG.APP_ORIGIN = "http://127.0.0.1:3000";
    expect(await read(await request("billing/status?checkout=returned", "GET", access)))
      .toMatchObject({ plan: { amount: 1200 }, subscription: null });
    expect(await read(await request("billing/checkout", "POST", access))).toEqual({ url: checkout.url });
    expect(await read(await request("billing/checkout", "POST", access))).toEqual({ url: checkout.url });
    expect(created).toBe(1);
    subscribed = true;
    expect((await request("billing/checkout", "POST", access)).status).toBe(409);
    expect(await read(await request("billing/status", "GET", access))).toMatchObject({ subscription: { status: "active" } });
    expect((await request("billing/portal", "POST", otherAccess)).status).toBe(404);
    expect(await read(await request("billing/portal", "POST", access))).toEqual({ url: "https://billing.stripe.com/example" });
  } finally {
    fetchStripe.mockRestore();
    Object.assign(CONFIG, original);
  }
});
