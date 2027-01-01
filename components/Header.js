export default function Header() {
  return (
    <header className="header noprint">
      <div className="in">
        <a href="/" className="brand-link">
          <span className="brand-mark" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path d="M2 12.5L6 4L9.5 10L12 7L14 12.5H2Z" fill="currentColor" opacity="0.92" />
            </svg>
          </span>
          <span>AEO Snapshot</span>
          <span className="nav-tag">Beta</span>
        </a>
        <nav className="nav-links">
          <a href="/" className="nav-pill">All audits</a>
        </nav>
      </div>
    </header>
  );
}
