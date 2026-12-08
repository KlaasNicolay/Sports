import { ErrorNote, Sheet } from "./ui";

/**
 * Eigen bevestigingsvenster. `window.confirm` werkt niet in de WKWebView van
 * de iPhone-app, dus die gebruiken we nergens.
 */
export function Confirm({
  title,
  message,
  confirmLabel,
  tone = "danger",
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  /** "danger" voor iets wat je kwijtraakt, "primary" voor een gewone stap. */
  tone?: "danger" | "primary";
  busy?: boolean;
  error?: unknown;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet
      title={title}
      onClose={onCancel}
      footer={
        <div className="row-end">
          <button className="btn btn-ghost" onClick={onCancel}>
            Annuleren
          </button>
          <button className={`btn btn-${tone}`} onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </button>
        </div>
      }
    >
      <p>{message}</p>
      <ErrorNote error={error} />
    </Sheet>
  );
}
