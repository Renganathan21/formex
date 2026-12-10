import type { ReactNode } from 'react';

/**
 * The form view's icons: one drawn set (24-unit grid, 1.75 stroke, round caps), sized by the
 * surrounding font through `1em` unless a size is given, coloured by currentColor. Decorative
 * by default (aria-hidden); the button around an icon carries the accessible name.
 */
function Svg({ children, size }: { children: ReactNode; size?: number | undefined }) {
  const s = size ?? '1em';
  return (
    <svg className="vf-icon" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

type P = { size?: number };

export const IconClose = ({ size }: P) => (
  <Svg size={size}>
    <path d="M18 6 6 18M6 6l12 12" />
  </Svg>
);
export const IconCopy = ({ size }: P) => (
  <Svg size={size}>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </Svg>
);
export const IconCheck = ({ size }: P) => (
  <Svg size={size}>
    <path d="M20 6 9 17l-5-5" />
  </Svg>
);
export const IconSearch = ({ size }: P) => (
  <Svg size={size}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4-4" />
  </Svg>
);
export const IconChevronDown = ({ size }: P) => (
  <Svg size={size}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);
export const IconChevronLeft = ({ size }: P) => (
  <Svg size={size}>
    <path d="m15 18-6-6 6-6" />
  </Svg>
);
export const IconChevronRight = ({ size }: P) => (
  <Svg size={size}>
    <path d="m9 18 6-6-6-6" />
  </Svg>
);
export const IconHelp = ({ size }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.6 9.2a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.3-2.4 3.4M12 17h.01" />
  </Svg>
);
export const IconExternal = ({ size }: P) => (
  <Svg size={size}>
    <path d="M14 4h6v6M10 14 20 4M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </Svg>
);
export const IconArrowUp = ({ size }: P) => (
  <Svg size={size}>
    <path d="m6 11 6-6 6 6M12 19V5" />
  </Svg>
);
export const IconArrowDown = ({ size }: P) => (
  <Svg size={size}>
    <path d="M12 5v14m6-6-6 6-6-6" />
  </Svg>
);
export const IconLock = ({ size }: P) => (
  <Svg size={size}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Svg>
);
export const IconPencil = ({ size }: P) => (
  <Svg size={size}>
    <path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z" />
  </Svg>
);
export const IconCode = ({ size }: P) => (
  <Svg size={size}>
    <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />
  </Svg>
);
export const IconTrash = ({ size }: P) => (
  <Svg size={size}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </Svg>
);
export const IconBookmark = ({ size }: P) => (
  <Svg size={size}>
    <path d="M18 21l-6-4-6 4V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z" />
  </Svg>
);
export const IconSettings = ({ size }: P) => (
  <Svg size={size}>
    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
    <circle cx="16" cy="6" r="2" />
    <circle cx="10" cy="12" r="2" />
    <circle cx="18" cy="18" r="2" />
  </Svg>
);
export const IconGrip = ({ size }: P) => (
  <Svg size={size}>
    <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth={3} />
  </Svg>
);
export const IconUndo = ({ size }: P) => (
  <Svg size={size}>
    <path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" />
  </Svg>
);
export const IconRedo = ({ size }: P) => (
  <Svg size={size}>
    <path d="m15 14 5-5-5-5M20 9H9a5 5 0 0 0 0 10h3" />
  </Svg>
);
export const IconPanelRight = ({ size }: P) => (
  <Svg size={size}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M15 4v16" />
  </Svg>
);
export const IconDialog = ({ size }: P) => (
  <Svg size={size}>
    <rect x="4" y="5" width="16" height="14" rx="2" />
    <path d="M4 9h16" />
  </Svg>
);
export const IconPlay = ({ size }: P) => (
  <Svg size={size}>
    <path d="M7 5v14l11-7z" />
  </Svg>
);
export const IconEye = ({ size }: P) => (
  <Svg size={size}>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
);
export const IconZap = ({ size }: P) => (
  <Svg size={size}>
    <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
  </Svg>
);
export const IconSwap = ({ size }: P) => (
  <Svg size={size}>
    <path d="M4 8h13l-3-3M20 16H7l3 3" />
  </Svg>
);
export const IconPlus = ({ size }: P) => (
  <Svg size={size}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
/** Draws any set of SVG paths with the same stroke, for icon sets outside this file (the builder palette). */
export const IconPaths = ({ d, size }: { d: string[]; size?: number }) => (
  <Svg size={size}>
    {d.map((p, i) => (
      <path key={i} d={p} />
    ))}
  </Svg>
);
export const IconCalendar = ({ size }: P) => (
  <Svg size={size}>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M8 3v4M16 3v4" />
  </Svg>
);
export const IconAlert = ({ size }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5h.01" />
  </Svg>
);
