import { mimeTypeForExtension } from '../core/formatSupport';
import type { CompressionOptions, FileCategory } from '../types/metavault';

export async function convertOrCompressMedia(
  bytes: Uint8Array,
  sourceExt: string,
  category: FileCategory,
  options: CompressionOptions,
  signal: AbortSignal,
  onProgress: (fraction: number | null, currentOutputBytes: number, detail: string) => void
): Promise<Uint8Array> {
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');

  if (category === 'IMAGE') {
    return convertImageCanvas(bytes, sourceExt, options, signal, onProgress);
  }
  if (category === 'AUDIO') {
    return convertAudioToWav(bytes, sourceExt, signal, onProgress);
  }
  if (category === 'VIDEO') {
    return convertVideoToWebm(bytes, sourceExt, options, signal, onProgress);
  }
  throw new Error(`Compression & conversion is not supported for ${category} files.`);
}

async function convertImageCanvas(
  bytes: Uint8Array,
  sourceExt: string,
  options: CompressionOptions,
  signal: AbortSignal,
  onProgress: (fraction: number | null, currentOutputBytes: number, detail: string) => void
): Promise<Uint8Array> {
  onProgress(0.2, 0, 'Decoding image pixels locally...');
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: mimeTypeForExtension(sourceExt),
  });
  const bitmap = await createImageBitmap(blob);
  if (signal.aborted) {
    bitmap.close();
    throw new DOMException('Cancelled', 'AbortError');
  }

  const w = options.targetWidth && options.targetWidth > 0 ? options.targetWidth : bitmap.width;
  const h = options.targetHeight && options.targetHeight > 0 ? options.targetHeight : bitmap.height;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('2D Canvas context unavailable.');
  }
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  onProgress(0.65, 0, `Encoding clean ${options.outputFormat.toUpperCase()} (${w}×${h})...`);
  const targetMime = mimeTypeForExtension(options.outputFormat);
  const quality = Math.max(0.1, Math.min(1, options.qualityPercent / 100));

  const outBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error(`Browser failed to encode ${options.outputFormat.toUpperCase()}.`))),
      targetMime,
      quality
    );
  });

  const outBytes = new Uint8Array(await outBlob.arrayBuffer());
  onProgress(0.95, outBytes.byteLength, 'Encoded cleanly (canvas strips all EXIF/GPS/XMP metadata).');
  return outBytes;
}

async function convertAudioToWav(
  bytes: Uint8Array,
  sourceExt: string,
  signal: AbortSignal,
  onProgress: (fraction: number | null, currentOutputBytes: number, detail: string) => void
): Promise<Uint8Array> {
  onProgress(0.2, 0, `Decoding ${sourceExt.toUpperCase()} audio buffer...`);
  const audioCtx = new AudioContext();
  try {
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const decoded = await audioCtx.decodeAudioData(copy);
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');

    onProgress(0.6, 0, `Encoding clean PCM WAV (${decoded.sampleRate} Hz, ${decoded.numberOfChannels} ch)...`);
    const wavBytes = encodeAudioBufferToWav(decoded);
    onProgress(0.95, wavBytes.byteLength, 'WAV encoding complete.');
    return wavBytes;
  } finally {
    await audioCtx.close();
  }
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Uint8Array {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const dataSize = numFrames * numChannels * 2;
  const out = new Uint8Array(44 + dataSize);
  const view = new DataView(out.buffer);

  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) out[off + i] = str.charCodeAt(i);
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  const channels = Array.from({ length: numChannels }, (_, c) => buffer.getChannelData(c));
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return out;
}

async function convertVideoToWebm(
  bytes: Uint8Array,
  sourceExt: string,
  options: CompressionOptions,
  signal: AbortSignal,
  onProgress: (fraction: number | null, currentOutputBytes: number, detail: string) => void
): Promise<Uint8Array> {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: mimeTypeForExtension(sourceExt),
  });
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.src = url;
  video.muted = true;
  video.playsInline = true;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Browser could not decode this video format for re-encoding.'));
    });

    const w = options.targetWidth && options.targetWidth > 0 ? options.targetWidth : video.videoWidth || 640;
    const h = options.targetHeight && options.targetHeight > 0 ? options.targetHeight : video.videoHeight || 360;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    const stream = canvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const bps = Math.round((500_000 + (options.qualityPercent / 100) * 3_500_000));
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bps });
    const chunks: BlobPart[] = [];
    let liveBytes = 0;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        chunks.push(e.data);
        liveBytes += e.data.size;
      }
    };

    const donePromise = new Promise<Uint8Array>((resolve, reject) => {
      recorder.onstop = async () => {
        const outBlob = new Blob(chunks, { type: 'video/webm' });
        resolve(new Uint8Array(await outBlob.arrayBuffer()));
      };
      recorder.onerror = () => reject(new Error('MediaRecorder encoding failed.'));
    });

    recorder.start(250);
    await video.play();

    const drawLoop = () => {
      if (signal.aborted) {
        video.pause();
        recorder.stop();
        return;
      }
      ctx.drawImage(video, 0, 0, w, h);
      const frac = Number.isFinite(video.duration) && video.duration > 0
        ? Math.min(0.98, video.currentTime / video.duration)
        : null;
      onProgress(frac, liveBytes, `Transcoding locally to WebM (${w}×${h})...`);
      if (!video.ended && !video.paused) {
        requestAnimationFrame(drawLoop);
      }
    };
    requestAnimationFrame(drawLoop);

    await new Promise<void>((resolve) => {
      video.onended = () => resolve();
      signal.addEventListener('abort', () => resolve(), { once: true });
    });

    if (signal.aborted) {
      if (recorder.state !== 'inactive') recorder.stop();
      throw new DOMException('Cancelled', 'AbortError');
    }

    if (recorder.state !== 'inactive') recorder.stop();
    return await donePromise;
  } finally {
    URL.revokeObjectURL(url);
  }
}
