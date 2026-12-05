import type { SVGProps } from "react";

export type IconName =
  | "instances"
  | "browse"
  | "news"
  | "settings"
  | "accounts"
  | "search"
  | "plus"
  | "play"
  | "trash"
  | "pencil"
  | "download"
  | "upload"
  | "chevron-down"
  | "chevron-right"
  | "chevron-left"
  | "x"
  | "check"
  | "sun"
  | "moon"
  | "monitor"
  | "folder"
  | "copy"
  | "info"
  | "external"
  | "filter"
  | "more"
  | "cpu"
  | "memory"
  | "clock"
  | "box"
  | "sparkles"
  | "cloud"
  | "refresh"
  | "star"
  | "list"
  | "terminal"
  | "gamepad"
  | "layer"
  | "shield"
  | "sort";

interface Props extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
  filled?: boolean;
}

export function Icon({ name, size = 18, filled, strokeWidth = 1.7, ...rest }: Props) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: filled ? "currentColor" : "none",
    stroke: "currentColor",
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    ...rest,
  };

  switch (name) {
    case "instances":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7.5" height="7.5" rx="1.6" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6" />
        </svg>
      );
    case "browse":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1z" />
        </svg>
      );
    case "news":
      return (
        <svg {...common}>
          <path d="M4 5h13v14H6a2 2 0 0 1-2-2z" />
          <path d="M17 8h2a1 1 0 0 1 1 1v8a2 2 0 0 1-2 2h-1" />
          <path d="M7.5 9h6M7.5 12.5h6M7.5 16h4" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3.2" />
          <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" />
        </svg>
      );
    case "accounts":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.2" />
          <path d="M3.5 20c0-3.1 2.5-5.2 5.5-5.2s5.5 2.1 5.5 5.2" />
          <path d="M16 5.2a3.2 3.2 0 0 1 0 5.9M17.5 14.4c1.9.5 3.2 2.1 3.2 4.3" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m15.4 15.4 4.1 4.1" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "play":
      return (
        <svg {...common}>
          <path d="M7 4.8 19 12 7 19.2z" />
        </svg>
      );
    case "trash":
      return (
        <svg {...common}>
          <path d="M4 7h16M9.5 7V4.8h5V7M6 7l1 12.2A2 2 0 0 0 9 21h6a2 2 0 0 0 2-1.8L18 7" />
          <path d="M10.5 11v6M13.5 11v6" />
        </svg>
      );
    case "pencil":
      return (
        <svg {...common}>
          <path d="M15.8 4.6a2 2 0 0 1 2.8 0l.8.8a2 2 0 0 1 0 2.8L8.6 19 4 20l1-4.6z" />
        </svg>
      );
    case "download":
      return (
        <svg {...common}>
          <path d="M12 3.5v11M7.8 10.6 12 14.8l4.2-4.2M4.5 19.5h15" />
        </svg>
      );
    case "upload":
      return (
        <svg {...common}>
          <path d="M12 15.5v-11M7.8 8.4 12 4.2l4.2 4.2M4.5 19.5h15" />
        </svg>
      );
    case "chevron-down":
      return (
        <svg {...common}>
          <path d="m6 9.5 6 6 6-6" />
        </svg>
      );
    case "chevron-right":
      return (
        <svg {...common}>
          <path d="m9.5 6 6 6-6 6" />
        </svg>
      );
    case "chevron-left":
      return (
        <svg {...common}>
          <path d="m14.5 6-6 6 6 6" />
        </svg>
      );
    case "x":
      return (
        <svg {...common}>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="m4.5 12.5 5 5 10-11" />
        </svg>
      );
    case "sun":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4" />
        </svg>
      );
    case "moon":
      return (
        <svg {...common}>
          <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.5 8.5 0 1 0 10.2 10.2z" />
        </svg>
      );
    case "monitor":
      return (
        <svg {...common}>
          <rect x="2.8" y="4" width="18.4" height="12.5" rx="1.8" />
          <path d="M9 20h6M12 16.5V20" />
        </svg>
      );
    case "folder":
      return (
        <svg {...common}>
          <path d="M3 7.2A1.8 1.8 0 0 1 4.8 5.4h4l2 2.4h8.4A1.8 1.8 0 0 1 21 9.6v8A1.8 1.8 0 0 1 19.2 19.4H4.8A1.8 1.8 0 0 1 3 17.6z" />
        </svg>
      );
    case "copy":
      return (
        <svg {...common}>
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M15 6.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h.5" />
        </svg>
      );
    case "info":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5.5M12 7.8v.4" />
        </svg>
      );
    case "external":
      return (
        <svg {...common}>
          <path d="M14 4h6v6M20 4l-8.5 8.5" />
          <path d="M18 14.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3.5" />
        </svg>
      );
    case "filter":
      return (
        <svg {...common}>
          <path d="M3.5 5.5h17L14 13v5.6l-4 1.9V13z" />
        </svg>
      );
    case "more":
      return (
        <svg {...common}>
          <circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case "cpu":
      return (
        <svg {...common}>
          <rect x="6" y="6" width="12" height="12" rx="2" />
          <rect x="9.5" y="9.5" width="5" height="5" rx="1" />
          <path d="M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3" />
        </svg>
      );
    case "memory":
      return (
        <svg {...common}>
          <rect x="2.8" y="8" width="18.4" height="8" rx="1.6" />
          <path d="M6.5 8v8M12 8v8M17.5 8v8M6 16v3.5M12 16v3.5M18 16v3.5" />
        </svg>
      );
    case "clock":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5.4l3.4 2" />
        </svg>
      );
    case "box":
      return (
        <svg {...common}>
          <path d="m12 3 8 4.2v9.6L12 21l-8-4.2V7.2z" />
          <path d="m4 7.2 8 4.3 8-4.3M12 11.5V21" />
        </svg>
      );
    case "sparkles":
      return (
        <svg {...common}>
          <path d="M12 3.5 13.7 9 19 10.7 13.7 12.4 12 18l-1.7-5.6L5 10.7 10.3 9z" />
          <path d="M18.5 4v3M20 5.5h-3M5 17v2.5M6.2 18.2H3.8" />
        </svg>
      );
    case "cloud":
      return (
        <svg {...common}>
          <path d="M7.2 18.5A4.2 4.2 0 0 1 7 10.1a5.6 5.6 0 0 1 10.7 1.2 3.6 3.6 0 0 1-.6 7.2z" />
        </svg>
      );
    case "refresh":
      return (
        <svg {...common}>
          <path d="M20 11.5A8 8 0 0 0 6.3 6.6L4 9" />
          <path d="M4 4.5V9h4.5" />
          <path d="M4 12.5a8 8 0 0 0 13.7 4.9L20 15" />
          <path d="M20 19.5V15h-4.5" />
        </svg>
      );
    case "star":
      return (
        <svg {...common}>
          <path d="m12 3.6 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.8l5.9-.8z" />
        </svg>
      );
    case "list":
      return (
        <svg {...common}>
          <path d="M8 6.5h12M8 12h12M8 17.5h12M4.2 6.5h.4M4.2 12h.4M4.2 17.5h.4" />
        </svg>
      );
    case "terminal":
      return (
        <svg {...common}>
          <rect x="2.8" y="4.5" width="18.4" height="15" rx="2" />
          <path d="m7 10 2.6 2.4L7 14.8M12.5 15.2h4.5" />
        </svg>
      );
    case "gamepad":
      return (
        <svg {...common}>
          <path d="M8.2 8h7.6c2.6 0 4.5 2 4.9 4.6l.5 3a2.6 2.6 0 0 1-4.6 1.9L15 15.5H9l-1.6 2a2.6 2.6 0 0 1-4.6-1.9l.5-3C3.7 10 5.6 8 8.2 8z" />
          <path d="M7.5 11v2.6M6.2 12.3h2.6M16 11.6h.4M17.9 13.4h.4" />
        </svg>
      );
    case "layer":
      return (
        <svg {...common}>
          <path d="m12 3.5 8.5 4.6L12 12.7 3.5 8.1z" />
          <path d="m3.5 12.6 8.5 4.6 8.5-4.6M3.5 16.8l8.5 4.6 8.5-4.6" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 3.2 5 6v6c0 4.2 2.9 7.4 7 8.8 4.1-1.4 7-4.6 7-8.8V6z" />
        </svg>
      );
    case "sort":
      return (
        <svg {...common}>
          <path d="M7 4.5v15M4 16.5 7 19.5l3-3M17 19.5v-15M14 7.5l3-3 3 3" />
        </svg>
      );
    default:
      return <svg {...common} />;
  }
}
