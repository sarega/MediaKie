import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, QrCode, RefreshCw, Smartphone, Wifi, X } from 'lucide-react';
import { generateQrCode } from '../lib/qrcode';
import { ToggleSwitch } from '../ui/ToggleSwitch';

interface SharingState {
  enabled: boolean;
  host: string;
  addresses: string[];
  password: string;
  pairUrl: string;
  clients: number;
}

type Props = {
  onClose: () => void;
};

export function MobileAccessModal({ onClose }: Props) {
  const [state, setState] = useState<SharingState | null>(null);
  const [selectedIp, setSelectedIp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<'url' | 'code' | ''>('');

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
      setError(e?.message || 'Could not load LAN sharing status.');
    }
  };

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 5000);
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
      setError(e?.message || 'Failed to update LAN sharing');
    } finally {
      setBusy(false);
    }
  };

  const activeHost = state?.enabled ? (selectedIp ? `${selectedIp}:48362` : state.host) : '';
  const activeUrl = activeHost ? `http://${activeHost}/` : '';
  const activePairUrl = activeHost && state?.password ? `http://${activeHost}/pair/${state.password}` : '';

  const qr = useMemo(() => {
    if (!activePairUrl) return null;
    try {
      return generateQrCode(activePairUrl);
    } catch {
      return null;
    }
  }, [activePairUrl]);

  const copyText = async (value: string, kind: 'url' | 'code') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      setTimeout(() => setCopied(''), 1800);
    } catch {
      /* clipboard may be unavailable */
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mobile and LAN QR access"
      data-testid="mobile-access-modal"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-neutral-700 bg-neutral-900 p-5 text-xs text-neutral-200 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode size={16} className="text-teal-300" />
            <h3 className="text-sm font-semibold text-white">Connect Mobile / LAN (QR Code)</h3>
          </div>
          <button
            type="button"
            aria-label="Close mobile access dialog"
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
              Local Network Access
            </div>
            <p className="text-[11px] text-neutral-400">
              {state?.enabled
                ? `Active on port 48362 · ${state.clients} connected device${state.clients === 1 ? '' : 's'}`
                : 'Turn ON to connect from iPhone, iPad, or another computer on the same Wi-Fi.'}
            </p>
          </div>
          <ToggleSwitch
            label="Local Network Access"
            disabled={busy || !state}
            checked={Boolean(state?.enabled)}
            onChange={(v) => void toggleLan(v)}
          />
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-rose-200">
            {error}
          </p>
        )}

        {state?.enabled && qr && (
          <div className="space-y-3">
            <div className="flex flex-col items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-950/80 p-4">
              <div className="rounded-xl bg-white p-2.5 shadow-lg">
                <svg
                  viewBox={`0 0 ${qr.size} ${qr.size}`}
                  className="h-52 w-52"
                  shapeRendering="crispEdges"
                  role="img"
                  aria-label="QR code for instant mobile login"
                >
                  <rect width={qr.size} height={qr.size} fill="#ffffff" />
                  <path d={qr.svgPath} fill="#09090b" />
                </svg>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-teal-200">
                <Smartphone size={12} />
                <span>Scan with iPhone / Android camera to connect immediately</span>
              </div>
            </div>

            {state.addresses.length > 1 && (
              <div className="space-y-1">
                <span className="text-[11px] text-neutral-400">Network interface IP</span>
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

            <div className="grid gap-2 rounded-xl border border-neutral-800 bg-neutral-950/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-neutral-500">URL</div>
                  <div className="truncate font-mono text-xs text-neutral-100">{activeUrl}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(activePairUrl, 'url')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] text-neutral-200 hover:bg-neutral-700"
                >
                  {copied === 'url' ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                  {copied === 'url' ? 'Copied' : 'Copy QR Link'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-neutral-800 pt-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-neutral-500">Manual Access Code</div>
                  <div className="truncate font-mono text-xs text-teal-300">{state.password}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(state.password, 'code')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] text-neutral-200 hover:bg-neutral-700"
                >
                  {copied === 'code' ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                  {copied === 'code' ? 'Copied' : 'Copy Code'}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-neutral-500">
              <span>Trusted Wi-Fi only · HTTP unencrypted</span>
              <button
                type="button"
                onClick={() => void load()}
                className="inline-flex items-center gap-1 text-neutral-400 hover:text-white"
              >
                <RefreshCw size={11} />
                Refresh
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
