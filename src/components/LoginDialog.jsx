import React, { useEffect, useState } from "react";

export default function LoginDialog({ busy, error, onClose, onLogin }) {
  const [password, setPassword] = useState("");

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  async function submitLogin(event) {
    try {
      await onLogin(event, password);
    } catch {
      setPassword("");
    }
  }

  return (
    <div
      className="login-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="login-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-title"
      >
        <button
          className="modal-close"
          type="button"
          aria-label="Close household login"
          onClick={onClose}
        >
          ×
        </button>
        <p className="eyebrow">JUST FOR THE HOUSEHOLD</p>
        <h2 id="login-title">Household login</h2>
        <p className="login-description">Sign in to manage this week’s meals.</p>
        {error && <div className="feedback feedback-error" role="alert">{error}</div>}
        <form className="login-form" onSubmit={submitLogin}>
          <label className="sr-only" htmlFor="household-password">Password</label>
          <input
            id="household-password"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Household password"
            required
          />
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </section>
    </div>
  );
}
