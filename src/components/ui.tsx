import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { DueState } from '../lib/maintenance';

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Rendered at the end of <body>: inside the blurred top bar, a fixed pop-up would be clipped to the bar.
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn ghost sm" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body" style={wide ? { flex: 1, padding: 0 } : undefined}>
          {children}
        </div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** In-app replacement for window.confirm on destructive actions. */
export function ConfirmModal({
  title,
  body,
  confirmLabel = 'Remove',
  onConfirm,
  onClose,
}: {
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn danger"
            onClick={async () => {
              await onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p>{body}</p>
    </Modal>
  );
}

const PHONE_QUERY = '(max-width: 820px)';
/** True at the phone layout width (matches the CSS breakpoint for the bottom tab bar). */
export function useIsPhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="faint">{hint}</small>}
    </label>
  );
}

const DUE_LABEL: Record<DueState, string> = { overdue: 'Overdue', soon: 'Due soon', ok: 'OK', unknown: 'No history' };
const DUE_CLASS: Record<DueState, string> = { overdue: 'bad', soon: 'warn', ok: 'ok', unknown: '' };

export function DuePill({ state }: { state: DueState }) {
  return (
    <span className={`pill ${DUE_CLASS[state]}`}>
      <span className="dot" />
      {DUE_LABEL[state]}
    </span>
  );
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="icon-wrap">{icon}</div>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

/** Semi-circular gauge with a coloured arc and optional redline zone. */
export function Gauge({
  value,
  min = 0,
  max,
  unit,
  label,
  redFrom,
  decimals = 0,
}: {
  value: number | null | undefined;
  min?: number;
  max: number;
  unit: string;
  label: string;
  redFrom?: number;
  decimals?: number;
}) {
  const R = 80;
  const C = Math.PI * R; // half circumference
  const pct = value == null ? 0 : Math.min(1, Math.max(0, (value - min) / (max - min)));
  const red = redFrom != null ? (redFrom - min) / (max - min) : 1;
  const hot = redFrom != null && value != null && value >= redFrom;
  return (
    <div className="card gauge" aria-label={`${label}: ${value == null ? 'no data' : value.toFixed(decimals)} ${unit}`}>
      <div className="stat-label" style={{ justifySelf: 'start' }}>{label}</div>
      <svg viewBox="0 0 200 118">
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--bg-elev-2)" strokeWidth="14" strokeLinecap="round" />
        {redFrom != null && (
          <path
            d="M20 100 A80 80 0 0 1 180 100"
            fill="none"
            stroke="color-mix(in srgb, var(--bad) 35%, transparent)"
            strokeWidth="14"
            strokeDasharray={`0 ${C * red} ${C * (1 - red)} ${C}`}
          />
        )}
        <path
          d="M20 100 A80 80 0 0 1 180 100"
          fill="none"
          stroke={hot ? 'var(--bad)' : 'var(--accent)'}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={`${C * pct} ${C}`}
          style={{ transition: 'stroke-dasharray 0.35s ease' }}
        />
      </svg>
      <div className="gauge-readout">
        <div className="gauge-value">{value == null ? '—' : value.toFixed(decimals)}</div>
        <div className="gauge-unit">{unit}</div>
      </div>
    </div>
  );
}

export const fmtMiles = (n: number) => Math.round(n).toLocaleString('en-US');
export const fmtDate = (iso: string) =>
  new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
