import { useCallback } from 'react';
import { startProcessingImpl } from '../pipeline/startProcessingImpl';

export function useVideoPipeline(params) {
  const {
    // inputs/state
    libsLoaded,
    excelData,
    videos,
    voiceFiles,
    musicFiles,
    imageFiles,
    config,
    excelFrameMode,
    excelRowsPerVideo,
    imageCombineMode,
    imageSlideDurationSec,
    imageMode,
    videoMode,
    audioMode,
    imageBatchSize,
    videoBatchSize,
    voiceBatchSize,
    musicBatchSize,

    // deps/helpers (existing functions from App)
    api,
    tryBackendProcessing,
    seededShuffle,
    initShuffleState,
    formatTime,
    processCombinedImagesToVideo,
    processOneVideo,
    processOneImage,
    getNextImageIndex,

    // refs
    zipRef,
    stopProcessingRef,
    pauseProcessingRef,

    // setters
    setProcessing,
    setFinished,
    setProgress,
    setCurrentVideoProgress,
    setEstimatedTime,
    setProcessedVideos,
    setIsPaused,
    setLogs,
    setParallelProgress,
  } = params;

  const startImageProcessing = useCallback(async () => {
    const hasExcel = excelData.length > 0;
    const hasImages = imageFiles.length > 0;
    if (!libsLoaded) {
      alert('Libraries are loading. Please wait a moment.');
      return;
    }
    if (!hasExcel && !hasImages) {
      alert('Please add Excel data or Images. Cannot create video without either.');
      return;
    }

    if (hasExcel) {
      const ok = await tryBackendProcessing('image', () => {
        const fd = new FormData();
        if (hasImages) imageFiles.forEach((f) => fd.append('images', f instanceof File ? f : (f.file || f)));
        fd.append('config', JSON.stringify(config));
        fd.append('excelData', JSON.stringify(excelData));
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
    const imagesToUse = useCombineMode
      ? (imageMode === 'sequence' ? [...imageFiles] : seededShuffle([...imageFiles], Date.now()))
      : [];

    if (useCombineMode) {
      setLogs(`Creating 1 video - combining ${imageFiles.length} images, ${imageSlideDurationSec}s per image...`);
      try {
        const rowData = excelData.length > 0 && Array.isArray(excelData[0])
          ? excelData[0].map((c) => String(c ?? ''))
          : (config.overlays || []).map(() => '');
        const result = await processCombinedImagesToVideo(imagesToUse, imageSlideDurationSec, rowData, config);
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
    const imgCount = imageFiles.length || 1;
    const count = contentMode === 'multiColumn'
      ? Math.max(excelRows, imgCount, 1)
      : excelRows;
    let successCount = 0;
    let retryCount = 0;
    const MAX_RETRIES = 2;

    initShuffleState(Math.max(imageFiles.length, 1), 1, Math.max(imageFiles.length, 1));

    try {
      for (let i = 0; i < count; i++) {
        if (stopProcessingRef.current) break;
        while (pauseProcessingRef.current) {
          await new Promise((r) => setTimeout(r, 500));
          if (stopProcessingRef.current) break;
        }
        if (stopProcessingRef.current) break;

        const imageIdx = imageFiles.length > 0 ? getNextImageIndex(imageMode, imageFiles.length, i) : 0;
        const imageFile = imageFiles.length > 0 ? imageFiles[imageIdx] : null;
        const rawRow = excelData.length > 0 ? excelData[i % excelData.length] : null;
        const rowData = rawRow && Array.isArray(rawRow)
          ? rawRow.map((c) => (c != null ? String(c) : ''))
          : (config.overlays || []).map(() => '');

        setLogs(`Image ${i + 1}/${count}: ${imageFile?.name || 'Background + Text'}`);
        setCurrentVideoProgress(100);

        let success = false;
        let lastError = null;

        for (let attempt = 0; attempt <= MAX_RETRIES && !success; attempt++) {
          try {
            if (attempt > 0) {
              setLogs(`Retrying ${i + 1}/${count}...`);
              await new Promise((r) => setTimeout(r, 500));
            }

            const result = await processOneImage(imageFile, rowData, config);
            const currentFileName = `${i + 1}.${result.extension}`;
            const blobUrl = URL.createObjectURL(result.blob);

            zipRef.current.file(currentFileName, result.blob);
            setProcessedVideos((prev) => [{ id: i + 1, name: currentFileName, url: blobUrl }, ...prev]);

            successCount++;
            success = true;
            setLogs(`Done ${i + 1}/${count}`);
          } catch (err) {
            lastError = err;
            console.error(`Error processing image ${i + 1}:`, err);
            retryCount++;
          }
        }

        if (!success) setLogs(`Failed ${i + 1}/${count}: ${lastError?.message || 'Unknown error'}`);

        const elapsedTime = Date.now() - startTime;
        const remainingCount = count - (i + 1);
        setEstimatedTime(remainingCount > 0 ? formatTime((elapsedTime / (i + 1)) * remainingCount) : 'Finishing...');
        setProgress(Math.round(((i + 1) / count) * 100));
        setCurrentVideoProgress(0);
        await new Promise((r) => setTimeout(r, 200));
      }

      setLogs(stopProcessingRef.current ? 'Stopped!' : `Done! ${successCount}/${count} images.${retryCount > 0 ? ` (${retryCount} retries)` : ''}`);
      setFinished(true);
      api.logExport(null, config.video?.format || 'mp4', 0);
    } catch (error) {
      console.error(error);
      setLogs(`Error: ${error.message}`);
    } finally {
      setProcessing(false);
      setIsPaused(false);
      setCurrentVideoProgress(0);
      setEstimatedTime(null);
    }
  }, [
    api,
    config,
    excelData,
    excelFrameMode,
    excelRowsPerVideo,
    formatTime,
    getNextImageIndex,
    imageBatchSize,
    imageCombineMode,
    imageFiles,
    imageMode,
    imageSlideDurationSec,
    libsLoaded,
    musicBatchSize,
    musicFiles,
    pauseProcessingRef,
    processCombinedImagesToVideo,
    processOneImage,
    processOneVideo,
    seededShuffle,
    setCurrentVideoProgress,
    setEstimatedTime,
    setFinished,
    setIsPaused,
    setLogs,
    setParallelProgress,
    setProcessedVideos,
    setProcessing,
    setProgress,
    stopProcessingRef,
    tryBackendProcessing,
    videoBatchSize,
    videoMode,
    videos,
    voiceBatchSize,
    voiceFiles,
    audioMode,
    initShuffleState,
    zipRef,
  ]);

  const startProcessing = useCallback(async () => {
    return startProcessingImpl({
      libsLoaded,
      excelData,
      videos,
      voiceFiles,
      musicFiles,
      imageFiles,
      config,
      excelFrameMode,
      excelRowsPerVideo,
      imageCombineMode,
      imageSlideDurationSec,
      imageMode,
      videoMode,
      audioMode,
      imageBatchSize,
      videoBatchSize,
      voiceBatchSize,
      musicBatchSize,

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
    });
  }, [
    libsLoaded,
    excelData,
    videos,
    voiceFiles,
    musicFiles,
    imageFiles,
    config,
    excelFrameMode,
    excelRowsPerVideo,
    imageCombineMode,
    imageSlideDurationSec,
    imageMode,
    videoMode,
    audioMode,
    imageBatchSize,
    videoBatchSize,
    voiceBatchSize,
    musicBatchSize,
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
  ]);

  const handleStopProcessing = useCallback(() => {
    stopProcessingRef.current = true;
    setProcessing(false);
    setIsPaused(false);
    setLogs('Processing stopped.');
  }, [setIsPaused, setLogs, setProcessing, stopProcessingRef]);

  const handlePauseProcessing = useCallback(() => {
    pauseProcessingRef.current = !pauseProcessingRef.current;
    setIsPaused(pauseProcessingRef.current);
    setLogs(pauseProcessingRef.current ? 'Paused...' : 'Resuming...');
  }, [pauseProcessingRef, setIsPaused, setLogs]);

  return {
    startProcessing,
    startImageProcessing,
    handleStopProcessing,
    handlePauseProcessing,
  };
}

