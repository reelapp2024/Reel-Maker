import React from 'react';
import { FileAudio, Upload, Mic, Video, Loader2, Zap, List, Download, Layers, Clock } from 'lucide-react';

export default function STTControls({
  activeTab,
  capabilitiesFetched,
  backendCapabilities,
  STT_LANGUAGES,
  sttLanguage,
  setSttLanguage,
  voiceFiles,
  videos,
  sttResults,
  sttProcessing,
  sttTranscribeSingle,
  sttTranscribeAll,
  sttBatchJobId,
  sttProgress,
  sttClearAll,
  sttDownloadAllTXT,
  sttDownloadAllSRT,
  sttApplyAll,
  sttDownloadFile,
  sttApplyResult,
}) {
  if (activeTab !== 'stt') return null;

  return (
    <div className="animate-fadeIn space-y-3">
      {capabilitiesFetched && backendCapabilities == null && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
          <p className="text-xs font-medium">Backend not detected.</p>
          <p className="text-[10px] mt-1 text-amber-200/90">
            Voice to Text needs the backend. On the live app, set <code className="bg-black/20 px-1 rounded">VITE_API_URL</code> to your backend URL (e.g. your backend on Railway/Render) and redeploy the frontend.
          </p>
        </div>
      )}

      {(backendCapabilities && backendCapabilities.features?.stt === false) && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
          <p className="text-xs font-medium">Voice to Text is not available on this server.</p>
          <p className="text-[10px] mt-1 text-amber-200/90">
            It works when the backend is run locally (<code className="bg-black/20 px-1 rounded">npm run dev</code> in video-text-app-backend). On Vercel/serverless, STT is disabled. For production, deploy the backend on a Node server (e.g. Railway, Render) where Whisper + FFmpeg can run.
          </p>
        </div>
      )}

      {backendCapabilities?.serverless === true && backendCapabilities?.features?.stt !== true && (
        <p className="text-[10px] text-gray-500">
          Tip: Set <code className="bg-gray-800 px-1 rounded">VITE_API_URL</code> to your backend URL when deploying the frontend.
        </p>
      )}

      <div className="glass-card p-3 sm:p-4 rounded-xl space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-teal-300 flex items-center gap-2">
            <FileAudio className="w-4 h-4" /> Voice to Text
          </h3>
          <span className="text-[9px] px-2 py-0.5 bg-teal-500/10 rounded-lg text-teal-300 border border-teal-500/10">
            Whisper AI (Backend)
          </span>
        </div>
        <p className="text-[9px] text-amber-200/80">
          Transcription runs on the backend only. Start video-text-app-backend for Voice to Text.
        </p>

        {/* Language Selection */}
        <div>
          <label className="text-[10px] text-gray-400 block mb-1">Transcription Language</label>
          <select
            className="w-full bg-[#080b16] border border-indigo-500/[0.1] rounded-lg p-1.5 text-xs text-gray-300"
            value={sttLanguage}
            onChange={(e) => setSttLanguage(e.target.value)}
          >
            {STT_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.flag} {l.label}</option>
            ))}
          </select>
        </div>

        {/* Uploaded Files from Upload Tab */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-[10px] text-gray-400">Files from Upload Tab</p>
            <span className="text-[9px] px-1.5 py-0.5 bg-gray-700 rounded text-gray-400">
              {voiceFiles.length + videos.length} files
            </span>
          </div>

          {(voiceFiles.length === 0 && videos.length === 0) ? (
            <div className="bg-[#080b16]/50 border border-indigo-500/[0.06] rounded p-4 text-center">
              <Upload className="w-6 h-6 text-gray-600 mx-auto mb-1" />
              <p className="text-[10px] text-gray-500">
                No voice/video files found. Add files from the Upload tab.
              </p>
            </div>
          ) : (
            <div className="bg-[#080b16]/50 border border-indigo-500/[0.06] rounded max-h-[200px] overflow-y-auto">
              {voiceFiles.map((f, i) => {
                const name = f?.name || f?.file?.name || `Voice ${i + 1}`;
                const done = sttResults.find((r) => r.originalName === name && r.status === 'done');
                const errored = sttResults.find((r) => r.originalName === name && r.status === 'error');
                return (
                  <div key={`v_${i}`} className="flex items-center justify-between px-2 py-1.5 border-b border-gray-800 last:border-b-0 hover:bg-gray-800/30">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <Mic className="w-3 h-3 text-teal-400 flex-shrink-0" />
                      <span className="text-[10px] text-gray-300 truncate">{name}</span>
                      {done && <span className="text-[8px] px-1 py-0.5 bg-green-600/30 text-green-400 rounded flex-shrink-0">Done</span>}
                      {errored && <span className="text-[8px] px-1 py-0.5 bg-red-600/30 text-red-400 rounded flex-shrink-0">Error</span>}
                    </div>
                    {!done && !sttProcessing && (
                      <button
                        onClick={() => sttTranscribeSingle(f instanceof File ? f : (f.file || f), name)}
                        className="text-[9px] px-2 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded flex-shrink-0 transition"
                      >
                        Transcribe
                      </button>
                    )}
                  </div>
                );
              })}

              {videos.map((f, i) => {
                const name = f?.name || f?.file?.name || `Video ${i + 1}`;
                const done = sttResults.find((r) => r.originalName === name && r.status === 'done');
                const errored = sttResults.find((r) => r.originalName === name && r.status === 'error');
                return (
                  <div key={`vid_${i}`} className="flex items-center justify-between px-2 py-1.5 border-b border-gray-800 last:border-b-0 hover:bg-gray-800/30">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <Video className="w-3 h-3 text-indigo-400 flex-shrink-0" />
                      <span className="text-[10px] text-gray-300 truncate">{name}</span>
                      {done && <span className="text-[8px] px-1 py-0.5 bg-green-600/30 text-green-400 rounded flex-shrink-0">Done</span>}
                      {errored && <span className="text-[8px] px-1 py-0.5 bg-red-600/30 text-red-400 rounded flex-shrink-0">Error</span>}
                    </div>
                    {!done && !sttProcessing && (
                      <button
                        onClick={() => sttTranscribeSingle(f instanceof File ? f : (f.file || f), name)}
                        className="text-[9px] px-2 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded flex-shrink-0 transition"
                      >
                        Transcribe
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Transcribe All + Progress */}
        <div className="space-y-2">
          {sttProcessing && (() => {
            const sttPct = sttProgress.total > 0 ? Math.round((sttProgress.completed / sttProgress.total) * 100) : 0;
            return (
              <div className="relative rounded-lg overflow-hidden">
                <div className="absolute inset-0 opacity-10 pointer-events-none">
                  <div className="absolute inset-0 bg-gradient-to-r from-teal-600/0 via-cyan-500/30 to-teal-600/0 animate-shimmer" />
                </div>
                <div className="bg-[#0c1022]/80 border border-teal-500/10 p-2.5 rounded-lg space-y-1.5 shadow-lg shadow-teal-950/20">
                  <div className="flex justify-between items-center">
                    <span className="flex items-center gap-1.5 text-[10px] text-gray-300 font-medium">
                      <div className="w-3.5 h-3.5 rounded-full border-2 border-teal-500/30 border-t-teal-400 animate-spin" />
                      {sttBatchJobId
                        ? `Transcribing ${sttProgress.completed}/${sttProgress.total} files...`
                        : 'Starting transcription...'}
                    </span>
                    {sttProgress.total > 0 && (
                      <span className={`text-xs font-bold font-mono tabular-nums ${sttPct >= 100 ? 'text-emerald-400' : 'text-teal-300'}`}>{sttPct}%</span>
                    )}
                  </div>
                  {sttProgress.total > 0 && (
                    <div className="relative h-2 bg-[#0a0e1a] rounded-full overflow-hidden border border-teal-500/[0.06]">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ease-out relative ${sttPct >= 100 ? 'bg-gradient-to-r from-emerald-500 to-teal-400' : 'bg-gradient-to-r from-teal-600 via-cyan-500 to-teal-500'}`}
                        style={{ width: `${sttPct}%` }}
                      >
                        {sttPct < 100 && <div className="absolute inset-0 bg-gradient-to-r from-white/0 via-white/20 to-white/0 animate-shimmer rounded-full" />}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          <button
            onClick={sttTranscribeAll}
            disabled={sttProcessing || (voiceFiles.length === 0 && videos.length === 0)}
            className="w-full bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-700 hover:to-cyan-700 disabled:from-gray-700 disabled:to-gray-700 disabled:cursor-not-allowed text-white px-3 py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition shadow-lg shadow-teal-600/20"
          >
            {sttProcessing
              ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Processing...</>
              : <><Zap className="w-3.5 h-3.5" /> Transcribe All ({voiceFiles.length + videos.length} files)</>}
          </button>
        </div>
      </div>

      {/* Results Section */}
      {sttResults.length > 0 && (
        <div className="glass-card p-3 rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <List className="w-4 h-4 text-teal-400" />
              Transcription Results ({sttResults.filter((r) => r.status === 'done').length}/{sttResults.length})
            </h3>
            <button
              onClick={sttClearAll}
              className="text-[9px] px-2 py-1 bg-red-700/50 hover:bg-red-700 text-red-200 rounded transition"
            >
              Clear All
            </button>
          </div>

          {/* Bulk Actions */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={sttDownloadAllTXT}
              disabled={!sttResults.some((r) => r.txtUrl)}
              className="bg-gray-700 hover:bg-gray-600 disabled:bg-gray-800 disabled:cursor-not-allowed text-white px-2 py-1.5 rounded text-[10px] font-bold flex items-center justify-center gap-1 transition"
            >
              <Download className="w-3 h-3" /> Download All TXT
            </button>
            <button
              onClick={sttDownloadAllSRT}
              disabled={!sttResults.some((r) => r.srtUrl)}
              className="bg-gray-700 hover:bg-gray-600 disabled:bg-gray-800 disabled:cursor-not-allowed text-white px-2 py-1.5 rounded text-[10px] font-bold flex items-center justify-center gap-1 transition"
            >
              <Download className="w-3 h-3" /> Download All SRT
            </button>
            <button
              onClick={() => sttApplyAll('line')}
              disabled={!sttResults.some((r) => r.status === 'done' && r.text)}
              className="bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-700 hover:to-cyan-700 disabled:from-gray-700 disabled:to-gray-700 disabled:cursor-not-allowed text-white px-2 py-1.5 rounded text-[10px] font-bold flex items-center justify-center gap-1 transition"
            >
              <Layers className="w-3 h-3" /> Apply All (Line)
            </button>
            <button
              onClick={() => sttApplyAll('word')}
              disabled={!sttResults.some((r) => r.status === 'done' && r.text)}
              className="bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 disabled:from-gray-700 disabled:to-gray-700 disabled:cursor-not-allowed text-white px-2 py-1.5 rounded text-[10px] font-bold flex items-center justify-center gap-1 transition"
            >
              <Layers className="w-3 h-3" /> Apply All (Word)
            </button>
            <button
              onClick={() => sttApplyAll('full')}
              disabled={!sttResults.some((r) => r.status === 'done' && r.text)}
              className="bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-700 hover:to-teal-700 disabled:from-gray-700 disabled:to-gray-700 disabled:cursor-not-allowed text-white px-2 py-1.5 rounded text-[10px] font-bold flex items-center justify-center gap-1 transition"
              title="One full caption per voice → Video 1 gets voice 1 text, Video 2 gets voice 2 text…"
            >
              <Clock className="w-3 h-3" /> Apply All (1 per voice)
            </button>
          </div>

          {/* Individual Results */}
          <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
            {sttResults.map((result, idx) => (
              <div
                key={idx}
                className={`border rounded-lg p-2 space-y-1.5 ${
                  result.status === 'done' ? 'border-teal-700/50 bg-teal-900/10' : 'border-red-700/50 bg-red-900/10'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileAudio className="w-3 h-3 text-teal-400 flex-shrink-0" />
                    <span className="text-[10px] text-white font-medium truncate">{result.originalName}</span>
                  </div>
                  {result.duration > 0 && (
                    <span className="text-[8px] text-gray-500 flex-shrink-0">{Math.round(result.duration)}s</span>
                  )}
                </div>

                {result.status === 'done' && (
                  <>
                    <div className="bg-[#080b16] border border-indigo-500/[0.1] rounded-lg p-1.5 max-h-[80px] overflow-y-auto">
                      <p className="text-[10px] text-gray-300 whitespace-pre-wrap">{result.text || '(no text detected)'}</p>
                    </div>
                    {result.segments?.length > 0 && (
                      <p className="text-[8px] text-gray-500">{result.segments.length} segments with timestamps</p>
                    )}
                    <div className="flex gap-1 flex-wrap">
                      <button
                        onClick={() => sttDownloadFile(result.txtUrl, `${result.originalName}.txt`)}
                        className="text-[9px] px-2 py-1 bg-indigo-500/[0.06] hover:bg-indigo-500/[0.1] text-gray-300 border border-indigo-500/[0.08] rounded transition flex items-center gap-1"
                      >
                        <Download className="w-2.5 h-2.5" /> TXT
                      </button>
                      <button
                        onClick={() => sttDownloadFile(result.srtUrl, `${result.originalName}.srt`)}
                        className="text-[9px] px-2 py-1 bg-indigo-500/[0.06] hover:bg-indigo-500/[0.1] text-gray-300 border border-indigo-500/[0.08] rounded transition flex items-center gap-1"
                      >
                        <Download className="w-2.5 h-2.5" /> SRT
                      </button>
                      <button
                        onClick={() => sttApplyResult(result, 'line')}
                        className="text-[9px] px-2 py-1 bg-teal-700 hover:bg-teal-600 text-white rounded transition flex items-center gap-1"
                      >
                        <Layers className="w-2.5 h-2.5" /> Apply Lines
                      </button>
                      <button
                        onClick={() => sttApplyResult(result, 'word')}
                        className="text-[9px] px-2 py-1 bg-purple-700 hover:bg-purple-600 text-white rounded transition flex items-center gap-1"
                      >
                        <Layers className="w-2.5 h-2.5" /> Apply Words
                      </button>
                      <button
                        onClick={() => sttApplyResult(result, 'segment')}
                        disabled={!result.segments?.length}
                        className="text-[9px] px-2 py-1 bg-cyan-700 hover:bg-cyan-600 disabled:bg-gray-700 disabled:cursor-not-allowed text-white rounded transition flex items-center gap-1"
                        title="Apply with segment timing for sync"
                      >
                        <Clock className="w-2.5 h-2.5" /> Apply Captions
                      </button>
                      <button
                        onClick={() => sttApplyResult(result, 'full')}
                        className="text-[9px] px-2 py-1 bg-teal-700 hover:bg-teal-600 text-white rounded transition flex items-center gap-1"
                        title="Full caption for this voice (one row)"
                      >
                        <Layers className="w-2.5 h-2.5" /> Full caption
                      </button>
                    </div>
                  </>
                )}

                {result.status === 'error' && (
                  <p className="text-[10px] text-red-400">{result.error || 'Transcription failed'}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Info Box */}
      <div className="bg-teal-900/15 border border-teal-700/30 p-2 rounded">
        <p className="text-[9px] text-teal-400 leading-relaxed">
          <strong>How it works:</strong> Add voice/video files from the Upload tab, then click &quot;Transcribe All&quot; or &quot;Transcribe&quot; for individual files.
          Whisper AI on the server provides fast transcription. TXT and SRT files are generated for each file.
          <br /><strong>Apply:</strong> &quot;Apply Lines/Words/Captions&quot; sends text directly to the Text tab overlays — all styling, animation, and effects can be used.
          No Excel upload needed — create videos directly from transcriptions.
        </p>
      </div>
    </div>
  );
}

