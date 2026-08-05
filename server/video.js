'use strict';
/**
 * KyyPureStatus — Video compression engine (ffmpeg)
 *
 * Logika adaptif (otomatis sesuai durasi):
 *   ≤ 30 detik  → 1080p (Full HD)   bitrate maks ~5 Mbps
 *   ≤ 60 detik  → 720p  (HD)        bitrate maks ~3.5 Mbps
 *   ≤ 120 detik → 480p              bitrate maks ~2 Mbps
 *   > 120 detik → 360p              bitrate maks ~1.2 Mbps
 *
 * Orientasi otomatis: video portrait (9:16, khas Status) diproses
 * dengan box portrait (1080x1920 / 720x1280 dst), aspect ratio dijaga.
 *
 * Pass utama: CRF (kualitas setinggi mungkin). Jika hasil melebihi
 * MAX_OUTPUT_MB, fallback ke pass ABR dengan bitrate terhitung agar
 * ukuran file terjamin di bawah batas (WhatsApp-friendly).
 */
const fs = require('fs');
const path = require('path');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegStatic = require('ffmpeg-static');
const ffprobeStatic = require('ffprobe-static');
const config = require('./config');
const { log } = require('./logger');

// Pilih binary: FFMPEG_PATH env > ffmpeg-static > PATH
const BIN = config.FFMPEG_PATH || (typeof ffmpegStatic === 'string' ? ffmpegStatic : 'ffmpeg');
const PROBE = typeof ffprobeStatic?.path === 'string' ? ffprobeStatic.path : 'ffprobe';
ffmpeg.setFfmpegPath(BIN);
ffmpeg.setFfprobePath(PROBE);
log.info(`FFmpeg: ${BIN}`);
log.info(`FFprobe: ${PROBE}`);

const FPS = 30;

// Profil kompresi (bitrate dalam Mbps)
// CRF lebih rendah = kualitas lebih tinggi (tradeoff ukuran file)
const PROFILES = [
  { key: '1080p', label: '1080p (Full HD)', box: { w: 1920, h: 1080 }, bitrateMbps: 5, crf: 18 },
  { key: '720p', label: '720p (HD)', box: { w: 1280, h: 720 }, bitrateMbps: 3.5, crf: 18 },
  { key: '480p', label: '480p', box: { w: 854, h: 480 }, bitrateMbps: 2, crf: 17 },
  { key: '360p', label: '360p', box: { w: 640, h: 360 }, bitrateMbps: 1.2, crf: 17 },
];

/** Pilih profil berdasarkan durasi video (detik) */
function pickProfile(durationSec) {
  if (durationSec <= 30) return PROFILES[0];
  if (durationSec <= 60) return PROFILES[1];
  if (durationSec <= 120) return PROFILES[2];
  return PROFILES[3];
}

/** Probe file video dengan ffprobe */
function probe(file) {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(file, (err, meta) => (err ? reject(err) : resolve(meta)));
  });
}

/** Ekstrak metadata penting dari hasil ffprobe */
function extractMeta(ffMeta) {
  const v = (ffMeta.streams || []).find((s) => s.codec_type === 'video');
  const a = (ffMeta.streams || []).find((s) => s.codec_type === 'audio');
  const duration =
    (v && v.duration ? parseFloat(v.duration) : 0) ||
    (ffMeta.format && ffMeta.format.duration ? parseFloat(ffMeta.format.duration) : 0);
  const rot = parseInt((v && v.tags && v.tags.rotation) || 0, 10) || 0;
  return {
    durationSec: Math.max(0, duration),
    width: (v && v.width) || 0,
    height: (v && v.height) || 0,
    hasAudio: !!a,
    rotation: rot % 360,
  };
}

/**
 * Tentukan dimensi output (dijaga genap agar aman utk H.264).
 * - Tidak pernah upscale (video kecil dibiarkan sesuai ukuran aslinya)
 * - Memperhitungkan rotation metadata (ffmpeg autorotate saat decode,
 *   jadi dimensi dihitung terhadap orientasi POST-rotation)
 */
