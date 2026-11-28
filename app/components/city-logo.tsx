export default function CityLogo({ linkHome = false }: { linkHome?: boolean }) {
  const logo = <>
    <svg viewBox="0 0 60 60" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="23" height="23" rx="5" fill="currentColor" />
      <rect x="34" y="3" width="23" height="23" rx="5" stroke="currentColor" strokeWidth="5" />
      <rect x="3" y="34" width="23" height="23" rx="5" stroke="currentColor" strokeWidth="5" />
      <path d="m36 45 7 7 13-15" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span>CITY BINGO<span className="wordmark-sub">A LITTLE FRIENDLY COMPETITION</span></span>
  </>;

  return linkHome
    ? <a className="wordmark" href="/" aria-label="City bingo home">{logo}</a>
    : <span className="wordmark">{logo}</span>;
}
