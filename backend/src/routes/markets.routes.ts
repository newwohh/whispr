import { Hono } from "hono";
import { CONFIG } from "../config";
import { headlines, quotes, watchlists, type Category } from "../services/markets";

export const marketsRouter = new Hono();

marketsRouter.get("/markets/:category/:resource", async (c) => {
  const category = c.req.param("category");
  const resource = c.req.param("resource");
  if (!Object.hasOwn(watchlists, category) || (resource !== "quotes" && resource !== "news")) {
    return c.json({ error: "Market feed not found." }, 404);
  }

  const isQuote = resource === "quotes";
  const key = isQuote ? CONFIG.TWELVE_DATA_API_KEY : CONFIG.NEWS_API_KEY;
  const provider = isQuote ? "Twelve Data" : "NewsAPI";
  if (!key) {
    return c.json({ code: "not_configured", error: `${provider} is not configured.` }, 503);
  }

  try {
    const snapshot = await (isQuote ? quotes : headlines)(category as Category, key);
    return c.json({ ...snapshot, provider });
  } catch {
    return c.json({ code: "provider_unavailable", error: `${provider} is temporarily unavailable.` }, 503);
  }
});
