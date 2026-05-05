import { extractAudioFallback } from './audioExtraction';

export async function mergeVideosInBatchesImpl(ctx) {
  const {
    videos,
    tryBackendProcessing,
    batchSize,
    transitionId,
    audioExtractionQuality,
    zipRef,
    config,

    setVideoMerging,
    setMergeProgress,
    setMergedResults,
    setMergeStartTime,
    setLogs,
    setMergeTimeTotal,
    setMergeTimeElapsed,

    getEffectiveDimensions,
    getExportAudioSampleRate,
    getExportVideoBitrate,
    getExportAudioBitrate,
    getExportAudioChannels,
    extractVideoAudio,
    checkWebCodecsMP4,
    createMP4FromFrames,
    seekVideoTo,
    fixWebmDuration,
    getVideoMimeForFormat,
    audioBufferToWavBlob,
  } = ctx;

  if (videos.length === 0) {
    alert('Please add videos from the Upload tab first.');
    return;
  }
  if (batchSize < 2) {
    alert('Batch size must be at least 2.');
    return;
  }

  const ok = await tryBackendProcessing('merge', () => {
    const fd = new FormData();
    videos.forEach((v) => fd.append('videos', v instanceof File ? v : (v.file || v)));
    fd.append('batchSize', String(batchSize));
    fd.append('transition', transitionId === 'crossfade' ? 'fade' : (transitionId || 'fade'));
    fd.append('transitionDuration', '0.5');
    return fd;
  });
  if (ok) return;

  const startedAt = Date.now();
  setVideoMerging(true);
  setMergeProgress(0);
  setMergedResults([]);
  setMergeStartTime(startedAt);
  setLogs('Starting video merge...');
  if (!zipRef.current && window.JSZip) zipRef.current = new window.JSZip();

  const transitionDuration = 0.5;
  const fps = 30;
  const { width, height } = getEffectiveDimensions();
  const batches = [];
  for (let i = 0; i < videos.length; i += batchSize) {
    batches.push(videos.slice(i, i + batchSize));
  }
  const results = [];

  try {
    for (let b = 0; b < batches.length; b++) {
      const batch = batches[b];
      setLogs(`Merging batch ${b + 1}/${batches.length} (${batch.length} videos)...`);
      setMergeProgress(Math.round((b / batches.length) * 100));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx2d = canvas.getContext('2d', { alpha: false, desynchronized: true });
      ctx2d.imageSmoothingEnabled = true;
      ctx2d.imageSmoothingQuality = 'high';

      const drawVideoFrame = (v, ctx, w, h) => {
        if (!v || v.readyState < 2) return;
        const vw = v.videoWidth,
          vh = v.videoHeight;
        if (!vw || !vh) return;
        // Use "contain" so merged output doesn't get re-cropped by messaging apps.
        const scale = Math.min(w / vw, h / vh);
        const sw = vw * scale,
          sh = vh * scale;
        const sx = (w - sw) / 2,
          sy = (h - sh) / 2;
        ctx.drawImage(v, 0, 0, vw, vh, sx, sy, sw, sh);
      };

      const drawTransition = (ctx, w, h, v1, v2, progress, tid) => {
        if (tid === 'none' || progress >= 1) {
          drawVideoFrame(v2, ctx, w, h);
          return;
        }
        if (progress <= 0) {
          drawVideoFrame(v1, ctx, w, h);
          return;
        }
        const p = Math.max(0, Math.min(1, progress));
        if (tid === 'crossfade' || tid === 'dissolve' || !tid) {
          ctx.globalAlpha = 1;
          drawVideoFrame(v1, ctx, w, h);
          ctx.globalAlpha = p;
          drawVideoFrame(v2, ctx, w, h);
          ctx.globalAlpha = 1;
        } else if (tid === 'fadeBlack' || tid === 'fadeWhite') {
          if (p < 0.5) {
            ctx.globalAlpha = 1 - p * 2;
            drawVideoFrame(v1, ctx, w, h);
            ctx.fillStyle = tid === 'fadeBlack' ? '#000' : '#fff';
            ctx.globalAlpha = p * 2;
            ctx.fillRect(0, 0, w, h);
          } else {
            ctx.fillStyle = tid === 'fadeBlack' ? '#000' : '#fff';
            ctx.fillRect(0, 0, w, h);
            ctx.globalAlpha = (p - 0.5) * 2;
            drawVideoFrame(v2, ctx, w, h);
          }
          ctx.globalAlpha = 1;
        } else if (tid.startsWith('wipe')) {
          drawVideoFrame(v2, ctx, w, h);
          ctx.save();
          if (tid === 'wipeLeft') ctx.rect(p * w, 0, w, h);
          else if (tid === 'wipeRight') ctx.rect(0, 0, (1 - p) * w, h);
          else if (tid === 'wipeUp') ctx.rect(0, p * h, w, h);
          else ctx.rect(0, 0, w, (1 - p) * h);
          ctx.clip();
          drawVideoFrame(v1, ctx, w, h);
          ctx.restore();
        } else {
          ctx.globalAlpha = 1 - p;
          drawVideoFrame(v1, ctx, w, h);
          ctx.globalAlpha = p;
          drawVideoFrame(v2, ctx, w, h);
          ctx.globalAlpha = 1;
        }
      };

      const loadVideo = (file) =>
        new Promise((res, rej) => {
          const v = document.createElement('video');
          v.muted = true;
          v.playsInline = true;
          v.preload = 'auto';
          v.crossOrigin = 'anonymous';
          const url = URL.createObjectURL(file);
          v.src = url;
          v._mergeUrl = url;
          v.onloadeddata = () => res(v);
          v.onerror = () => rej(new Error('Video load failed'));
          v.load();
        });

      const getDuration = (v) => (v.duration && isFinite(v.duration) ? v.duration : 5);

      const videosInBatch = [];
      for (const f of batch) {
        const v = await loadVideo(f);
        await new Promise((r) => {
          v.oncanplaythrough = r;
          v.load();
          setTimeout(r, 5000);
        });
        videosInBatch.push(v);
      }

      let totalDuration = 0;
      const segments = [];
      for (let i = 0; i < videosInBatch.length; i++) {
        const dur = getDuration(videosInBatch[i]);
        segments.push({ video: videosInBatch[i], start: totalDuration, duration: dur, index: i });
        totalDuration += dur;
        if (i < videosInBatch.length - 1) totalDuration += transitionDuration;
      }

      let mergedAudioBlob = null;
      let mergedAudioBuffer = null;
      const sampleRate = getExportAudioSampleRate();
      const audioBuffers = [];
      for (let i = 0; i < batch.length; i++) {
        try {
          let buf = await extractVideoAudio(batch[i]);
          if (!buf) {
            const actx = new (window.AudioContext || window.webkitAudioContext)();
            buf = await extractAudioFallback(batch[i], actx, audioExtractionQuality);
            actx.close().catch(() => {});
          }
          audioBuffers.push(buf);
        } catch {
          audioBuffers.push(null);
        }
      }

      const validBuffers = audioBuffers.filter((B) => B);
      if (validBuffers.length > 0) {
        const numChannels = 2;
        const totalSamples = Math.ceil(totalDuration * sampleRate);
        const offlineCtx = new OfflineAudioContext(numChannels, totalSamples, sampleRate);
        for (let i = 0; i < segments.length; i++) {
          const buf = audioBuffers[segments[i].index];
          if (!buf) continue;
          const source = offlineCtx.createBufferSource();
          source.buffer = buf;
          const gain = offlineCtx.createGain();
          const startTime = segments[i].start;
          const segDur = segments[i].duration;
          const hasNext = i < segments.length - 1;
          const hasPrev = i > 0;
          gain.gain.setValueAtTime(0, startTime);
          gain.gain.linearRampToValueAtTime(1, startTime + (hasPrev ? transitionDuration : 0.01));
          gain.gain.setValueAtTime(1, startTime + segDur - (hasNext ? transitionDuration : 0));
          if (hasNext) gain.gain.linearRampToValueAtTime(0, startTime + segDur);
          else gain.gain.setValueAtTime(1, startTime + segDur);
          source.connect(gain);
          gain.connect(offlineCtx.destination);
          source.start(startTime);
        }
        mergedAudioBuffer = await offlineCtx.startRendering();
        mergedAudioBlob = audioBufferToWavBlob(mergedAudioBuffer);
      }

      const renderMergeFrame = async (t) => {
        const safeSeek = async (el, timeSec, timeoutMs = 1500) => {
          if (!el) return;
          try {
            await Promise.race([
              seekVideoTo(el, timeSec),
              new Promise((res) => setTimeout(res, timeoutMs)),
            ]);
          } catch {
            // ignore
          }
        };

        let v1 = null,
          v2 = null,
          tProgress = 0,
          inTransition = false;
        for (let i = 0; i < segments.length - 1; i++) {
          const seg = segments[i];
          const next = segments[i + 1];
          const transStart = seg.start + seg.duration - transitionDuration;
          const transEnd = seg.start + seg.duration;
          if (t >= transStart && t < transEnd) {
            v1 = seg.video;
            v2 = next.video;
            tProgress = (t - transStart) / transitionDuration;
            inTransition = true;
            await safeSeek(v1, Math.min(t - seg.start, getDuration(v1) - 0.01));
            await safeSeek(v2, Math.max(0, t - next.start));
            break;
          }
        }
        if (inTransition && v1 && v2) {
          drawTransition(ctx2d, width, height, v1, v2, tProgress, transitionId);
        } else {
          for (const seg of segments) {
            if (t >= seg.start && t < seg.start + seg.duration) {
              await safeSeek(seg.video, Math.min(t - seg.start, getDuration(seg.video) - 0.01));
              drawVideoFrame(seg.video, ctx2d, width, height);
              break;
            }
          }
        }
      };

      const mergeExportSpeed = Math.max(0.25, Math.min(4, Number(config.video?.exportSpeed) || 1));
      const mergeFinalDuration = totalDuration / mergeExportSpeed;
      setMergeTimeTotal(mergeFinalDuration);
      setMergeTimeElapsed(0);

      const mergeWebCodecsOk = await checkWebCodecsMP4();
      let mergeUsedWebCodecs = false;
      if (mergeWebCodecsOk) {
        try {
          const blob = await createMP4FromFrames({
            canvas,
            fps,
            duration: mergeFinalDuration,
            renderFrame: async (t) => renderMergeFrame(t * mergeExportSpeed),
            mixedBuffer: mergedAudioBuffer,
            videoBitrate: getExportVideoBitrate(),
            audioBitrate: getExportAudioBitrate(),
            audioChannels: getExportAudioChannels(),
            audioSampleRate: getExportAudioSampleRate(),
            onProgress: (pct) => {
              setMergeProgress(Math.min(99, pct));
              setMergeTimeElapsed((mergeFinalDuration * pct) / 100);
            },
          });
          videosInBatch.forEach((v) => {
            v.pause();
            v.src = '';
            if (v._mergeUrl) URL.revokeObjectURL(v._mergeUrl);
          });
          const name = `merged_batch_${b + 1}.mp4`;
          const url = URL.createObjectURL(blob);
          results.push({ blob, url, name });
          if (zipRef.current) {
            try {
              zipRef.current.file(name, blob);
            } catch {}
          }
          mergeUsedWebCodecs = true;
        } catch (e) {
          console.warn('WebCodecs merge failed, using MediaRecorder:', e);
        }
      }

      if (!mergeUsedWebCodecs) {
        const canvasStream = canvas.captureStream(fps);
        let combinedStream = canvasStream;
        let mergeAudioEl = null;
        let mergeAudioUrl = null;

        if (mergedAudioBlob) {
          try {
            mergeAudioEl = document.createElement('audio');
            mergeAudioUrl = URL.createObjectURL(mergedAudioBlob);
            mergeAudioEl.src = mergeAudioUrl;
            mergeAudioEl.volume = 0.001;
            mergeAudioEl.muted = false;
            await new Promise((r) => {
              mergeAudioEl.oncanplaythrough = r;
              mergeAudioEl.load();
              setTimeout(r, 5000);
            });
            const audioStream = mergeAudioEl.captureStream?.() || mergeAudioEl.mozCaptureStream?.();
            if (audioStream?.getAudioTracks?.().length > 0) {
              combinedStream = new MediaStream([...canvasStream.getVideoTracks(), ...audioStream.getAudioTracks()]);
            }
          } catch (e) {
            console.warn('Merge audio capture failed:', e);
          }
        }

        const { mimeType: mime, extension: ext } = getVideoMimeForFormat(config.video?.format || 'mp4');
        const recorder = new MediaRecorder(combinedStream, {
          mimeType: mime,
          videoBitsPerSecond: getExportVideoBitrate(),
          audioBitsPerSecond: getExportAudioBitrate(),
        });
        const chunks = [];
        recorder.ondataavailable = (e) => {
          if (e.data?.size) chunks.push(e.data);
        };
        recorder.start(100);

        if (mergeAudioEl) {
          mergeAudioEl.currentTime = 0;
          mergeAudioEl.play().catch(() => {});
        }

        const endTime = totalDuration;
        videosInBatch.forEach((v) => {
          v.currentTime = 0;
        });
        if (videosInBatch[0]) videosInBatch[0].play().catch(() => {});
        if (batch.length > 1) {
          videosInBatch[1].currentTime = 0;
          videosInBatch[1].play().catch(() => {});
        }

        await new Promise((resolve) => {
          const startRealTime = performance.now();
          let lastUpdateTime = 0;
          const processFrame = () => {
            const elapsed = (performance.now() - startRealTime) / 1000;
            if (elapsed - lastUpdateTime >= 0.25) {
              setMergeTimeElapsed(elapsed);
              lastUpdateTime = elapsed;
            }
            if (elapsed >= endTime - 0.05) {
              if (mergeAudioEl) {
                mergeAudioEl.pause();
                mergeAudioEl.src = '';
              }
              if (mergeAudioUrl) URL.revokeObjectURL(mergeAudioUrl);
              recorder.stop();
              resolve();
              return;
            }

            let v1 = null,
              v2 = null,
              tProgress = 0,
              inTransition = false;
            for (let i = 0; i < segments.length - 1; i++) {
              const seg = segments[i];
              const next = segments[i + 1];
              const transStart = seg.start + seg.duration - transitionDuration;
              const transEnd = seg.start + seg.duration;
              if (elapsed >= transStart && elapsed < transEnd) {
                v1 = seg.video;
                v2 = next.video;
                tProgress = (elapsed - transStart) / transitionDuration;
                inTransition = true;
                if (v2.readyState >= 2 && v2.paused) v2.play().catch(() => {});
                break;
              }
            }
            if (inTransition && v1 && v2) {
              drawTransition(ctx2d, width, height, v1, v2, tProgress, transitionId);
            } else {
              for (const seg of segments) {
                if (elapsed >= seg.start && elapsed < seg.start + seg.duration) {
                  drawVideoFrame(seg.video, ctx2d, width, height);
                  if (seg.video.paused && seg.video.readyState >= 2) seg.video.play().catch(() => {});
                  break;
                }
              }
            }
            requestAnimationFrame(processFrame);
          };
          processFrame();
        });

        let blob = new Blob(chunks, { type: mime });
        if (ext === 'webm' && totalDuration > 0) {
          try {
            blob = await fixWebmDuration(blob, totalDuration * 1000, { logger: false });
          } catch {
            // ignore
          }
        }

        videosInBatch.forEach((v) => {
          v.pause();
          v.src = '';
          if (v._mergeUrl) URL.revokeObjectURL(v._mergeUrl);
        });

        const name = `merged_batch_${b + 1}.${ext}`;
        const url = URL.createObjectURL(blob);
        results.push({ blob, url, name });
        if (zipRef.current) {
          try {
            zipRef.current.file(name, blob);
          } catch {}
        }
      }
    }

    setMergeProgress(100);
    setMergedResults(results);
    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    setLogs(`Merge complete! ${results.length} video(s) created in ${elapsedSec}s.`);
  } catch (err) {
    console.error(err);
    setLogs(`Merge error: ${err.message}`);
  } finally {
    setVideoMerging(false);
    setMergeProgress(0);
    setMergeTimeElapsed(0);
    setMergeTimeTotal(0);
  }
}

