export const watchlists = {
  stocks: [
    { symbol: "AAPL", name: "Apple", currency: "USD" },
    { symbol: "MSFT", name: "Microsoft", currency: "USD" },
    { symbol: "NVDA", name: "NVIDIA", currency: "USD" },
    { symbol: "SPY", name: "SPDR S&P 500 ETF", currency: "USD" },
  ],
  forex: [
    { symbol: "EUR/USD", name: "Euro / US dollar", currency: "USD" },
    { symbol: "GBP/USD", name: "British pound / US dollar", currency: "USD" },
    { symbol: "USD/JPY", name: "US dollar / Japanese yen", currency: "JPY" },
    { symbol: "USD/CHF", name: "US dollar / Swiss franc", currency: "CHF" },
  ],
  crypto: [
    { symbol: "BTC/USD", name: "Bitcoin", currency: "USD" },
    { symbol: "ETH/USD", name: "Ethereum", currency: "USD" },
    { symbol: "SOL/USD", name: "Solana", currency: "USD" },
    { symbol: "XRP/USD", name: "XRP", currency: "USD" },
  ],
} as const;

export type Category = keyof typeof watchlists;

const newsQueries: Record<Category, string> = {
  stocks: '(stock market OR equities OR "S&P 500" OR Nasdaq)',
  forex: '(forex OR "currency market" OR "exchange rate" OR "US dollar")',
  crypto: "(cryptocurrency OR Bitcoin OR Ethereum OR Solana)",
};

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function number(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function timestamp(milliseconds: number) {
  const date = new Date(milliseconds);
  return Number.isFinite(date.getTime()) && milliseconds > 0 && milliseconds <= Date.now() + 60_000
    ? date.toISOString()
    : null;
}

export async function loadQuotes(category: Category, apiKey: string) {
  const instruments = watchlists[category];
  const url = new URL("https://api.twelvedata.com/quote");
  url.searchParams.set("symbol", instruments.map((instrument) => instrument.symbol).join(","));
  const response = await fetch(url, {
    headers: { Authorization: `apikey ${apiKey}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Quote provider unavailable");
  const source = object(await response.json());

  const quotes = instruments.map((instrument) => {
    const quote = object(source[instrument.symbol]);
    const price = number(quote.close);
    const seconds = number(quote.timestamp);
    const asOf = seconds === null ? null : timestamp(seconds * 1000);
    if (price === null || price <= 0 || !asOf ||
        (typeof quote.currency === "string" && quote.currency !== instrument.currency)) {
      return { ...instrument, price: null, asOf: null, changePercent: null, exchange: null };
    }
    return {
      ...instrument,
      price,
      asOf,
      changePercent: number(quote.percent_change),
      exchange: typeof quote.exchange === "string" ? quote.exchange : null,
    };
  });
  if (quotes.every((quote) => quote.price === null)) throw new Error("Quote provider returned no usable data");
  return quotes;
}

export async function loadHeadlines(category: Category, apiKey: string) {
  const url = new URL("https://newsapi.org/v2/everything");
  url.search = new URLSearchParams({
    q: newsQueries[category],
    searchIn: "title,description",
    language: "en",
    sortBy: "publishedAt",
    pageSize: "16",
    from: new Date(Date.now() - 7 * 86400_000).toISOString(),
  }).toString();
  const response = await fetch(url, {
    headers: { "X-Api-Key": apiKey },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("News provider unavailable");
  const source = object(await response.json());
  if (source.status !== "ok" || !Array.isArray(source.articles)) throw new Error("Invalid news response");

  const seen = new Set<string>();
  return source.articles.flatMap((value) => {
    const article = object(value);
    const publisher = object(article.source).name;
    const link = typeof article.url === "string" ? URL.parse(article.url) : null;
    const publishedAt = typeof article.publishedAt === "string" ? timestamp(Date.parse(article.publishedAt)) : null;
    if (typeof article.title !== "string" || !article.title.trim() || article.title === "[Removed]" ||
        typeof publisher !== "string" || !publisher.trim() || !publishedAt ||
        !link || link.protocol !== "https:" || link.username || link.password || seen.has(link.href)) return [];
    seen.add(link.href);
    return [{ title: article.title, publisher, publishedAt, url: link.href }];
  }).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 8);
}

type Snapshot<T> = { data: T; fetchedAt: string; stale: boolean };
const RETRY_DELAY_MS = 60_000;
type Cache<T> = { retryAfter: number; snapshot?: Snapshot<T>; refresh?: Promise<Snapshot<T>> };
const quoteCache = new Map<Category, Cache<Awaited<ReturnType<typeof loadQuotes>>>>();
const newsCache = new Map<Category, Cache<Awaited<ReturnType<typeof loadHeadlines>>>>();

function cached<T>(cache: Map<Category, Cache<T>>, key: Category, maxAge: number, load: () => Promise<T>) {
  const entry = cache.get(key) ?? { retryAfter: 0 };
  cache.set(key, entry);
  if (entry.refresh) return entry.refresh;
  if (entry.snapshot && Date.now() - Date.parse(entry.snapshot.fetchedAt) < maxAge) {
    return Promise.resolve(entry.snapshot);
  }
  if (Date.now() < entry.retryAfter) {
    if (entry.snapshot) return Promise.resolve({ ...entry.snapshot, stale: true });
    return Promise.reject(new Error("Provider cooling down"));
  }
  entry.refresh = load().then((data) => {
    const snapshot = { data, fetchedAt: new Date().toISOString(), stale: false };
    entry.snapshot = snapshot;
    return snapshot;
  }).catch((error) => {
    entry.retryAfter = Date.now() + RETRY_DELAY_MS;
    if (entry.snapshot) return { ...entry.snapshot, stale: true };
    throw error;
  }).finally(() => { entry.refresh = undefined; });
  return entry.refresh;
}

export function quotes(category: Category, apiKey: string) {
  return cached(quoteCache, category, 60_000, () => loadQuotes(category, apiKey));
}

export function headlines(category: Category, apiKey: string) {
  return cached(newsCache, category, 300_000, () => loadHeadlines(category, apiKey));
}
