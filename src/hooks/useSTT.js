import { useCallback, useEffect, useMemo } from 'react';

export function useSTT(params) {
  const {
    api,
    voiceFiles,
    videos,
    sttLanguage,
    sttBatchJobId,
    sttResults,
    applyExcelData,
    setConfig,
    setLogs,
    setSttProcessing,
    setSttResults,
    setSttProgress,
    setSttBatchJobId,
  } = params;

  const STT_LANGUAGES = useMemo(
    () => [
      { code: 'hi-IN', label: 'Hindi', flag: '🇮🇳' },
      { code: 'en-US', label: 'English (US)', flag: '🇺🇸' },
      { code: 'en-IN', label: 'English (India)', flag: '🇮🇳' },
      { code: 'en-GB', label: 'English (UK)', flag: '🇬🇧' },
      { code: 'pa-IN', label: 'Punjabi', flag: '🇮🇳' },
      { code: 'bn-IN', label: 'Bengali', flag: '🇮🇳' },
      { code: 'ta-IN', label: 'Tamil', flag: '🇮🇳' },
      { code: 'te-IN', label: 'Telugu', flag: '🇮🇳' },
      { code: 'mr-IN', label: 'Marathi', flag: '🇮🇳' },
      { code: 'gu-IN', label: 'Gujarati', flag: '🇮🇳' },
      { code: 'ur-PK', label: 'Urdu', flag: '🇵🇰' },
      { code: 'es-ES', label: 'Spanish', flag: '🇪🇸' },
      { code: 'fr-FR', label: 'French', flag: '🇫🇷' },
      { code: 'de-DE', label: 'German', flag: '🇩🇪' },
      { code: 'ar-SA', label: 'Arabic', flag: '🇸🇦' },
      { code: 'ja-JP', label: 'Japanese', flag: '🇯🇵' },
      { code: 'ko-KR', label: 'Korean', flag: '🇰🇷' },
      { code: 'zh-CN', label: 'Chinese', flag: '🇨🇳' },
      { code: 'pt-BR', label: 'Portuguese', flag: '🇧🇷' },
      { code: 'ru-RU', label: 'Russian', flag: '🇷🇺' },
      { code: 'it-IT', label: 'Italian', flag: '🇮🇹' },
      { code: 'tr-TR', label: 'Turkish', flag: '🇹🇷' },
    ],
    []
  );

  const sttTranscribeSingle = useCallback(
    async (file, fileName) => {
      const actualFile = file instanceof File ? file : (file?.file ?? file);
      if (!actualFile || !(actualFile instanceof Blob)) {
        setLogs('Invalid file. Please add a voice or video file from the Upload tab again.');
        return;
      }
      setSttProcessing(true);
      setLogs(`Transcribing: ${fileName}...`);
      try {
        const result = await api.transcribeFile(actualFile, sttLanguage, fileName);
        setSttResults((prev) => {
          const existing = prev.findIndex((r) => r.originalName === fileName);
          const entry = {
            originalName: result.originalName || fileName,
            text: result.text,
            segments: result.segments || [],
            txtUrl: result.txtUrl,
            srtUrl: result.srtUrl,
            duration: result.duration,
            status: 'done',
          };
          if (existing >= 0) {
            const copy = [...prev];
            copy[existing] = entry;
            return copy;
          }
          return [...prev, entry];
        });
        setLogs(`Transcribed: ${fileName} (${result.segments?.length || 0} segments)`);
      } catch (err) {
        const msg = err?.message || 'Failed';
        const is503 = typeof msg === 'string' && (msg.includes('503') || msg.includes('serverless') || msg.includes('not available'));
        setSttResults((prev) => [
          ...prev,
          {
            originalName: fileName,
            text: '',
            segments: [],
            txtUrl: '',
            srtUrl: '',
            duration: 0,
            status: 'error',
            error: is503
              ? 'Voice-to-Text is not available on this server. Run the backend locally with STT support.'
              : msg,
          },
        ]);
        setLogs(is503 ? 'Voice-to-Text requires backend with STT. Run backend locally (npm run dev).' : `STT Error for ${fileName}: ${msg}`);
      } finally {
        setSttProcessing(false);
      }
    },
    [api, setLogs, setSttProcessing, setSttResults, sttLanguage]
  );

  const sttTranscribeAll = useCallback(async () => {
    const allFiles = [
      ...voiceFiles.map((f) => ({ file: f instanceof File ? f : f.file || f, name: f.name || f?.file?.name || 'voice' })),
      ...videos.map((f) => ({ file: f instanceof File ? f : f.file || f, name: f.name || f?.file?.name || 'video' })),
    ].filter((f) => f.file && f.file instanceof Blob);
    if (allFiles.length === 0) {
      alert('No valid voice/video files found. Please add files from the Upload tab first.');
      return;
    }

    setSttProcessing(true);
    setSttResults([]);
    setSttProgress({ completed: 0, total: allFiles.length });
    setLogs(`Batch transcription started: ${allFiles.length} files...`);

    try {
      const files = allFiles.map((f) => f.file);
      const names = allFiles.map((f) => f.name);
      const data = await api.transcribeBatch(files, sttLanguage, names);
      setSttBatchJobId(data.jobId);
      setLogs(`Batch job created (${data.jobId.slice(0, 8)}). Processing ${data.totalFiles} files on server...`);
    } catch (err) {
      setSttProcessing(false);
      const msg = err?.message || String(err);
      const is503 = typeof msg === 'string' && (msg.includes('503') || msg.includes('serverless') || msg.includes('not available'));
      const isNetwork = typeof msg === 'string' && (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('Load failed'));
      setLogs(
        is503
          ? 'Voice-to-Text requires backend with STT. Run backend locally (npm run dev).'
          : isNetwork
            ? 'Batch STT: Backend not reachable. Start backend (npm run dev on port 3001) and set VITE_API_URL=http://localhost:3001 in frontend .env.'
            : 'Batch STT error: ' + msg
      );
    }
  }, [api, setLogs, setSttBatchJobId, setSttProcessing, setSttProgress, setSttResults, sttLanguage, videos, voiceFiles]);

  useEffect(() => {
    if (!sttBatchJobId) return;
    let cancelled = false;
    const poll = async () => {
      while (!cancelled) {
        try {
          const d = await api.getSTTJobStatus(sttBatchJobId);
          setSttProgress({ completed: d.completedItems || 0, total: d.totalItems || 0 });
          if (d.status === 'done' || d.status === 'error') {
            const results = d.results || [];
            setSttResults(
              results.map((r) => ({
                originalName: r.originalName,
                text: r.text || '',
                segments: r.segments || [],
                txtUrl: r.txtUrl || '',
                srtUrl: r.srtUrl || '',
                duration: r.duration || 0,
                status: r.status || 'done',
                error: r.error,
              }))
            );
            setSttProcessing(false);
            setSttBatchJobId(null);
            const doneCount = results.filter((r) => r.status === 'done').length;
            setLogs(`Batch transcription complete! ${doneCount}/${results.length} files transcribed.`);
            return;
          }
        } catch {
          // ignore
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
    };
    poll();
    return () => {
      cancelled = true;
    };
  }, [api, setLogs, setSttBatchJobId, setSttProcessing, setSttProgress, setSttResults, sttBatchJobId]);

  const sttApplyResult = useCallback(
    (result, mode = 'line') => {
      if (!result?.text?.trim()) {
        alert('No text to apply.');
        return;
      }
      if (mode === 'full') {
        applyExcelData([[result.text.trim()]]);
        setLogs(`Full caption from "${result.originalName}" applied (1 row). Customize in Text tab.`);
        return;
      }
      let lines;
      if (mode === 'word') {
        lines = result.text
          .split(/\s+/)
          .filter(Boolean)
          .map((w) => [w]);
      } else if (mode === 'segment' && result.segments?.length > 0) {
        lines = result.segments.map((s) => [s.text.trim()]).filter((r) => r[0]);
        applyExcelData(lines);
        if (result.segments.some((s) => typeof s.start === 'number' && typeof s.end === 'number')) {
          const durations = result.segments.map((s) => (s.end ?? 1) - (s.start ?? 0));
          setConfig((prev) => {
            const next = { ...prev, overlays: [...(prev.overlays || [])] };
            if (next.overlays[0]) next.overlays[0] = { ...next.overlays[0], contentPartDurations: durations };
            return next;
          });
        }
        setLogs(`${lines.length} segments from "${result.originalName}" applied with timing. Customize in Text tab.`);
        return;
      } else {
        lines = result.text
          .split(/[.!?\n]+/)
          .filter((l) => l.trim())
          .map((l) => [l.trim()]);
      }
      if (lines.length === 0) return;
      applyExcelData(lines);
      setLogs(`${lines.length} items from "${result.originalName}" applied as text overlays. Go to Text tab to customize.`);
    },
    [applyExcelData, setConfig, setLogs]
  );

  const sttApplyAll = useCallback(
    (mode = 'line') => {
      const doneResults = sttResults.filter((r) => r.status === 'done' && r.text?.trim());
      if (doneResults.length === 0) {
        alert('No transcriptions to apply.');
        return;
      }
      if (mode === 'full') {
        const rows = doneResults.map((r) => [r.text.trim()]);
        applyExcelData(rows);
        setLogs(`${rows.length} full captions applied (1 per voice). Video 1 → voice 1, Video 2 → voice 2… Customize in Text tab.`);
        return;
      }
      let allLines = [];
      for (const result of doneResults) {
        if (mode === 'word') {
          allLines.push(...result.text.split(/\s+/).filter(Boolean).map((w) => [w]));
        } else if (mode === 'segment' && result.segments?.length > 0) {
          allLines.push(...result.segments.map((s) => [s.text.trim()]).filter((r) => r[0]));
        } else {
          allLines.push(...result.text.split(/[.!?\n]+/).filter((l) => l.trim()).map((l) => [l.trim()]));
        }
      }
      if (allLines.length === 0) return;
      applyExcelData(allLines);
      setLogs(`${allLines.length} items from ${doneResults.length} files applied as text overlays.`);
    },
    [applyExcelData, setLogs, sttResults]
  );

  const sttDownloadFile = useCallback((url, fallbackName) => {
    if (!url) return;
    const base = import.meta.env.VITE_API_URL || '';
    const a = document.createElement('a');
    a.href = base + url;
    a.download = fallbackName || 'transcript';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  const sttDownloadAllTXT = useCallback(() => {
    sttResults
      .filter((r) => r.status === 'done' && r.txtUrl)
      .forEach((r) => {
        sttDownloadFile(r.txtUrl, `${r.originalName || 'transcript'}.txt`);
      });
  }, [sttDownloadFile, sttResults]);

  const sttDownloadAllSRT = useCallback(() => {
    sttResults
      .filter((r) => r.status === 'done' && r.srtUrl)
      .forEach((r) => {
        sttDownloadFile(r.srtUrl, `${r.originalName || 'captions'}.srt`);
      });
  }, [sttDownloadFile, sttResults]);

  const sttClearAll = useCallback(() => {
    setSttResults([]);
    setSttBatchJobId(null);
    setSttProgress({ completed: 0, total: 0 });
    setSttProcessing(false);
  }, [setSttBatchJobId, setSttProcessing, setSttProgress, setSttResults]);

  return {
    STT_LANGUAGES,
    sttTranscribeSingle,
    sttTranscribeAll,
    sttApplyResult,
    sttApplyAll,
    sttDownloadFile,
    sttDownloadAllTXT,
    sttDownloadAllSRT,
    sttClearAll,
  };
}