function targetDims(profile, srcW, srcH, rotation) {
  const rotated = rotation === 90 || rotation === 270;
  const postW = rotated ? srcH || 2 : srcW || 2; // dimensi setelah autorotate
  const postH = rotated ? srcW || 2 : srcH || 2;
  const portrait = postH > postW;
  const box = portrait ? { w: profile.box.h, h: profile.box.w } : profile.box;
  const factor = Math.min(box.w / postW, box.h / postH, 1);
  const w = Math.max(2, Math.floor((postW * factor) / 2) * 2);
  const h = Math.max(2, Math.floor((postH * factor) / 2) * 2);
  return { width: w, height: h, box };
}

/** Buat rencana kompresi untuk ditampilkan ke user (client) */
function plan(meta) {
  const profile = pickProfile(meta.durationSec);
  const { width, height } = targetDims(profile, meta.width, meta.height, meta.rotation);
  const estMB = Math.max(1, Math.round((profile.bitrateMbps * meta.durationSec) / 8));
  return {
    profileKey: profile.key,
    profileLabel: profile.label,
    width,
    height,
    durationSec: Math.round(meta.durationSec * 10) / 10,
    fps: FPS,
    estimatedMB: estMB,
    maxOutputMB: config.MAX_OUTPUT_MB,
    trimNote:
      meta.durationSec > 30.5
        ? 'Video >30 detik bakal dipotong WA jadi 30 detik pas di-post ke Status.'
        : null,
  };
}

