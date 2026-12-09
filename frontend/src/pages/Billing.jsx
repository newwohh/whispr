import React, { useContext, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import MarketLayout from "../components/Markets/MarketLayout";
import { ChatsContext } from "../context/ChatContext";
import { marketsApi } from "../services/marketsApi";

function planPrice(plan) {
  const format = new Intl.NumberFormat(undefined, { style: "currency", currency: plan.currency });
  const fractionDigits = ["isk", "ugx"].includes(plan.currency) ? 2 : format.resolvedOptions().maximumFractionDigits;
  return format.format(plan.amount / 10 ** fractionDigits);
}

export default function Billing() {
  const { user } = useContext(ChatsContext);
  const location = useLocation();
  const token = user?.token?.access;
  const returned = new URLSearchParams(location.search).get("checkout") === "returned";
  const [billing, setBilling] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => { document.title = "Billing · Whispr"; }, []);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    let timer;
    let checks = 0;
    async function refresh() {
      try {
        const result = await marketsApi("billing/status", { token, signal: controller.signal });
        if (controller.signal.aborted) return;
        setBilling(result);
        if (returned && result.configured && !result.subscription && ++checks < 4) timer = setTimeout(refresh, 3000);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure);
      }
    }
    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [reload, returned, token]);

  async function openStripe(action) {
    setBusy(true);
    setError(null);
    try {
      const { url } = await marketsApi(`billing/${action}`, { token, method: "POST" });
      window.location.assign(url);
    } catch (failure) {
      setError(failure);
      setBusy(false);
    }
  }

  return (
    <MarketLayout>
      <div className="markets-heading"><h1>Billing</h1><p>Manage your Whispr subscription.</p></div>
      <section className="markets-panel markets-billing">
        {!token || error?.status === 401 ? (
          <><h2>Sign in to manage billing</h2><Link className="markets-button markets-primary" to="/login" state={{ from: location }}>Sign in</Link></>
        ) : <>
          {error && <p className="markets-notice" role="alert">{error.message} <button className="markets-button" onClick={() => { setError(null); setReload(reload + 1); }}>Refresh status</button></p>}
          {!billing && !error && <p role="status">Checking billing status…</p>}
          {billing?.configured === false && <p>Billing is currently unavailable.</p>}
          {returned && billing?.configured && !billing.subscription && <p role="status">Stripe has not confirmed a subscription yet.</p>}
          {billing?.subscription && <>
            <h2>Subscription</h2>
            <p>Status: {billing.subscription.status.replaceAll("_", " ")}{billing.subscription.cancelAtPeriodEnd ? " · Cancels at period end" : ""}</p>
            <button className="markets-button markets-primary" disabled={busy} onClick={() => openStripe("portal")}>Manage in Stripe</button>
          </>}
          {billing?.plan && !billing.subscription && <>
            <h2>{billing.plan.name}</h2>
            <p className="markets-plan-price">{planPrice(billing.plan)} <small>every {billing.plan.intervalCount === 1 ? "" : billing.plan.intervalCount + " "}{billing.plan.interval}{billing.plan.intervalCount === 1 ? "" : "s"}</small></p>
            <button className="markets-button markets-primary" disabled={busy} onClick={() => openStripe("checkout")}>Subscribe with Stripe</button>
          </>}
          {billing?.configured && !billing.plan && !billing.subscription && <p>No subscription plan is available.</p>}
          {billing?.hasBillingHistory && !billing.subscription && <button className="markets-button" disabled={busy} onClick={() => openStripe("portal")}>Billing history</button>}
        </>}
      </section>
    </MarketLayout>
  );
}
