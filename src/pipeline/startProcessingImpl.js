export async function startProcessingImpl(ctx) {
  const {
    libsLoaded,
    excelData,
    videos,
    voiceFiles,
    musicFiles,
    imageFiles,
    config,
    excelFrameMode,
    imageCombineMode,
    imageSlideDurationSec,
    imageMode,
    videoMode,
    audioMode,
    imageBatchSize,
    videoBatchSize,
    voiceBatchSize,
    musicBatchSize,
    excelRowsPerVideo,

    api,
    tryBackendProcessing,
    seededShuffle,
    initShuffleState,
    formatTime,
    processCombinedImagesToVideo,
    processOneVideo,

    zipRef,
    stopProcessingRef,
    pauseProcessingRef,

    setProcessing,
    setFinished,
    setProgress,
    setCurrentVideoProgress,
    setEstimatedTime,
    setProcessedVideos,
    setIsPaused,
    setLogs,
    setParallelProgress,
  } = ctx;

  const hasAudio = voiceFiles.length > 0 || musicFiles.length > 0;
  const hasVideos = videos.length > 0;
  const hasImages = imageFiles.length > 0;
  const hasContent = excelData.length > 0 || hasImages || hasVideos;
  const hasMedia = hasAudio || hasVideos || hasImages;
  if (!libsLoaded || !hasContent || !hasMedia) {
    alert('Upload at least a video, images, or Excel data to proceed.');
    return;
  }

  if (hasVideos || hasAudio) {
    const ok = await tryBackendProcessing('video', () => {
      const fd = new FormData();
      (videos || []).forEach((v) => fd.append('videos', v instanceof File ? v : (v.file || v)));
      (voiceFiles || []).forEach((v) => fd.append('voices', v instanceof File ? v : (v.file || v)));
      (musicFiles || []).forEach((v) => fd.append('music', v instanceof File ? v : (v.file || v)));
      fd.append('config', new Blob([JSON.stringify(config)], { type: 'application/json' }), 'config.json');
      fd.append('excelData', new Blob([JSON.stringify(excelData)], { type: 'application/json' }), 'data.json');
      return fd;
    });
    if (ok) return;
  }

  setProcessing(true);
  setFinished(false);
  setProgress(0);
  api.track('processing_start', { mode: 'video' });
  setCurrentVideoProgress(0);
  setEstimatedTime(null);
  setProcessedVideos([]);
  setIsPaused(false);
  stopProcessingRef.current = false;
  pauseProcessingRef.current = false;

  zipRef.current = new window.JSZip();

  const startTime = Date.now();
  const useCombineMode = imageCombineMode && imageFiles.length > 1;
  const imagesOnlyMedia = !voiceFiles.length && !musicFiles.length && !videos.length && imageFiles.length > 0;

  if (useCombineMode && imagesOnlyMedia) {
    const ok = await tryBackendProcessing('slideshow', () => {
      const fd = new FormData();
      (imageFiles || []).forEach((f) => fd.append('images', f instanceof File ? f : (f.file || f)));
      (voiceFiles || []).forEach((v) => fd.append('voices', v instanceof File ? v : (v.file || v)));
      (musicFiles || []).forEach((v) => fd.append('music', v instanceof File ? v : (v.file || v)));
      fd.append('config', new Blob([JSON.stringify(config)], { type: 'application/json' }), 'config.json');
      fd.append('excelData', new Blob([JSON.stringify(excelData)], { type: 'application/json' }), 'data.json');
      fd.append('durationPerImageSec', new Blob([String(imageSlideDurationSec)], { type: 'text/plain' }), 'duration.txt');
      return fd;
    });
    if (ok) {
      setLogs(`Creating 1 video on server - combining ${imageFiles.length} images...`);
      return;
    }

    setLogs(`Creating 1 video - combining ${imageFiles.length} images, ${imageSlideDurationSec}s per image...`);
    try {
      const imgs = imageMode === 'sequence' ? [...imageFiles] : seededShuffle([...imageFiles], Date.now());
      const rowData =
        excelData.length > 0 && Array.isArray(excelData[0])
          ? excelData[0].map((c) => String(c ?? ''))
          : (config.overlays || []).map(() => '');
      const result = await processCombinedImagesToVideo(imgs, imageSlideDurationSec, rowData, config, null, null, null, null);
      const blobUrl = URL.createObjectURL(result.blob);
      zipRef.current.file('1.' + result.extension, result.blob);
      setProcessedVideos((prev) => [{ id: 1, name: '1.' + result.extension, url: blobUrl }, ...prev]);
      setLogs(`Done! 1 video (${imageFiles.length} images combined)`);
      setFinished(true);
      api.logExport(null, 'mp4', 0);
    } catch (err) {
      console.error(err);
      setLogs(`Error: ${err?.message || err}`);
    } finally {
      setProcessing(false);
      setCurrentVideoProgress(0);
      setEstimatedTime(null);
    }
    return;
  }

  const contentMode = config.contentMode || 'multiColumn';
  const excelRows = excelData.length || 1;

  const imgBatch = parseInt(imageBatchSize) || 0;
  const vidBatch = parseInt(videoBatchSize) || 0;
  const vocBatch = parseInt(voiceBatchSize) || 0;
  const musBatch = parseInt(musicBatchSize) || 0;
  const rowMerge = parseInt(excelRowsPerVideo) || 0;

  const chunkArr = (arr, size) => {
    if (size <= 0 || arr.length === 0) return [];
    const chunks = [];
    for (let s = 0; s < arr.length; s += size) chunks.push(arr.slice(s, s + size));
    return chunks;
  };

  const orderedImages = imageMode === 'sequence' ? [...imageFiles] : seededShuffle([...imageFiles], Date.now());
  const orderedVideos = videoMode === 'sequence' ? [...videos] : seededShuffle([...videos], Date.now());
  const orderedVoices = audioMode === 'sequence' ? [...voiceFiles] : seededShuffle([...voiceFiles], Date.now());
  const orderedMusic = audioMode === 'sequence' ? [...musicFiles] : seededShuffle([...musicFiles], Date.now());

  const imgGroups = imgBatch > 0 && orderedImages.length > 0 ? chunkArr(orderedImages, imgBatch) : orderedImages.map((f) => [f]);
  const vidGroups = vidBatch > 0 && orderedVideos.length > 0 ? chunkArr(orderedVideos, vidBatch) : orderedVideos.map((f) => [f]);
  const vocGroups = vocBatch > 0 && orderedVoices.length > 0 ? chunkArr(orderedVoices, vocBatch) : orderedVoices.map((f) => [f]);
  const musGroups = musBatch > 0 && orderedMusic.length > 0 ? chunkArr(orderedMusic, musBatch) : orderedMusic.map((f) => [f]);

  const maxMediaGroups = Math.max(imgGroups.length || 0, vidGroups.length || 0, vocGroups.length || 0, musGroups.length || 0, 1);

  let count;
  if (contentMode === 'rowBased' && excelData.length > 0) {
    count = rowMerge > 0 ? Math.ceil(excelData.length / rowMerge) : excelData.length;
  } else if (contentMode === 'multiColumn') {
    count = Math.max(excelRows, maxMediaGroups, 1);
  } else {
    count = excelRows;
  }

  let successCount = 0;
  let retryCount = 0;
  const MAX_RETRIES = 2;
  const PARALLEL = Math.max(1, Math.min(config.parallelJobs || 2, 8));

  initShuffleState(Math.max(videos.length, 1), Math.max(voiceFiles.length, 1), Math.max(imageFiles.length, 1));

  const audioCache = {};
  const preDecodeAudio = async (file, key) => {
    if (!file || audioCache[key]) return;
    try {
      const actx = new (window.AudioContext || window.webkitAudioContext)();
      const arrayBuf = await file.arrayBuffer();
      audioCache[key] = await actx.decodeAudioData(arrayBuf);
      actx.close().catch(() => {});
    } catch (e) {
      console.warn('Pre-decode failed for', key, e);
    }
  };

  setLogs('Pre-caching audio files...');
  const decodePromises = [];
  voiceFiles.forEach((f, i) => decodePromises.push(preDecodeAudio(f, `voice_${i}`)));
  musicFiles.forEach((f, i) => decodePromises.push(preDecodeAudio(f, `music_${i}`)));
  await Promise.allSettled(decodePromises);

  const jobs = [];
  for (let i = 0; i < count; i++) {
    const jobImgs = imgGroups.length > 0 ? imgGroups[i % imgGroups.length] : [];
    const jobVids = vidGroups.length > 0 ? vidGroups[i % vidGroups.length] : [];
    const jobVocs = vocGroups.length > 0 ? vocGroups[i % vocGroups.length] : [];
    const jobMus = musGroups.length > 0 ? musGroups[i % musGroups.length] : [];

    let rowData;
    if (contentMode === 'rowBased' && excelData.length > 0) {
      if (rowMerge > 0) {
        const startRow = i * rowMerge;
        const endRow = Math.min(startRow + rowMerge, excelData.length);
        const mergedRows = excelData.slice(startRow, endRow);
        if (excelFrameMode === 'allInOneFrame') {
          const allText = mergedRows.map((r) => r.map((c) => String(c ?? '')).join(' ')).join('\n');
          rowData = [allText];
        } else {
          rowData = [];
          for (const row of mergedRows) {
            for (let c = 0; c < row.length; c++) {
              if (row[c] != null && String(row[c]).trim()) rowData.push(String(row[c]));
            }
          }
          if (rowData.length === 0) rowData = [''];
        }
      } else {
        const row = excelData[i] || [];
        if (excelFrameMode === 'allInOneFrame') {
          rowData = [row.map((c) => String(c ?? '')).join('\n')];
        } else {
          rowData = row.map((c) => String(c ?? '')).filter((t) => t.trim());
          if (rowData.length === 0) rowData = [''];
        }
      }
    } else if (excelData.length > 0) {
      rowData = excelData[i % excelData.length] || config.overlays.map((o) => `Row ${i + 1}`);
    } else {
      rowData = (config.overlays || []).map(() => '');
    }

    const voiceCacheKeys = jobVocs.map((_, vi) => {
      const origIdx = orderedVoices.indexOf(jobVocs[vi]);
      return origIdx >= 0 ? `voice_${origIdx}` : null;
    });
    const musicCacheKeys = jobMus.map((_, mi) => {
      const origIdx = orderedMusic.indexOf(jobMus[mi]);
      return origIdx >= 0 ? `music_${origIdx}` : null;
    });

    jobs.push({
      idx: i,
      videoFiles: jobVids,
      imageFiles: jobImgs,
      voiceFile: jobVocs.length > 0 ? jobVocs[0] : null,
      musicFile: jobMus.length > 0 ? jobMus[0] : null,
      voiceCacheKey: voiceCacheKeys.length > 0 ? voiceCacheKeys[0] : null,
      musicCacheKey: musicCacheKeys.length > 0 ? musicCacheKeys[0] : null,
      rowData,
      isBatchImages: jobImgs.length > 1,
      isBatchVideos: jobVids.length > 1,
    });
  }

  let completedCount = 0;
  setParallelProgress({});

  const processJob = async (job) => {
    if (stopProcessingRef.current) return;
    while (pauseProcessingRef.current) {
      await new Promise((r) => setTimeout(r, 300));
      if (stopProcessingRef.current) return;
    }

    const { idx, voiceFile, musicFile, rowData, imageFiles: jobImgs, videoFiles: jobVids, isBatchImages, isBatchVideos } = job;
    const imageFile = jobImgs.length === 1 ? jobImgs[0] : null;
    const videoFile = jobVids.length === 1 ? jobVids[0] : null;
    setParallelProgress((prev) => ({ ...prev, [idx]: { pct: 0, status: 'encoding' } }));

    let success = false;

    for (let attempt = 0; attempt <= MAX_RETRIES && !success; attempt++) {
      try {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 300));

        const cached = {};
        if (job.voiceCacheKey && audioCache[job.voiceCacheKey]) cached.voice = audioCache[job.voiceCacheKey];
        if (job.musicCacheKey && audioCache[job.musicCacheKey]) cached.music = audioCache[job.musicCacheKey];

        let result;
        if (isBatchImages && jobVids.length === 0) {
          result = await processCombinedImagesToVideo(
            jobImgs,
            imageSlideDurationSec,
            rowData,
            config,
            (pct) => setParallelProgress((prev) => ({ ...prev, [idx]: { pct, status: 'encoding' } })),
            voiceFile,
            musicFile,
            Object.keys(cached).length > 0 ? cached : undefined
          );
        } else if (isBatchVideos) {
          result = await processOneVideo(
            jobVids,
            voiceFile,
            musicFile,
            rowData,
            config,
            imageFile,
            (pct) => setParallelProgress((prev) => ({ ...prev, [idx]: { pct, status: 'encoding' } })),
            Object.keys(cached).length > 0 ? cached : undefined
          );
        } else {
          result = await processOneVideo(
            videoFile,
            voiceFile,
            musicFile,
            rowData,
            config,
            imageFile,
            (pct) => setParallelProgress((prev) => ({ ...prev, [idx]: { pct, status: 'encoding' } })),
            Object.keys(cached).length > 0 ? cached : undefined
          );
        }

        const fileName = `${idx + 1}.${result.extension}`;
        const blobUrl = URL.createObjectURL(result.blob);
        zipRef.current.file(fileName, result.blob);
        setProcessedVideos((prev) => [{ id: idx + 1, name: fileName, url: blobUrl }, ...prev]);

        successCount++;
        success = true;
        setParallelProgress((prev) => ({ ...prev, [idx]: { pct: 100, status: 'done' } }));
      } catch (videoError) {
        console.error(`Error video ${idx + 1} (attempt ${attempt + 1}):`, videoError);
        retryCount++;
      }
    }

    if (!success) {
      setParallelProgress((prev) => ({ ...prev, [idx]: { pct: 0, status: 'error' } }));
    }

    completedCount++;
    const elapsed = Date.now() - startTime;
    const remaining = count - completedCount;
    if (remaining > 0) {
      const avgTime = elapsed / completedCount;
      setEstimatedTime(formatTime((avgTime * remaining) / Math.min(PARALLEL, remaining)));
    } else {
      setEstimatedTime('Finishing...');
    }
    setProgress(Math.round((completedCount / count) * 100));
    setLogs(`Done ${completedCount}/${count} (${PARALLEL} parallel)${remaining > 0 ? ` | ~${remaining} left` : ''}`);
  };

  try {
    if (PARALLEL <= 1) {
      for (const job of jobs) {
        if (stopProcessingRef.current) break;
        await processJob(job);
      }
    } else {
      let cursor = 0;
      const runNext = async () => {
        while (cursor < jobs.length) {
          if (stopProcessingRef.current) return;
          const job = jobs[cursor++];
          await processJob(job);
        }
      };
      const workers = [];
      for (let w = 0; w < Math.min(PARALLEL, jobs.length); w++) workers.push(runNext());
      await Promise.allSettled(workers);
    }

    const msg = stopProcessingRef.current
      ? 'Stopped!'
      : `Done! ${successCount}/${count} videos processed.${retryCount > 0 ? ` (${retryCount} retries)` : ''}`;
    setLogs(msg);
    setFinished(true);
    api.logExport(null, config?.video?.format || 'mp4', 0);
    setEstimatedTime(null);
  } catch (error) {
    console.error(error);
    setLogs(`Error: ${error.message}`);
    setEstimatedTime(null);
  } finally {
    setProcessing(false);
    setIsPaused(false);
    setCurrentVideoProgress(0);
    setParallelProgress({});
  }
}

