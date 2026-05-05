import { useEffect } from 'react';

export function useServerJobPolling(params) {
  const {
    api,
    serverJobId,
    setServerProgress,
    setServerProcessing,
    setServerJobId,
    setGeneratedAudios,
    setProcessedVideos,
    setFinished,
    setLogs,
  } = params;

  useEffect(() => {
    if (!serverJobId) return;
    const t = setInterval(async () => {
      try {
        const d = await api.getVideoJobStatus(serverJobId);
        setServerProgress(d.progress || 0);
        if (d.status === 'done') {
          clearInterval(t);
          setServerProcessing(false);
          const base = import.meta.env.VITE_API_URL || '';

          if (d.type === 'tts' && d.outputFiles && d.outputFiles.length > 0) {
            const audios = d.outputFiles.map((fp, i) => ({
              id: i + 1,
              name: fp.split('/').pop() || `tts_${i + 1}.mp3`,
              url: base + fp,
              text: `Audio ${i + 1}`,
              zipUrl: base + d.resultUrl,
            }));
            setGeneratedAudios(audios);
            setLogs(`Done! ${audios.length} audios generated. Download or add to library below.`);
          } else if (d.type === 'image' && (d.outputFiles?.length > 0 || d.resultUrl)) {
            const imgs = (d.outputFiles || []).map((fp, i) => ({
              id: 'img-' + Date.now() + '-' + i,
              name: fp.split('/').pop() || `image_${i + 1}.png`,
              url: base + fp,
            }));
            const list = [];
            if (d.resultUrl) {
              list.push({ id: 'zip-' + Date.now(), name: 'images.zip', url: base + d.resultUrl });
            }
            setProcessedVideos((prev) => [...list, ...imgs, ...prev]);
            setFinished(true);
            setLogs(`Done! ${imgs.length} images generated.${d.resultUrl ? ' Download "images.zip" for bulk.' : ''}`);
          } else {
            const outFiles = Array.isArray(d.outputFiles) && d.outputFiles.length > 0 ? d.outputFiles : d.resultUrl ? [d.resultUrl] : [];
            if (outFiles.length > 0) {
              const entries = outFiles.map((fp, idx) => ({
                id: Date.now() + idx,
                name: fp.split('/').pop() || `result_${idx + 1}`,
                url: base + fp,
              }));
              setProcessedVideos((prev) => [...entries.reverse(), ...prev]);
              setFinished(true);
              setLogs(`Server done! ${entries.length} file(s) ready to download.`);
            } else {
              setLogs('Server done, but no output file returned.');
            }
          }
          setServerJobId(null);
        } else if (d.status === 'error') {
          clearInterval(t);
          setServerProcessing(false);
          setServerJobId(null);
          setLogs(`Server error: ${d.error}`);
        }
      } catch (err) {
        setLogs(`Status check: ${err?.message || err}`);
      }
    }, 1500);
    return () => clearInterval(t);
  }, [api, serverJobId, setFinished, setGeneratedAudios, setLogs, setProcessedVideos, setServerJobId, setServerProcessing, setServerProgress]);
}