function parseTimemark(tm) {
  const parts = String(tm || '').split(':').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

/** '5M' * 2 → '10M'; '3500k' * 2 → '7000k' */
function mulBitrate(bitrate, factor) {
  const m = String(bitrate).match(/^([\d.]+)([kM])?$/);
  if (!m) return bitrate;
  return `${Math.round(parseFloat(m[1]) * factor)}${m[2] || ''}`;
}

/** Kumpulkan opsi output ffmpeg (codec, filter, bitrate) */
function buildOutputOptions({ vf, hasAudio, crf, bitrate }) {
  const opts = [
    '-map_metadata', '-1',
    '-c:v', 'libx264',
    '-preset', config.FFMPEG_PRESET,
    '-profile:v', 'high',
    '-level', '4.0',
    '-pix_fmt', 'yuv420p',
    '-r', String(FPS),
    '-threads', String(config.FFMPEG_THREADS),
    '-vf', vf,
    '-movflags', '+faststart',
  ];
  if (crf) {
    opts.push('-crf', String(crf), '-maxrate', bitrate, '-bufsize', mulBitrate(bitrate, 2));
  } else {
    opts.push('-b:v', bitrate, '-maxrate', bitrate, '-bufsize', mulBitrate(bitrate, 2));
  }
  if (hasAudio) {
    opts.push('-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2');
  } else {
    opts.push('-an');
  }
  return opts;
}

/**
 * Jalankan ffmpeg dengan progress callback.
 * Kembalikan { promise, cancel } — cancel() menghentikan proses.
 */
function runFfmpeg(input, output, outputOptions, durationSec, onProgress) {
  let proc = null;
  let canceled = false;
  let lastEmit = 0;
  const startedAt = Date.now();

  const promise = new Promise((resolve, reject) => {
    proc = ffmpeg(input)
      .output(output)
      .outputOptions(['-y', ...outputOptions])
      .on('start', (cmd) => {
        log.debug('ffmpeg:', cmd.length > 300 ? cmd.slice(0, 300) + '…' : cmd);
      })
      .on('progress', (p) => {
        if (canceled) return;
        const outSec = parseTimemark(p.timemark);
        if (outSec == null || !durationSec) return;
        const elapsed = (Date.now() - startedAt) / 1000;
        const speed = elapsed > 0 ? outSec / elapsed : 0;
        const percent = Math.min(99, Math.round((outSec / durationSec) * 100));
        const etaSec = speed > 0 ? Math.max(0, (durationSec - outSec) / speed) : null;
        const now = Date.now();
        if (now - lastEmit > 500) {
          lastEmit = now;
          try {
            onProgress({ percent, etaSec, speed, outSec });
          } catch (_) { /* noop */ }
        }
      })
      .on('error', (err) => reject(canceled ? new Error('Proses dibatalkan') : err))
      .on('end', () => resolve())
      .run();
  });

  return {
    promise,
    cancel: () => {
      canceled = true;
      try {
        if (proc) proc.kill('SIGKILL');
      } catch (_) { /* noop */ }
    },
  };
}

/**
 * Kompres video.
 * @param {string} input path file asli
 * @param {string} output path file hasil (.mp4)
 * @param {object} meta hasil extractMeta()
 * @param {Function} onProgress ({percent, etaSec, speed})
 * @returns handle { promise, cancel }
 */
function compressVideo(input, output, meta, onProgress) {
  const profile = pickProfile(meta.durationSec);
  const { width, height } = targetDims(profile, meta.width, meta.height, meta.rotation);
  // Dimensi sudah dihitung AR-correct di JS → scale presisi, tanpa distorsi/upscale
  const vf = `scale=${width}:${height}`;
  const bitrate = `${profile.bitrateMbps}M`;
  const maxBytes = config.MAX_OUTPUT_MB * 1024 * 1024;

  // Referensi run aktif — cancel harus membatalkan pass yang sedang berjalan
  // (pass 1 CRF, atau pass 2 ABR jika fallback), bukan hanya pass 1.
  let activeRun = null;

  // Pass 1: CRF — kualitas terbaik
  const pass1 = runFfmpeg(
    input,
    output,
    buildOutputOptions({ vf, hasAudio: meta.hasAudio, crf: profile.crf, bitrate }),
    meta.durationSec,
    onProgress
  );
  activeRun = pass1;

  const final = pass1.promise
    .then(async () => {
      const size = fs.existsSync(output) ? fs.statSync(output).size : 0;
      if (size > maxBytes) {
        log.warn(`Hasil ${(size / 1048576).toFixed(1)}MB melebihi batas ${config.MAX_OUTPUT_MB}MB — fallback ke ABR pass`);
        fs.rmSync(output, { force: true });
        // Hitung bitrate video agar total ≈ MAX_OUTPUT_MB
        const audioBytes = meta.hasAudio ? (128000 * meta.durationSec) / 8 : 0;
        const targetVidBytes = maxBytes * 0.92 - audioBytes;
        const bps = Math.max(300000, Math.floor((targetVidBytes * 8) / Math.max(1, meta.durationSec)));
        const capBps = profile.bitrateMbps * 1000000;
        const abr = Math.min(bps, capBps);
        const pass2 = runFfmpeg(
          input,
          output,
          buildOutputOptions({ vf, hasAudio: meta.hasAudio, crf: null, bitrate: `${Math.round(abr / 1000)}k` }),
          meta.durationSec,
          onProgress
        );
        activeRun = pass2; // cancel sekarang membidik pass 2
        await pass2.promise;
      }
      const finalSize = fs.existsSync(output) ? fs.statSync(output).size : 0;
      return {
        file: output,
        sizeBytes: finalSize,
        width,
        height,
        durationSec: meta.durationSec,
        profileKey: profile.key,
        profileLabel: profile.label,
        bitrate,
      };
    })
    .catch((err) => {
      fs.rmSync(output, { force: true });
      throw err;
    });

  return {
    promise: final,
    cancel: () => {
      try {
        if (activeRun) activeRun.cancel();
      } catch (_) { /* noop */ }
    },
  };
}

/** Ambil thumbnail (1 frame) untuk riwayat */
function extractThumbnail(input, outFile, durationSec) {
  return new Promise((resolve) => {
    const at = Math.min(Math.max(0.5, durationSec * 0.1), 10);
    ffmpeg(input)
      .screenshots({
        timemarks: [at],
        filename: path.basename(outFile),
        folder: path.dirname(outFile),
        size: '320x?',
      })
      .on('end', () => resolve(true))
      .on('error', () => resolve(false));
  });
}

/** Hapus file jika ada (helper) */
function rm(file) {
  try {
    fs.rmSync(file, { force: true });
  } catch (_) { /* noop */ }
}

module.exports = {
  BIN,
  FPS,
  PROFILES,
  pickProfile,
  probe,
  extractMeta,
  plan,
  targetDims,
  compressVideo,
  extractThumbnail,
  rm,
};
