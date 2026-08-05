import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { QRCodeCanvas } from 'qrcode.react';
import {
  ArrowRight,
  Check,
  Copy,
  Link2,
  Loader2,
  LogOut,
  Phone,
  QrCode,
  RefreshCw,
  Smartphone,
  Unplug,
} from 'lucide-react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import BanWarning from './BanWarning.jsx';

const QR_TTL = 55; // detik — QR Baileys diperbarui otomatis

export default function ConnectPage() {
  const { conn, setPage, addToast } = useApp();
  const [method, setMethod] = useState('qr'); // 'qr' | 'pairing'
  const [busy, setBusy] = useState(false);
  const [pairCode, setPairCode] = useState('');
  const [pairNumber, setPairNumber] = useState('');
  const [qrSecondsLeft, setQrSecondsLeft] = useState(QR_TTL);
  const [requestingQr, setRequestingQr] = useState(false);
  const connState = conn?.state || 'idle';
  const connected = connState === 'connected';

  /* ---------- QR ---------- */
  const requestQr = useCallback(async () => {
    setRequestingQr(true);
    try {
      await api('/api/connect/qr', { method: 'POST' });
    } catch (err) {
      addToast('error', 'Gagal', err.message);
    } finally {
      setRequestingQr(false);
    }
  }, [addToast]);

  // Auto-request QR saat halaman dibuka dengan metode qr & belum connected
  useEffect(() => {
    if (method === 'qr' && !connected && !busy) requestQr();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method, connected]);

  // Countdown QR + auto-refresh
  useEffect(() => {
    if (method !== 'qr' || connected) return;
    setQrSecondsLeft(QR_TTL);
    const t = setInterval(() => setQrSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [method, connected, connState, conn?.qr]);

  useEffect(() => {
    if (qrSecondsLeft === 0 && method === 'qr' && !connected) requestQr();
  }, [qrSecondsLeft, method, connected, requestQr]);

  // Reset pairing state saat koneksi berubah
  useEffect(() => {
    if (connState !== 'pairing') setPairCode('');
  }, [connState]);

  /* ---------- Pairing ---------- */
  const requestPairing = async () => {
    setBusy(true);
    setPairCode('');
    try {
      const res = await api('/api/connect/pairing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: pairNumber }),
      });
      setPairCode(res.code);
      addToast('success', 'Pairing Code aman', 'Masukin kode-nya di WA: Setelan → Perangkat Tertaut.');
    } catch (err) {
      addToast('error', 'Gagal', err.message);
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(pairCode);
      addToast('success', 'Ke-salin', 'Pairing code udah di-copy.');
    } catch {
      addToast('info', 'Salin manual', `Kodenya: ${pairCode}`);
    }
  };

  const doDisconnect = async () => {
    try {
      await api('/api/disconnect', { method: 'POST' });
      addToast('info', 'Diputus', 'Koneksi diputus, session aman kok.');
    } catch (err) {
      addToast('error', 'Gagal', err.message);
    }
  };

  const doLogout = async () => {
    if (!window.confirm('Logout = session kehapus. Nanti harus scan ulang loh. Lanjut?')) return;
    try {
      await api('/api/logout', { method: 'POST' });
      addToast('success', 'Udah Logout', 'Session WA dihapus.');
    } catch (err) {
      addToast('error', 'Gagal', err.message);
    }
  };

  /* ================= Connected ================= */
  if (connected) {
    return (
      <div className="space-y-4">
        <Hero />
        <BanWarning />
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="card overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-brand via-emerald-400 to-cyan-400" />
          <div className="p-6 sm:p-8">
            <div className="flex flex-col items-center gap-4 text-center">
              {/* Radar ring di sekitar ikon */}
              <div className="relative h-24 w-24">
                <span className="absolute inset-0 rounded-3xl bg-brand/10" style={{ animation: 'radar 2.4s ease-out infinite' }} />
                <span className="absolute inset-0 rounded-3xl bg-brand/10" style={{ animation: 'radar 2.4s ease-out 0.8s infinite' }} />
                <motion.div
                  initial={{ scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.1 }}
                  className="relative grid h-24 w-24 place-items-center rounded-3xl bg-gradient-to-br from-brand/25 to-cyan-400/20 text-brand"
                >
                  <Check className="h-11 w-11" strokeWidth={2.5} />
                </motion.div>
              </div>
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
                <h2 className="font-display text-2xl font-bold tracking-tight text-white">Nyambung nih! 🎉</h2>
                <p className="mt-1 text-sm text-slate-400">Session ke-save permanen — gak perlu scan ulang.</p>
              </motion.div>
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.25 }}
                className="flex items-center gap-2 rounded-xl border border-brand/25 bg-brand/10 px-4 py-2.5 font-mono text-lg font-bold tracking-wider text-brand"
              >
                <Phone className="h-4 w-4" />
                {conn.phone || '—'}
              </motion.div>
              {conn.mock && !conn.realSession && (
                <div className="rounded-lg bg-amber-400/10 px-3 py-1.5 text-[11px] font-semibold text-amber-300">
                  MODE UJI — koneksi cuma simulasi, gak beneran
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} className="btn-primary" onClick={() => setPage('send')}>
                  Gas, Kirim Video <ArrowRight className="h-4 w-4" />
                </motion.button>
                <button className="btn-ghost" onClick={doDisconnect}>
                  <Unplug className="h-4 w-4" /> Putusin
                </button>
                <button className="btn-danger" onClick={doLogout}>
                  <LogOut className="h-4 w-4" /> Logout
                </button>
              </div>
            </div>
          </div>
        </motion.div>

        <StepList state={connState} phone={conn.phone} />
      </div>
    );
  }

  /* ================= Connecting / QR / Pairing ================= */
  return (
    <div className="space-y-4">
      <Hero />
      <BanWarning />

      {/* Pilihan metode */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-white/5 p-1.5">
        {[
          { id: 'qr', label: 'QR Code', icon: <QrCode className="h-4 w-4" />, desc: 'Scan dari HP' },
          { id: 'pairing', label: 'Pairing Code', icon: <Link2 className="h-4 w-4" />, desc: 'Kode 8 digit' },
        ].map((m) => (
          <button
            key={m.id}
            onClick={() => setMethod(m.id)}
            className={`relative rounded-xl px-3 py-2.5 text-center transition ${method === m.id ? 'text-ink-950' : 'text-slate-400 hover:text-white'}`}
          >
            {method === m.id && (
              <motion.div layoutId="method-pill" className="absolute inset-0 rounded-xl bg-gradient-to-r from-brand to-cyan-400" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />
            )}
            <span className="relative z-10 flex items-center justify-center gap-2 text-sm font-bold">
              {m.icon} {m.label}
            </span>
            <span className={`relative z-10 block text-[10px] ${method === m.id ? 'text-ink-900/70' : 'text-slate-500'}`}>{m.desc}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        {method === 'qr' ? (
          <motion.div key="qr" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
            <QrPanel
              qr={connState === 'qr' ? conn?.qr : null}
              requesting={requestingQr}
              onRefresh={requestQr}
              secondsLeft={qrSecondsLeft}
              state={connState}
            />
          </motion.div>
        ) : (
          <motion.div key="pairing" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
            <PairingPanel
              number={pairNumber}
              setNumber={setPairNumber}
              busy={busy}
              code={pairCode}
              onRequest={requestPairing}
              onCopy={copyCode}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <StepList state={connState} />
    </div>
  );
}

/* ================= Hero ================= */
function Hero() {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent px-6 py-8 text-center sm:py-10">
      {/* glow dekoratif */}
      <div className="pointer-events-none absolute -top-20 left-1/2 h-40 w-72 -translate-x-1/2 rounded-full bg-brand/15 blur-[80px]" />
      <div className="relative">
        <div className="inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-brand">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand" />
          KyyPureStatus · by KyyDevv
        </div>
        <h1 className="font-display mt-4 text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl">
          Status HD.
          <br />
          <span className="grad-text">Auto Tajam.</span>
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-400">
          Kirim video ke WA lu sendiri, terus tinggal <b className="text-slate-200">teruskan ke Status</b> — hasilnya
          tajam HD, bukan hasil kompres ulang dari galeri. Simpel kan? 🔥
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11px]">
          <span className="pill border-brand/30 bg-brand/10 text-brand">≤30 dtk → 1080p</span>
          <span className="pill border-cyan-400/30 bg-cyan-400/10 text-cyan-300">≤60 dtk → 720p</span>
          <span className="pill">H.264 + AAC</span>
          <span className="pill">Auto portrait</span>
        </div>
      </div>
    </div>
  );
}

/* ================= Panel QR ================= */
function QrPanel({ qr, requesting, onRefresh, secondsLeft, state }) {
  const pct = (secondsLeft / QR_TTL) * 100;
  const waiting = state === 'starting' || state === 'reconnecting' || state === 'connecting' || state === 'idle';

  return (
    <div className="card p-6 text-center sm:p-8">
      <h2 className="text-lg font-extrabold text-white">Scan QR-nya</h2>
      <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-400">
        Buka <b className="text-slate-200">WA</b> → titik 3 (⋯) → <b className="text-slate-200">Perangkat Tertaut</b> →{' '}
        <b className="text-slate-200">Tautkan Perangkat</b> → langsung scan QR di bawah. Gampang kok.
      </p>

      <div className="mt-6 flex justify-center">
        <div className="relative">
          {qr ? (
            <motion.div
              key={qr.slice(0, 40)}
              initial={{ opacity: 0, scale: 0.88, rotate: -3 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 220, damping: 20 }}
              className="relative rounded-2xl bg-white p-4 shadow-glow-cyan"
            >
              {/* frame corner bercahaya */}
              <span className="qr-corner -left-1.5 -top-1.5 border-l-[3px] border-t-[3px] rounded-tl-lg" />
              <span className="qr-corner -right-1.5 -top-1.5 border-r-[3px] border-t-[3px] rounded-tr-lg" />
              <span className="qr-corner -left-1.5 -bottom-1.5 border-l-[3px] border-b-[3px] rounded-bl-lg" />
              <span className="qr-corner -right-1.5 -bottom-1.5 border-r-[3px] border-b-[3px] rounded-br-lg" />
              <QRCodeCanvas value={qr} size={216} level="M" marginSize={0} fgColor="#0f172a" bgColor="#ffffff" />
              {/* scan line */}
              <div className="pointer-events-none absolute inset-x-3 overflow-hidden rounded-2xl" style={{ top: 12, bottom: 12 }}>
                <div className="absolute left-0 right-0 h-12 animate-scan bg-gradient-to-b from-transparent via-cyan-400/30 to-transparent" />
              </div>
            </motion.div>
          ) : (
            <div className="grid h-[248px] w-[248px] place-items-center rounded-2xl border-2 border-dashed border-line bg-white/[0.03]">
              {waiting ? (
                <div className="flex flex-col items-center gap-3 text-slate-400">
                  <Loader2 className="h-8 w-8 animate-spin text-brand" />
                  <span className="text-xs font-medium">Nyiapin koneksi…</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 text-slate-400">
                  <QrCode className="h-8 w-8" />
                  <span className="text-xs font-medium">QR-nya belum keluar</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Countdown ring + refresh */}
      <div className="mt-6 flex items-center justify-center gap-4">
        <div className="relative h-11 w-11">
          <svg viewBox="0 0 44 44" className="h-11 w-11 -rotate-90">
            <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(148,163,184,0.15)" strokeWidth="3.5" />
            <motion.circle
              cx="22" cy="22" r="18" fill="none"
              stroke="#25D366" strokeWidth="3.5" strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 18}
              animate={{ strokeDashoffset: 2 * Math.PI * 18 * (1 - pct / 100) }}
              transition={{ ease: 'linear', duration: 1 }}
            />
          </svg>
          <span className="absolute inset-0 grid place-items-center text-[11px] font-bold text-slate-300">{secondsLeft}</span>
        </div>
        <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.95 }} className="btn-ghost !py-2 text-xs" onClick={onRefresh} disabled={requesting}>
          <RefreshCw className={`h-3.5 w-3.5 ${requesting ? 'animate-spin' : ''}`} /> Refresh QR
        </motion.button>
      </div>
      <p className="mt-3 text-[11px] text-slate-500">QR auto refresh tiap ±{QR_TTL} detik biar gak basi.</p>
    </div>
  );
}

/* ================= Panel Pairing ================= */
function PairingPanel({ number, setNumber, busy, code, onRequest, onCopy }) {
  const digits = code ? code.split('') : [];
  return (
    <div className="card p-6 sm:p-8">
      <h2 className="text-lg font-extrabold text-white">Pairing Code</h2>
      <p className="mt-1 text-xs leading-relaxed text-slate-400">
        Buat yang HP-nya susah scan QR. Isi nomor WA (format internasional), terus klik{' '}
        <b className="text-slate-200">Ambil Kode</b>.
      </p>

      <div className="mt-5 space-y-3">
        <div>
          <label className="label">Nomor WA (contoh: 6281234567890)</label>
          <div className="flex gap-2">
            <input
              className="input font-mono"
              placeholder="628xxxxxxxxxx"
              inputMode="numeric"
              value={number}
              onChange={(e) => setNumber(e.target.value.replace(/[^\d]/g, ''))}
              onKeyDown={(e) => e.key === 'Enter' && !busy && onRequest()}
            />
            <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }} className="btn-primary shrink-0" onClick={onRequest} disabled={busy || number.length < 9}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
              Ambil Kode
            </motion.button>
          </div>
        </div>

        <AnimatePresence>
          {code && (
            <motion.div
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 22 }}
              className="rounded-2xl border border-cyan-400/25 bg-cyan-400/[0.06] p-6 text-center"
            >
              <div className="text-[11px] font-semibold uppercase tracking-widest text-cyan-300">Pairing Code</div>
              {/* digit dengan animasi stagger */}
              <div className="mt-3 flex items-center justify-center gap-1.5">
                {digits.slice(0, 4).map((d, i) => (
                  <motion.span
                    key={`a${i}`}
                    initial={{ opacity: 0, y: 18, rotateX: 90 }}
                    animate={{ opacity: 1, y: 0, rotateX: 0 }}
                    transition={{ delay: 0.1 + i * 0.07, type: 'spring', stiffness: 300, damping: 20 }}
                    className="grid h-12 w-9 place-items-center rounded-lg border border-cyan-400/30 bg-ink-900/70 font-mono text-2xl font-black text-white shadow-[0_0_14px_rgba(34,211,238,0.15)]"
                  >
                    {d}
                  </motion.span>
                ))}
                <motion.span
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.4 }}
                  className="mx-1 font-mono text-2xl font-black text-cyan-400"
                >
                  ·
                </motion.span>
                {digits.slice(4, 8).map((d, i) => (
                  <motion.span
                    key={`b${i}`}
                    initial={{ opacity: 0, y: 18, rotateX: 90 }}
                    animate={{ opacity: 1, y: 0, rotateX: 0 }}
                    transition={{ delay: 0.4 + i * 0.07, type: 'spring', stiffness: 300, damping: 20 }}
                    className="grid h-12 w-9 place-items-center rounded-lg border border-cyan-400/30 bg-ink-900/70 font-mono text-2xl font-black text-white shadow-[0_0_14px_rgba(34,211,238,0.15)]"
                  >
                    {d}
                  </motion.span>
                ))}
              </div>
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="btn-ghost mt-4 !py-2 text-xs"
                onClick={onCopy}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.9 }}
              >
                <Copy className="h-3.5 w-3.5" /> Salin
              </motion.button>
              <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
                Di HP lu: WA → titik 3 → <b className="text-slate-300">Perangkat Tertaut</b> →{' '}
                <b className="text-slate-300">Tautkan Perangkat</b> → <b className="text-slate-300">Tautkan dengan nomor telepon saja</b> →{' '}
                masukin kode tadi. Cepet ya, ±5 menit doang.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ================= Step list ================= */
