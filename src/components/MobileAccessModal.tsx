import {ui} from '../i18n';
import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Laptop, QrCode, RefreshCw, ShieldCheck, Smartphone, Wifi, X } from 'lucide-react';
import { generateQrCode } from '../lib/qrcode';
import { ToggleSwitch } from '../ui/ToggleSwitch';

export interface PendingLanRequest {
  id: string;
  label: string;
  ip: string;
  createdAt: number;
}

interface SharingState {
  enabled: boolean;
  host: string;
  localHost?: string;
  addresses: string[];
  pin?: string;
  password: string;
  pairUrl: string;
  clients: number;
  pendingRequests?: PendingLanRequest[];
}

type Props = {
  onClose: () => void;
};

function formatPin(pin?: string) {
  if (!pin || pin.length !== 6) return pin || '';
  return `${pin.slice(0, 3)} ${pin.slice(3)}`;
}

async function respondToLanRequest(id: string, allow: boolean) {
  await fetch('/api/desktop/sharing/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, allow }),
  });
}

/**
 * Floating host-Mac notification banner whenever another Mac/device clicks
 * "Request Access from Host Mac" on the LAN pairing page.
 */
export function LanApprovalToast() {
  const [requests, setRequests] = useState<PendingLanRequest[]>([]);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    if (!(window as any).__MEDIAKIE_DESKTOP__) return;
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch('/api/desktop/sharing');
        if (!res.ok) return;
        const data: SharingState = await res.json();
        if (alive) setRequests(data.enabled && data.pendingRequests ? data.pendingRequests : []);
      } catch {
        /* ignore transient errors */
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 2500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (!requests.length) return null;

  const handle = async (id: string, allow: boolean) => {
    setBusyId(id);
    try {
      await respondToLanRequest(id, allow);
      setRequests((prev) => prev.filter((r) => r.id !== id));
    } finally {
      setBusyId('');
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[140] w-80 space-y-2"
    >
      {requests.map((req) => (
        <div
          key={req.id}
          className="rounded-xl border border-teal-500/50 bg-neutral-900/95 p-3.5 text-xs text-neutral-100 shadow-2xl backdrop-blur"
        >
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-teal-400" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-white">{ui('LAN Access Request')}</p>
              <p className="mt-0.5 text-neutral-300">
                <strong>{req.label}</strong> <span className="font-mono text-neutral-400">({req.ip})</span> {ui('wants to connect.')}
              </p>
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              disabled={busyId === req.id}
              onClick={() => void handle(req.id, false)}
              className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-300 hover:bg-neutral-700 disabled:opacity-50"
            >
              {ui('Deny')}
            </button>
            <button
              type="button"
              disabled={busyId === req.id}
              onClick={() => void handle(req.id, true)}
              className="rounded-lg bg-teal-400 px-3.5 py-1.5 text-xs font-semibold text-neutral-950 hover:bg-teal-300 disabled:opacity-50"
            >
              {ui('Allow')}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function MobileAccessModal({ onClose }: Props) {
  const [state, setState] = useState<SharingState | null>(null);
  const [selectedIp, setSelectedIp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<'url' | 'local' | 'pin' | ''>('');

  const load = async () => {
    setError('');
    try {
      const res = await fetch('/api/desktop/sharing');
      if (!res.ok) throw new Error('LAN sharing is only available from the Mac Desktop app.');
      const data: SharingState = await res.json();
      setState(data);
      if (data.addresses?.length && !data.addresses.includes(selectedIp)) {
        setSelectedIp(data.addresses[0]);
      }
    } catch (e: any) {
      setError(e?.message || ui('Could not load LAN sharing status.'));
    }
  };

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 2500);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearInterval(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const toggleLan = async (enabled: boolean) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/desktop/sharing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to toggle LAN access');
      setState(data);
      if (data.addresses?.length) setSelectedIp(data.addresses[0]);
    } catch (e: any) {
      setError(e?.message || ui('Failed to update LAN sharing'));
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (id: string, allow: boolean) => {
    await respondToLanRequest(id, allow);
    await load();
  };

  const activeHost = state?.enabled ? (selectedIp ? `${selectedIp}:48362` : state.host) : '';
  const activeUrl = activeHost ? `http://${activeHost}/` : '';
  const localUrl = state?.enabled && state.localHost ? `http://${state.localHost}/` : '';
  const activePairUrl = activeHost && state?.password ? `http://${activeHost}/pair/${state.password}` : '';

  const qr = useMemo(() => {
    if (!activePairUrl) return null;
    try {
      return generateQrCode(activePairUrl);
    } catch {
      return null;
    }
  }, [activePairUrl]);

  const copyText = async (value: string, kind: 'url' | 'local' | 'pin') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      setTimeout(() => setCopied(''), 1800);
    } catch {
      /* clipboard may be unavailable */
    }
  };

  const pending = state?.pendingRequests || [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ui('Mobile and LAN QR access')}
      data-testid="mobile-access-modal"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-md space-y-3.5 overflow-y-auto rounded-2xl border border-neutral-700 bg-neutral-900 p-5 text-xs text-neutral-200 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode size={16} className="text-teal-300" />
            <h3 className="text-sm font-semibold text-white">{ui('Connect Another Mac / Mobile (LAN)')}</h3>
          </div>
          <button
            type="button"
            aria-label={ui('Close mobile access dialog')}
            onClick={onClose}
            className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-neutral-950/70 p-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 font-medium text-neutral-100">
              <Wifi size={13} className={state?.enabled ? 'text-emerald-400' : 'text-neutral-500'} />
              {ui('Local Network Access')}
            </div>
            <p className="text-[11px] text-neutral-400">
              {state?.enabled
                ? (state.clients===1?ui('Active on port 48362 · {0} connected device (7-day login)',1):ui('Active on port 48362 · {0} connected devices (7-day login)',state.clients))
                : ui('Turn ON to connect from another Mac, iPhone, or iPad on the same Wi-Fi.')}
            </p>
          </div>
          <ToggleSwitch
            label={ui('Local Network Access')}
            disabled={busy || !state}
            checked={Boolean(state?.enabled)}
            onChange={(v) => void toggleLan(v)}
          />
        </div>

        {pending.length > 0 && (
          <div className="space-y-2 rounded-xl border border-teal-500/50 bg-teal-500/10 p-3">
            <p className="flex items-center gap-1.5 font-semibold text-teal-200">
              <ShieldCheck size={14} /> {ui('Waiting for Approval (')}{pending.length})
            </p>
            {pending.map((req) => (
              <div key={req.id} className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-neutral-950/80 p-2">
                <div className="min-w-0">
                  <div className="truncate font-medium text-white">{req.label}</div>
                  <div className="font-mono text-[10px] text-neutral-400">{req.ip}</div>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button type="button" onClick={() => void handleApprove(req.id, false)} className="rounded border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 hover:bg-neutral-800">{ui('Deny')}</button>
                  <button type="button" onClick={() => void handleApprove(req.id, true)} className="rounded bg-teal-400 px-2.5 py-1 text-[11px] font-semibold text-neutral-950 hover:bg-teal-300">{ui('Allow')}</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-rose-200">
            {ui(error)}
          </p>
        )}

        {state?.enabled && qr && (
          <div className="space-y-3">
            {/* 6-digit PIN + Mac Browser URL */}
            <div className="space-y-2.5 rounded-xl border border-neutral-800 bg-neutral-950/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                    <Laptop size={11} className="text-teal-300" /> {ui('Another Mac / Browser · 6-Digit PIN')}
                  </div>
                  <div className="mt-1 font-mono text-2xl font-bold tracking-[0.22em] text-teal-300">
                    {formatPin(state.pin) || state.password}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(state.pin || state.password, 'pin')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-[11px] text-neutral-200 hover:bg-neutral-700"
                >
                  {copied === 'pin' ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                  {copied === 'pin' ? ui('Copied') : ui('Copy PIN')}
                </button>
              </div>
              <p className="text-[11px] text-neutral-400">
                {ui('Or open the URL below on your other Mac and click')} <strong>{ui('Request Access')}</strong> {ui('— no typing needed!')}
              </p>

              {localUrl && (
                <div className="flex items-center justify-between gap-2 border-t border-neutral-800 pt-2">
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-neutral-500">{ui('Mac Bookmark URL (.local)')}</div>
                    <div className="truncate font-mono text-xs text-neutral-100">{localUrl}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(localUrl, 'local')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] text-neutral-200 hover:bg-neutral-700"
                  >
                    {copied === 'local' ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    {copied === 'local' ? ui('Copied') : ui('Copy URL')}
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 border-t border-neutral-800 pt-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-neutral-500">{ui('IP URL (or Instant Link)')}</div>
                  <div className="truncate font-mono text-xs text-neutral-100">{activeUrl}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(activePairUrl, 'url')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] text-neutral-200 hover:bg-neutral-700"
                >
                  {copied === 'url' ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                  {copied === 'url' ? ui('Copied') : ui('Copy Instant Link')}
                </button>
              </div>
            </div>

            {/* QR Code for Mobile */}
            <div className="flex flex-col items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-950/80 p-3.5">
              <div className="rounded-xl bg-white p-2 shadow-lg">
                <svg
                  viewBox={`0 0 ${qr.size} ${qr.size}`}
                  className="h-44 w-44"
                  shapeRendering="crispEdges"
                  role="img"
                  aria-label={ui('QR code for instant mobile login')}
                >
                  <rect width={qr.size} height={qr.size} fill="#ffffff" />
                  <path d={qr.svgPath} fill="#09090b" />
                </svg>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-teal-200">
                <Smartphone size={12} />
                <span>{ui('Scan with iPhone / Android camera to connect immediately')}</span>
              </div>
            </div>

            {state.addresses.length > 1 && (
              <div className="space-y-1">
                <span className="text-[11px] text-neutral-400">{ui('Network interface IP')}</span>
                <div className="flex flex-wrap gap-1">
                  {state.addresses.map((ip) => (
                    <button
                      key={ip}
                      type="button"
                      aria-pressed={selectedIp === ip}
                      onClick={() => setSelectedIp(ip)}
                      className={`rounded-md border px-2 py-1 font-mono text-[11px] ${
                        selectedIp === ip
                          ? 'border-teal-400 bg-teal-500/20 text-teal-100'
                          : 'border-neutral-700 bg-neutral-800 text-neutral-300 hover:text-white'
                      }`}
                    >
                      {ip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-[11px] text-neutral-500">
              <span>{ui('Trusted Wi-Fi only · HTTP unencrypted')}</span>
              <button
                type="button"
                onClick={() => void load()}
                className="inline-flex items-center gap-1 text-neutral-400 hover:text-white"
              >
                <RefreshCw size={11} />
                {ui('Refresh')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
