type IconProps = {
  className?: string;
  title?: string;
};

export function JusticeSearchIcon({ className, title }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      <path d="M12 1.6v3.8" />
      <circle cx="12" cy="1.6" r="1.05" fill="currentColor" stroke="none" />
      <path d="M3 5.4h18" />
      <path d="M6.1 5.4V9.9M17.9 5.4V9.9" />
      <circle cx="6.1" cy="14.3" r="4.35" />
      <circle cx="17.9" cy="14.3" r="4.35" />
      <circle cx="6.1" cy="14.3" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="17.9" cy="14.3" r="1.35" fill="currentColor" stroke="none" />
      <path d="M10.45 14.3h3.1" strokeWidth="2.4" />
      <rect x="11.15" y="13.15" width="1.7" height="2.3" rx="0.45" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function LockIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export function AttachmentIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m8 12.5 6.2-6.2a3 3 0 0 1 4.2 4.2l-7.4 7.5a4.2 4.2 0 0 1-6-6l7.2-7.2" />
    </svg>
  );
}

export function ChevronIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function CloseIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
      <path d="M6 6 18 18M18 6 6 18" />
    </svg>
  );
}
