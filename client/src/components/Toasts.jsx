import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

const ICONS = {
  success: <CheckCircle2 className="h-5 w-5 text-brand" />,
  error: <XCircle className="h-5 w-5 text-red-400" />,
  warn: <AlertTriangle className="h-5 w-5 text-amber-400" />,
  info: <Info className="h-5 w-5 text-cyan-400" />,
};

/** Toast notification (kanan atas) */
export default function Toasts({ toasts }) {
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, x: 60, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
            className="pointer-events-auto flex items-start gap-3 rounded-xl border border-line bg-ink-800/95 p-3.5 shadow-card backdrop-blur"
          >
            <div className="mt-0.5 shrink-0">{ICONS[t.type] || ICONS.info}</div>
            <div className="min-w-0">
              {t.title && <div className="text-sm font-semibold text-white">{t.title}</div>}
              {t.message && <div className="mt-0.5 text-xs leading-relaxed text-slate-400">{t.message}</div>}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
