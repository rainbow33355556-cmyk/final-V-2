import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { io } from 'socket.io-client';
import { api } from './lib/api';
import { store } from './lib/store';
import Splash from './components/Splash.jsx';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import ConnectPage from './components/ConnectPage.jsx';
import SendPage from './components/SendPage.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import Toasts from './components/Toasts.jsx';
import KeyGate from './components/KeyGate.jsx';

// Konteks global: toast + socket + conn + history + cfg
const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export default function App() {
  const [cfg, setCfg] = useState(null);
  const [conn, setConn] = useState(null);
  const [history, setHistory] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [splash, setSplash] = useState(true);
  const [page, setPage] = useState(store.getPage() || 'connect');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [gateError, setGateError] = useState(null);
  const socketRef = useRef(null);
  const [socketReady, setSocketReady] = useState(false);

  // ---------- Toast ----------
  const addToast = useCallback((type, title, message) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, type, title, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
  }, []);

  // ---------- Config + gate ----------
  useEffect(() => {
    api('/api/config')
      .then((c) => {
        setCfg(c);
        window.CONFIG = c; // dipakai komponen lain (batas ukuran, dll)
      })
      .catch(() => {
        if (store.getKey()) {
          store.setKey('');
          setGateError('App key-nya salah nih, coba lagi.');
          window.location.reload();
        } else {
          setGateError('Gagal nyambung ke server. Coba refresh.');
        }
      });
  }, []);

  const keyRequired = cfg?.appKeyRequired && !store.getKey();

  // ---------- Socket ----------
  useEffect(() => {
    if (!cfg || keyRequired) return;
    const sock = io('/', {
      transports: ['websocket', 'polling'],
      auth: { key: store.getKey() },
      reconnectionDelayMax: 5000,
    });
    socketRef.current = sock;

    sock.on('connect', () => setSocketReady(true));
    sock.on('disconnect', () => setSocketReady(false));
    sock.on('connect_error', (err) => {
      if (err.message === 'unauthorized') {
        store.setKey('');
        setGateError('App key-nya salah nih, coba lagi.');
        window.location.reload();
      }
    });

    sock.on('conn:update', (st) => setConn(st));
    sock.on('history:update', (h) => setHistory(h || []));
    sock.on('notice', (n) => addToast(n.type || 'info', n.title || '', n.message || ''));
    sock.on('send:error', (e) => {
      if (e?.code !== 'CANCELED') addToast('error', 'Gagal', e?.message || 'Ada yang error, coba lagi ya.');
    });

    // Sinkron status awal
    api('/api/status').then(setConn).catch(() => {});
    return () => {
      sock.removeAllListeners();
      sock.close();
      socketRef.current = null;
      setSocketReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg, keyRequired]);

  // Auto-pindah ke halaman Kirim SEKALI saat transisi ke connected
  // (tidak memaksa user kembali saat mereka membuka tab Koneksi secara manual)
  const prevConnState = useRef(null); // null = pertama kali load
  useEffect(() => {
    const prev = prevConnState.current;
    prevConnState.current = conn?.state;
    // Auto-pindah saat: (a) load awal sudah connected, atau (b) baru saja transisi ke connected.
    // Setelah itu user bebas membuka tab Koneksi tanpa dipaksa balik.
    if (conn?.state === 'connected' && prev !== 'connected' && page === 'connect') {
      setPage('send');
    }
  }, [conn?.state, page]);

  // Splash
  useEffect(() => {
    const t = setTimeout(() => setSplash(false), 1500);
    return () => clearTimeout(t);
  }, []);

  // Dalam mode uji (MOCK_SEND), halaman Kirim dianggap bisa dipakai tanpa
  // koneksi asli — status koneksi tetap ditampilkan apa adanya di halaman Koneksi.
  const effectiveConnected = !!cfg?.mockSend || conn?.state === 'connected';

  const ctx = {
    cfg,
    conn,
    effectiveConnected,
    history,
    setHistory,
    socket: socketRef.current,
    socketReady,
    addToast,
    page,
    setPage,
    settingsOpen,
    setSettingsOpen,
    gateError,
    setGateError,
  };

  return (
    <Ctx.Provider value={ctx}>
      <AnimatePresence>{splash && <Splash key="splash" />}</AnimatePresence>

      <div className="relative flex min-h-screen flex-col">
        {/* Aurora background animasi */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
          <motion.div
            className="absolute -top-40 right-[-12%] h-[28rem] w-[28rem] rounded-full bg-brand/15 blur-[130px]"
            animate={{ x: [0, -50, 30, 0], y: [0, 40, -20, 0], scale: [1, 1.2, 0.95, 1] }}
            transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.div
            className="absolute bottom-[-18%] left-[-8%] h-[26rem] w-[26rem] rounded-full bg-cyan-500/15 blur-[130px]"
            animate={{ x: [0, 60, -30, 0], y: [0, -35, 25, 0], scale: [1, 0.9, 1.15, 1] }}
            transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.div
            className="absolute left-[35%] top-[30%] h-72 w-72 rounded-full bg-violet-500/10 blur-[120px]"
            animate={{ x: [0, -40, 45, 0], y: [0, 25, -30, 0] }}
            transition={{ duration: 26, repeat: Infinity, ease: 'easeInOut' }}
          />
          {/* grid halus */}
          <div
            className="absolute inset-0 opacity-[0.04]"
            style={{
              backgroundImage:
                'linear-gradient(rgba(148,163,184,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.6) 1px, transparent 1px)',
              backgroundSize: '56px 56px',
              maskImage: 'radial-gradient(ellipse 80% 60% at 50% 0%, black, transparent 75%)',
              WebkitMaskImage: 'radial-gradient(ellipse 80% 60% at 50% 0%, black, transparent 75%)',
            }}
          />
        </div>

        {keyRequired ? (
          <KeyGate />
        ) : (
          <>
            <Navbar />
            <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-6 sm:px-6">
              {/* Catatan: sengaja TANPA AnimatePresence mode="wait" — ada bug di
                  framer-motion tertentu yang membuat halaman lama tidak pernah exit
                  sehingga halaman baru tidak ter-mount. motion.div + key sudah cukup. */}
              {page === 'connect' ? (
                <motion.div key="connect" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <ConnectPage />
                </motion.div>
              ) : (
                <motion.div key="send" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <SendPage />
                </motion.div>
              )}
            </main>
            <Footer />
          </>
        )}

        <SettingsModal />
        <Toasts toasts={toasts} />
      </div>
    </Ctx.Provider>
  );
}
