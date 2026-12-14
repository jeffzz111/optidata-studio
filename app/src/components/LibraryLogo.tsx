interface LibraryLogoProps {
  className?: string
}

/** Small classical library facade, drawn as an inline SVG logo. */
export function LibraryLogo({ className }: LibraryLogoProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <g
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* pediment */}
        <path d="M4 12 L16 4.5 L28 12" />
        <path d="M5.5 12 H26.5" />
        {/* columns */}
        <path d="M8.5 14.5 V21.5 M13.5 14.5 V21.5 M18.5 14.5 V21.5 M23.5 14.5 V21.5" />
        {/* door */}
        <path d="M14.5 21.5 V17.8 a1.5 1.5 0 0 1 3 0 V21.5" />
        {/* steps */}
        <path d="M6.5 21.5 H25.5" />
        <path d="M4.5 24.5 H27.5" />
        <path d="M7 27 H25" />
      </g>
    </svg>
  )
}
