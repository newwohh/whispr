import React, { useEffect, useState } from "react";
import MarketLayout from "../components/Markets/MarketLayout";
import { marketsApi } from "../services/marketsApi";

const categories = {
  stocks: "Stocks",
  forex: "Forex",
  crypto: "Crypto",
};

const refreshMs = { quotes: 60_000, news: 300_000 };

function useFeed(category, resource) {
  const [feed, setFeed] = useState({});
  useEffect(() => {
    let timer;
    const controller = new AbortController();

    async function refresh() {
      try {
        const result = await marketsApi(`markets/${category}/${resource}`, { signal: controller.signal });
        if (!controller.signal.aborted) setFeed({ result });
      } catch (error) {
        if (!controller.signal.aborted) setFeed((previous) => ({ ...previous, error: error.message }));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, refreshMs[resource]);
      }
    }
    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [category, resource]);
  return feed;
}

function marketTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(new Date(value));
}

function FeedStatus({ feed, loading }) {
  if (!feed.result && !feed.error) return <p className="markets-notice" role="status">{loading}</p>;
  if (feed.error || feed.result.stale) {
    return <p className="markets-notice" role="status">{feed.error || "Feed refresh failed. Showing the last successful update."}</p>;
  }
  return null;
}

function CategoryOverview({ category }) {
  const quotes = useFeed(category, "quotes");
  const news = useFeed(category, "news");
  return (
    <div className="markets-grid">
      <section className="markets-panel" aria-labelledby="quotes-heading">
        <div className="markets-panel-head">
          <h2 id="quotes-heading">{categories[category]} watchlist</h2>
          <span>Twelve Data</span>
        </div>
        <FeedStatus feed={quotes} loading="Loading quotes…" />
        {quotes.result && (
          <>
            <div className="markets-table-wrap">
              <table className="markets-table">
                <thead><tr><th>Instrument</th><th>Price</th><th>Change</th><th>As of</th></tr></thead>
                <tbody>{quotes.result.data.map((quote) => (
                  <tr key={quote.symbol}>
                    <td><strong>{quote.symbol}</strong><small>{quote.name}{quote.exchange ? ` · ${quote.exchange}` : ""}</small></td>
                    <td>{quote.price === null ? "Unavailable" : <>
                      {new Intl.NumberFormat(undefined, { maximumFractionDigits: category === "stocks" ? 4 : 8 }).format(quote.price)}
                      <small>{quote.currency}</small>
                    </>}</td>
                    <td className={quote.changePercent > 0 ? "markets-up" : quote.changePercent < 0 ? "markets-down" : ""}>
                      {quote.changePercent === null ? "—" : `${quote.changePercent > 0 ? "+" : ""}${quote.changePercent.toFixed(2)}%`}
                    </td>
                    <td>{quote.asOf ? <time dateTime={quote.asOf}>{marketTime(quote.asOf)}</time> : "—"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <p className="markets-footnote">Checked {marketTime(quotes.result.fetchedAt)} · Prices may be delayed.</p>
          </>
        )}
      </section>
      <section className="markets-panel" aria-labelledby="news-heading">
        <div className="markets-panel-head">
          <h2 id="news-heading">{categories[category]} news</h2>
          <span>NewsAPI</span>
        </div>
        <FeedStatus feed={news} loading="Loading headlines…" />
        {news.result?.data.length === 0 && <p className="markets-notice">No recent headlines found.</p>}
        {news.result?.data.length > 0 && (
          <ul className="markets-news">{news.result.data.map((article) => (
            <li key={article.url}>
              <a href={article.url} target="_blank" rel="noreferrer">{article.title}</a>
              <small>{article.publisher} · <time dateTime={article.publishedAt}>{marketTime(article.publishedAt)}</time></small>
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}

export default function Markets() {
  const [category, setCategory] = useState("stocks");
  useEffect(() => { document.title = "Markets · Whispr"; }, []);
  return (
    <MarketLayout>
      <div className="markets-heading"><h1>Markets</h1><p>Prices and headlines across stocks, currencies, and crypto.</p></div>
      <div className="markets-filters" role="group" aria-label="Market category">
        {Object.entries(categories).map(([key, label]) => (
          <button key={key} aria-pressed={category === key} onClick={() => setCategory(key)}>{label}</button>
        ))}
      </div>
      <CategoryOverview key={category} category={category} />
    </MarketLayout>
  );
}
