import React from "react";

export default function AppHeader({ darkMode, onToggleTheme }) {
  return (
    <header className="topbar">
      <a className="brand" href="/" aria-label="Weeknight Table home">
        <span className="brand-mark" aria-hidden="true">W</span>
        <span>weeknight<span className="brand-light">table</span></span>
      </a>
      <button
        className="theme-toggle"
        type="button"
        aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
        aria-pressed={darkMode}
        onClick={onToggleTheme}
      >
        <span aria-hidden="true">{darkMode ? "☼" : "☾"}</span>
      </button>
    </header>
  );
}