function StepList({ state, phone }) {
  const steps = [
    { key: 'connect', label: 'Nyambung ke WA', icon: <Loader2 className="h-4 w-4" /> },
    { key: 'scan', label: 'Scan QR / masukin pairing code', icon: <Smartphone className="h-4 w-4" /> },
    { key: 'done', label: phone ? `Nyambung sebagai ${phone}` : 'Nyambung', icon: <Check className="h-4 w-4" /> },
  ];
  const idx = state === 'connected' ? 2 : state === 'qr' || state === 'pairing' ? 1 : 0;

  return (
    <div className="card p-5">
      <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">Status Koneksi</div>
      <div className="mt-3 space-y-2.5">
        {steps.map((s, i) => {
          const done = i < idx;
          const active = i === idx;
          return (
            <motion.div
              key={s.key}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.12 }}
              className="flex items-center gap-3"
            >
              <div
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[11px] transition-colors ${
                  done ? 'border-brand/40 bg-brand/15 text-brand' : active ? 'border-cyan-400/50 bg-cyan-400/10 text-cyan-300' : 'border-line bg-white/5 text-slate-600'
                }`}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : active ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : i + 1}
              </div>
              <span className={`text-sm ${done ? 'text-slate-300' : active ? 'font-semibold text-white' : 'text-slate-600'}`}>{s.label}</span>
              {active && state === 'reconnecting' && <span className="text-[10px] text-amber-400">(lagi nyoba ulang…)</span>}
            </motion.div>
          );
        })}
      </div>
      {state === 'logged_out' && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-3 rounded-lg bg-red-400/10 px-3 py-2 text-[11px] text-red-300"
        >
          Session udah di-logout. Scan ulang / pairing lagi buat nyambung.
        </motion.div>
      )}
    </div>
  );
}
