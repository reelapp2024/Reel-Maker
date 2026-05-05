import fixWebmDuration from 'fix-webm-duration';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

export const getVideoMimeForFormat = (format) => {
  const fmt = (format || 'mp4').toLowerCase();
  const tryMimes = (variants, ext) => {
    for (const m of variants) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) {
        return { mimeType: m, extension: ext };
      }
    }
    return null;
  };

  if (fmt === 'mp4') {
    const r = tryMimes([
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1.42801E,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a',
      'video/mp4;codecs=avc1',
      'video/mp4',
    ], 'mp4');
    if (r) return r;
  }
  if (fmt === 'webm-vp9') {
    const r = tryMimes(['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9'], 'webm');
    if (r) return r;
  }
  if (fmt === 'webm-vp8') {
    const r = tryMimes(['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8'], 'webm');
    if (r) return r;
  }
  if (fmt === 'webm') {
    const r = tryMimes(
      ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'],
      'webm',
    );
    if (r) return r;
  }
  if (fmt === 'mkv') {
    const r = tryMimes(
      [
        'video/x-matroska;codecs=avc1,opus',
        'video/x-matroska;codecs=avc1',
        'video/x-matroska',
      ],
      'mkv',
    );
    if (r) return r;
  }

  const fallback = tryMimes(
    ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'],
    'webm',
  );
  return fallback || { mimeType: 'video/webm', extension: 'webm' };
};

export const seekVideoTo = (el, t) => new Promise((resolve) => {
  if (!el || el.readyState < 1) { resolve(); return; }
  const target = Math.max(0, Math.min(t, (el.duration || 0) - 0.001));
  if (Math.abs(el.currentTime - target) < 0.02) { resolve(); return; }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    el.removeEventListener('seeked', handler);
    resolve();
  };
  const handler = () => {
    if (el.readyState >= 2) {
      finish();
    } else {
      const waitReady = () => { el.removeEventListener('canplay', waitReady); finish(); };
      el.addEventListener('canplay', waitReady);
      setTimeout(finish, 300);
    }
  };
  el.addEventListener('seeked', handler);
  el.currentTime = target;
  setTimeout(finish, 1000);
});

export const getH264Codec = (w, h) => {
  // WhatsApp attachment/doc viewers are often stricter about H.264 profiles.
  // Baseline profile has the highest compatibility across more apps/devices.
  return 'avc1.42001f';
};

export const checkWebCodecsMP4 = async () => {
  if (typeof VideoEncoder === 'undefined') return false;
  try {
    // Validate baseline first (more compatible), because we encode MP4 using baseline.
    const vs = await VideoEncoder.isConfigSupported({
      codec: 'avc1.42001f',
      width: 1080,
      height: 1920,
      bitrate: 8_000_000,
      framerate: 30,
    });
    if (!vs.supported) return false;
    if (typeof AudioEncoder !== 'undefined') {
      const as = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000,
      });
      return as.supported !== false;
    }
    return true;
  } catch {
    return false;
  }
};

export const encodeAudioToMuxer = async (audioEncoder, audioBuffer, channels) => {
  if (!audioEncoder || !audioBuffer) return;
  const chunkSize = 8192;
  const sr = audioBuffer.sampleRate;
  const channelData = [];
  for (let ch = 0; ch < channels; ch++) {
    channelData.push(audioBuffer.getChannelData(Math.min(ch, audioBuffer.numberOfChannels - 1)));
  }
  let yieldCounter = 0;
  for (let offset = 0; offset < audioBuffer.length; offset += chunkSize) {
    const len = Math.min(chunkSize, audioBuffer.length - offset);
    const ts = Math.round((offset / sr) * 1e6);
    const data = new Float32Array(len * channels);
    for (let ch = 0; ch < channels; ch++) {
      data.set(channelData[ch].subarray(offset, offset + len), ch * len);
    }
    const ad = new AudioData({
      format: 'f32-planar',
      sampleRate: sr,
      numberOfFrames: len,
      numberOfChannels: channels,
      timestamp: ts,
      data,
    });
    audioEncoder.encode(ad);
    ad.close();
    if (++yieldCounter % 200 === 0) await new Promise((r) => setTimeout(r, 0));
  }
};

export const createMP4FromFrames = async ({
  canvas,
  fps,
  duration,
  renderFrame,
  mixedBuffer,
  videoBitrate,
  audioBitrate,
  audioChannels,
  audioSampleRate,
  onProgress,
}) => {
  let width = canvas.width;
  let height = canvas.height;
  if (width % 2 !== 0) { width += 1; canvas.width = width; }
  if (height % 2 !== 0) { height += 1; canvas.height = height; }

  const h264Codec = getH264Codec(width, height);
  const configCheck = await VideoEncoder.isConfigSupported({
    codec: h264Codec, width, height, bitrate: videoBitrate, framerate: fps,
  });
  if (!configCheck.supported) throw new Error(`H264 not supported at ${width}x${height}`);

  const target = new ArrayBufferTarget();
  const hasAudio = !!mixedBuffer;
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height },
    audio: hasAudio ? {
      codec: 'aac',
      numberOfChannels: audioChannels,
      sampleRate: audioSampleRate,
    } : undefined,
    firstTimestampBehavior: 'offset',
    fastStart: 'in-memory',
  });

  let encodeError = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { encodeError = e; },
  });
  videoEncoder.configure({
    codec: h264Codec,
    width,
    height,
    bitrate: videoBitrate,
    framerate: fps,
    latencyMode: 'speed',
    avc: { format: 'avc' },
  });

  let audioEncoder = null;
  if (hasAudio) {
    try {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (e) => { console.warn('AudioEncoder error:', e); },
      });
      audioEncoder.configure({
        codec: 'mp4a.40.2',
        sampleRate: audioSampleRate,
        numberOfChannels: audioChannels,
        bitrate: audioBitrate,
      });
    } catch (e) {
      console.warn('AAC encoder not available, video-only MP4:', e);
      audioEncoder = null;
    }
  }

  const totalFrames = Math.ceil(duration * fps);
  const keyFrameInterval = Math.max(fps * 2, 30);
  const frameDurationUs = Math.round(1e6 / fps);
  for (let i = 0; i < totalFrames; i++) {
    if (encodeError) throw encodeError;
    const time = Math.min(i / fps, duration);
    await renderFrame(time);

    const frame = new VideoFrame(canvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    videoEncoder.encode(frame, { keyFrame: i % keyFrameInterval === 0 });
    frame.close();

    if (i % 20 === 0 && onProgress) {
      onProgress(Math.min(100, Math.round(((i + 1) / totalFrames) * 100)));
    }

    while (videoEncoder.encodeQueueSize > 20) {
      await new Promise((r) => setTimeout(r, 0));
    }
    if (i % 60 === 0 && i > 0) await new Promise((r) => setTimeout(r, 0));
  }

  await videoEncoder.flush();
  if (encodeError) throw encodeError;

  if (audioEncoder && mixedBuffer) {
    try {
      await encodeAudioToMuxer(audioEncoder, mixedBuffer, audioChannels);
      await audioEncoder.flush();
    } catch (e) {
      console.warn('Audio encoding failed, continuing with video-only:', e);
    }
  }

  muxer.finalize();
  videoEncoder.close();
  if (audioEncoder) {
    try { audioEncoder.close(); } catch {
      // ignore
    }
  }

  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  if (blob.size < 1000) throw new Error('MP4 output too small, likely encoding failed');
  return blob;
};

export { fixWebmDuration };

