import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  ArrowRight,
  CheckCircle2,
  CloudUpload,
  FileVideo,
  Film,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  UploadCloud,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { useApp } from '../App.jsx';
import { uploadVideo } from '../lib/api.js';
import { fmtBytes, fmtDuration, fmtEta, store } from '../lib/store.js';
import HistoryPanel from './HistoryPanel.jsx';

const STAGES = [
  { id: 'upload', label: 'Unggah' },
  { id: 'compress', label: 'Kompres' },
  { id: 'send', label: 'Kirim' },
  { id: 'done', label: 'Selesai' },
];

// Status lucu yang berputar saat ngompres biar gak ngebosenin
const COMPRESS_MSGS = [
  'Ngompres video…',
  'Ngilangin noise…',
  'Ngatur bitrate…',
  'Ngebut ke HD…',
  'Sabar, lagi ngoding encode…',
  'Dikit lagi…',
];

/* Counter angka yang menganimasikan perubahan nilai */
function AnimatedNumber({ value, className }) {
  const [display, setDisplay] = useState(value);
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current;
    const to = value;
    prev.current = to;
    if (from === to) return;
    const start = performance.now();
    const dur = 450;
    let raf;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className={className}>{display}</span>;
}

/* Progress ring (SVG) */
function ProgressRing({ percent, size = 120, stroke = 9, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#ringGrad)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          animate={{ strokeDashoffset: c - (c * percent) / 100 }}
          transition={{ ease: 'easeOut', duration: 0.4 }}
        />
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#25D366" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export default function SendPage() {
  const { conn, socket, addToast, setPage, effectiveConnected } = useApp();
  const [file, setFile] = useState(null); // File asli (upload)
  const [upInfo, setUpInfo] = useState(null); // hasil /api/upload {uploadId, plan, meta}
  const [upPercent, setUpPercent] = useState(0); // progress upload
  const [upPhase, setUpPhase] = useState('idle'); // idle|uploading|ready
  const [target, setTarget] = useState(store.getTarget());
  const [caption, setCaption] = useState(store.getCaption());
  const [phase, setPhase] = useState('idle'); // idle|processing|success|error
  const [stageIdx, setStageIdx] = useState(0);
  const [progress, setProgress] = useState({ percent: 0, etaSec: null, speed: null });
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [cMsgIdx, setCMsgIdx] = useState(0); // index teks lucu saat ngompres
  const fileInputRef = useRef(null);
  const confettiFired = useRef(false);

  const connected = effectiveConnected;

  // Preview URL — useMemo agar tidak bocor memory
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  /* ---------- Socket events untuk pipeline ---------- */
  useEffect(() => {
    if (!socket) return;
    const onJobStart = () => {
      confettiFired.current = false;
      setPhase('processing');
      setStageIdx(0);
      setProgress({ percent: 0, etaSec: null, speed: null });
      setError(null);
      setResult(null);
    };
    const onCompressStart = () => {
      setPhase('processing');
      setStageIdx(1);
      setProgress({ percent: 0, etaSec: null, speed: null });
    };
    const onCompressProgress = (d) => {
      setStageIdx(1);
      setProgress({ percent: d.percent, etaSec: d.etaSec, speed: d.speed });
    };
    const onCompressDone = () => setStageIdx(2);
    const onSendStart = () => {
      setStageIdx(2);
      setProgress({ percent: -1 }); // indeterminate
    };
    const onSendDone = (d) => {
      setStageIdx(3);
      setPhase('success');
      setResult(d);
      fireConfetti();
    };
    const onSendError = (e) => {
      if (e?.code === 'CANCELED') {
        setPhase('idle');
        addToast('info', 'Dibatalkan', 'Proses dihentikan.');
      } else {
        setPhase('error');
        setError(e?.message || 'Ada yang error, coba lagi ya.');
      }
    };

    socket.on('job:start', onJobStart);
    socket.on('compress:start', onCompressStart);
    socket.on('compress:progress', onCompressProgress);
    socket.on('compress:done', onCompressDone);
    socket.on('send:start', onSendStart);
    socket.on('send:done', onSendDone);
    socket.on('send:error', onSendError);
    return () => {
      socket.off('job:start', onJobStart);
      socket.off('compress:start', onCompressStart);
      socket.off('compress:progress', onCompressProgress);
      socket.off('compress:done', onCompressDone);
      socket.off('send:start', onSendStart);
      socket.off('send:done', onSendDone);
      socket.off('send:error', onSendError);
    };
  }, [socket, addToast]);

  // Rotasi teks status saat stage kompres
  useEffect(() => {
    if (stageIdx !== 1) return;
    const t = setInterval(() => setCMsgIdx((i) => (i + 1) % COMPRESS_MSGS.length), 2200);
    return () => clearInterval(t);
  }, [stageIdx]);

  /* ---------- Confetti ---------- */
  const fireConfetti = () => {
    if (confettiFired.current) return;
    confettiFired.current = true;
    const colors = ['#25D366', '#22d3ee', '#a78bfa', '#ffffff'];
    confetti({ particleCount: 130, spread: 80, origin: { y: 0.6 }, colors });
    setTimeout(() => confetti({ particleCount: 70, spread: 130, origin: { y: 0.5 }, colors, startVelocity: 42 }), 220);
    setTimeout(() => confetti({ particleCount: 50, spread: 100, origin: { y: 0.7 }, colors, scalar: 0.8 }), 460);
    setTimeout(() => confetti({ particleCount: 30, spread: 140, origin: { y: 0.6 }, colors, scalar: 0.6, startVelocity: 55 }), 700);
  };

  /* ---------- Upload ---------- */
  const handleFile = async (f) => {
    if (!f || phase === 'processing') return;
    const maxMB = window.CONFIG?.maxUploadMB || 100;
    if (f.size > maxMB * 1024 * 1024) {
      addToast('error', 'Kegedean bro', `Maksimal ${maxMB} MB.`);
      return;
    }
    if (!f.type.startsWith('video/')) {
      addToast('error', 'Bukan video', 'Pilih file video dong (MP4/MOV/MKV/AVI/WebM/3GP).');
      return;
    }
    setFile(f);
    setUpPhase('uploading');
    setUpPercent(0);
    setUpInfo(null);
    setPhase('idle');
    setError(null);
    setResult(null);
    try {
      const res = await uploadVideo(f, setUpPercent);
      setUpInfo(res);
      setUpPhase('ready');
      addToast('success', 'Video masuk nih', `${res.plan.profileLabel} · ${res.plan.width}x${res.plan.height} · ±${res.plan.estimatedMB} MB`);
    } catch (err) {
      setUpPhase('idle');
      setFile(null);
      addToast('error', 'Gagal upload', err.message);
    }
  };

  const resetAll = () => {
    setFile(null);
    setUpInfo(null);
    setUpPhase('idle');
    setPhase('idle');
    setStageIdx(0);
    setProgress({ percent: 0, etaSec: null, speed: null });
    setError(null);
    setResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  /* ---------- Proses (compress & send) ---------- */
  const startProcess = () => {
    if (!socket || !upInfo?.uploadId || phase === 'processing') return;
    const t = target.trim();
    if (!t) {
      addToast('error', 'Nomornya kosong', 'Isi dulu nomor tujuannya (contoh: 6281234567890).');
      return;
    }
    socket.emit('video:process', { uploadId: upInfo.uploadId, target: t, caption: caption.trim() });
  };

  const cancelProcess = () => {
    socket?.emit('video:cancel');
  };

  const onResend = useCallback(
    (entry) => {
      if (!socket || phase === 'processing') return;
      const t = target.trim() || entry.target;
      socket.emit('video:resend', { id: entry.id, target: t, caption: caption.trim() });
    },
    [socket, phase, target, caption]
  );

  /* ---------- Belum terhubung ---------- */
  if (!connected) {
    return (
      <div className="card p-10 text-center">
        <motion.div
          initial={{ scale: 0, rotate: -20 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 16 }}
          className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-amber-400/10 text-amber-300"
        >
          <Zap className="h-6 w-6" />
        </motion.div>
        <h2 className="mt-4 text-lg font-extrabold text-white">WA-nya Belum Nyambung</h2>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-400">
          Santai, sambungin dulu nomor WA lewat QR / pairing code biar bisa kirim video.
        </p>
        <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} className="btn-primary mt-5" onClick={() => setPage('connect')}>
          Ke Halaman Koneksi <ArrowRight className="h-4 w-4" />
        </motion.button>
      </div>
    );
  }

  const plan = upInfo?.plan;

  return (
    <div className="space-y-4">
      {/* ====== STEP 1: Upload ====== */}
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="card p-6">
        <SectionTitle step={1} title="Upload Video" subtitle={`Max ${window.CONFIG?.maxUploadMB || 100} MB · MP4/MOV/MKV/AVI/WebM/3GP`} />

        <AnimatePresence mode="wait">
          {upPhase === 'idle' && (
            <motion.div
              key="drop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFile(e.dataTransfer.files?.[0]); }}
              onClick={() => fileInputRef.current?.click()}
              className={`group mt-4 grid cursor-pointer place-items-center rounded-2xl border-2 border-dashed p-10 text-center transition-all duration-300 ${
                dragOver
                  ? 'border-brand/70 bg-brand/10 scale-[1.02] shadow-glow'
                  : 'border-line bg-white/[0.02] hover:border-brand/40 hover:bg-white/[0.04]'
              }`}
            >
              <div className="flex flex-col items-center gap-3">
                <motion.div
                  animate={dragOver ? { y: [0, -8, 0] } : { y: [0, -6, 0] }}
                  transition={{ duration: dragOver ? 0.8 : 2.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="grid h-16 w-16 place-items-center rounded-2xl bg-brand/15 text-brand transition-transform duration-300 group-hover:scale-110"
                >
                  <UploadCloud className="h-8 w-8" />
                </motion.div>
                <div>
                  <div className="text-sm font-bold text-white">Seret video lu ke sini</div>
                  <div className="mt-1 text-xs text-slate-500">atau tinggal klik aja</div>
                </div>
              </div>
            </motion.div>
          )}

          {upPhase === 'uploading' && (
            <motion.div key="uploading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-4 rounded-2xl border border-line bg-white/[0.02] p-8">
              <div className="flex items-center justify-center gap-6">
                <ProgressRing percent={upPercent} size={110}>
                  <CloudUpload className="h-8 w-8 text-brand" />
                </ProgressRing>
                <div className="flex-1">
                  <div className="text-sm font-bold text-white">
                    Ngunggah video… <AnimatedNumber value={upPercent} className="grad-text font-black" />%
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/5">
                    <motion.div
                      className="relative h-full rounded-full bg-gradient-to-r from-brand to-cyan-400"
                      animate={{ width: `${Math.max(4, upPercent)}%` }}
                      transition={{ ease: 'easeOut', duration: 0.35 }}
                    >
                      <div className="absolute inset-0 animate-shimmer bg-gradient-to-r from-transparent via-white/40 to-transparent bg-[length:200%_100%]" />
                    </motion.div>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500">{fmtBytes(file?.size || 0)} · sabar ya</p>
                </div>
              </div>
            </motion.div>
          )}

          {upPhase === 'ready' && upInfo && (
            <motion.div key="ready" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4 space-y-3">
              {/* Preview */}
              <div className="overflow-hidden rounded-2xl border border-line bg-black/40">
                {previewUrl && <video src={previewUrl} controls className="max-h-72 w-full object-contain" />}
              </div>

              {/* Info + Plan kompresi */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-line bg-white/[0.03] p-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <FileVideo className="h-4 w-4 text-brand" /> <span className="truncate">{upInfo.meta.originalName}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-400">
                    <span className="pill">{fmtBytes(file.size)}</span>
                    <span className="pill">{fmtDuration(plan.durationSec)}</span>
                  </div>
                </div>
                <div className="rounded-xl border border-brand/25 bg-brand/[0.05] p-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <Sparkles className="h-4 w-4 text-brand" /> Rencana Kompresi
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="pill border-brand/30 bg-brand/10 text-brand">{plan.profileLabel}</span>
                    <span className="pill">{plan.width}x{plan.height}</span>
                    <span className="pill">{plan.fps} fps</span>
                    <span className="pill">±{plan.estimatedMB} MB</span>
                  </div>
                  {plan.trimNote && <p className="mt-2 text-[10px] leading-relaxed text-amber-300/80">⚠ {plan.trimNote}</p>}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button className="btn-ghost text-xs" onClick={resetAll} disabled={phase === 'processing'}>
                  <X className="h-3.5 w-3.5" /> Ganti Video
                </button>
                <motion.span
                  className="text-[11px] font-medium text-slate-400"
                  animate={{ opacity: [0.5, 1, 0.5] }}
                  transition={{ duration: 1.6, repeat: Infinity }}
                >
                  Udah siap, gas ↓
                </motion.span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <input ref={fileInputRef} type="file" accept="video/*" className="hidden" onChange={(e) => handleFile(e.target.files?.[0])} />
      </motion.div>

      {/* ====== STEP 2: Tujuan ====== */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.08 }}
        className="card p-6"
      >
        <SectionTitle step={2} title="Nomor Tujuan" subtitle="Video bakal dikirim ke nomor ini — biasanya nomor utama lu sendiri" />
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
          <input
            className="input font-mono"
            placeholder="628xxxxxxxxxx"
            inputMode="numeric"
            value={target}
            onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, ''); setTarget(v); store.setTarget(v); }}
            disabled={phase === 'processing'}
          />
          <input
            className="input sm:w-56"
            placeholder="Caption (opsional)"
            value={caption}
            onChange={(e) => { setCaption(e.target.value); store.setCaption(e.target.value); }}
            disabled={phase === 'processing'}
          />
        </div>
      </motion.div>

      {/* ====== STEP 3: Tombol utama + progress ====== */}
      {phase !== 'success' && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.16 }}
          className="card p-6"
        >
          {phase === 'processing' && (
            <div className="mb-5">
              {/* Stepper dengan connector animasi */}
              <div className="flex items-center justify-between">
                {STAGES.map((s, i) => {
                  const done = i < stageIdx;
                  const active = i === stageIdx;
                  return (
                    <div key={s.id} className="flex flex-1 items-center last:flex-none">
                      <div className="flex flex-col items-center gap-1.5">
                        <motion.div
                          animate={active ? { scale: [1, 1.12, 1] } : { scale: 1 }}
                          transition={{ duration: 1.2, repeat: active ? Infinity : 0, ease: 'easeInOut' }}
                          className={`relative grid h-10 w-10 place-items-center rounded-full border text-xs font-bold transition-all duration-300 ${
                            done
                              ? 'border-brand/50 bg-brand/15 text-brand'
                              : active
                                ? 'border-brand bg-brand/20 text-brand shadow-glow'
                                : 'border-line bg-white/5 text-slate-500'
                          }`}
                        >
                          {active && <span className="absolute inset-0 animate-pulse-ring rounded-full border-2 border-brand/40" />}
                          {done ? <CheckCircle2 className="h-4.5 w-4.5" /> : active ? <Loader2 className="h-4 w-4 animate-spin" /> : i + 1}
                        </motion.div>
                        <span className={`text-[10px] font-semibold ${active ? 'text-white' : done ? 'text-brand' : 'text-slate-600'}`}>{s.label}</span>
                      </div>
                      {i < STAGES.length - 1 && (
                        <div className="mx-1.5 mb-5 h-0.5 flex-1 overflow-hidden rounded bg-white/5">
                          <motion.div
                            className="h-full rounded bg-gradient-to-r from-brand to-cyan-400"
                            animate={{ width: done ? '100%' : active ? '35%' : '0%' }}
                            transition={{ duration: 0.5 }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* ====== KOMPRES: ring + equalizer + bar ====== */}
              {stageIdx === 1 && (
                <div className="mt-6 flex flex-col items-center gap-5 rounded-2xl border border-brand/20 bg-brand/[0.04] p-6 sm:flex-row sm:justify-center">
                  <ProgressRing percent={progress.percent} size={124} stroke={10}>
                    <div className="flex flex-col items-center gap-1">
                      <div className="eq">
                        <span /><span /><span /><span /><span />
                      </div>
                      <AnimatedNumber value={progress.percent} className="text-xl font-black text-white" />
                      <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">persen</span>
                    </div>
                  </ProgressRing>
                  <div className="w-full max-w-xs sm:w-56">
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={cMsgIdx}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.25 }}
                        className="flex items-center gap-2 text-xs font-semibold text-white"
                      >
                        <Film className="h-4 w-4 shrink-0 text-brand" /> {COMPRESS_MSGS[cMsgIdx]}
                      </motion.div>
                    </AnimatePresence>
                    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/5">
                      <motion.div
                        className="relative h-full rounded-full bg-gradient-to-r from-brand via-cyan-400 to-violet-400 bg-[length:200%_100%]"
                        animate={{ width: `${Math.max(4, progress.percent)}%` }}
                        transition={{ ease: 'easeOut', duration: 0.4 }}
                      >
                        <div className="absolute inset-0 animate-shimmer bg-gradient-to-r from-transparent via-white/45 to-transparent bg-[length:200%_100%]" />
                      </motion.div>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                      <span>{progress.etaSec != null ? `sisa ±${fmtEta(progress.etaSec)}` : 'ngitung…'}</span>
                      <span className="font-mono">{progress.speed ? `${progress.speed.toFixed(1)}x` : ''}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* ====== KIRIM: pesawat kertas terbang ====== */}
              {stageIdx === 2 && (
                <div className="mt-6 rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.04] p-6">
                  <div className="flex items-center justify-center gap-3 text-sm font-bold text-white">
                    <motion.div
                      animate={{ rotate: [0, -12, 0] }}
                      transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                      className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-400/15 text-cyan-300"
                    >
                      <Send className="h-5 w-5" />
                    </motion.div>
                    Ngirim video ke WA…
                  </div>
                  <div className="plane-track mx-auto mt-6 max-w-sm">
                    {/* pesawat bergerak bolak-balik */}
                    <motion.div
                      className="absolute -top-3 z-10"
                      animate={{ left: ['2%', '92%', '2%'] }}
                      transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                    >
                      <motion.div animate={{ y: [0, -5, 0] }} transition={{ duration: 0.8, repeat: Infinity }}>
                        <Send className="h-6 w-6 -rotate-45 text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
                      </motion.div>
                    </motion.div>
                    <span className="plane-dot left-[15%]" style={{ animationDelay: '0.2s' }} />
                    <span className="plane-dot left-[45%]" style={{ animationDelay: '0.5s' }} />
                    <span className="plane-dot left-[75%]" style={{ animationDelay: '0.8s' }} />
                  </div>
                  <p className="mt-5 text-center text-[11px] text-slate-500">
                    Biasanya ±10-30 detik, tergantung gede file & koneksi server.
                  </p>
                </div>
              )}

              {/* Indeterminate saat awal */}
              {stageIdx === 0 && (
                <div className="mt-6 flex items-center justify-center gap-3 rounded-2xl border border-line bg-white/[0.02] p-6 text-sm text-slate-300">
                  <Loader2 className="h-5 w-5 animate-spin text-brand" /> Nyiapin proses…
                </div>
              )}

              <motion.button whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }} className="btn-danger mt-5 w-full" onClick={cancelProcess}>
                <X className="h-4 w-4" /> Batalin Aja
              </motion.button>
            </div>
          )}

          {phase === 'error' && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-5 flex items-start gap-3 rounded-xl border border-red-400/25 bg-red-400/10 p-4"
            >
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
              <div>
                <div className="text-sm font-bold text-red-300">Gagal kirim :(</div>
                <div className="mt-0.5 text-xs text-red-200/80">{error}</div>
              </div>
            </motion.div>
          )}

          {phase !== 'processing' && (
            <motion.button
              whileHover={upPhase === 'ready' ? { scale: 1.02 } : {}}
              whileTap={upPhase === 'ready' ? { scale: 0.98 } : {}}
              className="btn-primary w-full !py-4 text-base"
              onClick={startProcess}
              disabled={upPhase !== 'ready'}
            >
              {phase === 'error' ? <><RefreshCw className="h-5 w-5" /> Coba Lagi</> : <><Send className="h-5 w-5" /> Gas, Compress &amp; Kirim!</>}
            </motion.button>
          )}
        </motion.div>
      )}

      {/* ====== SUCCESS ====== */}
      <AnimatePresence>
        {phase === 'success' && result && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ type: 'spring', stiffness: 180, damping: 18 }}
            className="card overflow-hidden"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-brand via-cyan-400 to-violet-400" />
            <div className="p-6 text-center sm:p-8">
              {/* Checkmark animasi (SVG draw) */}
              <div className="relative mx-auto h-24 w-24">
                <motion.span
                  aria-hidden
                  className="absolute inset-0 rounded-full bg-brand/20"
                  animate={{ scale: [1, 1.5], opacity: [0.5, 0] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
                />
                <svg viewBox="0 0 100 100" className="h-full w-full">
                  <motion.circle
                    cx="50" cy="50" r="44" fill="none"
                    stroke="#25D366" strokeWidth="5" strokeLinecap="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.6, ease: 'easeOut' }}
                  />
                  <motion.path
                    d="M30 52 L45 66 L72 36" fill="none"
                    stroke="url(#checkGrad)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.45, delay: 0.5, ease: 'easeOut' }}
                  />
                  <defs>
                    <linearGradient id="checkGrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#25D366" />
                      <stop offset="100%" stopColor="#22d3ee" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>

              <motion.h2
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 }}
                className="font-display mt-4 text-3xl font-bold tracking-tight text-white"
              >
                Video Kekirim! 🎉
              </motion.h2>
              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.55 }}
                className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-300"
              >
                Udah nyampe ke <b className="font-mono text-brand">{result.target}</b> ({result.meta.sizeMB} MB ·{' '}
                {result.meta.resolution} · {result.meta.profileLabel}).
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.7 }}
                className="mx-auto mt-5 max-w-md rounded-2xl border border-brand/25 bg-brand/[0.06] p-4 text-left"
              >
                <div className="text-xs font-bold uppercase tracking-wider text-brand">Nih step di HP lu:</div>
                <ol className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
                  <li>1️⃣ Buka WA di HP → buka chat dari nomor pengirim</li>
                  <li>2️⃣ <b className="text-white">Tekan tahan</b> videonya</li>
                  <li>3️⃣ Pilih <b className="text-white">Teruskan</b> → <b className="text-white">Status</b></li>
                  <li>4️⃣ Gas post! Hasilnya auto tajam HD soalnya udah di-encode premium 📱✨</li>
                </ol>
              </motion.div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.85 }}
                className="mt-6 flex flex-wrap justify-center gap-2"
              >
                <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} className="btn-primary" onClick={resetAll}>
                  <UploadCloud className="h-4 w-4" /> Kirim Video Lagi
                </motion.button>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ====== Riwayat ====== */}
      <HistoryPanel onResend={onResend} busy={phase === 'processing'} />
    </div>
  );
}

function SectionTitle({ step, title, subtitle }) {
  return (
    <div className="flex items-center gap-3">
      <motion.div
        whileHover={{ rotate: 8, scale: 1.08 }}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand to-cyan-400 text-sm font-black text-ink-950 shadow-glow"
      >
        {step}
      </motion.div>
      <div>
        <h3 className="font-display text-sm font-bold text-white">{title}</h3>
        <p className="text-[11px] text-slate-500">{subtitle}</p>
      </div>
    </div>
  );
}
