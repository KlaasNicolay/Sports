import { useEffect, useRef, useState, type ReactNode } from "react";
import type { BlockType, Pr } from "../../../shared/types";
import { BLOCK_LABEL, initials, parseNum, prText } from "../format";

const ICONS = {
  feed: "M4 6h16M4 12h16M4 18h10",
  blocks: "M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z",
  play: "M8 5v14l11-7z",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  plus: "M12 5v14M5 12h14",
  check: "M5 12.5l4.5 4.5L19 7.5",
  x: "M6 6l12 12M18 6L6 18",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  back: "M15 6l-6 6 6 6",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  comment: "M4 5h16v11H9l-5 4z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  flame: "M12 21c4 0 6-2.7 6-6 0-3.5-3-5-3-9-3 1-5 4-5 6-1-.5-2-2-2-2-1 1.500-2 3.500-2 5 0 3.300 2 6 6 6z",
  pulse: "M3 12h4l2-6 4 12 2-6h6",
  weight: "M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  lock: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3",
  trophy: "M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a3 3 0 0 0 4 3M16 6h4v1a3 3 0 0 1-4 3M12 13v4M8 20h8",
  watch: "M8 6l1-4h6l1 4M8 18l1 4h6l1-4M6 6h12v12H6z",
  edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  stop: "M7 7h10v10H7z",
  swap: "M4 8h14l-3-3M20 16H6l3 3",
  ban: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.600 5.600l12.800 12.800",
  calendar: "M5 6h14v14H5zM5 10h14M9 3v4M15 3v4",
  spark: "M12 3l2.2 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z",
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, filled }: { name: IconName; size?: number; filled?: boolean }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function BlockTag({ type }: { type: BlockType }) {
  return (
    <span className="block-tag" data-block={type}>
      {BLOCK_LABEL[type]}
    </span>
  );
}

export function PrBadges({ prs }: { prs: Pr[] }) {
  if (!prs.length) return null;
  return (
    <ul className="prs" aria-label="Persoonlijke records">
      {prs.map((pr) => (
        <li key={`${pr.exerciseId}-${pr.kind}`} className="pr">
          <Icon name="trophy" size={14} />
          <span>PR</span> {prText(pr)}
        </li>
      ))}
    </ul>
  );
}

/** Paneel dat op de telefoon van onderen inschuift en op desktop midden in beeld staat. */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "sheet sheet-wide" : "sheet"}
      onClose={onClose}
      onClick={(e) => {
        // Een klik op de achtergrond sluit het paneel.
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet-body">
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Sluiten">
            <Icon name="x" />
          </button>
        </header>
        <div className="sheet-scroll">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p className="error" role="alert">
      {error instanceof Error ? error.message : "Er ging iets mis."}
    </p>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Loading() {
  return <div className="loading" aria-busy="true" aria-label="Laden" />;
}

export function PageHead({
  title,
  back,
  actions,
  kicker,
}: {
  title: string;
  back?: () => void;
  actions?: ReactNode;
  kicker?: string;
}) {
  return (
    <header className="page-head">
      {back && (
        <button className="icon-btn" onClick={back} aria-label="Terug">
          <Icon name="back" />
        </button>
      )}
      <div className="page-title">
        {kicker && <span className="kicker">{kicker}</span>}
        <h1>{title}</h1>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

/** Schakelaar tussen een paar opties, bv. Week / Maand. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Getalveld dat halve invoer ("62," of leeg) laat staan tijdens het typen.
 * Komma en punt werken allebei als decimaalteken.
 */
export function NumInput({
  value,
  onChange,
  label,
  decimal,
  placeholder,
  unit,
}: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  label: string;
  decimal?: boolean;
  placeholder?: string;
  unit?: string;
}) {
  const [text, setText] = useState(value == null ? "" : String(value).replace(".", ","));
  const parsed = parseNum(text);
  // Neem een waarde van buiten over, tenzij die gelijk is aan wat er al staat.
  if ((value ?? null) !== parsed && !(text.trim() !== "" && parsed === null)) {
    setText(value == null ? "" : String(value).replace(".", ","));
  }
  return (
    <span className="num" data-decimal={decimal ? "" : undefined}>
      <input
        inputMode={decimal ? "decimal" : "numeric"}
        aria-label={label}
        placeholder={placeholder ?? "–"}
        value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const next = e.target.value.replace(decimal ? /[^0-9.,]/g : /[^0-9]/g, "");
          setText(next);
          const n = parseNum(next);
          if (next.trim() === "" || n !== null) onChange(n === null ? null : decimal ? n : Math.round(n));
        }}
      />
      {unit && <span className="num-unit">{unit}</span>}
    </span>
  );
}
