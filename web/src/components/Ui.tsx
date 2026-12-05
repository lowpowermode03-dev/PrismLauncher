import { useEffect, type ReactNode } from "react";
import { Icon, type IconName } from "../lib/Icons";
import { useStore } from "../lib/store";

/** Coloured square/rounded tile used for instances, mods and accounts. */
export function Tile({
  label,
  image,
  accent,
  size = "md",
  shape = "square",
  icon,
}: {
  label: string;
  image?: string;
  accent: string;
  size?: "sm" | "md" | "lg" | "xl";
  shape?: "square" | "round";
  icon?: IconName;
}) {
  return (
    <div
      className="tile"
      data-size={size === "md" ? undefined : size}
      data-shape={shape === "round" ? "round" : undefined}
      style={{
        background: image
          ? "var(--surface-3)"
          : `linear-gradient(140deg, ${accent}, color-mix(in srgb, ${accent} 62%, #12101a))`,
      }}
      aria-hidden
    >
      {image ? <img src={image} alt="" loading="lazy" /> : icon ? <Icon name={icon} size={size === "sm" ? 14 : 18} /> : label}
    </div>
  );
}

export function Modal({
  title,
  subtitle,
  icon,
  size = "md",
  onClose,
  children,
  footer,
  closeOnScrim = true,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  size?: "sm" | "md" | "lg";
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  closeOnScrim?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="scrim"
      role="presentation"
      onMouseDown={(e) => {
        if (closeOnScrim && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        data-size={size === "md" ? undefined : size}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-head">
          {icon && (
            <div
              style={{
                display: "grid",
                placeItems: "center",
                width: 32,
                height: 32,
                borderRadius: 10,
                background: "color-mix(in srgb, var(--accent) 16%, transparent)",
                color: "var(--accent)",
              }}
            >
              <Icon name={icon} size={17} />
            </div>
          )}
          <div className="grow" style={{ minWidth: 0 }}>
            <h2>{title}</h2>
            {subtitle && <div className="sub">{subtitle}</div>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" size={17} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel = "Delete",
  tone = "danger",
  onCancel,
  onConfirm,
}: {
  title: string;
  body: string;
  confirmLabel?: string;
  tone?: "danger" | "primary";
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      size="sm"
      title={title}
      icon="info"
      onClose={onCancel}
      footer={
        <>
          <div className="grow" />
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn" data-variant={tone === "danger" ? "danger" : "primary"} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="soft" style={{ fontSize: 13, lineHeight: 1.6 }}>
        {body}
      </p>
    </Modal>
  );
}

export function EmptyState({
  icon = "box",
  title,
  body,
  action,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="art">
        <Icon name={icon} size={26} />
      </div>
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      className="switch"
      data-on={on}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
    />
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useStore();
  if (!toasts.length) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast" data-tone={t.tone}>
          <div className="bar" />
          <div className="grow">
            <div className="title">{t.title}</div>
            {t.detail && <div className="detail">{t.detail}</div>}
          </div>
          <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => dismissToast(t.id)} aria-label="Dismiss">
            <Icon name="x" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div
      style={{
        display: "inline-flex",
        padding: 3,
        gap: 2,
        background: "var(--surface-2)",
        border: "1px solid var(--border)",
        borderRadius: 10,
      }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            height: 26,
            padding: "0 10px",
            borderRadius: 7,
            fontSize: 12,
            fontWeight: 600,
            color: value === o.value ? "var(--text)" : "var(--text-mute)",
            background: value === o.value ? "var(--surface)" : "transparent",
            boxShadow: value === o.value ? "var(--shadow-sm)" : "none",
          }}
        >
          {o.icon && <Icon name={o.icon} size={13} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SkeletonCards({ count = 6 }: { count?: number }) {
  return (
    <div className="grid">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="skeleton-card shimmer" />
      ))}
    </div>
  );
}

export function SourceNote({ source }: { source: "live" | "snapshot" | undefined }) {
  if (!source) return null;
  return source === "live" ? (
    <span className="badge" data-tone="ok">
      <span className="dot" /> Live catalogue
    </span>
  ) : (
    <span className="badge" data-tone="warn">
      <span className="dot" /> Offline snapshot
    </span>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
      <h3 className="section-title" style={{ margin: 0 }}>
        {children}
      </h3>
      <div className="grow" />
      {right}
    </div>
  );
}
