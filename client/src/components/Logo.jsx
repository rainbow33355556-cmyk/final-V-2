import { motion } from 'framer-motion';
import logoImg from '../assets/logo.png';

/**
 * Logo KyyPureStatus (branding KyyDevv)
 * Menggunakan logo resmi (assets/logo.png) di dalam frame rounded + glow.
 */
export default function Logo({ size = 44, showText = true }) {
  return (
    <div className="flex items-center gap-3 select-none">
      <motion.div
        whileHover={{ rotate: -4, scale: 1.06 }}
        transition={{ type: 'spring', stiffness: 300, damping: 18 }}
        className="relative shrink-0"
        style={{ width: size, height: size }}
      >
        {/* cincin glow */}
        <motion.span
          aria-hidden
          className="absolute -inset-1 rounded-2xl bg-gradient-to-br from-brand/40 via-transparent to-cyan-400/40 blur-[6px]"
          animate={{ opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        />
        <img
          src={logoImg}
          alt="KyyDevv"
          draggable={false}
          className="relative h-full w-full rounded-xl border border-white/10 object-cover shadow-card"
        />
      </motion.div>
      {showText && (
        <div className="leading-tight">
          <div className="text-base font-extrabold tracking-tight text-white">
            Kyy<span className="grad-text">PureStatus</span>
          </div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-500">
            by KyyDevv
          </div>
        </div>
      )}
    </div>
  );
}
