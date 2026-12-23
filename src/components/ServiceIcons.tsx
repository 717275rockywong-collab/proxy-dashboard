export function GoogleIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.45c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.92-1.77 3.03-4.38 3.03-7.48 0-.72-.06-1.41-.19-2.08H12z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.75 0 5.06-.91 6.75-2.46l-3.3-2.56c-.91.61-2.08.97-3.45.97-2.66 0-4.91-1.79-5.72-4.2H2.87v2.64C4.55 19.73 8.01 22 12 22z"
      />
      <path
        fill="#FBBC05"
        d="M6.28 13.75a6.06 6.06 0 0 1 0-3.5V7.61H2.87a10 10 0 0 0 0 8.78l3.41-2.64z"
      />
      <path
        fill="#4285F4"
        d="M12 6.05c1.5 0 2.84.51 3.9 1.52l2.92-2.92C17.05 2.99 14.74 2 12 2 8.01 2 4.55 4.27 2.87 7.61l3.41 2.64c.81-2.41 3.06-4.2 5.72-4.2z"
      />
    </svg>
  );
}

export function ThreadsIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M15.1 11.4c-.3-1.9-1.5-2.9-3.2-2.9-1.9 0-3.3 1.5-3.3 3.5s1.3 3.5 3.3 3.5c1.4 0 2.5-.6 3.1-1.6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M15.1 11.3v1.3c0 1 .4 1.6 1.1 1.6.9 0 1.5-1 1.5-2.5 0-3-2.3-5.2-5.7-5.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}
