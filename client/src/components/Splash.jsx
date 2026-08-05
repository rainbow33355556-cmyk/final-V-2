import { motion } from 'framer-motion';
import logoImg from '../assets/logo.png';

/** Splash screen — monokrom premium, logo besar + grid */
export default function Splash() {
  return (
    <motion.div
      className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-ink-950"
      exit={{ opacity: 0, scale: 1.06 }}
      transition={{ duration: 0.45, ease: 'easeInOut' }}
    >
      {/* grid latar */}
      <div
        className="absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(ellipse 60% 55% at 50% 50%, black, transparent 75%)',
          WebkitMaskImage: 'radial-gradient(ellipse 60% 55% at 50% 50%, black, transparent 75%)',
        }}
      />
      {/* glow latar */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <motion.div
          className="absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/15 blur-[110px]"
          animate={{ scale: [1, 1.4, 1], opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>

      <div className="relative flex flex-col items-center gap-6">
        {/* cincin berputar di sekitar logo */}
        <div className="relative">
          <motion.svg
            className="absolute -inset-4 h-[calc(100%+2rem)] w-[calc(100%+2rem)] -rotate-90"
            viewBox="0 0 100 100"
            animate={{ rotate: 360 }}
            transition={{ duration: 7, repeat: Infinity, ease: 'linear' }}
          >
            <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(37,211,102,0.25)" strokeWidth="1.5" strokeDasharray="10 8" />
          </motion.svg>
          <motion.div
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 16 }}
            className="relative overflow-hidden rounded-2xl border border-white/15 shadow-glow"
            style={{ width: 88, height: 88 }}
          >
            <img src={logoImg} alt="KyyDevv" draggable={false} className="h-full w-full object-cover" />
          </motion.div>
        </div>
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="text-center"
        >
          <div className="font-display text-2xl font-bold tracking-tight text-white">
            Kyy<span className="grad-text">PureStatus</span>
          </div>
          <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.3em] text-slate-500">
            by KyyDevv
          </div>
        </motion.div>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
          className="mt-2 flex items-center gap-2 text-xs text-slate-500"
        >
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand" />
          Status HD, Auto Tajam
        </motion.div>
      </div>
    </motion.div>
  );
}
