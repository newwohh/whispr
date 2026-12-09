import React, { useContext } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ChatsContext } from "../../context/ChatContext";
import logo from "../../assets/diamond.png";
import "./markets.css";

export default function MarketLayout({ children }) {
  const { user, setUser } = useContext(ChatsContext);
  const location = useLocation();

  function signOut() {
    localStorage.removeItem("user");
    setUser(null);
  }

  return (
    <div className="markets-app">
      <header className="markets-header">
        <div className="markets-header-inner">
          <Link className="markets-brand" to="/"><img src={logo} alt="" />Whispr</Link>
          <nav className="markets-nav" aria-label="Main navigation">
            <NavLink to="/" end>Markets</NavLink>
            <NavLink to="/worldchat">Chat</NavLink>
            <NavLink to="/billing">Billing</NavLink>
          </nav>
          <div className="markets-account">
            {user?.token?.access ? (
              <>
                <span className="markets-account-name">{user.user?.name}</span>
                <button className="markets-button" onClick={signOut}>Sign out</button>
              </>
            ) : (
              <Link className="markets-button" to="/login" state={{ from: location }}>Sign in</Link>
            )}
          </div>
        </div>
      </header>
      <main className="markets-main">{children}</main>
    </div>
  );
}
