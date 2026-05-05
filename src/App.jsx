import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Upload, FileSpreadsheet, Play, Download, Loader2, Video, Eye, Pause, Sliders, Music, Zap, Clock, FolderArchive, ToggleLeft, ToggleRight, List, FolderInput, Square, PlayCircle, Film, FileAudio, Shuffle, ListOrdered, Mic, Volume2, Image, Move, Trash2, Sparkles, Plus, Check, X, Edit2 } from 'lucide-react';
import api from './api';
import { AUTO_PRESETS, AUTO_PRESET_CATEGORIES, KINETIC_EFFECTS, KINETIC_LOGIC_PRESETS, KINETIC_EXTRA_LOGIC, FONTS, FONT_PRESETS, FONT_LOGIC_PRESETS, ANIMATION_PRESETS, ANIMATION_LOGIC_PRESETS, COLOR_PRESETS, GRADIENT_PRESETS, COLOR_LOGIC_PRESETS, ICON_LOGIC_PRESETS, WORD_HIGHLIGHT_LINE_OPTIONS, getIconForWord, getColorForIndex, getFontForIndex, DEFAULT_TEXT_STYLE, ICON_CATEGORIES, ICON_LIBRARY, ELEMENT_LIBRARY, GRAPHIC_LIBRARY, ICON_ANIMATION_PRESETS, ICON_POSITION_PRESETS, getIntentFromText, getIconForIntent, TEXT_BG_PATTERN_CATEGORIES, TEXT_BG_PATTERNS, DOODLE_CATEGORIES, DOODLE_LIBRARY, TEXT_BG_LOGIC_PRESETS, DOODLE_LOGIC_PRESETS, DOODLE_ANIMATION_PRESETS, getTextBgForIntent, getDoodleCategoryForIntent, drawTextBgPattern, drawDoodlesOnArea } from './textStylePresets';
import { BACKGROUND_PATTERN_PRESETS, drawBackgroundPattern } from './backgroundPresets';
import { getVideoMimeForFormat, seekVideoTo, checkWebCodecsMP4, createMP4FromFrames, fixWebmDuration } from './videoEncoding';
import { LINE_ANIM_MODES, LINE_ANIM_EFFECTS, VIDEO_MERGE_TRANSITIONS } from './constants';
import { loadScript, getAspectRatioDimensions } from './appUtils';
import { useVideoPipeline } from './hooks/useVideoPipeline';
import { useSTT } from './hooks/useSTT';
import { useServerJobPolling } from './hooks/useServerJobPolling';
import { useTTS } from './hooks/useTTS';
import {
  extractAudioFallback,
  handleBatchExtractAudioImpl,
  downloadExtractedAudioImpl,
  downloadAllExtractedAudiosImpl,
  clearExtractedAudiosImpl,
} from './pipeline/audioExtraction';
import { mergeVideosInBatchesImpl } from './pipeline/videoMergeImpl';
import LoginScreen from './components/LoginScreen';
import GeneratedAudiosPanel from './components/GeneratedAudiosPanel';
import AppHeader from './components/AppHeader';
import AdminPanelContainer from './components/AdminPanelContainer';
import TTSControls from './components/TTSControls';
import UploadTab from './components/UploadTab';
import STTControls from './components/STTControls';
import SettingsPanel from './components/SettingsPanel';
import ProjectsPanel from './components/ProjectsPanel';
import MoreFeaturesPanel from './components/MoreFeaturesPanel';
import RunControlsPanel from './components/RunControlsPanel';
import PreviewAndResultsPanel from './components/PreviewAndResultsPanel';
import SettingsOverlayGrid from './components/SettingsOverlayGrid';

const App = () => {
  const [videos, setVideos] = useState([]);
  const [voiceFiles, setVoiceFiles] = useState([]);
  const [musicFiles, setMusicFiles] = useState([]);
  const [excelData, setExcelData] = useState([]);
  const [previewRowIndex, setPreviewRowIndex] = useState(0); // which Excel row to show in preview (default: row with most columns that have text)
  const [processing, setProcessing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentVideoProgress, setCurrentVideoProgress] = useState(0);
  const [parallelProgress, setParallelProgress] = useState({});
  const [logs, setLogs] = useState("Ready to start...");
  const [finished, setFinished] = useState(false);
  const [libsLoaded, setLibsLoaded] = useState(false);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [activeOverlayIndex, setActiveOverlayIndex] = useState(0);
  const [estimatedTime, setEstimatedTime] = useState(null);
  const [zipFolderName, setZipFolderName] = useState("my_videos");
  const [processedVideos, setProcessedVideos] = useState([]);
  const [batchExtracting, setBatchExtracting] = useState(false);
  const [audioExtractionQuality, setAudioExtractionQuality] = useState(128000);
  const [extractedAudios, setExtractedAudios] = useState([]); // Store extracted audio files
  const [videoMerging, setVideoMerging] = useState(false);
  const [mergeProgress, setMergeProgress] = useState(0);
  const [mergeTimeElapsed, setMergeTimeElapsed] = useState(0);
  const [mergeTimeTotal, setMergeTimeTotal] = useState(0);
  const [mergedResults, setMergedResults] = useState([]);
  const [mergeStartTime, setMergeStartTime] = useState(null);
  const [thumbnailExtracting, setThumbnailExtracting] = useState(false);
  const [thumbnailProgress, setThumbnailProgress] = useState(0);
  const [extractedThumbnails, setExtractedThumbnails] = useState([]);
  const [thumbnailFormat, setThumbnailFormat] = useState('png');
  const [thumbnailQuality, setThumbnailQuality] = useState(0.95);
  const [thumbnailFolderName, setThumbnailFolderName] = useState('video_thumbnails');
  const [imageFiles, setImageFiles] = useState([]);
  const [previewImageReady, setPreviewImageReady] = useState(false); // Triggers redraw when image loads
  const [imageCombineMode, setImageCombineMode] = useState(false);
  const [imageSlideDurationSec, setImageSlideDurationSec] = useState(2);
  const [imageBatchSize, setImageBatchSize] = useState('');
  const [videoBatchSize, setVideoBatchSize] = useState('');
  const [voiceBatchSize, setVoiceBatchSize] = useState('');
  const [musicBatchSize, setMusicBatchSize] = useState('');
  const [excelRowsPerVideo, setExcelRowsPerVideo] = useState('');
  const [excelFrameMode, setExcelFrameMode] = useState('colPerFrame');
  const [estimatedContentDuration, setEstimatedContentDuration] = useState(null); // seconds, from preview video or image slideshow

  // Selection Mode: separate for video, audio, and images
  const [videoMode, setVideoMode] = useState('sequence');
  const [audioMode, setAudioMode] = useState('sequence');
  const [imageMode, setImageMode] = useState('sequence');
  
  // Advanced Shuffle System - maintains state for perfect distribution
  const shuffleStateRef = useRef({
    videoIndices: [],
    audioIndices: [],
    imageIndices: [],
    videoPtr: 0,
    audioPtr: 0,
    imagePtr: 0,
    seed: Date.now()
  });

  // Fisher-Yates shuffle with seed
  const seededShuffle = (array, seed) => {
    const result = [...array];
    let s = seed;
    const random = () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };

  // Initialize shuffle indices (imageCount optional - for image-only processing)
  const initShuffleState = useCallback((videoCount, audioCount, imageCount) => {
    const seed = Date.now();
    const imgCount = imageCount ?? videoCount;
    shuffleStateRef.current = {
      videoIndices: seededShuffle([...Array(videoCount).keys()], seed),
      audioIndices: seededShuffle([...Array(audioCount).keys()], seed + 1),
      imageIndices: seededShuffle([...Array(imgCount).keys()], seed + 2),
      videoPtr: 0,
      audioPtr: 0,
      imagePtr: 0,
      seed
    };
  }, []);

  // Get next video index based on mode
  const getNextVideoIndex = useCallback((mode, totalVideos, currentRow) => {
    if (mode === 'sequence') {
      return currentRow % totalVideos;
    }
    // Shuffle mode with perfect distribution
    const state = shuffleStateRef.current;
    if (state.videoPtr >= state.videoIndices.length) {
      // Reshuffle when exhausted
      state.videoIndices = seededShuffle([...Array(totalVideos).keys()], Date.now());
      state.videoPtr = 0;
    }
    return state.videoIndices[state.videoPtr++];
  }, []);

  // Get next audio index based on mode
  const getNextAudioIndex = useCallback((mode, totalAudios, currentRow) => {
    if (mode === 'sequence') {
      return currentRow % totalAudios;
    }
    // Shuffle mode with perfect distribution
    const state = shuffleStateRef.current;
    if (state.audioPtr >= state.audioIndices.length) {
      // Reshuffle when exhausted
      state.audioIndices = seededShuffle([...Array(totalAudios).keys()], Date.now());
      state.audioPtr = 0;
    }
    return state.audioIndices[state.audioPtr++];
  }, []);

  // Get next image index based on mode (sequence or shuffle)
  const getNextImageIndex = useCallback((mode, totalImages, currentRow) => {
    if (mode === 'sequence') {
      return currentRow % totalImages;
    }
    const state = shuffleStateRef.current;
    if (state.imagePtr >= state.imageIndices.length || state.imageIndices.length !== totalImages) {
      state.imageIndices = seededShuffle([...Array(totalImages).keys()], Date.now());
      state.imagePtr = 0;
    }
    return state.imageIndices[state.imagePtr++];
  }, []);

  // Logo/Watermark States
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const [logoEnabled, setLogoEnabled] = useState(true);
  const [logoSize, setLogoSize] = useState(15); // percentage of video width
  const [logoPosition, setLogoPosition] = useState('bottom-right'); // position
  const [logoOpacity, setLogoOpacity] = useState(1);
  const [logoPadding, setLogoPadding] = useState(3); // percentage padding from edges
  const logoImageRef = useRef(null);

  // UI Tab Navigation
  const [activeTab, setActiveTab] = useState('upload'); // 'upload', 'tts', 'overlay', 'settings', 'moreFeatures', 'backend'
  const [user, setUser] = useState(null);
  const [projects, setProjects] = useState([]);
  const [projectName, setProjectName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  // User Presets (auto-save current settings to "Current" preset when user changes any option)
  const AUTO_SAVE_PRESET_NAME = 'Current';
  const [userPresets, setUserPresets] = useState([]);
  const [presetName, setPresetName] = useState('');
  const [presetSaving, setPresetSaving] = useState(false);
  const [presetLoading, setPresetLoading] = useState(false);
  const autoSavePresetTimerRef = useRef(null);
  const autoSavePresetSkipFirstRef = useRef(true);

  // Admin panel
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminStats, setAdminStats] = useState(null);
  const [adminNewEmail, setAdminNewEmail] = useState('');
  const [adminNewPassword, setAdminNewPassword] = useState('');
  const [adminNewName, setAdminNewName] = useState('');
  const [adminNewRole, setAdminNewRole] = useState('user');
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminEditId, setAdminEditId] = useState(null);
  const [adminEditData, setAdminEditData] = useState({});
  const [serverProcessing, setServerProcessing] = useState(false);
  const [serverJobId, setServerJobId] = useState(null);
  const [serverProgress, setServerProgress] = useState(0);
  const [serverJobType, setServerJobType] = useState('video');
  const [backendCapabilities, setBackendCapabilities] = useState(null);
  const [capabilitiesFetched, setCapabilitiesFetched] = useState(false);
  useEffect(() => {
    api.getCapabilities().then(cap => { setBackendCapabilities(cap); setCapabilitiesFetched(true); }).catch(() => setCapabilitiesFetched(true));
    if (api.isLoggedIn()) {
      setUser(api.getUser());
      api.getUserPresets().then(list => setUserPresets(Array.isArray(list) ? list : [])).catch(() => {});
    }
  }, []);

  // TTS (Text-to-Speech) States
  const [ttsColumn, setTtsColumn] = useState(0);
  const [ttsMode, setTtsMode] = useState('column'); // 'column' or 'row'
  const [ttsSelectedRows, setTtsSelectedRows] = useState([]); // for row mode
  const [ttsSpeaker, setTtsSpeaker] = useState('en_jenny');
  const [ttsMood, setTtsMood] = useState('normal');
  const [ttsRate, setTtsRate] = useState(1.0);
  const [ttsPitch, setTtsPitch] = useState(1.0);
  const [ttsQuality, setTtsQuality] = useState(128000);
  const [ttsGenerating, setTtsGenerating] = useState(false);
  const [ttsProgress, setTtsProgress] = useState(0);
  const [availableVoices, setAvailableVoices] = useState([]);
  const [backendVoices, setBackendVoices] = useState([]);
  const [backendVoiceCategories, setBackendVoiceCategories] = useState([]);
  const [generatedAudios, setGeneratedAudios] = useState([]);
  const [ttsPreviewText, setTtsPreviewText] = useState('');
  const [selectedVoiceIndex, setSelectedVoiceIndex] = useState(-1);
  const [ttsMuted, setTtsMuted] = useState(true);

  // Speech-to-Text (Voice-to-Text) States
  const [sttLanguage, setSttLanguage] = useState('hi-IN');
  const [sttResults, setSttResults] = useState([]); // [{originalName, text, segments, txtUrl, srtUrl, status, duration}]
  const [sttProcessing, setSttProcessing] = useState(false);
  const [sttBatchJobId, setSttBatchJobId] = useState(null);
  const [sttProgress, setSttProgress] = useState({ completed: 0, total: 0 });

  // ==================== ADVANCED TTS ENGINE ====================

  // Fallback neural voice list (free via backend Edge TTS). Used if voices endpoint is unavailable.
  const FALLBACK_NEURAL_VOICES = [
    { id: 'en_jenny', voice: 'en-US-JennyNeural', lang: 'en-US', gender: 'female', label: 'Jenny (US) - Best', category: 'English US' },
    { id: 'en_guy', voice: 'en-US-GuyNeural', lang: 'en-US', gender: 'male', label: 'Guy (US) - Pro', category: 'English US' },
    { id: 'en_aria', voice: 'en-US-AriaNeural', lang: 'en-US', gender: 'female', label: 'Aria (US) - Smooth', category: 'English US' },
    { id: 'en_ava', voice: 'en-US-AvaNeural', lang: 'en-US', gender: 'female', label: 'Ava (US) - Natural', category: 'English US' },
    { id: 'hi_swara', voice: 'hi-IN-SwaraNeural', lang: 'hi-IN', gender: 'female', label: 'Swara (Hindi) - Sweet', category: 'Hindi' },
    { id: 'hi_madhur', voice: 'hi-IN-MadhurNeural', lang: 'hi-IN', gender: 'male', label: 'Madhur (Hindi) - Deep', category: 'Hindi' },
    { id: 'multi_jane', voice: 'en-US-JaneNeural', lang: 'en-US', gender: 'female', label: 'Jane (HD) - Premium', category: 'Premium' },
    { id: 'multi_andrew', voice: 'en-US-AndrewMultilingualNeural', lang: 'en-US', gender: 'male', label: 'Andrew (HD) - HD', category: 'Premium' },
  ];

  const getNeuralVoicesForUI = () => (backendVoices && backendVoices.length > 0 ? backendVoices : FALLBACK_NEURAL_VOICES);
  const getNeuralVoiceCategoriesForUI = () => {
    const voices = getNeuralVoicesForUI();
    return backendVoiceCategories && backendVoiceCategories.length > 0
      ? backendVoiceCategories
      : [...new Set(voices.map(v => v.category))];
  };

  // Speaker gender for Voice Mood & Voice Effects (works with neural voices)
  const [ttsSpeakerGender, setTtsSpeakerGender] = useState('female');
  const speakerGenderOptions = [
    { id: 'female', label: 'Female', icon: '♀' },
    { id: 'male', label: 'Male', icon: '♂' },
    { id: 'neutral', label: 'Neutral', icon: '◎' },
  ];
  const genderModifiers = {
    female: { pitchMod: 1.08, rateMod: 1.02, volumeMod: 1.0 },
    male: { pitchMod: 0.92, rateMod: 0.98, volumeMod: 1.0 },
    neutral: { pitchMod: 1.0, rateMod: 1.0, volumeMod: 1.0 },
  };

  // Professional Mood/Emotion Presets (scientifically calibrated)
  const moodPresets = {
    normal: { rate: 1.0, pitch: 1.0, label: 'Normal', icon: '😐', desc: 'Natural speech', intensity: 1.0 },
    sad: { rate: 0.68, pitch: 0.82, label: 'Sad', icon: '😢', desc: 'Emotional, slow', intensity: 0.8 },
    crying: { rate: 0.55, pitch: 0.75, label: 'Crying', icon: '😭', desc: 'Very emotional', intensity: 0.6 },
    scary: { rate: 0.58, pitch: 0.45, label: 'Scary', icon: '👻', desc: 'Horror effect', intensity: 0.7 },
    horror: { rate: 0.48, pitch: 0.35, label: 'Horror', icon: '💀', desc: 'Deep horror', intensity: 0.5 },
    romantic: { rate: 0.78, pitch: 1.08, label: 'Romantic', icon: '💕', desc: 'Soft, loving', intensity: 0.85 },
    flirty: { rate: 0.85, pitch: 1.18, label: 'Flirty', icon: '😘', desc: 'Playful love', intensity: 0.9 },
    motivational: { rate: 1.12, pitch: 1.18, label: 'Motivational', icon: '💪', desc: 'Inspiring', intensity: 1.2 },
    inspiring: { rate: 1.05, pitch: 1.25, label: 'Inspiring', icon: '✨', desc: 'Uplifting', intensity: 1.15 },
    serious: { rate: 0.82, pitch: 0.78, label: 'Serious', icon: '😐', desc: 'Firm, stern', intensity: 0.9 },
    happy: { rate: 1.18, pitch: 1.28, label: 'Happy', icon: '😄', desc: 'Joyful', intensity: 1.2 },
    excited: { rate: 1.35, pitch: 1.42, label: 'Excited', icon: '🤩', desc: 'High energy', intensity: 1.4 },
    angry: { rate: 1.25, pitch: 0.62, label: 'Angry', icon: '😡', desc: 'Intense anger', intensity: 1.3 },
    furious: { rate: 1.4, pitch: 0.52, label: 'Furious', icon: '🤬', desc: 'Extreme anger', intensity: 1.5 },
    whisper: { rate: 0.72, pitch: 1.32, label: 'Whisper', icon: '🤫', desc: 'Soft secret', intensity: 0.5 },
    calm: { rate: 0.72, pitch: 0.92, label: 'Calm', icon: '😌', desc: 'Peaceful', intensity: 0.75 },
    meditation: { rate: 0.58, pitch: 0.88, label: 'Meditation', icon: '🧘', desc: 'Deep calm', intensity: 0.6 },
    dramatic: { rate: 0.62, pitch: 0.52, label: 'Dramatic', icon: '🎭', desc: 'Theatrical', intensity: 0.9 },
    news: { rate: 1.08, pitch: 1.02, label: 'News', icon: '📺', desc: 'Professional', intensity: 1.0 },
    documentary: { rate: 0.92, pitch: 0.95, label: 'Documentary', icon: '🎬', desc: 'Narrator', intensity: 0.95 },
    story: { rate: 0.82, pitch: 1.02, label: 'Storytelling', icon: '📖', desc: 'Narrative', intensity: 0.9 },
    prayer: { rate: 0.62, pitch: 0.88, label: 'Prayer', icon: '🤲', desc: 'Devotional', intensity: 0.7 },
    comedy: { rate: 1.22, pitch: 1.38, label: 'Comedy', icon: '😂', desc: 'Funny', intensity: 1.25 },
    sarcastic: { rate: 1.15, pitch: 0.88, label: 'Sarcastic', icon: '🙄', desc: 'Witty', intensity: 1.1 },
    questioning: { rate: 0.95, pitch: 1.22, label: 'Questioning', icon: '🤔', desc: 'Curious', intensity: 1.0 },
    surprised: { rate: 1.28, pitch: 1.48, label: 'Surprised', icon: '😲', desc: 'Shocked', intensity: 1.3 },
    confident: { rate: 0.95, pitch: 0.88, label: 'Confident', icon: '😎', desc: 'Bold, sure', intensity: 1.05 },
    shy: { rate: 0.78, pitch: 1.15, label: 'Shy', icon: '😳', desc: 'Hesitant', intensity: 0.7 },
    tired: { rate: 0.62, pitch: 0.82, label: 'Tired', icon: '😴', desc: 'Exhausted', intensity: 0.6 },
    sick: { rate: 0.58, pitch: 0.78, label: 'Sick', icon: '🤒', desc: 'Weak voice', intensity: 0.5 },
    whisper_deep: { rate: 0.65, pitch: 0.45, label: 'Deep Whisper', icon: '🕵️', desc: 'Secretive, deep', intensity: 0.7 },
    shouting: { rate: 1.25, pitch: 1.15, label: 'Shouting', icon: '📢', desc: 'Loud energy', intensity: 1.4 },
    robot_monotone: { rate: 0.95, pitch: 1.0, label: 'Monotone', icon: '🤖', desc: 'Flat robot', intensity: 1.0 },
    fast_news: { rate: 1.35, pitch: 1.05, label: 'Fast News', icon: '🏃', desc: 'Breaking news', intensity: 1.3 },
  };

  // Advanced Voice Style Effects (Real-time modifiers)
  const [ttsEffect, setTtsEffect] = useState('none');
  const audioEffects = {
    none: { label: 'Natural', icon: '🎙️', desc: 'Original quality', pitchMod: 1.0, rateMod: 1.0, category: 'basic' },
    clear: { label: 'Crystal Clear', icon: '💎', desc: 'HD clarity', pitchMod: 1.02, rateMod: 0.95, category: 'quality' },
    warm: { label: 'Warm', icon: '☀️', desc: 'Soft warm tone', pitchMod: 0.92, rateMod: 0.95, category: 'quality' },
    bright: { label: 'Bright', icon: '✨', desc: 'Crisp bright', pitchMod: 1.15, rateMod: 1.02, category: 'quality' },
    deep: { label: 'Deep Bass', icon: '🔉', desc: 'Very deep', pitchMod: 0.48, rateMod: 0.82, category: 'effect' },
    deeper: { label: 'Ultra Deep', icon: '🎸', desc: 'Extreme bass', pitchMod: 0.35, rateMod: 0.72, category: 'effect' },
    high: { label: 'High Tone', icon: '🎵', desc: 'High pitch', pitchMod: 1.75, rateMod: 1.0, category: 'effect' },
    higher: { label: 'Very High', icon: '🎶', desc: 'Extreme high', pitchMod: 1.95, rateMod: 1.05, category: 'effect' },
    slow: { label: 'Slow Motion', icon: '🐢', desc: 'Very slow', pitchMod: 0.88, rateMod: 0.55, category: 'speed' },
    slower: { label: 'Ultra Slow', icon: '🦥', desc: 'Extreme slow', pitchMod: 0.82, rateMod: 0.42, category: 'speed' },
    fast: { label: 'Fast', icon: '⚡', desc: 'Quick pace', pitchMod: 1.08, rateMod: 1.45, category: 'speed' },
    faster: { label: 'Rapid', icon: '🚀', desc: 'Very fast', pitchMod: 1.12, rateMod: 1.72, category: 'speed' },
    robot: { label: 'Robot', icon: '🤖', desc: 'Mechanical', pitchMod: 0.68, rateMod: 1.18, category: 'character' },
    ai: { label: 'AI Voice', icon: '🧠', desc: 'Digital AI', pitchMod: 0.78, rateMod: 1.08, category: 'character' },
    alien: { label: 'Alien', icon: '👽', desc: 'Space being', pitchMod: 1.58, rateMod: 0.88, category: 'character' },
    demon: { label: 'Demon', icon: '😈', desc: 'Dark evil', pitchMod: 0.28, rateMod: 0.65, category: 'character' },
    angel: { label: 'Angel', icon: '👼', desc: 'Heavenly', pitchMod: 1.45, rateMod: 0.85, category: 'character' },
    ghost: { label: 'Ghost', icon: '👻', desc: 'Ethereal', pitchMod: 1.35, rateMod: 0.72, category: 'character' },
    monster: { label: 'Monster', icon: '👹', desc: 'Beast voice', pitchMod: 0.32, rateMod: 0.68, category: 'character' },
    giant: { label: 'Giant', icon: '🦍', desc: 'Huge being', pitchMod: 0.38, rateMod: 0.72, category: 'character' },
    fairy: { label: 'Fairy', icon: '🧚', desc: 'Magical tiny', pitchMod: 1.85, rateMod: 1.15, category: 'character' },
    chipmunk: { label: 'Chipmunk', icon: '🐿️', desc: 'Cartoon cute', pitchMod: 1.95, rateMod: 1.28, category: 'character' },
    mouse: { label: 'Mouse', icon: '🐭', desc: 'Tiny squeaky', pitchMod: 1.88, rateMod: 1.22, category: 'character' },
    bear: { label: 'Bear', icon: '🐻', desc: 'Big growly', pitchMod: 0.42, rateMod: 0.78, category: 'character' },
    dragon: { label: 'Dragon', icon: '🐉', desc: 'Powerful', pitchMod: 0.35, rateMod: 0.75, category: 'character' },
    underwater: { label: 'Underwater', icon: '🌊', desc: 'Submerged', pitchMod: 0.72, rateMod: 0.68, category: 'environment' },
    echo: { label: 'Echo Hall', icon: '🏛️', desc: 'Reverb effect', pitchMod: 0.95, rateMod: 0.82, category: 'environment' },
    telephone: { label: 'Phone', icon: '📞', desc: 'Phone quality', pitchMod: 1.12, rateMod: 1.15, category: 'environment' },
    radio: { label: 'Radio', icon: '📻', desc: 'AM radio', pitchMod: 0.88, rateMod: 1.08, category: 'environment' },
    stadium: { label: 'Stadium', icon: '🏟️', desc: 'Announcement', pitchMod: 0.82, rateMod: 0.88, category: 'environment' },
    megaphone: { label: 'Megaphone', icon: '📢', desc: 'Loud speaker', pitchMod: 0.92, rateMod: 1.18, category: 'environment' },
    cave: { label: 'Cave', icon: '🕳️', desc: 'Large echo', pitchMod: 0.85, rateMod: 0.85, category: 'environment' },
    outer_space: { label: 'Space', icon: '🚀', desc: 'Vacuum effect', pitchMod: 1.25, rateMod: 0.75, category: 'environment' },
    vintage_radio: { label: 'Old Radio', icon: '📻', desc: '1940s style', pitchMod: 1.15, rateMod: 1.05, category: 'environment' },
  };

  // Voice Quality Enhancement Settings
  const [voiceQualityMode, setVoiceQualityMode] = useState('balanced');
  const voiceQualityModes = {
    natural: { label: 'Natural', desc: 'Most realistic', pitchVariation: 0.02, rateVariation: 0.03 },
    balanced: { label: 'Balanced', desc: 'Best overall', pitchVariation: 0.01, rateVariation: 0.02 },
    clear: { label: 'Clear', desc: 'Maximum clarity', pitchVariation: 0, rateVariation: 0 },
    expressive: { label: 'Expressive', desc: 'More emotion', pitchVariation: 0.05, rateVariation: 0.05 }
  };

  // Control Refs
  const stopProcessingRef = useRef(false);
  const pauseProcessingRef = useRef(false);

  // Configuration State
  const [config, setConfig] = useState({
    autoDownload: false,
    // If true, use backend rendering/processing when available.
    // Default false to ensure downloaded output matches the in-browser preview.
    serverProcessingEnabled: false,
    parallelJobs: 4,
    video: {
      opacity: 1,
      zoomScale: 1,
      volume: 1,
      volumeEnabled: true,
      aspectRatio: "1080x1920",
      useVideoAspectRatio: false,
      format: "mp4",
      fps: 30,
      useSourceFps: true,
      videoBitrateMode: 'auto',
      videoBitrateCustom: 12,
      audioBitrateMode: 'auto',
      audioBitrateCustom: 192,
      audioChannels: 'auto',
      audioChannelsCustom: 2,
      audioSampleRateMode: 'auto',
      audioSampleRateCustom: 48000,
      exportSpeed: 1,
    },
    imageFormat: "png",
    imageAspectRatio: "1080x1920",
    audio: {
      volume: 0.5,
      volumeEnabled: true,
      musicVolume: 0.3
    },
    contentMode: 'multiColumn',
    singleColumnIndex: 0,
    previewVideoAudio: true,
    previewVoiceMusic: true,
    background: {
      type: 'solid',
      solidColor: '#000000',
      gradientColors: ['#1a1a2e', '#16213e'],
      patternId: 'none',
      patternColor: 'rgba(255,255,255,0.12)',
      images: [],
      videos: [],
      selectedImageIndex: 0,
      selectedVideoIndex: 0,
      imageVideoMode: 'first'
    },
    overlays: [
      {
        id: 0,
        name: "Column 1",
        enabled: true,
        fontFamily: 'Arial',
        fontSize: 5,
        fontWeight: 'bold',
        color: '#FFFFFF',
        bgColor: '#000000',
        bgOpacity: 1,
        strokeColor: '#000000',
        strokeOpacity: 1,
        styleType: 'box',
        positionX: 50,
        positionY: 10,
        wordsPerLine: 4,
        textAlign: 'center',
        letterSpacing: 0,
        lineHeight: 1.4,
        shadowEnabled: false,
        shadowColor: '#000000',
        shadowBlur: 4,
        shadowOffsetX: 2,
        shadowOffsetY: 2,
        textTransform: 'none',
        animation: 'none',
        customText: '',
        punctuationBreakMarks: [],
        customBreakText: '',
        contentTextSectionEnabled: false,
        contentPartDurations: [],
        contentPartHoldAfter: [],
        contentPartLineAnimate: [],
        contentPartSameFrame: [],
        contentLineAnimSpeed: 2,
        contentLineRevealMode: 'wordByWord',
        contentLineAnimType: 'fadeIn',
        ...DEFAULT_TEXT_STYLE
      },
      {
        id: 1,
        name: "Column 2",
        enabled: true,
        fontFamily: 'Arial',
        fontSize: 5,
        fontWeight: 'bold',
        color: '#FFFFFF',
        bgColor: '#000000',
        bgOpacity: 0,
        strokeColor: '#000000',
        strokeOpacity: 1,
        styleType: 'stroke',
        positionX: 50,
        positionY: 50,
        wordsPerLine: 4,
        textAlign: 'center',
        letterSpacing: 0,
        lineHeight: 1.4,
        shadowEnabled: true,
        shadowColor: '#000000',
        shadowBlur: 4,
        shadowOffsetX: 2,
        shadowOffsetY: 2,
        textTransform: 'none',
        animation: 'none',
        customText: '',
        punctuationBreakMarks: [],
        customBreakText: '',
        contentTextSectionEnabled: false,
        contentPartDurations: [],
        contentPartHoldAfter: [],
        contentPartLineAnimate: [],
        contentPartSameFrame: [],
        contentLineAnimSpeed: 2,
        contentLineRevealMode: 'wordByWord',
        contentLineAnimType: 'fadeIn',
        ...DEFAULT_TEXT_STYLE
      }
    ]
  });

  // Refs
  const previewCanvasRef = useRef(null);
  const previewVideoRef = useRef(null);
  const requestRef = useRef();
  const zipRef = useRef(null);
  const extractionVideoRef = useRef(null);
  const backgroundImageRef = useRef(null);
  const backgroundVideoRef = useRef(null);
  const previewAudioRef = useRef(null);
  const previewImageRef = useRef(null); // For image-only preview (uploaded images)
  const imageFolderInputRef = useRef(null);
  const videoFolderInputRef = useRef(null);
  const voiceFolderInputRef = useRef(null);
  const musicFolderInputRef = useRef(null);
  const previewSimTimeRef = useRef(0);  // Cycling time for animation/kinetic preview when not playing

  const [extractedPalette, setExtractedPalette] = useState([]);

  const extractPaletteFromMedia = useCallback(async () => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    let source = null;

    if (videos.length > 0 && backgroundVideoRef.current) {
      source = backgroundVideoRef.current;
    } else if (imageFiles.length > 0 && backgroundImageRef.current) {
      source = backgroundImageRef.current;
    }

    if (!source) return;

    try {
      // For videos, check readyState
      if (source.tagName === 'VIDEO' && source.readyState < 2) return;
      
      const w = source.videoWidth || source.naturalWidth || 100;
      const h = source.videoHeight || source.naturalHeight || 100;
      canvas.width = 100;
      canvas.height = 100;
      ctx.drawImage(source, 0, 0, 100, 100);
      const data = ctx.getImageData(0, 0, 100, 100).data;
      const colors = {};
      for (let i = 0; i < data.length; i += 40) { // Sample
        const r = data[i], g = data[i+1], b = data[i+2];
        const hex = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`.toUpperCase();
        colors[hex] = (colors[hex] || 0) + 1;
      }
      const sorted = Object.entries(colors).sort((a, b) => b[1] - a[1]);
      setExtractedPalette(sorted.slice(0, 12).map(e => e[0]));
    } catch (e) {
      console.error("Palette extraction failed", e);
    }
  }, [videos.length, imageFiles.length]);

  useEffect(() => {
    if (videos.length > 0 || imageFiles.length > 0 || config.background?.patternId !== 'none') {
      const timer = setTimeout(extractPaletteFromMedia, 1500); // Wait for load
      return () => clearTimeout(timer);
    }
  }, [videos.length, imageFiles.length, config.background?.patternId, extractPaletteFromMedia]);

  // Preload background image/video for preview
  useEffect(() => {
    const bg = config.background;
    if (bg?.type === 'image' && bg.images?.length > 0) {
      const url = bg.images[0]?.url;
      if (url) {
        const img = document.createElement('img');
        img.crossOrigin = 'anonymous';
        img.onload = () => { backgroundImageRef.current = img; };
        img.src = url;
        return () => { backgroundImageRef.current = null; };
      }
    }
    if (bg?.type === 'video' && bg.videos?.length > 0) {
      const url = bg.videos[0]?.url;
      if (url) {
        const vid = document.createElement('video');
        vid.muted = true;
        vid.playsInline = true;
        vid.loop = true;
        vid.oncanplaythrough = () => {
          backgroundVideoRef.current = vid;
          vid.play().catch(() => {});
        };
        vid.src = url;
        vid.load();
        return () => {
          vid.pause();
          vid.src = '';
          backgroundVideoRef.current = null;
        };
      }
    }
    backgroundImageRef.current = null;
    backgroundVideoRef.current = null;
  }, [config.background?.type, config.background?.images, config.background?.videos]);

  // Load external libraries
  useEffect(() => {
    const loadLibraries = async () => {
      try {
        await Promise.all([
          loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"),
          loadScript("https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"),
          loadScript("https://cdnjs.cloudflare.com/ajax/libs/FileSaver.js/2.0.5/FileSaver.min.js")
        ]);
        setLibsLoaded(true);
        setLogs("Libraries loaded. Ready!");
      } catch (error) {
        setLogs("Error: Libraries failed to load. Please refresh the page.");
        console.error("Library load error:", error);
      }
    };
    loadLibraries();
  }, []);

  // Advanced Voice Analysis State
  const [voiceAnalysis, setVoiceAnalysis] = useState({
    total: 0,
    premium: 0,
    male: 0,
    female: 0,
    hindi: 0,
    english: 0,
    bestMale: null,
    bestFemale: null,
    bestHindi: null
  });

  // Load and analyze TTS voices
  useEffect(() => {
    const analyzeVoices = (voices) => {
      // Comprehensive voice database for accurate gender/quality detection
      const voiceDatabase = {
        // Female voices
        female: [
          'zira', 'heera', 'priya', 'aditi', 'raveena', 'samantha', 'victoria', 
          'karen', 'moira', 'tessa', 'fiona', 'susan', 'linda', 'amy', 'emma', 
          'joanna', 'salli', 'kimberly', 'kendra', 'ivy', 'nicole', 'veena', 
          'lekha', 'neerja', 'swara', 'female', 'woman', 'girl', 'cortana',
          'hazel', 'susan', 'catherine', 'helena', 'anna', 'maria', 'sarah',
          'jenny', 'aria', 'sara', 'emily', 'chloe', 'sophie', 'olivia', 'mia',
          'natasha', 'ava', 'allison', 'lisa', 'jessica', 'rachel', 'monica',
          'heather', 'kate', 'vicki', 'agnes', 'kathy', 'princess', 'belle'
        ],
        // Male voices
        male: [
          'david', 'mark', 'james', 'daniel', 'george', 'alex', 'fred', 'tom', 
          'rishi', 'matthew', 'brian', 'joey', 'justin', 'hemant', 'male', 
          'man', 'boy', 'guy', 'richard', 'thomas', 'william', 'michael',
          'john', 'robert', 'charles', 'christopher', 'andrew', 'paul', 'sean',
          'ryan', 'kevin', 'bruce', 'eric', 'greg', 'stephen', 'peter', 'roger',
          'ralph', 'albert', 'junior', 'carlos', 'diego', 'yannick', 'liam'
        ],
        // Premium/Neural voices (higher quality)
        premium: [
          'neural', 'natural', 'premium', 'enhanced', 'hd', 'online', 'cloud',
          'wavenet', 'studio', 'news', 'assistant', 'journey'
        ],
        // Kid-friendly voices
        kid: ['ivy', 'junior', 'child', 'kid', 'young']
      };

      let analysis = {
        total: voices.length,
        premium: 0,
        male: 0,
        female: 0,
        hindi: 0,
        english: 0,
        bestMale: null,
        bestFemale: null,
        bestHindi: null
      };

      const scoredVoices = voices.map((voice, index) => {
        const nameLower = voice.name.toLowerCase();
        const langLower = voice.lang.toLowerCase();
        
        let gender = 'unknown';
        let quality = 0;
        let languageScore = 0;

        // Detect gender
        if (voiceDatabase.female.some(k => nameLower.includes(k))) {
          gender = 'female';
          analysis.female++;
        } else if (voiceDatabase.male.some(k => nameLower.includes(k))) {
          gender = 'male';
          analysis.male++;
        }

        // Detect premium quality
        if (voiceDatabase.premium.some(k => nameLower.includes(k))) {
          quality = 100;
          analysis.premium++;
        } else if (nameLower.includes('microsoft') || nameLower.includes('google')) {
          quality = 80;
        } else {
          quality = 50;
        }

        // Language scoring
        if (langLower.includes('hi') || (langLower.includes('in') && !langLower.includes('en'))) {
          analysis.hindi++;
          languageScore = 90;
        } else if (langLower.includes('en-in')) {
          analysis.english++;
          languageScore = 85;
        } else if (langLower.includes('en-us') || langLower.includes('en-gb')) {
          analysis.english++;
          languageScore = 75;
        } else if (langLower.includes('en')) {
          analysis.english++;
          languageScore = 60;
        }

        const totalScore = quality + languageScore + (gender !== 'unknown' ? 20 : 0);

        return {
          voice,
          index,
          gender,
          quality,
          languageScore,
          totalScore,
          isHindi: langLower.includes('hi')
        };
      });

      // Find best voices
      const sortedMale = scoredVoices.filter(v => v.gender === 'male').sort((a, b) => b.totalScore - a.totalScore);
      const sortedFemale = scoredVoices.filter(v => v.gender === 'female').sort((a, b) => b.totalScore - a.totalScore);
      const sortedHindi = scoredVoices.filter(v => v.isHindi).sort((a, b) => b.totalScore - a.totalScore);

      if (sortedMale.length > 0) analysis.bestMale = sortedMale[0].voice.name;
      if (sortedFemale.length > 0) analysis.bestFemale = sortedFemale[0].voice.name;
      if (sortedHindi.length > 0) analysis.bestHindi = sortedHindi[0].voice.name;

      setVoiceAnalysis(analysis);
      console.log('Voice Analysis:', analysis);
      console.log('Best Voices:', { male: analysis.bestMale, female: analysis.bestFemale, hindi: analysis.bestHindi });
    };

    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0) {
        setAvailableVoices(voices);
        analyzeVoices(voices);
        setLogs(`Loaded ${voices.length} voices from system.`);
      }
    };
    
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    
    // Retry loading voices (some browsers are slow)
    const retryTimer = setTimeout(loadVoices, 1000);
    
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
      clearTimeout(retryTimer);
    };
  }, []);

  // Fetch backend neural voices
  useEffect(() => {
    api.fetchTTSVoices().then(data => {
      if (data?.voices && data.voices.length > 0) {
        setBackendVoices(data.voices);
        setBackendVoiceCategories(data.categories || []);
      } else {
        // Keep UI usable even if voices endpoint returns nothing
        setBackendVoices([]);
        setBackendVoiceCategories([]);
      }
    }).catch(() => {
      // Keep UI usable even if backend voices endpoint is unreachable
      setBackendVoices([]);
      setBackendVoiceCategories([]);
    });
  }, []);

  // Ensure a valid neural speaker id is selected by default
  useEffect(() => {
    const voices = getNeuralVoicesForUI();
    if (ttsSpeaker && voices.some(v => v.id === ttsSpeaker)) return;
    if (voices.length > 0) setTtsSpeaker(voices[0].id);
  }, []);

  // Preview video setup + detect video dimensions + estimated duration
  useEffect(() => {
    if (videos.length > 0 && previewVideoRef.current) {
      const vid = previewVideoRef.current;
      const url = URL.createObjectURL(videos[0]);
      vid.src = url;
      vid.onloadedmetadata = () => {
        if (vid.videoWidth && vid.videoHeight) {
          setDetectedVideoDims({ width: vid.videoWidth, height: vid.videoHeight });
        }
        if (vid.duration != null && isFinite(vid.duration)) setEstimatedContentDuration(vid.duration);
      };
      vid.load();
      return () => { URL.revokeObjectURL(url); setEstimatedContentDuration(null); };
    } else {
      setDetectedVideoDims(null);
      if (imageFiles.length === 0) setEstimatedContentDuration(null);
    }
  }, [videos, imageFiles.length]);

  // Preview image setup (image-only mode - when no videos, voice, music)
  useEffect(() => {
    const isImageOnly = imageFiles.length > 0 && videos.length === 0 && voiceFiles.length === 0 && musicFiles.length === 0;
    if (isImageOnly && imageFiles[0]) {
      const img = document.createElement('img');
      img.crossOrigin = 'anonymous';
      const url = URL.createObjectURL(imageFiles[0]);
      img.onload = () => {
        previewImageRef.current = img;
      };
      img.src = url;
      return () => {
        URL.revokeObjectURL(url);
        previewImageRef.current = null;
      };
    }
    previewImageRef.current = null;
  }, [imageFiles, videos.length, voiceFiles.length, musicFiles.length]);

  const formatTime = (ms) => {
    if (!ms || ms < 0) return "--:--";
    const seconds = Math.floor((ms / 1000) % 60);
    const minutes = Math.floor((ms / 1000 / 60) % 60);
    return `${minutes}m ${seconds}s`;
  };

  // Estimated export duration (content duration / export speed) for preview label
  const estimatedExportDurationSec = (() => {
    const speed = Math.max(0.25, Math.min(4, Number(config.video?.exportSpeed) || 1));
    let contentSec = null;
    if (imageFiles.length > 0 && videos.length === 0) contentSec = imageFiles.length * imageSlideDurationSec;
    else if (estimatedContentDuration != null && estimatedContentDuration > 0) contentSec = estimatedContentDuration;
    if (contentSec == null) return null;
    return { content: contentSec, final: contentSec / speed };
  })();

  const [detectedVideoDims, setDetectedVideoDims] = useState(null);

  const getEffectiveDimensions = useCallback((ratioOverride) => {
    const makeEven = (n) => Math.max(2, Math.round(n / 2) * 2);
    const hasExplicitOverride = ratioOverride !== undefined && ratioOverride !== null;
    const ratio = ratioOverride || config.video?.aspectRatio || "1080x1920";
    // If the caller explicitly provided a ratio, we must respect it for export stability.
    // Otherwise, optionally allow detected video dimensions to drive preview/layout.
    if (!hasExplicitOverride && config.video?.useVideoAspectRatio && detectedVideoDims) {
      return {
        width: makeEven(detectedVideoDims.width),
        height: makeEven(detectedVideoDims.height),
      };
    }
    const dims = getAspectRatioDimensions(ratio);
    return {
      width: makeEven(dims.width),
      height: makeEven(dims.height)
    };
  }, [config.video?.aspectRatio, config.video?.useVideoAspectRatio, detectedVideoDims]);

  const getAutoExportSettings = useCallback(() => {
    const dims = getEffectiveDimensions();
    const pixels = dims.width * dims.height;
    let vBitrate, aBitrate, aChannels, aSampleRate;
    if (pixels >= 1920 * 1080) {
      vBitrate = 12; aBitrate = 192; aChannels = 2; aSampleRate = 48000;
    } else if (pixels >= 1280 * 720) {
      vBitrate = 8; aBitrate = 128; aChannels = 2; aSampleRate = 44100;
    } else {
      vBitrate = 5; aBitrate = 128; aChannels = 2; aSampleRate = 44100;
    }
    return { vBitrate, aBitrate, aChannels, aSampleRate };
  }, [getEffectiveDimensions]);

  const getExportVideoBitrate = useCallback(() => {
    if (config.video.videoBitrateMode === 'custom') return config.video.videoBitrateCustom * 1000000;
    return getAutoExportSettings().vBitrate * 1000000;
  }, [config.video.videoBitrateMode, config.video.videoBitrateCustom, getAutoExportSettings]);

  const getExportAudioBitrate = useCallback(() => {
    if (config.video.audioBitrateMode === 'custom') return config.video.audioBitrateCustom * 1000;
    return getAutoExportSettings().aBitrate * 1000;
  }, [config.video.audioBitrateMode, config.video.audioBitrateCustom, getAutoExportSettings]);

  const getExportAudioChannels = useCallback(() => {
    if (config.video.audioChannels === 'custom') return config.video.audioChannelsCustom;
    return getAutoExportSettings().aChannels;
  }, [config.video.audioChannels, config.video.audioChannelsCustom, getAutoExportSettings]);

  const getExportAudioSampleRate = useCallback(() => {
    if (config.video.audioSampleRateMode === 'custom') return config.video.audioSampleRateCustom;
    return getAutoExportSettings().aSampleRate;
  }, [config.video.audioSampleRateMode, config.video.audioSampleRateCustom, getAutoExportSettings]);

  const wrapText = (text, wordsPerLine, ctx, maxWidth) => {
    if (!text) return [];
    const s = text.toString().trim();
    if (!s) return [];
    const blocks = s.split(/\r?\n/).map(b => b.trim()).filter(Boolean);
    const lines = [];
    const wp = Math.max(1, wordsPerLine || 4);
    const useWidth = ctx && maxWidth != null && maxWidth > 0;
    for (const block of blocks) {
      const words = block.split(/\s+/).filter(Boolean);
      let i = 0;
      while (i < words.length) {
        let take = Math.min(wp, words.length - i);
        if (useWidth) {
          let lineStr = words.slice(i, i + take).join(' ');
          while (take > 0 && ctx.measureText(lineStr).width > maxWidth) {
            take--;
            lineStr = take > 0 ? words.slice(i, i + take).join(' ') : '';
          }
          if (take === 0) take = 1;
          lineStr = words.slice(i, i + take).join(' ');
          lines.push(lineStr);
          i += take;
        } else {
          lines.push(words.slice(i, i + wp).join(' '));
          i += wp;
        }
      }
    }
    return lines;
  };

  // Draw background (solid, gradient, pattern, image, video) - before video layer
  const drawBackground = useCallback((ctx, width, height, bg, extras = {}) => {
    if (!bg) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
      return;
    }
    const type = bg.type || 'solid';
    if (type === 'solid') {
      ctx.fillStyle = bg.solidColor || '#000000';
      ctx.fillRect(0, 0, width, height);
    } else if (type === 'gradient') {
      const colors = bg.gradientColors || ['#1a1a2e', '#16213e'];
      const g = ctx.createLinearGradient(0, 0, width, height);
      colors.forEach((c, i) => g.addColorStop(i / Math.max(1, colors.length - 1), c));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    } else if (type === 'pattern') {
      const patternId = bg.patternId || 'none';
      const fg = bg.patternColor || 'rgba(255,255,255,0.12)';
      const bgCol = bg.solidColor || '#0a0a0a';
      drawBackgroundPattern(ctx, width, height, patternId, fg, bgCol);
    } else if (type === 'image' && extras.image && extras.image.complete && extras.image.naturalWidth) {
      ctx.drawImage(extras.image, 0, 0, width, height);
    } else if (type === 'video' && extras.video && extras.video.readyState >= 2) {
      const v = extras.video;
      const vw = v.videoWidth; const vh = v.videoHeight;
      if (vw && vh) {
        const scale = Math.max(width / vw, height / vh);
        const sw = vw * scale; const sh = vh * scale;
        const sx = (width - sw) / 2; const sy = (height - sh) / 2;
        ctx.drawImage(v, sx, sy, sw, sh);
      } else {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);
      }
    } else {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
    }
  }, []);

  // Draw video frame with cover fit (zoomScale: 1 = full, <1 = zoom out, ratio same)
  const drawVideoCover = useCallback((ctx, video, width, height, zoomScale = 1) => {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return;
    const z = Math.max(0.5, Math.min(2, zoomScale));

    const scale = Math.max(width / vw, height / vh);
    let sw = vw * scale * z;
    let sh = vh * scale * z;
    const sx = (width - sw) / 2;
    const sy = (height - sh) / 2;

    ctx.drawImage(video, sx, sy, sw, sh);
  }, []);

  // Draw video frame with contain fit (prevents crop/WhatsApp "zoom" when aspect differs).
  const drawVideoContain = useCallback((ctx, video, width, height, zoomScale = 1) => {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return;
    const z = Math.max(0.5, Math.min(2, zoomScale));

    const scale = Math.min(width / vw, height / vh);
    const sw = vw * scale * z;
    const sh = vh * scale * z;
    const sx = (width - sw) / 2;
    const sy = (height - sh) / 2;

    ctx.drawImage(video, sx, sy, sw, sh);
  }, []);

  const resolveIcon = useCallback((word, overlay, fullText) => {
    try {
      const customChar = overlay.iconCustomChar;
      if (customChar && customChar.length <= 5) return customChar;
      if (customChar && customChar.length > 5) return customChar.slice(0, 3);
      const srcType = overlay.iconSourceType || 'icons';
      if (srcType === 'icons') {
        const intent = overlay.iconIntent || 'auto';
        if (intent === 'auto') {
          const detected = getIntentFromText(fullText || '');
          if (detected) {
            const intentIcon = getIconForIntent(detected, String(word).length);
            if (intentIcon) return intentIcon;
          }
        } else if (ICON_LIBRARY[intent] && ICON_LIBRARY[intent].length > 0) {
          const hash = String(word).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
          return ICON_LIBRARY[intent][hash % ICON_LIBRARY[intent].length];
        }
        const meaningIcon = getIconForWord(word, 'icons');
        return meaningIcon || '✦';
      }
      const result = getIconForWord(word, srcType);
      return result || '✦';
    } catch (e) {
      return '✦';
    }
  }, []);

  // Draw overlays on canvas
  const drawOverlays = useCallback((ctx, width, height, rowData, videoTime = null, videoDuration = null, cfg = config) => {
    const contentMode = cfg.contentMode || 'multiColumn';

    if (contentMode === 'rowBased' && Array.isArray(rowData)) {
      const overlay = cfg.overlays.find(o => o.enabled) || cfg.overlays[0];
      if (!overlay) return;

      const parts = rowData.map(c => String(c ?? '')).filter(t => t.trim());
      if (parts.length === 0) return;

      let frameText = parts[0];
      if (parts.length > 1 && videoTime != null && videoDuration != null && videoDuration > 0) {
        const equalDur = videoDuration / parts.length;
        const idx = Math.max(0, Math.min(Math.floor(videoTime / equalDur), parts.length - 1));
        frameText = parts[idx];
      }

      if (!frameText || !frameText.trim()) return;

      const fakeRowData = [frameText];
      const savedMode = cfg.contentMode;
      cfg.overlays.forEach((ov, oi) => {
        if (!ov.enabled) return;
        if (oi > 0) return;
        const colIdx = 0;
        const rowText = fakeRowData[colIdx] || '';
        // fall through to normal rendering below with this text
      });
      const ov = overlay;
      const colIdx = 0;
      const rowTextVal = frameText;

      let text = rowTextVal;
      if (ov.textTransform === 'uppercase') text = text.toUpperCase();
      else if (ov.textTransform === 'lowercase') text = text.toLowerCase();
      else if (ov.textTransform === 'capitalize') {
        text = text.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
      }

      const fontSize = Math.max(12, Math.floor(width * (ov.fontSize / 100)));
      const fontWeight = ov.fontWeight || 'bold';
      ctx.font = `${fontWeight} ${fontSize}px ${ov.fontFamily}`;
      ctx.textAlign = ov.textAlign || 'center';
      ctx.textBaseline = 'middle';
      const letterSpacing = (ov.letterSpacing || 0) * (fontSize / 20);
      const textMaxWidth = width * 0.92;
      const lines = wrapText(text, ov.wordsPerLine, ctx, textMaxWidth);
      const lineHeightMultiplier = ov.lineHeight || 1.4;
      const lineHeight = fontSize * lineHeightMultiplier;
      const boxPadding = fontSize * 0.4;
      const totalBlockHeight = lines.length * lineHeight;
      let startY = (height * (ov.positionY / 100)) - (totalBlockHeight / 2) + (lineHeight / 2);
      const pad = Math.max(boxPadding, 8);
      startY = Math.max(pad, Math.min(height - totalBlockHeight - pad, startY));
      const posX = ov.positionX ?? 50;
      const baseX = width * (posX / 100);

      if (ov.textBgEnabled) {
        try {
          const tbgCategory = ov.textBgCategory || 'gradient';
          const tbgPatternId = ov.textBgPatternId || '';
          let patternObj = null;
          if (tbgPatternId && TEXT_BG_PATTERNS[tbgCategory]) {
            patternObj = TEXT_BG_PATTERNS[tbgCategory].find(p => p.id === tbgPatternId);
          }
          if (!patternObj && TEXT_BG_PATTERNS[tbgCategory] && TEXT_BG_PATTERNS[tbgCategory].length > 0) {
            patternObj = TEXT_BG_PATTERNS[tbgCategory][0];
          }
          if (patternObj) {
            ctx.save();
            ctx.globalAlpha = ov.textBgOpacity ?? 0.85;
            drawTextBgPattern(ctx, 0, 0, width, height, patternObj, 0);
            ctx.restore();
            if (ov.doodleEnabled) {
              const doodleCat = ov.doodleCategory || 'star_sparkle';
              const doodleItems = DOODLE_LIBRARY[doodleCat] || DOODLE_LIBRARY.star_sparkle;
              const dSize = ov.doodleSize ?? Math.round(fontSize * 0.8);
              const dOpacity = ov.doodleOpacity ?? 0.7;
              const dAnim = ov.doodleAnimation || 'none';
              drawDoodlesOnArea(ctx, 0, 0, width, height, doodleItems, ov.doodleLogic || 'scatter', videoTime ?? 0, dAnim, dSize, dOpacity);
            }
          }
        } catch (_) {}
      }

      lines.forEach((line, lineIdx) => {
        const y = startY + lineIdx * lineHeight;
        if (ov.shadowEnabled) {
          ctx.shadowColor = ov.shadowColor || '#000';
          ctx.shadowBlur = ov.shadowBlur || 4;
          ctx.shadowOffsetX = ov.shadowOffsetX || 2;
          ctx.shadowOffsetY = ov.shadowOffsetY || 2;
        } else {
          ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
        }
        ctx.font = `${fontWeight} ${fontSize}px ${ov.fontFamily}`;
        if (ov.styleType === 'box') {
          const tw = ctx.measureText(line).width + letterSpacing * line.length;
          let bx = baseX - tw / 2 - boxPadding;
          if (ov.textAlign === 'left') bx = baseX - boxPadding;
          else if (ov.textAlign === 'right') bx = baseX - tw - boxPadding;
          ctx.save();
          ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
          ctx.fillStyle = ov.bgColor || '#000';
          ctx.globalAlpha = ov.bgOpacity ?? 0.8;
          ctx.beginPath();
          const r = fontSize * 0.2;
          const bw = tw + boxPadding * 2, bh = lineHeight;
          const by = y - lineHeight / 2;
          ctx.moveTo(bx + r, by); ctx.arcTo(bx + bw, by, bx + bw, by + bh, r);
          ctx.arcTo(bx + bw, by + bh, bx, by + bh, r); ctx.arcTo(bx, by + bh, bx, by, r);
          ctx.arcTo(bx, by, bx + bw, by, r); ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = ov.color || '#FFFFFF';
        ctx.globalAlpha = 1;
        if (letterSpacing > 0.5) {
          let cx = ov.textAlign === 'left' ? baseX : ov.textAlign === 'right' ? baseX - ctx.measureText(line).width - letterSpacing * line.length : baseX - (ctx.measureText(line).width + letterSpacing * line.length) / 2;
          for (const ch of line) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + letterSpacing; }
        } else {
          ctx.fillText(line, baseX, y);
        }
        if (ov.styleType === 'stroke' && ov.strokeOpacity > 0) {
          ctx.strokeStyle = ov.strokeColor || '#000';
          ctx.lineWidth = Math.max(1, fontSize * 0.06);
          ctx.globalAlpha = ov.strokeOpacity ?? 1;
          ctx.strokeText(line, baseX, y);
          ctx.globalAlpha = 1;
        }
      });
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
      return;
    }

    (cfg.overlays || []).forEach((overlay) => {
      if (!overlay.enabled) return;
      if (contentMode === 'singleColumn' && overlay.id !== (cfg.singleColumnIndex ?? 0)) return;

      const colIdx = overlay.excelColumnIndex ?? overlay.id;
      const rowText = rowData[colIdx] != null ? String(rowData[colIdx]) : '';
      let text = null;
      let fullTextForSync = null;
      let partIndex = 0;
      let partStartTime = 0;
      let contentParts = [];

      const getPartIndexFromDurations = (parts, durations, time, totDuration, overrides) => {
        const dur = durations || overlay.contentPartDurations || [];
        const holdAfter = overrides?.holdAfterOverride || overlay.contentPartHoldAfter || [];
        const lineAnim = overrides?.lineAnimOverride || overlay.contentPartLineAnimate || [];
        const animSpeed = Math.max(0.1, overlay.contentLineAnimSpeed ?? 2);
        if (dur.length > 0 && time != null && time >= 0 && parts.length > 0) {
          let cumul = 0;
          const defaultSec = 5;
          const defaultHold = 0;
          for (let i = 0; i < parts.length; i++) {
            let d = (dur[i] != null && dur[i] >= 0.1 && dur[i] <= 20) ? Number(dur[i]) : defaultSec;
            if (lineAnim[i]) {
              const mode = overlay.contentLineRevealMode || 'wordByWord';
              const isCharAnim = mode === 'characterByChar';
              const isLineByLine = mode === 'lineByLine';
              const isFrameByFrame = mode === 'frameByFrame';
              const wordCount = parts[i].split(/\s+/).filter(Boolean).length;
              const lineCount = Math.max(1, Math.ceil(wordCount / (overlay.wordsPerLine || 4)));
              const minTimeForAnim = isCharAnim ? (parts[i].length / animSpeed) : isLineByLine ? (lineCount / animSpeed) : isFrameByFrame ? (1 / animSpeed) : (wordCount / animSpeed);
              d = Math.max(d, minTimeForAnim);
            }
            const h = (holdAfter[i] != null && holdAfter[i] >= 0 && holdAfter[i] <= 30) ? Number(holdAfter[i]) : defaultHold;
            if (time < cumul + d) return { partIndex: i, partStartTime: cumul };
            if (time < cumul + d + h) return { partIndex: -1, partStartTime: null };
            cumul += d + h;
          }
          const lastIdx = Math.max(0, parts.length - 1);
          let lastD = (dur[lastIdx] != null && dur[lastIdx] >= 0.1 && dur[lastIdx] <= 20) ? Number(dur[lastIdx]) : defaultSec;
          if (lineAnim[lastIdx]) {
            const mode = overlay.contentLineRevealMode || 'wordByWord';
            const isCharAnim = mode === 'characterByChar';
            const isLineByLine = mode === 'lineByLine';
            const isFrameByFrame = mode === 'frameByFrame';
            const wordCount = parts[lastIdx].split(/\s+/).filter(Boolean).length;
            const lineCount = Math.max(1, Math.ceil(wordCount / (overlay.wordsPerLine || 4)));
            const minT = isCharAnim ? (parts[lastIdx].length / animSpeed) : isLineByLine ? (lineCount / animSpeed) : isFrameByFrame ? (1 / animSpeed) : (wordCount / animSpeed);
            lastD = Math.max(lastD, minT);
          }
          const lastH = (holdAfter[lastIdx] != null && holdAfter[lastIdx] >= 0 && holdAfter[lastIdx] <= 30) ? Number(holdAfter[lastIdx]) : defaultHold;
          return { partIndex: lastIdx, partStartTime: cumul - lastD - lastH };
        }
        if (parts.length > 1 && time != null && totDuration != null && totDuration > 0) {
          const idx = Math.max(0, Math.min(Math.floor((time / totDuration) * parts.length), parts.length - 1));
          const tPerPart = totDuration / parts.length;
          return { partIndex: idx, partStartTime: idx * tPerPart };
        }
        return { partIndex: 0, partStartTime: 0 };
      };

      let resolvedLineAnimate = overlay.contentPartLineAnimate || [];

      if ((overlay.contentTextSectionEnabled ?? false) && rowText) {
        try {
          const marks = (overlay.punctuationBreakMarks || []).filter(m => m && String(m).trim());
          const customBreak = (overlay.customBreakText || '').trim();
          const allBreaks = [...marks];
          if (customBreak) {
            customBreak.split(/\s+/).forEach(b => { if (b && !allBreaks.includes(b)) allBreaks.push(b); });
          }
          let rawParts = [];
          if (allBreaks.length > 0) {
            const pattern = allBreaks.map(m => String(m).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
            const regex = new RegExp(`(${pattern})`, 'g');
            rawParts = rowText.replace(regex, '$1\n').split('\n').map(p => p.trim()).filter(p => p);
          } else {
            rawParts = [rowText];
          }

          const sameFrameArr = overlay.contentPartSameFrame || [];
          const groups = [];
          rawParts.forEach((p, i) => {
            if (i > 0 && sameFrameArr[i]) {
              groups[groups.length - 1].parts.push(p);
              groups[groups.length - 1].indices.push(i);
            } else {
              groups.push({ parts: [p], indices: [i] });
            }
          });

          contentParts = groups.map(g => g.parts.join('\n'));
          const groupDurations = groups.map(g => {
            const fi = g.indices[0];
            return overlay.contentPartDurations?.[fi];
          });
          const groupHoldAfter = groups.map(g => {
            const li = g.indices[g.indices.length - 1];
            return overlay.contentPartHoldAfter?.[li];
          });
          const groupLineAnimate = groups.map(g => {
            return g.indices.some(i => overlay.contentPartLineAnimate?.[i]);
          });
          resolvedLineAnimate = groupLineAnimate;

            fullTextForSync = contentParts.join(' ');
          if (contentParts.length > 0 && videoTime != null) {
            const res = getPartIndexFromDurations(contentParts, groupDurations, videoTime, videoDuration,
              { holdAfterOverride: groupHoldAfter, lineAnimOverride: groupLineAnimate });
            partIndex = res.partIndex;
            partStartTime = res.partStartTime ?? 0;
            if (partIndex === -1) { text = ''; }
            else { text = contentParts[partIndex]; }
            } else if (contentParts.length > 0) {
              text = contentParts[0];
          } else {
            text = rowText;
            contentParts = [rowText];
            fullTextForSync = rowText;
          }
        } catch (e) {
          text = rowText;
          contentParts = [rowText];
          fullTextForSync = rowText;
        }
      } else {
        text = rowText;
        contentParts = rowText ? [rowText] : [];
        fullTextForSync = rowText;
      }

      if (!text || String(text).trim() === '') return;
      
      // Apply text transform
      text = text.toString();
      if (overlay.textTransform === 'uppercase') text = text.toUpperCase();
      else if (overlay.textTransform === 'lowercase') text = text.toLowerCase();
      else if (overlay.textTransform === 'capitalize') {
        text = text.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
      }
      if (fullTextForSync) {
        fullTextForSync = fullTextForSync.toString();
        if (overlay.textTransform === 'uppercase') fullTextForSync = fullTextForSync.toUpperCase();
        else if (overlay.textTransform === 'lowercase') fullTextForSync = fullTextForSync.toLowerCase();
        else if (overlay.textTransform === 'capitalize') {
          fullTextForSync = fullTextForSync.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
        }
      }

      const fontSize = Math.max(12, Math.floor(width * (overlay.fontSize / 100)));
      const fontWeight = overlay.fontWeight || 'bold';
      ctx.font = `${fontWeight} ${fontSize}px ${overlay.fontFamily}`;
      ctx.textAlign = overlay.textAlign || 'center';
      ctx.textBaseline = 'middle';
      
      // Apply letter spacing (approximate with character-by-character rendering for large spacing)
      const letterSpacing = (overlay.letterSpacing || 0) * (fontSize / 20);

      const textMaxWidth = width * 0.92;
      let lines = wrapText(text, overlay.wordsPerLine, ctx, textMaxWidth);
      const linesPerFrame = overlay.linesPerFrame ?? 0;
      if (linesPerFrame > 0 && lines.length > linesPerFrame) {
        if (videoTime != null && videoDuration != null && videoDuration > 0) {
          const totalChunks = Math.ceil(lines.length / linesPerFrame);
          const chunkIndex = Math.min(
            Math.floor((videoTime / videoDuration) * totalChunks),
            totalChunks - 1
          );
          const startIdx = chunkIndex * linesPerFrame;
          lines = lines.slice(startIdx, startIdx + linesPerFrame);
        } else {
          lines = lines.slice(0, linesPerFrame);
        }
      }
      const lineHeightMultiplier = overlay.lineHeight || 1.4;
      const lineHeight = fontSize * lineHeightMultiplier;
      const boxPadding = fontSize * 0.4;

      const totalBlockHeight = lines.length * lineHeight;
      let startY = (height * (overlay.positionY / 100)) - (totalBlockHeight / 2) + (lineHeight / 2);
      const pad = Math.max(boxPadding, 8);
      startY = Math.max(pad, Math.min(height - totalBlockHeight - pad, startY));

      const posX = overlay.positionX ?? 50;
      const baseX = width * (posX / 100);

      const allWords = lines.flatMap(l => l.split(' ').filter(Boolean));

      // Full-canvas background pattern + doodles (drawn before text)
      if (overlay.textBgEnabled) {
        try {
          const tbgLogic = overlay.textBgLogic || 'perFrame';
          let patternObj = null;
          const tbgCategory = overlay.textBgCategory || 'gradient';
          const tbgPatternId = overlay.textBgPatternId || '';
          if (tbgPatternId && TEXT_BG_PATTERNS[tbgCategory]) {
            patternObj = TEXT_BG_PATTERNS[tbgCategory].find(p => p.id === tbgPatternId);
          }
          if (!patternObj && tbgLogic === 'intentBased') {
            const detectedIntent = getIntentFromText(rowText || '');
            if (detectedIntent) {
              const bgKey = getTextBgForIntent(detectedIntent);
              const [cat, pid] = bgKey.split(':');
              if (TEXT_BG_PATTERNS[cat]) patternObj = TEXT_BG_PATTERNS[cat].find(p => p.id === pid);
            }
          }
          if (!patternObj && TEXT_BG_PATTERNS[tbgCategory] && TEXT_BG_PATTERNS[tbgCategory].length > 0) {
            const overlayIdx = overlay.id ?? 0;
            if (tbgLogic === 'perLine') patternObj = TEXT_BG_PATTERNS[tbgCategory][overlayIdx % TEXT_BG_PATTERNS[tbgCategory].length];
            else if (tbgLogic === 'random') patternObj = TEXT_BG_PATTERNS[tbgCategory][((overlayIdx * 7919 + 31) >>> 0) % TEXT_BG_PATTERNS[tbgCategory].length];
            else if (tbgLogic === 'cycle') patternObj = TEXT_BG_PATTERNS[tbgCategory][overlayIdx % TEXT_BG_PATTERNS[tbgCategory].length];
            else patternObj = TEXT_BG_PATTERNS[tbgCategory][0];
          }
          if (patternObj) {
            ctx.save();
            ctx.globalAlpha = overlay.textBgOpacity ?? 0.85;
            drawTextBgPattern(ctx, 0, 0, width, height, patternObj, 0);
            ctx.restore();

            if (overlay.doodleEnabled) {
              const doodleCat = overlay.doodleCategory || 'star_sparkle';
              let doodleItems = DOODLE_LIBRARY[doodleCat] || DOODLE_LIBRARY.star_sparkle;
              const dLogic = overlay.doodleLogic || 'scatter';
              if (dLogic === 'intentBased') {
                const di = getIntentFromText(rowText || '');
                if (di) {
                  const dc = getDoodleCategoryForIntent(di);
                  doodleItems = DOODLE_LIBRARY[dc] || doodleItems;
                }
              }
              const dSize = overlay.doodleSize ?? Math.round(fontSize * 0.8);
              const dOpacity = overlay.doodleOpacity ?? 0.7;
              const dAnim = overlay.doodleAnimation || 'none';
              const vt = videoTime ?? 0;
              drawDoodlesOnArea(ctx, 0, 0, width, height, doodleItems, dLogic, vt, dAnim, dSize, dOpacity);
            }
          }
        } catch (_) {}
      }

      // Kinetic / animation helper
      const getUnitStagger = (logic, gIdx, lineIdx) => {
        const totalWords = allWords.length;
        const totalLines = lines.length;
        let totalChars = 0, charStart = 0;
        allWords.forEach((w, i) => { if (i < gIdx) charStart += w.length; totalChars += w.length; });
        switch (logic) {
          case 'wordByWord': case 'oneWord': case 'sequential': case 'afterOneWord':
            return { unitIndex: gIdx, totalUnits: totalWords };
          case 'wordByWordReverse': case 'reverseSeq':
            return { unitIndex: totalWords - 1 - gIdx, totalUnits: totalWords };
          case 'twoWords': case 'afterTwoWords': case 'changeEveryTwo':
            return { unitIndex: Math.floor(gIdx / 2), totalUnits: Math.ceil(totalWords / 2) };
          case 'threeWords': case 'changeEveryThree':
            return { unitIndex: Math.floor(gIdx / 3), totalUnits: Math.ceil(totalWords / 3) };
          case 'changeEveryFour':
            return { unitIndex: Math.floor(gIdx / 4), totalUnits: Math.ceil(totalWords / 4) };
          case 'charByChar': case 'oneChar':
            return { unitIndex: charStart, totalUnits: totalChars };
          case 'charByCharReverse':
            return { unitIndex: totalChars - 1 - charStart, totalUnits: totalChars };
          case 'twoChars':
            return { unitIndex: Math.floor(charStart / 2), totalUnits: Math.ceil(totalChars / 2) };
          case 'lineByLine': case 'oneLine':
            return { unitIndex: lineIdx ?? 0, totalUnits: totalLines };
          case 'lineByLineReverse':
            return { unitIndex: totalLines - 1 - (lineIdx ?? 0), totalUnits: totalLines };
          case 'twoLines':
            return { unitIndex: Math.floor((lineIdx ?? 0) / 2), totalUnits: Math.ceil(totalLines / 2) };
          case 'wordRandom': case 'random': case 'randomWords': {
            const seed = (gIdx * 2654435761) >>> 0;
            return { unitIndex: seed % totalWords, totalUnits: totalWords };
          }
          case 'wordCenterOut': {
            const center = (totalWords - 1) / 2;
            return { unitIndex: Math.round(Math.abs(gIdx - center)), totalUnits: Math.ceil(totalWords / 2) };
          }
          case 'wordEdgesIn': {
            const center = (totalWords - 1) / 2;
            return { unitIndex: Math.round(Math.ceil(totalWords / 2) - 1 - Math.abs(gIdx - center)), totalUnits: Math.ceil(totalWords / 2) };
          }
          case 'oddEven':
            return { unitIndex: gIdx % 2 === 0 ? Math.floor(gIdx / 2) : Math.ceil(totalWords / 2) + Math.floor(gIdx / 2), totalUnits: totalWords };
          case 'firstLast': {
            const mid = Math.floor(totalWords / 2);
            return { unitIndex: Math.min(gIdx, totalWords - 1 - gIdx), totalUnits: mid + 1 };
          }
          default: return null;
        }
      };

      const computeStaggerProgress = (logic, startTime, dur, shouldLoop, gIdx, lineIdx) => {
        if (videoTime == null || videoDuration == null || videoDuration <= 0) return { active: false, p: 0 };
        let t = videoTime - startTime;
        if (t < 0) return { active: false, p: 0 };
        const stagger = getUnitStagger(logic, gIdx, lineIdx);
        if (stagger) {
          const total = Math.max(1, stagger.totalUnits);
          const slotDur = dur / total;
          const unitStart = stagger.unitIndex * slotDur;
          let localT = t - unitStart;
          if (shouldLoop) localT = ((t % dur) - unitStart + dur) % dur;
          if (localT < 0) return { active: false, p: 0 };
          if (localT > slotDur && !shouldLoop) return { active: true, p: 1 };
          return { active: true, p: Math.max(0, Math.min(1, localT / Math.max(0.01, slotDur))) };
        }
        if (shouldLoop) t = t % dur;
        else if (t > dur) return { active: true, p: 1 };
        return { active: true, p: Math.max(0, Math.min(1, t / Math.max(0.01, dur))) };
      };

      const DEF_STYLE = { alpha: 1, scale: 1, x: 0, y: 0, rotate: 0 };
      const HIDDEN_STYLE = { alpha: 0, scale: 1, x: 0, y: 0, rotate: 0 };
      const ENTRANCE_EFFECTS = new Set([
        'fadeIn','fadeOut','fadeUp','fadeDown','fadeSlide',
        'slideUp','slideDown','slideLeft','slideRight',
        'slideFromTop','slideFromBottom','slideFromLeft','slideFromRight',
        'zoomIn','zoomOut','scaleIn',
        'bounceIn','bounceUp',
        'rotateIn','flipX','flipY','flipInX','flipInY',
        'elastic','elasticIn','spring','drop','blurIn',
        'firstWordTop','firstTwoTop','firstWordBottom','firstTwoBottom',
        'sideEntryLeft','sideEntryRight',
        'wordByWord','lineByLine','charByChar','typewriter',
        'staggerUp','staggerDown','cascade',
        'lineReveal','maskReveal','splitReveal','curtain',
        'implode','assemble'
      ]);

      const easeOut = (t) => 1 - Math.pow(1 - t, 3);
      const bounceEase = (t) => {
        const n = 7.5625, d = 2.75;
        if (t < 1/d) return n*t*t;
        if (t < 2/d) return n*(t-=1.5/d)*t+0.75;
        if (t < 2.5/d) return n*(t-=2.25/d)*t+0.9375;
        return n*(t-=2.625/d)*t+0.984375;
      };
      const elasticEase = (t) => t===0?0:t===1?1:Math.pow(2,-10*t)*Math.sin((t*10-0.75)*(2*Math.PI)/3)+1;
      const pseudoRand = (seed) => { let x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

      const computeEffectStyle = (effect, p, pop) => {
        const eo = easeOut(p);
        switch (effect) {
          case 'fadeIn': return { alpha: eo, scale: 1, x: 0, y: 0, rotate: 0 };
          case 'fadeOut': return { alpha: 1-eo, scale: 1, x: 0, y: 0, rotate: 0 };
          case 'fadeUp': case 'staggerUp': return { alpha: eo, scale: 1, x: 0, y: (1-eo)*40, rotate: 0 };
          case 'fadeDown': case 'staggerDown': return { alpha: eo, scale: 1, x: 0, y: -(1-eo)*40, rotate: 0 };
          case 'fadeSlide': return { alpha: eo, scale: 1, x: (1-eo)*-50, y: 0, rotate: 0 };
          case 'slideUp': return { alpha: Math.min(1,p*3), scale: 1, x: 0, y: (1-eo)*60, rotate: 0 };
          case 'slideDown': return { alpha: Math.min(1,p*3), scale: 1, x: 0, y: -(1-eo)*60, rotate: 0 };
          case 'slideLeft': case 'sideEntryLeft': case 'slideFromLeft':
            return { alpha: Math.min(1,p*3), scale: 1, x: (1-eo)*-80, y: 0, rotate: 0 };
          case 'slideRight': case 'sideEntryRight': case 'slideFromRight':
            return { alpha: Math.min(1,p*3), scale: 1, x: (1-eo)*80, y: 0, rotate: 0 };
          case 'slideFromTop': case 'firstWordTop': case 'firstTwoTop':
            return { alpha: Math.min(1,p*3), scale: 1, x: 0, y: -(1-eo)*80, rotate: 0 };
          case 'slideFromBottom': case 'firstWordBottom': case 'firstTwoBottom':
            return { alpha: Math.min(1,p*3), scale: 1, x: 0, y: (1-eo)*80, rotate: 0 };
          case 'zoomIn': case 'scaleIn':
            return { alpha: eo, scale: eo, x: 0, y: 0, rotate: 0 };
          case 'zoomOut':
            return { alpha: 1-eo, scale: 1+eo*0.5, x: 0, y: 0, rotate: 0 };
          case 'bounceIn':
            return { alpha: Math.min(1,p*2), scale: bounceEase(p), x: 0, y: 0, rotate: 0 };
          case 'bounceUp':
            return { alpha: Math.min(1,p*2), scale: 1, x: 0, y: (1-bounceEase(p))*50, rotate: 0 };
          case 'rotateIn':
            return { alpha: eo, scale: eo*0.5+0.5, x: 0, y: 0, rotate: (1-eo)*-Math.PI };
          case 'flipX': case 'flipInX':
            return { alpha: Math.min(1,p*2), scale: Math.max(0.01,Math.abs(Math.cos((1-eo)*Math.PI/2))), x: 0, y: 0, rotate: 0 };
          case 'flipY': case 'flipInY': {
            const s = Math.max(0.01,Math.abs(Math.cos((1-eo)*Math.PI/2)));
            return { alpha: Math.min(1,p*2), scale: s, x: 0, y: 0, rotate: 0 };
          }
          case 'elastic': case 'elasticIn':
            return { alpha: Math.min(1,p*2), scale: elasticEase(p), x: 0, y: 0, rotate: 0 };
          case 'spring': {
            const sp = elasticEase(p);
            return { alpha: Math.min(1,p*2), scale: sp, x: 0, y: (1-sp)*30, rotate: 0 };
          }
          case 'drop':
            return { alpha: Math.min(1,p*2), scale: 1, x: 0, y: -(1-bounceEase(p))*100, rotate: 0 };
          case 'blurIn':
            return { alpha: eo, scale: 1+(1-eo)*0.2, x: 0, y: 0, rotate: 0 };
          case 'wordByWord': case 'lineByLine': case 'charByChar': case 'typewriter':
            return { alpha: p>=0.01?1:0, scale: 1, x: 0, y: 0, rotate: 0 };
          case 'cascade':
            return { alpha: eo, scale: eo*0.5+0.5, x: 0, y: (1-eo)*20, rotate: 0 };
          case 'lineReveal': case 'maskReveal':
            return { alpha: p, scale: 1, x: 0, y: 0, rotate: 0 };
          case 'splitReveal': case 'curtain':
            return { alpha: eo, scale: 1, x: 0, y: (1-eo)*30, rotate: 0 };
          case 'scalePop':
            return { alpha: 1, scale: 1+Math.sin(p*Math.PI)*0.3*pop, x: 0, y: 0, rotate: 0 };
          case 'scaleBounce':
            return { alpha: 1, scale: 1+Math.abs(Math.sin(p*Math.PI*2))*0.2*pop, x: 0, y: 0, rotate: 0 };
          case 'shake':
            return { alpha: 1, scale: 1, x: Math.sin(p*Math.PI*10)*5, y: 0, rotate: 0 };
          case 'float':
            return { alpha: 1, scale: 1, x: 0, y: Math.sin(p*Math.PI*2)*10, rotate: 0 };
          case 'rotateBounce':
            return { alpha: 1, scale: 1, x: 0, y: 0, rotate: Math.sin(p*Math.PI*2)*0.1 };
          case 'pulse':
            return { alpha: 1, scale: 1+Math.sin(p*Math.PI*2)*0.1, x: 0, y: 0, rotate: 0 };
          case 'swing':
            return { alpha: 1, scale: 1, x: 0, y: 0, rotate: Math.sin(p*Math.PI*2)*0.2 };
          case 'wobble':
            return { alpha: 1, scale: 1, x: Math.sin(p*Math.PI*4)*10, y: 0, rotate: Math.sin(p*Math.PI*4)*0.1 };
          case 'wave':
            return { alpha: 1, scale: 1, x: 0, y: Math.sin(p*Math.PI*2)*8, rotate: 0 };
          case 'heartbeat': {
            const hb = Math.sin(p*Math.PI*2);
            return { alpha: 1, scale: 1+(hb>0?hb*0.15:hb*0.05), x: 0, y: 0, rotate: 0 };
          }
          case 'flash':
            return { alpha: Math.abs(Math.sin(p*Math.PI*3)), scale: 1, x: 0, y: 0, rotate: 0 };
          case 'rubberBand': {
            const rb = Math.sin(p*Math.PI*3)*Math.exp(-p*2);
            return { alpha: 1, scale: 1+rb*0.3, x: rb*10, y: 0, rotate: 0 };
          }
          case 'jello': {
            const j = Math.sin(p*Math.PI*4)*Math.exp(-p*3);
            return { alpha: 1, scale: 1, x: j*15, y: 0, rotate: j*0.1 };
          }
          case 'tada': {
            const td = Math.sin(p*Math.PI*6)*(1-p);
            return { alpha: 1, scale: 1+Math.abs(td)*0.1, x: 0, y: 0, rotate: td*0.05 };
          }
          case 'glowPulse': case 'glow': case 'neon':
            return { alpha: 0.7+Math.sin(p*Math.PI*2)*0.3, scale: 1+Math.sin(p*Math.PI*2)*0.02, x: 0, y: 0, rotate: 0 };
          case 'sparkle':
            return { alpha: 0.5+pseudoRand(p*10|0)*0.5, scale: 0.95+pseudoRand((p*10|0)+99)*0.1, x: 0, y: 0, rotate: 0 };
          case 'glitch': {
            const gv = pseudoRand(p*15|0);
            return { alpha: gv>0.1?1:0.5, scale: 1, x: gv>0.8?(gv-0.5)*15:0, y: gv>0.9?(gv-0.5)*8:0, rotate: 0 };
          }
          case 'explode': case 'scatter': {
            const ep = eo;
            return { alpha: 1-ep, scale: 1+ep*2, x: pseudoRand(p+1)*ep*60-30, y: pseudoRand(p+2)*ep*60-30, rotate: ep*Math.PI };
          }
          case 'implode': case 'assemble': {
            const ip = eo;
            return { alpha: ip, scale: ip, x: (1-ip)*pseudoRand(p+1)*60-30, y: (1-ip)*pseudoRand(p+2)*60-30, rotate: (1-ip)*Math.PI };
          }
          case 'random': {
            const rv = pseudoRand(p*8|0);
            return { alpha: 0.6+rv*0.4, scale: 0.85+rv*0.3, x: (rv-0.5)*8, y: (pseudoRand(rv*99)-0.5)*8, rotate: (rv-0.5)*0.15 };
          }
          default:
            return { ...DEF_STYLE };
        }
      };

      const getAnimationStyle = (gIdx, lineIdx) => {
        const effect = overlay.animationPreset || 'none';
        if (effect === 'none') return DEF_STYLE;
        const { active, p } = computeStaggerProgress(
          overlay.animationLogic || 'default',
          overlay.animationStartTime ?? 0,
          overlay.animationDuration ?? 1.0,
          overlay.animationLoop ?? false,
          gIdx, lineIdx
        );
        if (!active) return ENTRANCE_EFFECTS.has(effect) ? HIDDEN_STYLE : DEF_STYLE;
        return computeEffectStyle(effect, p, overlay.popScale ?? 1);
      };

      const getKineticStyle = (gIdx, lineIdx) => {
        const effect = overlay.kineticEffect || 'none';
        if (effect === 'none') return DEF_STYLE;
        const { active, p } = computeStaggerProgress(
          overlay.kineticLogic || 'allAtOnce',
          overlay.kineticStartTime ?? 0,
          overlay.kineticDuration ?? 1.0,
          overlay.kineticLoop ?? false,
          gIdx, lineIdx
        );
        if (!active) return ENTRANCE_EFFECTS.has(effect) ? HIDDEN_STYLE : DEF_STYLE;
        return computeEffectStyle(effect, p, overlay.popScale ?? 1);
      };

      const getWordStyle = (gIdx, baseStyle) => {
        const overrides = overlay.wordOverrides || {};
        const wordOverride = overrides[gIdx] || {};
        return { ...baseStyle, ...wordOverride };
      };

      const getLineStyle = (idx, baseStyle) => {
        const overrides = overlay.lineOverrides || {};
        const lineOverride = overrides[idx] || {};
        return { ...baseStyle, ...lineOverride };
      };

      const wordHighlightEnabled = overlay.wordHighlightEnabled;
      const wordHighlightMode = overlay.wordHighlightMode || 'voiceSync'; // 'voiceSync' | 'fixedPerLine'
      const wordHighlightScale = Math.max(1, Math.min(2.5, overlay.wordHighlightScale ?? 1.3));
      const wordHighlightSpeed = Math.max(0.5, Math.min(2, overlay.wordHighlightSpeed ?? 1));
      const wordHighlightLineOpt = overlay.wordHighlightLineOpt ?? '2'; // '1','2',..'8','last','random','everyTwo',etc
      let activeWordIndexGlobal = -1; // index in FULL script (for voice sync)
      let partStartWordIdx = 0;       // word index where current displayed part starts in full script
      const hasVideoTime = videoTime != null && videoDuration != null && videoDuration > 0;
      if (wordHighlightEnabled && allWords.length > 0) {
        if (wordHighlightMode === 'voiceSync' && hasVideoTime && fullTextForSync) {
          const fullWordsForSync = fullTextForSync.split(/\s+/).filter(Boolean);
          if (fullWordsForSync.length > 0) {
            const totalChars = fullWordsForSync.reduce((s, w) => s + w.length, 0);
            const progress = Math.min(1, (videoTime / videoDuration) * wordHighlightSpeed);
            if (totalChars > 0) {
              let cumul = 0;
              for (let i = 0; i < fullWordsForSync.length; i++) {
                cumul += fullWordsForSync[i].length;
                if (cumul / totalChars >= progress) { activeWordIndexGlobal = i; break; }
                if (i === fullWordsForSync.length - 1) activeWordIndexGlobal = i;
              }
            } else {
              activeWordIndexGlobal = Math.min(Math.floor(progress * fullWordsForSync.length), fullWordsForSync.length - 1);
            }
            // partStartWordIdx = words before current displayed part
            for (let p = 0; p < partIndex && p < contentParts.length; p++) {
              partStartWordIdx += contentParts[p].split(/\s+/).filter(Boolean).length;
            }
          }
        }
      }
      const contentLineAnimSpeed = Math.max(0.1, overlay.contentLineAnimSpeed ?? 2);
      const revealMode = overlay.contentLineRevealMode || (['characterByChar','wordByWord','lineByLine','frameByFrame'].includes(overlay.contentLineAnimType) ? (overlay.contentLineAnimType === 'typewriter' || overlay.contentLineAnimType === 'charByChar' ? 'characterByChar' : overlay.contentLineAnimType) : 'wordByWord');
      const animEffect = LINE_ANIM_EFFECTS.some(e => e.id === overlay.contentLineAnimType) ? overlay.contentLineAnimType : 'fadeIn';
      const lineAnimEnabled = (overlay.contentTextSectionEnabled ?? false) && partIndex >= 0 && (resolvedLineAnimate[partIndex] ?? false);
      const getLineAnimStyleForWord = (gIdx, wordLen = 1, charStart = 0, lineIdx = 0) => {
        const full = { alpha: 1, scale: 1, offsetX: 0, offsetY: 0, visibleChars: -1 };
        if (!lineAnimEnabled || videoTime == null) return full;
        const elapsed = Math.max(0, videoTime - partStartTime);
        const isCharAnim = revealMode === 'characterByChar';
        if (isCharAnim) {
          const totalCharsRevealed = Math.floor(elapsed * contentLineAnimSpeed);
          const vc = Math.min(wordLen, Math.max(0, totalCharsRevealed - charStart));
          if (vc >= wordLen) return full;
          if (vc <= 0) return { alpha: 0, scale: 1, offsetX: 0, offsetY: 0, visibleChars: 0 };
          return { alpha: 1, scale: 1, offsetX: 0, offsetY: 0, visibleChars: vc };
        }
        const isFrameByFrame = revealMode === 'frameByFrame';
        const isLineByLine = revealMode === 'lineByLine';
        let p;
        if (isFrameByFrame) {
          p = Math.min(1, elapsed * contentLineAnimSpeed);
        } else {
          const visibleF = elapsed * contentLineAnimSpeed;
          const visibleCount = Math.floor(visibleF);
          const progress = Math.min(1, visibleF - visibleCount);
          const unitIdx = isLineByLine ? lineIdx : gIdx;
          if (unitIdx < visibleCount) return full;
          if (unitIdx > visibleCount) return { alpha: 0, scale: 1, offsetX: 0, offsetY: 0, visibleChars: 0 };
          p = progress;
        }
        const easeOut = 1 - Math.pow(1 - p, 2);
        const easeIn = p * p;
        const easeInOut = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const popOvershoot = p < 0.8 ? (p / 0.8) * 1.15 : 0.85 + 0.15 * ((p - 0.8) / 0.2);
        const elastic = p === 0 ? 0 : p === 1 ? 1 : Math.pow(2, -8 * p) * Math.sin((p * 6 - 0.5) * Math.PI) + 1;
        const swing = 0.5 - Math.cos(p * Math.PI) / 2;
        const unitIdx = isLineByLine ? lineIdx : gIdx;
        switch (animEffect) {
          case 'scaleUp':
            return { alpha: p, scale: 0.3 + 0.7 * p, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'slideUp':
            return { alpha: p, scale: 1, offsetX: 0, offsetY: (1 - p) * 20, visibleChars: -1 };
          case 'slideDown':
            return { alpha: p, scale: 1, offsetX: 0, offsetY: -(1 - p) * 20, visibleChars: -1 };
          case 'slideLeft':
            return { alpha: p, scale: 1, offsetX: (1 - p) * 30, offsetY: 0, visibleChars: -1 };
          case 'slideRight':
            return { alpha: p, scale: 1, offsetX: -(1 - p) * 30, offsetY: 0, visibleChars: -1 };
          case 'zoomIn':
            return { alpha: p, scale: p, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'zoomOut':
            return { alpha: p, scale: 1.5 - 0.5 * p, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'bounceIn':
            return { alpha: Math.min(1, p * 1.2), scale: p < 0.6 ? 0.5 + p * 1.2 : Math.min(1.15, 0.86 + (p - 0.6) * 0.6), offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'pop':
            return { alpha: p, scale: popOvershoot, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'elasticIn':
            return { alpha: p, scale: Math.max(0, Math.min(1.5, elastic)), offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'swingIn':
            return { alpha: p, scale: swing, offsetX: 0, offsetY: (1 - swing) * 15, visibleChars: -1 };
          case 'dropIn':
            return { alpha: p, scale: 1, offsetX: 0, offsetY: (1 - p) * 40, visibleChars: -1 };
          case 'flyIn':
            return { alpha: p, scale: 0.8 + 0.2 * p, offsetX: (1 - p) * 60, offsetY: 0, visibleChars: -1 };
          case 'floatUp':
            return { alpha: p, scale: 1, offsetX: 0, offsetY: (1 - p) * 25, visibleChars: -1 };
          case 'pulseIn':
            return { alpha: p, scale: 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(p * Math.PI)), offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'blurIn':
            return { alpha: easeIn, scale: 1, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'flipIn':
            return { alpha: p, scale: 0.2 + 0.8 * Math.sin(p * Math.PI / 2), offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'rotateIn':
            return { alpha: p, scale: easeOut, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'fadeScale':
            return { alpha: p, scale: 0.5 + 0.5 * p, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'slideZoom':
            return { alpha: p, scale: 0.6 + 0.4 * p, offsetX: (1 - p) * 25, offsetY: (1 - p) * 10, visibleChars: -1 };
          case 'stagger':
            const staggerP = Math.max(0, (p - unitIdx * 0.05) / 0.7);
            return { alpha: staggerP, scale: 0.8 + 0.2 * staggerP, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'wave':
            const waveOff = Math.sin(unitIdx * 0.5) * (1 - p) * 15;
            return { alpha: p, scale: 1, offsetX: 0, offsetY: waveOff, visibleChars: -1 };
          case 'cascade':
            return { alpha: p, scale: 1, offsetX: (1 - p) * (unitIdx % 2 === 0 ? 20 : -20), offsetY: (1 - p) * 10, visibleChars: -1 };
          case 'splitReveal':
            return { alpha: p, scale: 1, offsetX: (1 - p) * (unitIdx % 2 === 0 ? 40 : -40), offsetY: 0, visibleChars: -1 };
          case 'curtain':
            return { alpha: p, scale: 1, offsetY: (1 - p) * 30, offsetX: 0, visibleChars: -1 };
          case 'glowIn':
            return { alpha: easeInOut, scale: 0.9 + 0.1 * p, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'typewriter':
          case 'reveal':
            return { alpha: easeIn, scale: 1, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'zoomSlide':
            return { alpha: p, scale: 0.5 + 0.5 * p, offsetX: (1 - p) * 20, offsetY: (1 - p) * 15, visibleChars: -1 };
          case 'bounceUp':
            return { alpha: p, scale: 1, offsetX: 0, offsetY: (1 - p) * 35, visibleChars: -1 };
          case 'fadeDown':
            return { alpha: p, scale: 1, offsetX: 0, offsetY: -(1 - p) * 15, visibleChars: -1 };
          case 'spinIn':
            return { alpha: p, scale: easeOut, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'blurFade':
            return { alpha: easeInOut, scale: 1, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'expand':
            return { alpha: p, scale: 0.2 + 0.8 * p, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'rise':
            return { alpha: p, scale: 1, offsetX: 0, offsetY: (1 - p) * 30, visibleChars: -1 };
          case 'slideFade':
            return { alpha: p, scale: 1, offsetX: (1 - p) * 25, offsetY: (1 - p) * 10, visibleChars: -1 };
          case 'scalePop':
            return { alpha: p, scale: popOvershoot, offsetX: 0, offsetY: 0, visibleChars: -1 };
          case 'fadeIn':
          default:
            return { alpha: p, scale: 1, offsetX: 0, offsetY: 0, visibleChars: -1 };
        }
      };

      const useWordByWord = (overlay.colorLogic && overlay.colorLogic !== 'none') || ((overlay.iconSectionEnabled ?? false) && overlay.iconLogic && overlay.iconLogic !== 'none') || (overlay.fontChangeLogic && overlay.fontChangeLogic !== 'none') || (overlay.animationLogic && overlay.animationLogic !== 'default') || wordHighlightEnabled || lineAnimEnabled;
      const shouldShowIconForWord = (globalIdx, wordIdxInLine, lineIdx, totalWords) => {
        const logic = overlay.iconLogic || 'none';
        if (!logic || logic === 'none') return false;
        if (logic === 'perWord') return true;
        if (logic === 'firstWord') return globalIdx === 0;
        if (logic === 'lastWord') return globalIdx === totalWords - 1;
        if (logic === 'perLine') return wordIdxInLine === 0;
        if (logic === 'everyTwo') return globalIdx % 2 === 0;
        if (logic === 'everyThree') return globalIdx % 3 === 0;
        if (logic === 'oddEven') return globalIdx % 2 === 0;
        if (logic === 'segment') return globalIdx % 4 === 0;
        if (logic === 'random') return ((globalIdx * 7919 + lineIdx * 131) % 100) < 40;
        if (logic === 'emphasis') return globalIdx === Math.floor(totalWords / 2);
        if (logic === 'phrase') return wordIdxInLine === 0;
        if (logic === 'sentence') return globalIdx === 0 || globalIdx === totalWords - 1;
        if (logic === 'center') {
          const wordsInLine = lines[lineIdx]?.split(' ').filter(Boolean).length || 1;
          return wordIdxInLine === Math.floor((wordsInLine - 1) / 2);
        }
        if (logic === 'alternate') return globalIdx % 2 === 1;
        if (logic === 'stagger') return (lineIdx % 2 === 0) ? wordIdxInLine === 0 : wordIdxInLine === (lines[lineIdx]?.split(' ').filter(Boolean).length || 1) - 1;
        if (logic === 'cascade') return wordIdxInLine <= lineIdx;
        if (logic === 'syncVoice') return true;
        if (logic === 'syncBeat') return globalIdx % 2 === 0;
        if (logic === 'timeBased') return globalIdx % 3 === 0;
        if (logic === 'mixed') return ((globalIdx * 2654435761) >>> 0) % 3 === 0;
        return false;
      };

      let charOffsetAcc = 0;
      lines.forEach((line, idx) => {
        const yPos = startY + (idx * lineHeight);
        const words = line.split(' ').filter(Boolean);
        const wordStartIdx = lines.slice(0, idx).reduce((s, l) => s + l.split(' ').filter(Boolean).length, 0);
        
        // Apply letter spacing to line
        let displayLine = line;
        if (letterSpacing > 0) {
          displayLine = line.split('').join(String.fromCharCode(8202).repeat(Math.ceil(letterSpacing)));
        }

        const wordGap = useWordByWord && words.length > 0 ? 1 : 0;
        let lineWidthForBox = ctx.measureText(displayLine).width;
        if (useWordByWord && words.length > 0) {
          lineWidthForBox = 0;
          words.forEach((w, wi) => {
            const gIdx = wordStartIdx + wi;
            const fontForWord = getFontForIndex(overlay.fontFamily || 'Arial', overlay.fontChangeLogic || 'none', gIdx, allWords.length);
            ctx.font = `${fontWeight} ${fontSize}px ${fontForWord}`;
            const iconRaw = shouldShowIconForWord(gIdx, wi, idx, allWords.length) ? resolveIcon(w, overlay, rowText) : null;
            const iconPos = overlay.iconPosition || 'beforeWord';
            const isInlinePos = iconPos === 'beforeWord' || iconPos === 'afterWord';
            const icon = (iconRaw && isInlinePos) ? iconRaw : null;
            const seg = (icon && iconPos === 'beforeWord' ? icon + ' ' : '') + w + (icon && iconPos === 'afterWord' ? ' ' + icon : '') + (wi < words.length - 1 ? ' ' : '');
            let segW = ctx.measureText(seg).width;
            const isLineActive = wordHighlightMode === 'fixedPerLine'
              ? (() => {
                  const opt = wordHighlightLineOpt;
                  if (typeof opt === 'number') {
                    if (opt === 0) return wi === words.length - 1;
                    return wi === Math.min(opt - 1, words.length - 1);
                  }
                  if (opt === 'last') return wi === words.length - 1;
                  if (opt === 'random') return wi === ((idx * 7919 + 7) % Math.max(1, words.length));
                  if (opt === 'everyTwo') return wi % 2 === 1;
                  if (opt === 'everyThree') return wi % 3 === 2;
                  if (opt === 'odd') return wi % 2 === 0;
                  if (opt === 'even') return wi % 2 === 1;
                  if (opt === 'firstTwo') return wi <= 1;
                  if (opt === 'lastTwo') return wi >= words.length - 2;
                  if (opt === 'center') return wi === Math.floor((words.length - 1) / 2);
                  if (opt === 'firstLast') return wi === 0 || wi === words.length - 1;
                  if (opt === 'alternate') return wi % 2 === 0;
                  if (opt === 'longest') { const lens = words.map((w,i)=>[w.length,i]); const max = lens.reduce((a,b)=>b[0]>a[0]?b:a,[0,0]); return wi === max[1]; }
                  const n = parseInt(opt, 10);
                  return (n >= 1 && wi === Math.min(n - 1, words.length - 1)) || (opt === 'last' && wi === words.length - 1);
                })()
              : (partStartWordIdx + gIdx === activeWordIndexGlobal);
            if (wordHighlightEnabled && isLineActive) segW = segW * wordHighlightScale;
            lineWidthForBox += segW;
          });
          ctx.font = `${fontWeight} ${fontSize}px ${overlay.fontFamily}`;
          lineWidthForBox += (words.length - 1) * wordGap;
        }

        // Background box
        if (overlay.styleType === 'box') {
          const textWidth = lineWidthForBox;
          ctx.save();
          // Use line-level alpha if not word-by-word, otherwise per-word alpha will handle text
          const boxAnimS = useWordByWord ? DEF_STYLE : getAnimationStyle(wordStartIdx, idx);
          const boxKinS = useWordByWord ? DEF_STYLE : getKineticStyle(wordStartIdx, idx);
          const boxAlpha = boxAnimS.alpha * boxKinS.alpha;
          ctx.globalAlpha = (overlay.bgOpacity !== undefined ? overlay.bgOpacity : 1) * boxAlpha;
          ctx.fillStyle = overlay.bgColor;
          
          let boxX = baseX - (textWidth / 2) - boxPadding;
          if (overlay.textAlign === 'left') boxX = baseX - boxPadding;
          else if (overlay.textAlign === 'right') boxX = baseX - textWidth - boxPadding;
          const boxY = yPos - (fontSize / 2) - (boxPadding / 2);
          const boxWidth = textWidth + (boxPadding * 2);
          const boxHeight = fontSize + boxPadding;
          const boxOffsetX = (overlay.boxOffsetX ?? 0) * (width / 100);
          const boxOffsetY = (overlay.boxOffsetY ?? 0) * (height / 100);
          
          ctx.beginPath();
          ctx.roundRect(boxX + boxOffsetX, boxY + boxOffsetY, boxWidth, boxHeight, boxPadding / 2);
          ctx.fill();
          ctx.restore();
        }
        
        // Stroke text & Main text (word-by-word when color/icon logic active)
        if (useWordByWord && words.length > 0) {
          const align = overlay.textAlign || 'center';
          const totalWordWidth = lineWidthForBox;
          let xOff = align === 'center' ? -totalWordWidth / 2 : align === 'right' ? -totalWordWidth : 0;
          const segmentWidths = [];
          words.forEach((w, wi) => {
            const gIdx = wordStartIdx + wi;
            const fontForWord = getFontForIndex(overlay.fontFamily || 'Arial', overlay.fontChangeLogic || 'none', gIdx, allWords.length);
            ctx.font = `${fontWeight} ${fontSize}px ${fontForWord}`;
            const iconRaw2 = shouldShowIconForWord(gIdx, wi, idx, allWords.length) ? resolveIcon(w, overlay, rowText) : null;
            const iconPos2 = overlay.iconPosition || 'beforeWord';
            const isInlinePos2 = iconPos2 === 'beforeWord' || iconPos2 === 'afterWord';
            const icon = (iconRaw2 && isInlinePos2) ? iconRaw2 : null;
            const seg = (icon && iconPos2 === 'beforeWord' ? icon + ' ' : '') + w + (icon && iconPos2 === 'afterWord' ? ' ' + icon : '') + (wi < words.length - 1 ? ' ' : '');
            let segW = ctx.measureText(seg).width;
            const isLineActiveSeg = wordHighlightMode === 'fixedPerLine'
              ? (() => {
                  const opt = wordHighlightLineOpt;
                  if (opt === 'last' || opt === 0) return wi === words.length - 1;
                  if (opt === 'random') return wi === ((idx * 7919 + 7) % Math.max(1, words.length));
                  if (opt === 'everyTwo') return wi % 2 === 1;
                  if (opt === 'everyThree') return wi % 3 === 2;
                  if (opt === 'odd') return wi % 2 === 0;
                  if (opt === 'even') return wi % 2 === 1;
                  if (opt === 'firstTwo') return wi <= 1;
                  if (opt === 'lastTwo') return wi >= words.length - 2;
                  if (opt === 'center') return wi === Math.floor((words.length - 1) / 2);
                  if (opt === 'firstLast') return wi === 0 || wi === words.length - 1;
                  if (opt === 'alternate') return wi % 2 === 0;
                  if (opt === 'longest') { const lens = words.map((w,i)=>[w.length,i]); const max = lens.reduce((a,b)=>b[0]>a[0]?b:a,[0,0]); return wi === max[1]; }
                  const n = parseInt(opt, 10);
                  return n >= 1 && wi === Math.min(n - 1, words.length - 1);
                })()
              : (partStartWordIdx + gIdx === activeWordIndexGlobal);
            if (wordHighlightEnabled && isLineActiveSeg) segW = segW * wordHighlightScale;
            segmentWidths.push({ seg, segW, gIdx, fontForWord });
          });
          words.forEach((w, wi) => {
            const { seg, segW, gIdx, fontForWord } = segmentWidths[wi];
            const wordStyle = getWordStyle(gIdx, {
              color: overlay.color || '#ffffff',
              fontFamily: fontForWord,
              fontWeight: fontWeight,
              fontSize: fontSize
            });

            const isLineActiveFixed = wordHighlightMode === 'fixedPerLine' && (() => {
              const opt = wordHighlightLineOpt;
              if (opt === 'last' || opt === 0) return wi === words.length - 1;
              if (opt === 'random') return wi === ((idx * 7919 + 7) % Math.max(1, words.length));
              if (opt === 'everyTwo') return wi % 2 === 1;
              if (opt === 'everyThree') return wi % 3 === 2;
              if (opt === 'odd') return wi % 2 === 0;
              if (opt === 'even') return wi % 2 === 1;
              if (opt === 'firstTwo') return wi <= 1;
              if (opt === 'lastTwo') return wi >= words.length - 2;
              if (opt === 'center') return wi === Math.floor((words.length - 1) / 2);
              if (opt === 'firstLast') return wi === 0 || wi === words.length - 1;
              if (opt === 'alternate') return wi % 2 === 0;
              if (opt === 'longest') { const lens = words.map((w,i)=>[w.length,i]); const max = lens.reduce((a,b)=>b[0]>a[0]?b:a,[0,0]); return wi === max[1]; }
              const n = parseInt(opt, 10);
              return n >= 1 && wi === Math.min(n - 1, words.length - 1);
            })();
            const isActive = wordHighlightEnabled && (wordHighlightMode === 'voiceSync' ? (partStartWordIdx + gIdx === activeWordIndexGlobal) : isLineActiveFixed);
            const drawSize = isActive ? wordStyle.fontSize * wordHighlightScale : wordStyle.fontSize;
            
            ctx.font = `${wordStyle.fontWeight} ${drawSize}px ${wordStyle.fontFamily}`;
            const segCenterX = baseX + xOff + segW / 2;
            const gradColors = overlay.gradientEnabled && (overlay.gradientColors?.length || 0) > 0 ? (overlay.gradientColors || ['#FFFFFF', '#CCCCCC']) : null;
            const wordOverride = (overlay.wordOverrides || {})[gIdx];
            const wordColor = gradColors ? null : (wordOverride?.color ?? getColorForIndex(overlay.color || '#ffffff', overlay.colorLogic || 'none', overlay.colorLogic === 'perLine' ? idx : gIdx, overlay.colorLogic === 'perLine' ? lines.length : allWords.length));
            
            // Apply per-word kinetic alpha & transform
            const charStart = charOffsetAcc;
            charOffsetAcc += seg.length;
            const lineAnimStyle = getLineAnimStyleForWord(gIdx, seg.length, charStart, idx);
            const animS = getAnimationStyle(gIdx, idx);
            const kinS = getKineticStyle(gIdx, idx);
            const wordAlpha = animS.alpha * kinS.alpha * lineAnimStyle.alpha;
            const cScale = animS.scale * kinS.scale * lineAnimStyle.scale;
            const cX = animS.x + kinS.x + lineAnimStyle.offsetX;
            const cY = animS.y + kinS.y + lineAnimStyle.offsetY;
            const cR = animS.rotate + kinS.rotate;
            const drawSeg = lineAnimStyle.visibleChars >= 0 ? seg.slice(0, lineAnimStyle.visibleChars) : seg;
            
            ctx.save();
            ctx.globalAlpha = (ctx.globalAlpha ?? 1) * wordAlpha;
            ctx.translate(segCenterX + cX, yPos + cY);
            ctx.scale(cScale, cScale);
            ctx.rotate(cR);

            if (overlay.shadowEnabled) {
              ctx.shadowColor = overlay.shadowColor || '#000000';
              ctx.shadowBlur = overlay.shadowBlur || 4;
              ctx.shadowOffsetX = overlay.shadowOffsetX || 2;
              ctx.shadowOffsetY = overlay.shadowOffsetY || 2;
            }

            if (overlay.styleType === 'stroke') {
              ctx.save();
              ctx.globalAlpha = (overlay.strokeOpacity !== undefined ? overlay.strokeOpacity : 1) * wordAlpha;
              ctx.strokeStyle = overlay.strokeColor;
              ctx.lineWidth = drawSize * 0.12;
              ctx.lineJoin = 'round';
              ctx.miterLimit = 2;
              ctx.strokeText(drawSeg, 0, 0); // Drawn at translated origin
              ctx.restore();
            }
            if (gradColors && gradColors.length > 0) {
              const g = ctx.createLinearGradient(-segW/2, 0, segW/2, 0);
              gradColors.forEach((c, i) => g.addColorStop(i / Math.max(1, gradColors.length - 1), c));
              ctx.fillStyle = g;
            } else {
              ctx.fillStyle = wordColor;
            }
            ctx.fillText(drawSeg, 0, 0);

            // Draw icon above/below word
            try {
              const abIconPos = overlay.iconPosition || 'beforeWord';
              if (abIconPos === 'aboveWord' || abIconPos === 'belowWord') {
                const iconAB = shouldShowIconForWord(gIdx, wi, idx, allWords.length) ? resolveIcon(w, overlay, rowText) : null;
                if (iconAB) {
                  const iScale = overlay.iconSizeScale ?? 1;
                  const iSize = drawSize * iScale;
                  const iOffX = (overlay.iconOffsetX ?? 0) * (width / 100);
                  const iOffY = (overlay.iconOffsetY ?? 0) * (height / 100);
                  ctx.save();
                  ctx.font = `${Math.round(iSize)}px sans-serif`;
                  ctx.textAlign = 'center';
                  ctx.fillStyle = overlay.color || '#ffffff';
                  const yShift = abIconPos === 'aboveWord' ? -(drawSize * 0.8 + iOffY) : (drawSize * 0.8 + iOffY);
                  ctx.fillText(String(iconAB).slice(0, 5), iOffX, yShift);
                  ctx.restore();
                }
              }
            } catch (_) {}

            ctx.restore();
            xOff += segW + wordGap;
          });
        } else {
          // Non word-by-word line alpha & transform & overrides
          const lineStyle = getLineStyle(idx, {
            color: overlay.color,
            fontSize: fontSize,
            fontWeight: fontWeight,
            fontFamily: overlay.fontFamily
          });
          
          const lAnimS = getAnimationStyle(wordStartIdx, idx);
          const lKinS = getKineticStyle(wordStartIdx, idx);
          const lineAlpha = lAnimS.alpha * lKinS.alpha;
          const lScale = lAnimS.scale * lKinS.scale;
          const lX = lAnimS.x + lKinS.x;
          const lY = lAnimS.y + lKinS.y;
          const lR = lAnimS.rotate + lKinS.rotate;

          ctx.save();
          ctx.globalAlpha = (ctx.globalAlpha ?? 1) * lineAlpha;
          ctx.translate(baseX + lX, yPos + lY);
          ctx.scale(lScale, lScale);
          ctx.rotate(lR);

          if (overlay.shadowEnabled) {
            ctx.shadowColor = overlay.shadowColor || '#000000';
            ctx.shadowBlur = overlay.shadowBlur || 4;
            ctx.shadowOffsetX = overlay.shadowOffsetX || 2;
            ctx.shadowOffsetY = overlay.shadowOffsetY || 2;
          }

          ctx.font = `${lineStyle.fontWeight} ${lineStyle.fontSize}px ${lineStyle.fontFamily}`;

          if (overlay.styleType === 'stroke') {
            ctx.save();
            ctx.globalAlpha = (overlay.strokeOpacity !== undefined ? overlay.strokeOpacity : 1) * lineAlpha;
            ctx.strokeStyle = overlay.strokeColor;
            ctx.lineWidth = lineStyle.fontSize * 0.12;
            ctx.lineJoin = 'round';
            ctx.miterLimit = 2;
            ctx.strokeText(displayLine, 0, 0);
            ctx.restore();
          }
          if (overlay.gradientEnabled && (overlay.gradientColors?.length || 0) > 0) {
            const gc = overlay.gradientColors || ['#FFFFFF', '#CCCCCC'];
            const g = ctx.createLinearGradient(-lineWidthForBox/2, 0, lineWidthForBox/2, 0);
            gc.forEach((c, i) => g.addColorStop(i / Math.max(1, gc.length - 1), c));
            ctx.fillStyle = g;
          } else {
            ctx.fillStyle = lineStyle.color;
          }
          ctx.fillText(displayLine, 0, 0);
          ctx.restore();
        }
      });

      // Corner-position icons (drawn once per overlay, not per word)
      try {
        const cornerPos = overlay.iconPosition;
        if ((overlay.iconSectionEnabled ?? false) && overlay.iconLogic && overlay.iconLogic !== 'none' &&
            ['topLeft','topRight','bottomLeft','bottomRight','center'].includes(cornerPos)) {
          let cornerIcon = null;
          try {
            const custom = overlay.iconCustomChar;
            if (custom) {
              cornerIcon = String(custom).slice(0, 5);
            } else {
              const intent = overlay.iconIntent || 'auto';
              const detected = intent === 'auto' ? getIntentFromText(rowText || '') : intent;
              cornerIcon = detected ? (getIconForIntent(detected, 0) || '✦') : '✦';
            }
          } catch (_) { cornerIcon = '✦'; }
          if (cornerIcon) {
            const iScale = overlay.iconSizeScale ?? 1;
            const iSize = Math.round(fontSize * iScale * 1.5);
            const pad = iSize * 0.5;
            ctx.save();
            ctx.font = `${iSize}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = overlay.color || '#ffffff';
            ctx.globalAlpha = 0.9;
            let cx, cy;
            if (cornerPos === 'topLeft') { cx = pad + iSize/2; cy = pad + iSize/2; }
            else if (cornerPos === 'topRight') { cx = width - pad - iSize/2; cy = pad + iSize/2; }
            else if (cornerPos === 'bottomLeft') { cx = pad + iSize/2; cy = height - pad - iSize/2; }
            else if (cornerPos === 'bottomRight') { cx = width - pad - iSize/2; cy = height - pad - iSize/2; }
            else { cx = width / 2; cy = height / 2; }
            ctx.fillText(cornerIcon, cx, cy);
            ctx.restore();
          }
        }
      } catch (_) {}
    });
  }, [config.overlays, config.contentMode, config.singleColumnIndex, resolveIcon]);

  // Preview animation
  const animatePreview = useCallback(() => {
    const canvas = previewCanvasRef.current;
    const video = previewVideoRef.current;

    if (canvas && video && !video.paused && !video.ended) {
      const dims = getEffectiveDimensions();
      const scaleFactor = 400 / dims.height;
      canvas.width = dims.width * scaleFactor;
      canvas.height = dims.height * scaleFactor;

      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      drawBackground(ctx, canvas.width, canvas.height, config.background, { image: backgroundImageRef.current, video: backgroundVideoRef.current });

      ctx.save();
      ctx.globalAlpha = config.video.opacity;
      if (video.readyState >= 2) {
        // Always use "contain" for the uploaded main video to avoid WhatsApp re-cropping.
        drawVideoContain(
          ctx,
          video,
          canvas.width,
          canvas.height,
          config.video.zoomScale ?? 1,
        );
      }
      ctx.restore();

      const rowIdx = excelData.length > 0 ? Math.min(previewRowIndex, excelData.length - 1) : 0;
      const currentRow = excelData.length > 0 ? excelData[rowIdx] : config.overlays.map(o => `Preview ${o.name}`);
      const vTime = video?.currentTime ?? 0;
      const vDur = (video?.duration && isFinite(video.duration)) ? video.duration : 1;
      drawOverlays(ctx, canvas.width, canvas.height, currentRow, vTime, vDur, config);
      
      // Draw logo
      drawLogo(ctx, canvas.width, canvas.height);

      requestRef.current = requestAnimationFrame(animatePreview);
    }
  }, [excelData, previewRowIndex, drawOverlays, config.video.opacity, config.video.zoomScale, config.video.aspectRatio, config.video.useVideoAspectRatio, detectedVideoDims, getEffectiveDimensions, config.overlays, config.background, logoEnabled, logoSize, logoPosition, logoOpacity, logoPadding, drawBackground]);

  // Redraw preview on config change (works with or without video - background + text + logo)
  // Image-only mode: show uploaded image + overlays (no video/audio)
  const redrawPreview = useCallback(() => {
    const canvas = previewCanvasRef.current;
    const video = previewVideoRef.current;
    const audioEl = previewAudioRef.current;
    const previewImg = previewImageRef.current;
    if (!canvas) return;

    const isImageOnlyPreview = imageFiles.length > 0 && videos.length === 0 && voiceFiles.length === 0 && musicFiles.length === 0;

    let width, height;
    if (isImageOnlyPreview) {
      const ratio = config.imageAspectRatio || config.video?.aspectRatio || '1080x1920';
      const dims = getAspectRatioDimensions(ratio);
      const scaleFactor = 400 / dims.height;
      width = Math.round(dims.width * scaleFactor);
      height = Math.round(dims.height * scaleFactor);
    } else {
      const dims = getEffectiveDimensions();
      const scaleFactor = 400 / dims.height;
      width = dims.width * scaleFactor;
      height = dims.height * scaleFactor;
    }

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (isImageOnlyPreview && previewImg?.complete && previewImg.naturalWidth) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
      drawBackground(ctx, width, height, config.background, { image: backgroundImageRef.current, video: null });
      const iw = previewImg.naturalWidth;
      const ih = previewImg.naturalHeight;
      const scale = Math.max(width / iw, height / ih);
      const sw = iw * scale;
      const sh = ih * scale;
      ctx.drawImage(previewImg, (width - sw) / 2, (height - sh) / 2, sw, sh);
    } else {
      drawBackground(ctx, width, height, config.background, { image: backgroundImageRef.current, video: backgroundVideoRef.current });
      ctx.save();
      ctx.globalAlpha = config.video?.opacity ?? 1;
      if (video && video.readyState >= 2) {
        // Always use "contain" for the uploaded main video to avoid WhatsApp re-cropping.
        drawVideoContain(
          ctx,
          video,
          width,
          height,
          config.video?.zoomScale ?? 1,
        );
      }
      ctx.restore();
    }

    const buildPreviewRowData = (i) => {
      if (!excelData || excelData.length === 0) return (config.overlays || []).map((o) => `Preview ${o.name}`);
      const contentMode = config.contentMode || 'multiColumn';
      const rowMerge = parseInt(excelRowsPerVideo) || 0;
      if (contentMode === 'rowBased') {
        if (rowMerge > 0) {
          const startRow = i * rowMerge;
          const endRow = Math.min(startRow + rowMerge, excelData.length);
          const mergedRows = excelData.slice(startRow, endRow);
          if (excelFrameMode === 'allInOneFrame') {
            const allText = mergedRows
              .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')).join(' ') : String(r ?? '')))
              .join('\n');
            return [allText];
          }
          let parts = [];
          for (const row of mergedRows) {
            if (!Array.isArray(row)) continue;
            for (let c = 0; c < row.length; c++) {
              if (row[c] != null && String(row[c]).trim()) parts.push(String(row[c]));
            }
          }
          if (parts.length === 0) parts = [''];
          return parts;
        }
        const row = excelData[i] || [];
        if (excelFrameMode === 'allInOneFrame') {
          return [Array.isArray(row) ? row.map((c) => String(c ?? '')).join('\n') : String(row ?? '')];
        }
        const parts = Array.isArray(row) ? row.map((c) => String(c ?? '')).filter((t) => t.trim()) : [String(row ?? '')];
        return parts.length === 0 ? [''] : parts;
      }
      const row = excelData[i % excelData.length];
      return Array.isArray(row) ? row.map((c) => String(c ?? '')) : [String(row ?? '')];
    };

    const rowIdx = excelData.length > 0 ? Math.min(previewRowIndex, excelData.length - 1) : 0;
    const currentRow = buildPreviewRowData(rowIdx);
    let vTime = 1, vDur = 1;
    if (!isImageOnlyPreview) {
      vTime = 0;
      const videoReady = video && video.readyState >= 2 && video.duration && isFinite(video.duration);
      const audioReady = audioEl && !audioEl.paused && audioEl.duration && isFinite(audioEl.duration);
      if (videoReady || audioReady) {
        // Use audio time when available (voice/music drives timeline), but duration should be the longest.
        const vD = videoReady ? video.duration : 0;
        const aD = audioReady ? audioEl.duration : 0;
        vDur = Math.max(vD || 0, aD || 0, 1);
        vTime = audioReady ? audioEl.currentTime : (videoReady ? video.currentTime : 0);
      } else {
        // Static mode: use cycling simulated time so animations/kinetics are visible in real-time preview
        previewSimTimeRef.current = (previewSimTimeRef.current + 0.12) % 2.5;
        vTime = previewSimTimeRef.current;
        vDur = 2.5;
      }
    } else {
      previewSimTimeRef.current = (previewSimTimeRef.current + 0.12) % 2.5;
      vTime = previewSimTimeRef.current;
      vDur = 2.5;
    }
    drawOverlays(ctx, width, height, currentRow, vTime, vDur, config);
    drawLogo(ctx, width, height);
  }, [config, excelData, previewRowIndex, imageFiles.length, videos.length, voiceFiles.length, musicFiles.length, drawOverlays, drawBackground, logoEnabled, logoSize, logoPosition, logoOpacity, logoPadding]);

  useEffect(() => {
    redrawPreview();
  }, [redrawPreview]);

  // Real-time preview refresh when editing overlays - ensures instant visual feedback
  useEffect(() => {
    if (activeTab !== 'overlay' || isPreviewPlaying) return;
    const id = setInterval(redrawPreview, 80); // ~12fps for smooth animation/kinetic preview
    return () => clearInterval(id);
  }, [activeTab, isPreviewPlaying, redrawPreview]);

  const togglePreviewPlay = () => {
    const video = previewVideoRef.current;
    const hasVideo = videos.length > 0 && video?.readyState >= 2;

    if (hasVideo) {
      if (video.paused) {
        // If voice/music exists, play it too and let it drive the timeline.
        const file = voiceFiles[0] || musicFiles[0];
        const audioEl = previewAudioRef.current;
        if (file && audioEl) {
          if (audioEl.src) try { URL.revokeObjectURL(audioEl.src); } catch (_) {}
          audioEl.src = URL.createObjectURL(file);
          audioEl.volume = config.audio?.volume ?? 0.5;
          audioEl.onended = () => {
            try { video.pause(); } catch (_) {}
            setIsPreviewPlaying(false);
          };
          audioEl.play().catch(() => {});
        }
        // Loop video when audio longer (or unknown yet); safe to always loop during preview play.
        video.loop = true;
        video.play().then(() => {
          setIsPreviewPlaying(true);
          requestRef.current = requestAnimationFrame(animatePreview);
        });
      } else {
        video.pause();
        // Stop preview audio if playing
        const audioEl = previewAudioRef.current;
        if (audioEl && !audioEl.paused) {
          audioEl.pause();
          audioEl.currentTime = 0;
          if (audioEl.src) try { URL.revokeObjectURL(audioEl.src); } catch (_) {}
          audioEl.src = '';
        }
        setIsPreviewPlaying(false);
        cancelAnimationFrame(requestRef.current);
      }
    } else if (voiceFiles.length > 0 || musicFiles.length > 0) {
      // No video: play voice/music for preview
      const file = voiceFiles[0] || musicFiles[0];
      const audioEl = previewAudioRef.current;
      if (file && audioEl) {
        if (isPreviewPlaying) {
          audioEl.pause();
          audioEl.currentTime = 0;
          if (audioEl.src) try { URL.revokeObjectURL(audioEl.src); } catch(_) {}
          audioEl.src = '';
          setIsPreviewPlaying(false);
        } else {
          if (audioEl.src) try { URL.revokeObjectURL(audioEl.src); } catch(_) {}
          audioEl.src = URL.createObjectURL(file);
          audioEl.volume = config.audio?.volume ?? 0.5;
          audioEl.onended = () => setIsPreviewPlaying(false);
          audioEl.play().then(() => setIsPreviewPlaying(true));
        }
      }
    }
  };

  // Logo upload handler
  const handleLogoUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      setLogoFile(file);
      const url = URL.createObjectURL(file);
      setLogoPreview(url);
      
      // Preload logo image
      const img = new window.Image();
      img.onload = () => {
        logoImageRef.current = img;
      };
      img.src = url;
      
      setLogs("Logo uploaded successfully.");
    }
  };

  // Remove logo
  const removeLogo = () => {
    if (logoPreview) {
      URL.revokeObjectURL(logoPreview);
    }
    setLogoFile(null);
    setLogoPreview(null);
    logoImageRef.current = null;
    setLogs("Logo removed.");
  };

  // Draw logo on canvas
  const drawLogo = (ctx, canvasWidth, canvasHeight) => {
    if (!logoEnabled || !logoImageRef.current) return;

    const logo = logoImageRef.current;
    const logoWidth = (canvasWidth * logoSize) / 100;
    const logoHeight = (logo.height / logo.width) * logoWidth;
    const padding = (canvasWidth * logoPadding) / 100;

    let x, y;

    switch (logoPosition) {
      case 'top-left':
        x = padding;
        y = padding;
        break;
      case 'top-center':
        x = (canvasWidth - logoWidth) / 2;
        y = padding;
        break;
      case 'top-right':
        x = canvasWidth - logoWidth - padding;
        y = padding;
        break;
      case 'middle-left':
        x = padding;
        y = (canvasHeight - logoHeight) / 2;
        break;
      case 'middle-center':
        x = (canvasWidth - logoWidth) / 2;
        y = (canvasHeight - logoHeight) / 2;
        break;
      case 'middle-right':
        x = canvasWidth - logoWidth - padding;
        y = (canvasHeight - logoHeight) / 2;
        break;
      case 'bottom-left':
        x = padding;
        y = canvasHeight - logoHeight - padding;
        break;
      case 'bottom-center':
        x = (canvasWidth - logoWidth) / 2;
        y = canvasHeight - logoHeight - padding;
        break;
      case 'bottom-right':
      default:
        x = canvasWidth - logoWidth - padding;
        y = canvasHeight - logoHeight - padding;
        break;
    }

    ctx.save();
    ctx.globalAlpha = logoOpacity;
    ctx.drawImage(logo, x, y, logoWidth, logoHeight);
    ctx.restore();
  };

  // File handlers - Upload (append) and Remove
  const sortFilesNumerically = (files) => {
    return [...files].sort((a, b) => {
      const numA = (a.name.match(/(\d+)/) || [0, '0'])[1];
      const numB = (b.name.match(/(\d+)/) || [0, '0'])[1];
      const diff = parseInt(numA) - parseInt(numB);
      return diff !== 0 ? diff : a.name.localeCompare(b.name, undefined, { numeric: true });
    });
  };

  const handleVideoUpload = (e) => {
    const files = sortFilesNumerically(Array.from(e.target.files || []).filter(f => f.type.startsWith('video/')));
    if (files.length > 0) {
      setVideos(prev => [...prev, ...files]);
      setLogs(`${files.length} video(s) added.`);
    }
    e.target.value = '';
  };
  const handleVideoFolderUpload = (e) => {
    const files = sortFilesNumerically(Array.from(e.target.files || []).filter(f => f.type.startsWith('video/')));
    if (files.length > 0) {
      setVideos(prev => [...prev, ...files]);
      setLogs(`${files.length} video(s) added from folder.`);
    } else { setLogs('No valid videos found in folder.'); }
    e.target.value = '';
  };

  const handleVoiceUpload = (e) => {
    const files = sortFilesNumerically(Array.from(e.target.files || []).filter(f => f.type.startsWith('audio/')));
    if (files.length > 0) {
      setVoiceFiles(prev => [...prev, ...files]);
      setLogs(`${files.length} voice file(s) added.`);
    }
    e.target.value = '';
  };
  const handleVoiceFolderUpload = (e) => {
    const files = sortFilesNumerically(Array.from(e.target.files || []).filter(f => f.type.startsWith('audio/')));
    if (files.length > 0) {
      setVoiceFiles(prev => [...prev, ...files]);
      setLogs(`${files.length} voice file(s) added from folder.`);
    } else { setLogs('No valid audio found in folder.'); }
    e.target.value = '';
  };

  const handleMusicUpload = (e) => {
    const files = sortFilesNumerically(Array.from(e.target.files || []).filter(f => f.type.startsWith('audio/')));
    if (files.length > 0) {
      setMusicFiles(prev => [...prev, ...files]);
      setLogs(`${files.length} music file(s) added.`);
    }
    e.target.value = '';
  };
  const handleMusicFolderUpload = (e) => {
    const files = sortFilesNumerically(Array.from(e.target.files || []).filter(f => f.type.startsWith('audio/')));
    if (files.length > 0) {
      setMusicFiles(prev => [...prev, ...files]);
      setLogs(`${files.length} music file(s) added from folder.`);
    } else { setLogs('No valid audio found in folder.'); }
    e.target.value = '';
  };

  const removeVideo = (index) => {
    setVideos(prev => prev.filter((_, i) => i !== index));
    setLogs('Video removed.');
  };

  const removeVoiceFile = (index) => {
    setVoiceFiles(prev => prev.filter((_, i) => i !== index));
    setLogs('Voice file removed.');
  };

  const removeMusicFile = (index) => {
    setMusicFiles(prev => prev.filter((_, i) => i !== index));
    setLogs('Music file removed.');
  };

  const clearVideos = () => { setVideos([]); setLogs('All videos cleared.'); };
  const handleImageUpload = (e) => {
    const files = sortFilesNumerically(Array.from(e.target.files || []).filter(f => f.type.startsWith('image/')));
    if (files.length > 0) {
      setImageFiles(prev => [...prev, ...files]);
      setLogs(`${files.length} image(s) added (numerical order).`);
    }
    e.target.value = '';
  };
  const handleImageFolderUpload = (e) => {
    const files = sortFilesNumerically(Array.from(e.target.files || []).filter(f => f.type.startsWith('image/')));
    if (files.length > 0) {
      setImageFiles(prev => [...prev, ...files]);
      setLogs(`${files.length} image(s) added from folder.`);
    } else {
      setLogs('No valid images found in folder.');
    }
    e.target.value = '';
  };
  const removeImageFile = (index) => {
    setImageFiles(prev => prev.filter((_, i) => i !== index));
    setLogs('Image removed.');
  };
  const clearImages = () => { setImageFiles([]); setLogs('All images cleared.'); };
  const clearVoiceFiles = () => { setVoiceFiles([]); setLogs('All voice files cleared.'); };
  const clearMusicFiles = () => { setMusicFiles([]); setLogs('All music files cleared.'); };

  const addExtractedToVoice = (audio) => {
    if (!audio?.blob) { setLogs('Audio blob not found.'); return; }
    const file = new File([audio.blob], audio.name, { type: 'audio/wav' });
    setVoiceFiles(prev => [...prev, file]);
    setLogs(`"${audio.name}" added to Voice library.`);
  };
  const addExtractedToMusic = (audio) => {
    if (!audio?.blob) { setLogs('Audio blob not found.'); return; }
    const file = new File([audio.blob], audio.name, { type: 'audio/wav' });
    setMusicFiles(prev => [...prev, file]);
    setLogs(`"${audio.name}" added to Music library.`);
  };
  const addAllExtractedToVoice = () => {
    extractedAudios.forEach(a => addExtractedToVoice(a));
    setLogs(`${extractedAudios.length} audio(s) added to Voice library.`);
  };
  const addAllExtractedToMusic = () => {
    extractedAudios.forEach(a => addExtractedToMusic(a));
    setLogs(`${extractedAudios.length} audio(s) added to Music library.`);
  };

  const applyExcelData = (cleanData) => {
    const numCols = cleanData[0].length;
    const newOverlays = [];
    for (let i = 0; i < numCols; i++) {
      newOverlays.push({
        id: i, excelColumnIndex: i, name: `Column ${i + 1}`, enabled: true,
        fontFamily: 'Arial', fontSize: 5, fontWeight: 'bold', color: '#FFFFFF', bgColor: '#000000',
        bgOpacity: i === 0 ? 0.8 : 0, strokeColor: '#000000', strokeOpacity: 1,
        styleType: i === 0 ? 'box' : 'stroke', positionY: 20 + (i * 20), wordsPerLine: 4,
        textAlign: 'center', letterSpacing: 0, lineHeight: 1.4, shadowEnabled: i !== 0,
        shadowColor: '#000000', shadowBlur: 4, shadowOffsetX: 2, shadowOffsetY: 2,
        textTransform: 'none', animation: 'none', customText: '', punctuationBreakMarks: [],
        customBreakText: '', contentTextSectionEnabled: false, contentPartDurations: [],
        contentPartHoldAfter: [], contentPartLineAnimate: [], contentPartSameFrame: [],
        contentLineAnimSpeed: 2, contentLineRevealMode: 'wordByWord', contentLineAnimType: 'fadeIn'
      });
    }
    setConfig(prev => ({ ...prev, overlays: newOverlays }));
    setActiveOverlayIndex(0);
    setExcelData(cleanData);
    // Default preview to the row that has the most columns that actually have text (ignore empty cells)
    const countCellsWithText = (row) => (row || []).filter(c => c != null && c !== undefined && String(c).trim() !== '').length;
    const maxColRowIdx = cleanData.reduce((best, row, i) => countCellsWithText(row) > countCellsWithText(cleanData[best] || []) ? i : best, 0);
    setPreviewRowIndex(maxColRowIdx);
    setLogs(`Excel loaded: ${cleanData.length} rows.`);
    api.track('excel_load', { rows: cleanData.length });
  };

  const handleExcelUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      try {
        const { rows } = await api.parseExcel(file);
        const cleanData = rows.filter(row => Array.isArray(row) && row.length > 0 && row.some(cell => cell !== null && cell !== undefined && String(cell).trim() !== ''));
        if (cleanData.length === 0) throw new Error("Excel empty");
        applyExcelData(cleanData);
        return;
      } catch (_) {}
      if (!libsLoaded) { alert("Libraries are still loading. Please refresh the page."); return; }
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const bstr = evt.target.result;
          if (!window.XLSX) throw new Error("XLSX lib not loaded");
          const wb = window.XLSX.read(bstr, { type: 'binary' });
          if (!wb.SheetNames?.length) throw new Error("Invalid Excel");
          const ws = wb.Sheets[wb.SheetNames[0]];
          const data = window.XLSX.utils.sheet_to_json(ws, { header: 1 });
          const cleanData = data.filter(row => Array.isArray(row) && row.length > 0 && row.some(cell => cell !== null && cell !== undefined && String(cell).trim() !== ''));
          if (!cleanData.length) throw new Error("Excel empty");
          applyExcelData(cleanData);
        } catch (err) {
          setLogs(`Excel Error: ${err.message}`);
          alert("There is a problem with the Excel file.");
        }
      };
      reader.onerror = () => setLogs("File read failed.");
      reader.readAsBinaryString(file);
    } catch (err) {
      setLogs(`Excel Error: ${err.message}`);
    }
  };

  const updateOverlayConfig = (index, key, value) => {
    setConfig(prev => {
      const newOverlays = [...prev.overlays];
      newOverlays[index] = { ...newOverlays[index], [key]: value };
      return { ...prev, overlays: newOverlays };
    });
  };

  const updateGlobalConfig = (section, key, value) => {
    if (section === 'autoDownload') {
      setConfig(prev => ({ ...prev, autoDownload: value }));
    } else if (section === 'parallelJobs') {
      setConfig(prev => ({ ...prev, parallelJobs: value }));
    } else if (section === 'root' && key) {
      setConfig(prev => ({ ...prev, [key]: value }));
    } else {
      setConfig(prev => ({
        ...prev,
        [section]: {
          ...prev[section],
          [key]: value
        }
      }));
    }
  };

  const downloadSingleVideo = (url, filename) => {
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const downloadAllZip = async () => {
    if (!zipRef.current) return;
    setLogs("Generating ZIP...");
    const content = await zipRef.current.generateAsync({ type: "blob" });
    const safeName = zipFolderName.replace(/[^a-z0-9]/gi, '_').toLowerCase() || "processed_videos";
    window.saveAs(content, `${safeName}.zip`);
    setLogs("ZIP Downloaded!");
  };

  // Categorize voices
  const categorizeVoices = () => {
    const categorized = {
      hindi: [],
      english: [],
      other: []
    };
    
    availableVoices.forEach((voice, index) => {
      const voiceData = { ...voice, originalIndex: index };
      if (voice.lang.includes('hi') || voice.lang.includes('IN')) {
        categorized.hindi.push(voiceData);
      } else if (voice.lang.includes('en')) {
        categorized.english.push(voiceData);
      } else {
        categorized.other.push(voiceData);
      }
    });
    
    return categorized;
  };

  // Ultra-Advanced Voice Selection Engine with AI-like matching
  const getVoiceForSpeaker = (speakerType) => {
    const voices = availableVoices;
    if (voices.length === 0) return null;

    // If user selected a specific voice, use that
    if (selectedVoiceIndex >= 0 && selectedVoiceIndex < voices.length) {
      return voices[selectedVoiceIndex];
    }

    // For neural voice IDs, get gender from neural voice list (backend or fallback)
    let voiceTypeNeeded = 'female';
    const neuralInfo = getNeuralVoicesForUI().find(v => v.id === speakerType);
    if (neuralInfo) {
      voiceTypeNeeded = neuralInfo.gender;
      const langPrefix = neuralInfo.lang?.split('-')[0] || 'en';
      const langMatch = voices.find(v => v.lang.toLowerCase().startsWith(langPrefix) && 
        v.name.toLowerCase().includes(neuralInfo.gender === 'male' ? 'guy' : 'jenny'));
      if (langMatch) return langMatch;
    } else {
      voiceTypeNeeded = ttsSpeakerGender || 'female';
    }
    const ageRange = '25-45';

    // Comprehensive voice database (largest and most accurate)
    const voiceDB = {
      female: [
        // Microsoft voices
        'zira', 'heera', 'hazel', 'susan', 'catherine', 'helena', 'anna', 'maria',
        'jenny', 'aria', 'sara', 'cortana', 'eva',
        // Google voices (achhi achhi)
        'samantha', 'victoria', 'karen', 'moira', 'tessa', 'fiona', 'female',
        'hi-in-wavenet-a', 'hi-in-wavenet-b', 'hi-in-wavenet-c', 'hi-in-wavenet-d',
        'en-in-wavenet-a', 'en-in-wavenet-b', 'en-in-wavenet-c', 'en-in-wavenet-d',
        'en-us-wavenet-a', 'en-us-wavenet-b', 'en-us-wavenet-c', 'en-us-wavenet-d',
        'en-gb-wavenet-a', 'en-gb-wavenet-b', 'en-gb-wavenet-c',
        'hi-in-standard-a', 'hi-in-standard-b', 'en-in-standard-a', 'en-in-standard-b',
        // Amazon Polly style
        'joanna', 'salli', 'kimberly', 'kendra', 'ivy', 'nicole', 'emma', 'amy',
        // Indian voices
        'priya', 'aditi', 'raveena', 'veena', 'lekha', 'neerja', 'swara', 'shreya',
        'kavya', 'divya', 'ananya', 'meera', 'pooja', 'neha', 'anjali',
        // Generic
        'woman', 'girl', 'lady', 'princess', 'belle', 'alice', 'sarah', 'emily',
        'chloe', 'sophie', 'olivia', 'mia', 'natasha', 'ava', 'allison', 'lisa',
        'jessica', 'rachel', 'monica', 'heather', 'kate', 'vicki', 'agnes', 'kathy'
      ],
      male: [
        // Microsoft voices
        'david', 'mark', 'james', 'daniel', 'george', 'richard', 'ryan', 'guy',
        'sean', 'christopher', 'ravi',
        // Google voices (achhi achhi)
        'alex', 'fred', 'tom', 'matthew', 'brian', 'male',
        'hi-in-wavenet-a', 'en-in-wavenet-a', 'en-us-wavenet-a', 'en-gb-wavenet-a',
        // Amazon Polly style
        'joey', 'justin', 'kevin', 'matthew', 'russell', 'brian',
        // Indian voices
        'rishi', 'hemant', 'raj', 'amit', 'vijay', 'suresh', 'arun', 'vikram',
        'arjun', 'karan', 'rohit', 'sanjay', 'deepak',
        // Generic
        'man', 'boy', 'thomas', 'william', 'michael', 'john', 'robert', 'charles',
        'andrew', 'paul', 'bruce', 'eric', 'greg', 'stephen', 'peter', 'roger',
        'ralph', 'albert', 'junior', 'carlos', 'diego', 'yannick', 'liam', 'noah'
      ],
      premium: [
        'neural', 'natural', 'premium', 'enhanced', 'hd', 'online', 'cloud',
        'wavenet', 'studio', 'news', 'assistant', 'journey', 'multilingual'
      ],
      kid: ['ivy', 'junior', 'child', 'kid', 'young', 'teen'],
      old: ['senior', 'elderly', 'grandpa', 'grandma', 'old', 'mature']
    };

    // Score each voice with advanced algorithm
    const scoredVoices = voices.map(voice => {
      let score = 0;
      const nameLower = voice.name.toLowerCase();
      const langLower = voice.lang.toLowerCase();
      
      // 1. Premium/Neural voice bonus (highest priority)
      if (voiceDB.premium.some(k => nameLower.includes(k))) {
        score += 200;
      }
      
      // 2. Microsoft/Google brand bonus (Google achhi voices)
      if (nameLower.includes('google')) score += 85;
      else if (nameLower.includes('microsoft')) score += 75;
      
      // 3. Gender matching (critical)
      const isFemaleVoice = voiceDB.female.some(k => nameLower.includes(k));
      const isMaleVoice = voiceDB.male.some(k => nameLower.includes(k));
      
      if (voiceTypeNeeded === 'male') {
        if (isMaleVoice) score += 150;
        if (isFemaleVoice) score -= 200; // Strong penalty
      } else if (voiceTypeNeeded === 'female') {
        if (isFemaleVoice) score += 150;
        if (isMaleVoice) score -= 200; // Strong penalty
      } else if (voiceTypeNeeded === 'neutral') {
        // Kids/babies - prefer female voices with pitch adjustment
        if (isFemaleVoice) score += 50;
        if (voiceDB.kid.some(k => nameLower.includes(k))) score += 100;
      }
      
      // 4. Age matching
      if (ageRange && ageRange.includes('60+')) {
        if (voiceDB.old.some(k => nameLower.includes(k))) score += 50;
      } else if (ageRange && (ageRange.includes('5-10') || ageRange.includes('2-5'))) {
        if (voiceDB.kid.some(k => nameLower.includes(k))) score += 100;
      }
      
      // 5. Language preference (Indian voices preferred)
      if (langLower.includes('hi-in') || langLower.includes('hi_in')) {
        score += 100; // Hindi highest
      } else if (langLower.includes('en-in') || langLower.includes('en_in')) {
        score += 80; // Indian English
      } else if (langLower.includes('en-us')) {
        score += 40;
      } else if (langLower.includes('en-gb')) {
        score += 35;
      } else if (langLower.includes('en')) {
        score += 20;
      }
      
      return { voice, score, isMale: isMaleVoice, isFemale: isFemaleVoice };
    });

    // Sort by score (highest first)
    scoredVoices.sort((a, b) => b.score - a.score);
    
    // Return best matching voice
    if (scoredVoices.length > 0) {
      const best = scoredVoices[0];
      console.log(`Voice matched for ${speakerType}: ${best.voice.name} (score: ${best.score})`);
      return best.voice;
    }

    // Ultimate fallback
    return voices[0];
  };

  // Apply mood preset
  const applyMood = (moodId) => {
    setTtsMood(moodId);
    const preset = moodPresets[moodId];
    if (preset) {
      setTtsRate(preset.rate);
      setTtsPitch(preset.pitch);
    }
  };

  // Advanced Voice Engine - Get final voice settings (gender + mood + effect)
  const getFinalVoiceSettings = useCallback(() => {
    const effect = audioEffects[ttsEffect] || audioEffects.none;
    const quality = voiceQualityModes[voiceQualityMode] || voiceQualityModes.balanced;
    const gender = genderModifiers[ttsSpeakerGender] || genderModifiers.female;
    const sel = getNeuralVoicesForUI().find(v => v.id === ttsSpeaker);
    
    // Base: mood (ttsRate/ttsPitch set by applyMood), then gender, then effect
    let pitch = ttsPitch * gender.pitchMod * effect.pitchMod;
    let rate = ttsRate * gender.rateMod * effect.rateMod;
    
    // Apply quality variations if any (Natural/Balanced/Expressive)
    if (quality.pitchVariation) pitch *= (1 + quality.pitchVariation);
    if (quality.rateVariation) rate *= (1 + quality.rateVariation);
    
    pitch = Math.min(2, Math.max(0.1, pitch));
    rate = Math.min(10, Math.max(0.1, rate));
    
    const moodLabel = (moodPresets[ttsMood] || moodPresets.normal).label;
    
    // Volume: gender base + effect impact (if any) + quality boost for 'clear'
    let volume = gender.volumeMod || 1.0;
    if (voiceQualityMode === 'clear') volume *= 1.2; // 20% boost for clarity
    
    return { 
      rate, 
      pitch, 
      volume,
      speaker: sel?.label || ttsSpeaker,
      mood: moodLabel,
      effect: effect.label,
      quality: quality.label
    };
  }, [ttsEffect, voiceQualityMode, ttsSpeakerGender, ttsSpeaker, ttsPitch, ttsRate, ttsMood]);


  // Advanced TTS Preview with all settings
  const previewTTS = () => {
    const textToSpeak = ttsPreviewText || (excelData.length > 0 && excelData[0] && excelData[0][ttsColumn]) || "Hello, this is a preview of the voice.";
    if (!textToSpeak || !String(textToSpeak).trim()) {
      alert("Please enter preview text or upload Excel data.");
      return;
    }
    
    // Cancel any ongoing speech
    window.speechSynthesis.cancel();
    
    // Create utterance with advanced settings
    const utterance = new SpeechSynthesisUtterance(textToSpeak.toString());
    
    // Select best matching browser voice for the selected speaker
    const voice = getVoiceForSpeaker(ttsSpeaker);
    const isBackendVoice = backendVoices.some(v => v.id === ttsSpeaker);
    if (voice) {
      utterance.voice = voice;
      const bv = backendVoices.find(v => v.id === ttsSpeaker);
      if (isBackendVoice) {
        setLogs(`Preview: ${voice.name} (browser ${bv?.gender || ''} voice) | Final will use: ${bv?.label || ttsSpeaker} (Neural)`);
      } else {
        setLogs(`Using voice: ${voice.name} (${voice.lang})`);
      }
    }
    
    // Apply all voice settings (mood + effect already computed)
    const settings = getFinalVoiceSettings();
    utterance.rate = settings.rate;
    utterance.pitch = settings.pitch;
    utterance.volume = settings.volume || 1.0;
    
    // Log settings for debugging
    console.log('TTS Settings:', {
      speaker: settings.speaker,
      mood: settings.mood,
      effect: settings.effect,
      quality: settings.quality,
      pitch: settings.pitch.toFixed(3),
      rate: settings.rate.toFixed(3)
    });
    
    // Event handlers for better UX
    utterance.onstart = () => setLogs('Speaking...');
    utterance.onend = () => setLogs('Preview complete.');
    utterance.onerror = (e) => setLogs(`Error: ${e.error}`);
    
    window.speechSynthesis.speak(utterance);
  };

  // Generate single audio from text with advanced voice settings
  const generateAudioFromText = (text, index) => {
    return new Promise((resolve, reject) => {
      try {
        const utterance = new SpeechSynthesisUtterance(text.toString());
        const voice = getVoiceForSpeaker(ttsSpeaker);
        if (voice) utterance.voice = voice;
        
        // Use advanced voice engine settings
        const settings = getFinalVoiceSettings();
        utterance.rate = settings.rate;
        utterance.pitch = settings.pitch;
        utterance.volume = 0;

        // Create audio context for recording
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const dest = audioCtx.createMediaStreamDestination();
        
        // Create oscillator for audio capture workaround
        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        gainNode.gain.value = 0; // Silent
        oscillator.connect(gainNode);
        gainNode.connect(dest);
        oscillator.start();

        const mediaRecorder = new MediaRecorder(dest.stream, {
          mimeType: 'audio/webm;codecs=opus',
          audioBitsPerSecond: ttsQuality
        });

        const chunks = [];
        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };

        mediaRecorder.onstop = () => {
          oscillator.stop();
          audioCtx.close();
          const blob = new Blob(chunks, { type: 'audio/mp3' });
          resolve({ blob, index, text: text.toString().substring(0, 30) + '...' });
        };

        utterance.onstart = () => {
          mediaRecorder.start();
        };

        utterance.onend = () => {
          setTimeout(() => {
            if (mediaRecorder.state !== 'inactive') {
              mediaRecorder.stop();
            }
          }, 100);
        };

        utterance.onerror = (e) => {
          oscillator.stop();
          audioCtx.close();
          reject(new Error('TTS Error: ' + e.error));
        };

        window.speechSynthesis.speak(utterance);

        // Timeout safety
        setTimeout(() => {
          if (mediaRecorder.state !== 'inactive') {
            window.speechSynthesis.cancel();
            mediaRecorder.stop();
          }
        }, 60000);

      } catch (error) {
        reject(error);
      }
    });
  };

  const {
    STT_LANGUAGES,
    sttTranscribeSingle,
    sttTranscribeAll,
    sttApplyResult,
    sttApplyAll,
    sttDownloadFile,
    sttDownloadAllTXT,
    sttDownloadAllSRT,
    sttClearAll,
  } = useSTT({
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
  });

  const {
    generateAllTTS,
    addGeneratedAudioToVoiceLibrary,
    addAllGeneratedToVoiceLibrary,
    downloadSingleAudio,
    downloadAllTTSAudios,
  } = useTTS({
    api,
    excelData,
    ttsMode,
    ttsSelectedRows,
    ttsColumn,
    ttsSpeaker,
    getFinalVoiceSettings,
    generatedAudios,
    setTtsGenerating,
    setTtsProgress,
    setGeneratedAudios,
    setLogs,
    setServerJobId,
    setServerProcessing,
    setServerProgress,
    setServerJobType,
    setVoiceFiles,
    voiceQualityMode,
  });

  // ============================================================================
  // ULTRA-ADVANCED VIDEO PROCESSOR - Perfect Sync, Zero Stutter
  // Uses: OfflineAudioContext for pre-mixed audio, precise frame timing
  // ============================================================================
  
  // Decode audio file to AudioBuffer
  const decodeAudioFile = async (file) => {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const tempCtx = new (window.AudioContext || window.webkitAudioContext)();
      const buffer = await tempCtx.decodeAudioData(arrayBuffer);
      await tempCtx.close();
      return buffer;
    } catch (e) {
      return null;
    }
  };

  // Extract audio from video file
  const extractVideoAudio = async (videoFile) => {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.muted = true;
      video.volume = 0;
      video.playsInline = true;
      const url = URL.createObjectURL(videoFile);
      video.src = url;
      
      video.onloadedmetadata = async () => {
        try {
          const duration = video.duration;
          if (!duration || !isFinite(duration)) {
            URL.revokeObjectURL(url);
            resolve(null);
            return;
          }

          // Try to decode video as audio
          const arrayBuffer = await videoFile.arrayBuffer();
          const tempCtx = new (window.AudioContext || window.webkitAudioContext)();
          try {
            const buffer = await tempCtx.decodeAudioData(arrayBuffer);
            await tempCtx.close();
            URL.revokeObjectURL(url);
            resolve(buffer);
          } catch (e) {
            await tempCtx.close();
            URL.revokeObjectURL(url);
            resolve(null);
          }
        } catch (e) {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      
      video.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      
      video.load();
      setTimeout(() => resolve(null), 10000);
    });
  };

  // Mix audio buffers offline with volume control
  const mixAudioBuffers = async (buffers, volumes, targetDuration, sampleRate = 48000) => {
    const numChannels = 2;
    const length = Math.ceil(targetDuration * sampleRate);
    const offlineCtx = new OfflineAudioContext(numChannels, length, sampleRate);

    buffers.forEach((buffer, idx) => {
      if (!buffer) return;
      const source = offlineCtx.createBufferSource();
      source.buffer = buffer;
      const gain = offlineCtx.createGain();
      gain.gain.value = volumes[idx] ?? 1;
      source.connect(gain);
      gain.connect(offlineCtx.destination);
      source.start(0);
    });

    return await offlineCtx.startRendering();
  };

  // Convert AudioBuffer to WAV Blob
  const audioBufferToWavBlob = (buffer) => {
    const numChannels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const format = 1; // PCM
    const bitDepth = 16;
    const bytesPerSample = bitDepth / 8;
    const blockAlign = numChannels * bytesPerSample;
    
    const samples = buffer.length;
    const dataSize = samples * blockAlign;
    const arrayBuffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(arrayBuffer);
    
    // WAV header
    const writeString = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };
    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, format, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitDepth, true);
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);
    
    // Interleave and write samples
    const channels = [];
    for (let i = 0; i < numChannels; i++) channels.push(buffer.getChannelData(i));
    
    let offset = 44;
    for (let i = 0; i < samples; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const sample = Math.max(-1, Math.min(1, channels[ch][i] || 0));
        view.setInt16(offset, sample * 0x7FFF, true);
        offset += 2;
      }
    }
    
    return new Blob([arrayBuffer], { type: 'audio/wav' });
  };

  // Main video processor (videoFile can be null - background + overlays + logo only, duration from audio)
  // imageFile: optional - when provided, use image as full background, output ratio = image ratio, ignore video layer
  const processOneVideo = async (videoFileOrFiles, voiceFile, musicFile, rowData, cfg, imageFile, onJobProgress, cachedAudio) => {
    const cleanup = [];
    const add = fn => cleanup.push(fn);
    const runCleanup = () => cleanup.forEach(fn => { try { fn(); } catch(e){} });

    const isMultiVideo = Array.isArray(videoFileOrFiles) && videoFileOrFiles.length > 1;
    const videoFile = isMultiVideo ? null : (Array.isArray(videoFileOrFiles) ? videoFileOrFiles[0] : videoFileOrFiles);
    const multiVideoFiles = isMultiVideo ? videoFileOrFiles : [];

    try {
      let width, height;
      let imageEl = null;

      if (imageFile) {
        imageEl = document.createElement('img');
        imageEl.crossOrigin = 'anonymous';
        const imageUrl = URL.createObjectURL(imageFile);
        add(() => URL.revokeObjectURL(imageUrl));
        await new Promise((resolve, reject) => {
          imageEl.onload = () => {
            const w = imageEl.naturalWidth || imageEl.width || 1080;
            const h = imageEl.naturalHeight || imageEl.height || 1920;
            const makeEven = (n) => Math.max(2, Math.round(n / 2) * 2);
            width = makeEven(Math.max(1, Math.min(4096, w)));
            height = makeEven(Math.max(1, Math.min(4096, h)));
            resolve();
          };
          imageEl.onerror = reject;
          imageEl.src = imageUrl;
          setTimeout(resolve, 10000);
        });
      } else {
        const dims = getEffectiveDimensions(cfg.video.aspectRatio);
        width = dims.width;
        height = dims.height;
      }

      const fps = cfg.video.useSourceFps ? 30 : (parseInt(cfg.video.fps) || 30);
      const opacity = cfg.video.opacity ?? 1;
      const videoVol = (cfg.video.volumeEnabled !== false) ? (cfg.video.volume ?? 1) : 0;
      const voiceVol = (cfg.audio.volumeEnabled !== false) ? (cfg.audio.volume ?? 0.5) : 0;
      const musicVol = (cfg.audio.volumeEnabled !== false) ? (cfg.audio.musicVolume ?? 0.3) : 0;
      const progressCb = onJobProgress || ((pct) => setCurrentVideoProgress(pct));

      let video = null;
      let videoDuration = 0;
      let multiVideoEls = [];
      let multiVideoDurations = [];
      let totalMultiVideoDuration = 0;

      if (isMultiVideo && !imageFile) {
        for (const vf of multiVideoFiles) {
          const vel = document.createElement('video');
          Object.assign(vel, { playsInline: true, crossOrigin: 'anonymous', preload: 'auto', muted: true, volume: 0, playbackRate: 1.0 });
          const vUrl = URL.createObjectURL(vf);
          add(() => URL.revokeObjectURL(vUrl));
          add(() => { vel.pause(); vel.src = ''; vel.load(); });
          vel.src = vUrl;
          await new Promise((resolve, reject) => {
            vel.oncanplaythrough = resolve;
            vel.onerror = () => reject(new Error('Multi-video load failed'));
            vel.load();
            setTimeout(resolve, 15000);
          });
          const dur = vel.duration;
          if (!dur || !isFinite(dur) || dur <= 0) throw new Error('Invalid multi-video duration');
          multiVideoEls.push(vel);
          multiVideoDurations.push(dur);
          totalMultiVideoDuration += dur;
        }
        video = multiVideoEls[0];
        videoDuration = totalMultiVideoDuration;
      } else if (videoFile && !imageFile) {
        video = document.createElement('video');
        Object.assign(video, { 
          playsInline: true, 
          crossOrigin: 'anonymous', 
          preload: 'auto', 
          muted: true, 
          volume: 0,
          playbackRate: 1.0
        });
        const videoUrl = URL.createObjectURL(videoFile);
        add(() => URL.revokeObjectURL(videoUrl));
        add(() => { video.pause(); video.src = ''; video.load(); });
        video.src = videoUrl;

        await new Promise((resolve, reject) => {
          video.oncanplaythrough = resolve;
          video.onerror = () => reject(new Error('Video load failed'));
          video.load();
          setTimeout(resolve, 15000);
        });

        videoDuration = video.duration;
        if (!videoDuration || !isFinite(videoDuration) || videoDuration <= 0) {
          throw new Error('Invalid video duration');
        }
      }

      let voiceBuffer = null, musicBuffer = null;
      let voiceDuration = 0, musicDuration = 0;
      if (cachedAudio?.voice) {
        voiceBuffer = cachedAudio.voice;
      } else if (voiceFile) {
        voiceBuffer = await decodeAudioFile(voiceFile);
      }
      if (voiceBuffer) voiceDuration = voiceBuffer.duration;
      if (cachedAudio?.music) {
        musicBuffer = cachedAudio.music;
      } else if (musicFile) {
        musicBuffer = await decodeAudioFile(musicFile);
      }
      if (musicBuffer) musicDuration = musicBuffer.duration;

      const maxAudioDuration = [voiceDuration, musicDuration].filter((d) => d > 0).reduce((a, b) => Math.max(a, b), 0);
      const mediaDuration = isMultiVideo ? totalMultiVideoDuration : (videoFile ? videoDuration : 0);
      // Longest wins: if voice/music is longer than video, loop video; if video is longer, keep video length.
      const baseDuration = Math.max(
        maxAudioDuration || 0,
        mediaDuration || 0,
        imageFile ? 5 : 5
      );
      const exportSpeed = Math.max(0.25, Math.min(4, Number(cfg.video?.exportSpeed) || 1));
      const finalDuration = baseDuration / exportSpeed;
      
      const firstVideoFile = isMultiVideo ? multiVideoFiles[0] : videoFile;
      const videoAudioBuffer = firstVideoFile ? await extractVideoAudio(firstVideoFile) : null;

      let mixedBuffer = null;
      if (videoAudioBuffer || voiceBuffer || musicBuffer) {
        mixedBuffer = await mixAudioBuffers(
          [videoAudioBuffer, voiceBuffer, musicBuffer],
          [videoVol, voiceVol, musicVol],
          finalDuration,
          getExportAudioSampleRate()
        );
      }

      // ========== PHASE 5: Setup canvas ==========
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // ========== PHASE 7b: Preload background image/video if needed ==========
      let bgImageEl = null;
      let bgVideoEl = null;
      const bg = cfg.background;
      if (bg?.type === 'image' && bg.images?.length > 0) {
        const idx = bg.imageVideoMode === 'first' ? 0 : (Math.floor(Math.random() * bg.images.length));
        const url = bg.images[idx]?.url;
        if (url) {
          bgImageEl = document.createElement('img');
          bgImageEl.crossOrigin = 'anonymous';
          await new Promise((res, rej) => {
            bgImageEl.onload = res;
            bgImageEl.onerror = rej;
            bgImageEl.src = url;
            setTimeout(res, 5000);
          });
        }
      } else if (bg?.type === 'video' && bg.videos?.length > 0) {
        const idx = bg.imageVideoMode === 'first' ? 0 : (Math.floor(Math.random() * bg.videos.length));
        const url = bg.videos[idx]?.url;
        if (url) {
          bgVideoEl = document.createElement('video');
          bgVideoEl.muted = true;
          bgVideoEl.playsInline = true;
          bgVideoEl.loop = true;
          await new Promise((res, rej) => {
            bgVideoEl.oncanplaythrough = res;
            bgVideoEl.onerror = rej;
            bgVideoEl.src = url;
            bgVideoEl.load();
            setTimeout(res, 5000);
          });
          bgVideoEl.play().catch(() => {});
          add(() => { bgVideoEl.pause(); bgVideoEl.src = ''; });
        }
      }

      // ========== PHASE 8: Pre-render static background once ==========
      let staticBgCanvas = null;
      const hasStaticBg = (imageEl || (bg?.type !== 'video' && !video && !bgVideoEl));
      if (hasStaticBg) {
        staticBgCanvas = document.createElement('canvas');
        staticBgCanvas.width = width;
        staticBgCanvas.height = height;
        const bgCtx = staticBgCanvas.getContext('2d', { alpha: false });
        bgCtx.fillStyle = '#000000';
        bgCtx.fillRect(0, 0, width, height);
        if (imageEl) {
          const iw = imageEl.naturalWidth || imageEl.width || width;
          const ih = imageEl.naturalHeight || imageEl.height || height;
          if (iw && ih) {
            const sc = Math.max(width / iw, height / ih);
            bgCtx.drawImage(imageEl, (width - iw * sc) / 2, (height - ih * sc) / 2, iw * sc, ih * sc);
          }
        } else {
          drawBackground(bgCtx, width, height, cfg.background, { image: bgImageEl, video: null });
        }
      }

      let lastGoodFrame = null;
      const drawFrame = (currentTime = 0, contentDuration = finalDuration ?? 1) => {
        if (staticBgCanvas) {
          ctx.drawImage(staticBgCanvas, 0, 0);
        } else {
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, width, height);
          drawBackground(ctx, width, height, cfg.background, { image: bgImageEl, video: bgVideoEl });
          if (video) {
            if (video.readyState >= 2) {
              ctx.globalAlpha = opacity;
              // Always use "contain" for the uploaded main video to avoid WhatsApp re-cropping.
              drawVideoContain(
                ctx,
                video,
                width,
                height,
                cfg.video?.zoomScale ?? 1,
              );
              ctx.globalAlpha = 1;
              if (!lastGoodFrame) {
                lastGoodFrame = document.createElement('canvas');
                lastGoodFrame.width = width;
                lastGoodFrame.height = height;
              }
              lastGoodFrame.getContext('2d').drawImage(canvas, 0, 0);
            } else if (lastGoodFrame) {
              ctx.drawImage(lastGoodFrame, 0, 0);
            }
          }
        }
        drawOverlays(ctx, width, height, rowData, currentTime, contentDuration, cfg);
        drawLogo(ctx, width, height);
      };

      // ========== PHASE 6: Encode video — WebCodecs MP4 (primary) or MediaRecorder (fallback) ==========
      const webCodecsOk = await checkWebCodecsMP4();
      if (webCodecsOk) {
        try {
          const safeSeek = async (el, timeSec, timeoutMs = 1500) => {
            if (!el) return;
            try {
              await Promise.race([
                seekVideoTo(el, timeSec),
                new Promise((res) => setTimeout(res, timeoutMs)),
              ]);
            } catch {
              // ignore seek errors; we'll draw lastGoodFrame / next frame
            }
          };

          const blob = await createMP4FromFrames({
            canvas, fps,
            duration: finalDuration,
            renderFrame: async (t) => {
              const contentT = t * exportSpeed;
              if (isMultiVideo && multiVideoEls.length > 0) {
                let cumDur = 0;
                let activeIdx = multiVideoEls.length - 1;
                for (let mv = 0; mv < multiVideoDurations.length; mv++) {
                  if (contentT < cumDur + multiVideoDurations[mv]) { activeIdx = mv; break; }
                  cumDur += multiVideoDurations[mv];
                }
                video = multiVideoEls[activeIdx];
                const localTime = Math.min(contentT - cumDur, multiVideoDurations[activeIdx] - 0.01);
                await safeSeek(video, Math.max(0, localTime));
                let waitCount = 0;
                while (video.readyState < 2 && waitCount < 20) {
                  await new Promise(r => setTimeout(r, 15));
                  waitCount++;
                }
              } else if (video) {
                const vt = baseDuration > videoDuration ? (contentT % videoDuration) : Math.min(contentT, videoDuration - 0.01);
                await safeSeek(video, vt);
                let waitCount = 0;
                while (video.readyState < 2 && waitCount < 20) {
                  await new Promise(r => setTimeout(r, 15));
                  waitCount++;
                }
              }
              if (bgVideoEl) {
                await safeSeek(bgVideoEl, contentT % (bgVideoEl.duration || 1), 1200);
                let waitCount = 0;
                while (bgVideoEl.readyState < 2 && waitCount < 10) {
                  await new Promise(r => setTimeout(r, 15));
                  waitCount++;
                }
              }
              drawFrame(contentT, baseDuration);
            },
            mixedBuffer,
            videoBitrate: getExportVideoBitrate(),
            audioBitrate: getExportAudioBitrate(),
            audioChannels: getExportAudioChannels(),
            audioSampleRate: getExportAudioSampleRate(),
            onProgress: progressCb
          });
          if (isMultiVideo) multiVideoEls.forEach(v => v.pause());
          else if (video) video.pause();
          runCleanup();
          if (blob.size === 0) throw new Error('Empty video output');
          return { blob, extension: 'mp4' };
        } catch (wcErr) {
          console.warn('WebCodecs encoding failed, using MediaRecorder fallback:', wcErr);
        }
      }

      // Fallback: MediaRecorder
      const actx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: getExportAudioSampleRate() });
      add(() => actx.close().catch(() => {}));
      if (actx.state === 'suspended') await actx.resume();
      const dest = actx.createMediaStreamDestination();

      let audioSource = null;
      let silenceSource = null;
      if (mixedBuffer) {
        audioSource = actx.createBufferSource();
        audioSource.buffer = mixedBuffer;
        audioSource.connect(dest);
        const silentBuf = actx.createBuffer(getExportAudioChannels(), actx.sampleRate * 0.5, actx.sampleRate);
        silenceSource = actx.createBufferSource();
        silenceSource.buffer = silentBuf;
        silenceSource.loop = true;
        silenceSource.connect(dest);
        add(() => { try { audioSource?.stop(); silenceSource?.stop(); } catch(e){} });
      }

      const canvasStream = canvas.captureStream(fps);
      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...dest.stream.getAudioTracks()
      ]);

      const { mimeType, extension } = getVideoMimeForFormat(cfg.video?.format || 'mp4');
      // If user requested MP4 but MediaRecorder doesn't support MP4 in this browser,
      // block fallback so we don't produce WebM that many apps mark unsupported.
      if ((cfg.video?.format || 'mp4') === 'mp4' && extension !== 'mp4') {
        throw new Error('MP4 export is not supported in this browser (MediaRecorder fallback only supports WebM). Please use WebCodecs-capable browser or switch export format.');
      }
      // Clamp bitrates for smoother playback (esp. MediaRecorder outputs)
      const mrVideoBps = Math.min(getExportVideoBitrate(), 8_000_000);
      const mrAudioBps = Math.min(getExportAudioBitrate(), 256_000);
      const recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: mrVideoBps,
        audioBitsPerSecond: mrAudioBps
      });

      const chunks = [];
      recorder.ondataavailable = (e) => {
        if (e.data?.size > 0) chunks.push(e.data);
      };

      const startTime = performance.now();
      const getCurrentTime = () => {
        const elapsed = (performance.now() - startTime) / 1000;
        if (!video || imageEl) return Math.min(elapsed, finalDuration ?? 1);
        if (finalDuration > videoDuration) return Math.min(elapsed, finalDuration);
        return video.currentTime;
      };

      return new Promise((resolve, reject) => {
        const recordingDone = new Promise(r => { 
          recorder.onstop = r; 
          recorder.onerror = (e) => { console.error('Recorder error:', e); r(); };
        });

        recorder.start(250);

        if (video) {
          video.currentTime = 0;
          if (finalDuration > videoDuration) video.loop = true;
        }

        if (audioSource) {
          audioSource.start(0);
          if (silenceSource) silenceSource.start(finalDuration);
        }
        if (video) video.play().catch(() => {});

        const frameInterval = 1000 / fps;
        let frameCount = 0;
        const totalFrames = Math.ceil(finalDuration * fps);
        let stopped = false;
        let frameLoopId;

        const processNextFrame = () => {
          if (stopped) return;
          const currentTime = getCurrentTime();
          drawFrame(currentTime);
          frameCount++;
          progressCb(Math.min(100, Math.round((currentTime / finalDuration) * 100)));
          if (currentTime >= finalDuration - 0.05 || frameCount >= totalFrames) {
            stopped = true;
            drawFrame(currentTime);
            if (silenceSource) try { silenceSource.stop(); } catch(e) {}
            setTimeout(() => {
              if (video) video.pause();
              setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop(); }, 100);
            }, 50);
            return;
          }
          frameLoopId = setTimeout(processNextFrame, frameInterval);
        };
        frameLoopId = setTimeout(processNextFrame, frameInterval);
        add(() => clearTimeout(frameLoopId));

        const safetyTimeout = setTimeout(() => {
          if (!stopped) {
            stopped = true;
            if (video) video.pause();
            if (recorder.state !== 'inactive') recorder.stop();
          }
        }, (finalDuration + 10) * 1000);

        recordingDone.then(async () => {
          clearTimeout(safetyTimeout);
          runCleanup();

          let blob = new Blob(chunks, { type: mimeType || 'video/webm' });
          if (blob.size === 0) {
            reject(new Error('Empty video output'));
            return;
          }
          if (extension === 'webm' && finalDuration > 0) {
            try { blob = await fixWebmDuration(blob, finalDuration * 1000, { logger: false }); } catch(e) { /* ignore */ }
          }
          resolve({ blob, extension });
        });
      });

    } catch (err) {
      runCleanup();
      throw err;
    }
  };

  // Image-only processor: same canvas container as video — fixed aspect ratio, image fitted inside, text in container.
  const processOneImage = async (imageFile, rowData, cfg) => {
    const ratio = cfg.imageAspectRatio || cfg.video?.aspectRatio || '1080x1920';
    const dims = getAspectRatioDimensions(ratio);
    const w = dims.width;
    const h = dims.height;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2d context failed');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    canvas.width = w;
    canvas.height = h;

    if (imageFile) {
      const url = URL.createObjectURL(imageFile);
      try {
        const img = document.createElement('img');
        await new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('Image load timeout')), 15000);
          img.onload = () => { clearTimeout(t); resolve(); };
          img.onerror = () => { clearTimeout(t); reject(new Error('Image load failed')); };
          img.src = url;
        });
        // Fit image inside container (same as video canvas) — contain, letterbox if needed
        const iw = img.naturalWidth || w;
        const ih = img.naturalHeight || h;
        const scale = Math.min(w / iw, h / ih);
        const sw = iw * scale;
        const sh = ih * scale;
        const sx = (w - sw) / 2;
        const sy = (h - sh) / 2;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, iw, ih, sx, sy, sw, sh);
      } finally {
        URL.revokeObjectURL(url);
      }
    } else {
      drawBackground(ctx, w, h, cfg.background, { image: backgroundImageRef.current, video: backgroundVideoRef.current });
    }

    const safeRowData = Array.isArray(rowData)
      ? rowData.map((c) => (c != null ? String(c) : ''))
      : [String(rowData ?? '')];
    try {
      drawOverlays(ctx, w, h, safeRowData, 0, 1, cfg);
      drawLogo(ctx, w, h);
    } catch (overlayErr) {
      throw new Error(`Overlay error: ${overlayErr?.message || overlayErr}`);
    }

    const fmt = (cfg.imageFormat || 'png').toLowerCase();
    const mimeMap = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', webp: 'image/webp' };
    const extMap = { png: 'png', jpeg: 'jpg', jpg: 'jpg', webp: 'webp' };
    let mime = mimeMap[fmt] || 'image/png';
    let ext = extMap[fmt] || 'png';
    const quality = (fmt === 'jpeg' || fmt === 'jpg' || fmt === 'webp') ? 0.92 : undefined;

    const result = await new Promise((resolve, reject) => {
      const tryBlob = (m, q, extOut) => {
        canvas.toBlob(
          (b) => {
            if (b) resolve({ blob: b, extension: extOut });
            else if (m === 'image/webp') {
              canvas.toBlob((b2) => {
                if (b2) resolve({ blob: b2, extension: 'png' });
                else reject(new Error('Image export failed - try PNG format in Settings'));
              }, 'image/png', 0.92);
            } else {
              reject(new Error('Image export failed'));
            }
          },
          m,
          q
        );
      };
      tryBlob(mime, quality, ext);
    });

    return result;
  };

  // Combine multiple images into 1 video - each image shown for imageSlideDurationSec, crossfade transition
  const processCombinedImagesToVideo = async (imageFilesArr, durationPerImage, rowData, cfg, onProgress, voiceFile, musicFile, cachedAudio) => {
    if (!imageFilesArr || imageFilesArr.length === 0) throw new Error('No images to combine');
    const fps = cfg.video?.useSourceFps ? 30 : (parseInt(cfg.video?.fps) || 30);
    const transitionSec = 0.3;

    const voiceVol = (cfg.audio?.volumeEnabled !== false) ? (cfg.audio?.volume ?? 0.5) : 0;
    const musicVol = (cfg.audio?.volumeEnabled !== false) ? (cfg.audio?.musicVolume ?? 0.3) : 0;

    let voiceBuffer = cachedAudio?.voice || null;
    let musicBuffer = cachedAudio?.music || null;
    if (!voiceBuffer && voiceFile) voiceBuffer = await decodeAudioFile(voiceFile);
    if (!musicBuffer && musicFile) musicBuffer = await decodeAudioFile(musicFile);

    const voiceDur = voiceBuffer ? voiceBuffer.duration : 0;
    const musicDur = musicBuffer ? musicBuffer.duration : 0;
    const maxAudioDur = Math.max(voiceDur, musicDur);
    const slideshowDur = imageFilesArr.length * durationPerImage;
    const baseDuration = maxAudioDur > 0 ? Math.max(maxAudioDur, slideshowDur) : slideshowDur;
    const exportSpeed = Math.max(0.25, Math.min(4, Number(cfg.video?.exportSpeed) || 1));
    const totalDuration = baseDuration / exportSpeed;

    let mixedBuffer = null;
    if (voiceBuffer || musicBuffer) {
      mixedBuffer = await mixAudioBuffers(
        [null, voiceBuffer, musicBuffer],
        [0, voiceVol, musicVol],
        baseDuration,
        getExportAudioSampleRate()
      );
    }

    const loadedImages = [];
    for (const f of imageFilesArr) {
      const img = document.createElement('img');
      img.crossOrigin = 'anonymous';
      const url = URL.createObjectURL(f);
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Image load timeout')), 15000);
        img.onload = () => { clearTimeout(t); URL.revokeObjectURL(url); resolve(); };
        img.onerror = () => { clearTimeout(t); URL.revokeObjectURL(url); reject(new Error('Image load failed')); };
        img.src = url;
      });
      loadedImages.push(img);
    }

    const actualDurPerImage = baseDuration / loadedImages.length;

    const first = loadedImages[0];
    const makeEven = (n) => Math.max(2, Math.round(n / 2) * 2);
    const w = makeEven(Math.max(1, Math.min(4096, first.naturalWidth || first.width || 1080)));
    const h = makeEven(Math.max(1, Math.min(4096, first.naturalHeight || first.height || 1920)));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const safeRowData = Array.isArray(rowData) ? rowData.map(c => String(c ?? '')) : [String(rowData ?? '')];

    const drawFrame = (currentTime) => {
      const idx = Math.min(Math.floor(currentTime / actualDurPerImage), loadedImages.length - 1);
      const tInSlot = currentTime - idx * actualDurPerImage;
      const nextIdx = Math.min(idx + 1, loadedImages.length - 1);
      const isTransition = tInSlot < transitionSec && idx !== loadedImages.length - 1;
      const alpha = isTransition ? 1 - tInSlot / transitionSec : 1;

      const drawImg = (imgEl, a) => {
        const iw = imgEl.naturalWidth || imgEl.width || w;
        const ih = imgEl.naturalHeight || imgEl.height || h;
        if (iw && ih) {
          const scale = Math.max(w / iw, h / ih);
          const sw = iw * scale, sh = ih * scale;
          const sx = (w - sw) / 2, sy = (h - sh) / 2;
          ctx.globalAlpha = a;
          ctx.drawImage(imgEl, sx, sy, sw, sh);
          ctx.globalAlpha = 1;
        }
      };

      drawImg(loadedImages[idx], 1);
      if (isTransition) drawImg(loadedImages[nextIdx], 1 - alpha);

      drawOverlays(ctx, w, h, safeRowData, currentTime, baseDuration, cfg);
      drawLogo(ctx, w, h);
    };

    const progressCb = onProgress || ((pct) => setCurrentVideoProgress(pct));

    const webCodecsOk = await checkWebCodecsMP4();
    if (webCodecsOk) {
      try {
        const blob = await createMP4FromFrames({
          canvas, fps,
          duration: totalDuration,
          renderFrame: async (t) => drawFrame(t * exportSpeed),
          mixedBuffer,
          videoBitrate: getExportVideoBitrate(),
          audioBitrate: getExportAudioBitrate(),
          audioChannels: getExportAudioChannels(),
          audioSampleRate: getExportAudioSampleRate(),
          onProgress: progressCb
        });
        if (blob.size === 0) throw new Error('Empty video');
        return { blob, extension: 'mp4' };
      } catch (e) {
        console.warn('WebCodecs failed for image video, using MediaRecorder:', e);
      }
    }

    // Fallback: MediaRecorder
    const actx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: getExportAudioSampleRate() });
    if (actx.state === 'suspended') await actx.resume();
    const dest = actx.createMediaStreamDestination();
    const silentBuf = actx.createBuffer(getExportAudioChannels(), actx.sampleRate * Math.ceil(totalDuration + 1), actx.sampleRate);
    const silenceSource = actx.createBufferSource();
    silenceSource.buffer = silentBuf;
    silenceSource.connect(dest);
    silenceSource.start(0);

    const canvasStream = canvas.captureStream(fps);
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...dest.stream.getAudioTracks()
    ]);

    const { mimeType, extension } = getVideoMimeForFormat(cfg.video?.format || 'mp4');
    // If user requested MP4 but MediaRecorder doesn't support MP4, avoid producing WebM.
    if ((cfg.video?.format || 'mp4') === 'mp4' && extension !== 'mp4') {
      throw new Error('MP4 export is not supported in this browser (MediaRecorder fallback only supports WebM). Please use WebCodecs-capable browser or switch export format.');
    }
    const chunks = [];
    // Clamp bitrates for smoother playback (esp. MediaRecorder outputs)
    const mrVideoBps = Math.min(getExportVideoBitrate(), 8_000_000);
    const mrAudioBps = Math.min(getExportAudioBitrate(), 256_000);
    const recorder = new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: mrVideoBps, audioBitsPerSecond: mrAudioBps });
    recorder.ondataavailable = (e) => { if (e.data?.size > 0) chunks.push(e.data); };

    const startTime = performance.now();
    return new Promise((resolve, reject) => {
      recorder.onstop = async () => {
        actx.close().catch(() => {});
        let blob = new Blob(chunks, { type: mimeType || 'video/webm' });
        if (blob.size === 0) { reject(new Error('Empty video')); return; }
        if (extension === 'webm' && totalDuration > 0) {
          try { blob = await fixWebmDuration(blob, totalDuration * 1000, { logger: false }); } catch(e) { /* ignore */ }
        }
        resolve({ blob, extension });
      };
      recorder.onerror = (e) => reject(e.error || new Error('Recorder failed'));
    recorder.start(250);

      const frameInterval = 1000 / fps;
      let frameId;
      const loop = () => {
        const elapsed = (performance.now() - startTime) / 1000;
        if (elapsed >= totalDuration - 0.05) {
          drawFrame(baseDuration, baseDuration);
          recorder.stop();
          return;
        }
        drawFrame(elapsed * exportSpeed, baseDuration);
        setCurrentVideoProgress(Math.min(100, Math.round((elapsed / totalDuration) * 100)));
        frameId = setTimeout(loop, frameInterval);
      };
      frameId = setTimeout(loop, frameInterval);
      setTimeout(() => {
        clearTimeout(frameId);
        if (recorder.state !== 'inactive') recorder.stop();
      }, (totalDuration + 5) * 1000);
    });
  };

  const {
    startProcessing,
    startImageProcessing,
    handleStopProcessing,
    handlePauseProcessing,
  } = useVideoPipeline({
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
    processOneImage,
    getNextImageIndex,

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

  useServerJobPolling({
    api,
    serverJobId,
    setServerProgress,
    setServerProcessing,
    setServerJobId,
    setGeneratedAudios,
    setProcessedVideos,
    setFinished,
    setLogs,
  });

  async function tryBackendProcessing(type, buildFormData) {
    if (!config?.serverProcessingEnabled) return false;

    // Map type to backend feature key
    const featureMap = { video: 'video', slideshow: 'video', image: 'image_generate', audio_extract: 'audio_extract', thumbnail: 'thumbnails', merge: 'video_merge' };
    const featureKey = featureMap[type];

    // Skip if backend doesn't support this feature (serverless/Vercel)
    if (backendCapabilities) {
      const supported = backendCapabilities.features?.[featureKey];
      if (!supported) {
        console.log(`Backend doesn't support "${type}" (serverless mode), using browser processing`);
        return false;
      }
    }

    try {
      const fd = buildFormData();
      let apiCall;
      if (type === 'video') apiCall = api.processVideoOnServer(fd);
      else if (type === 'slideshow') apiCall = api.processSlideshowOnServer(fd);
      else if (type === 'image') apiCall = api.generateImagesOnServer(fd);
      else if (type === 'audio_extract') apiCall = api.extractAudioOnServer(fd);
      else if (type === 'thumbnail') apiCall = api.extractThumbnailsOnServer(fd);
      else if (type === 'merge') apiCall = api.mergeVideosOnServer(fd);
      else return false;
      const { jobId } = await apiCall;
      setServerJobId(jobId);
      setServerProcessing(true);
      setServerProgress(0);
      setServerJobType(type);
      setLogs(`Processing on server...`);
      return true;
    } catch (e) {
      console.log(`Backend ${type} failed, using browser:`, e?.message);
      return false;
    }
  }

  async function tryBackendTTS(texts, speaker, rate, pitch) {
    try {
      const { jobId } = await api.generateTTSOnServer({ texts, speaker, rate, pitch });
      setServerJobId(jobId);
      setServerProcessing(true);
      setServerProgress(0);
      setServerJobType('tts');
      setLogs(`TTS generating on server...`);
      return true;
    } catch (e) {
      console.log('Backend TTS unavailable, using browser:', e?.message);
      return false;
    }
  }

  // `startProcessing` is provided by `useVideoPipeline`

  // Audio extraction helpers + batch handlers are provided by `pipeline/audioExtraction`

  // Video Merging - merge videos in batches with transitions (sequence order)
  const mergeVideosInBatches = async (batchSize, transitionId) => {
    return mergeVideosInBatchesImpl({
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
    });
  };

  // Batch audio extraction with progress tracking
  const handleBatchExtractAudio = async () => {
    return handleBatchExtractAudioImpl({
      videos,
      tryBackendProcessing,
      setBatchExtracting,
      setProgress,
      setExtractedAudios,
      setLogs,
      audioExtractionQuality,
    });
  };

  const downloadExtractedAudio = (url, filename) => downloadExtractedAudioImpl(url, filename);

  const downloadAllExtractedAudios = async () => {
    return downloadAllExtractedAudiosImpl({ extractedAudios, setLogs });
  };

  const clearExtractedAudios = () => {
    return clearExtractedAudiosImpl({ extractedAudios, setExtractedAudios, setLogs });
  };

  // Extract thumbnail from video (full resolution, same ratio as video)
  const extractThumbnailFromVideo = (videoFile, format, quality) => {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'metadata';
      const url = URL.createObjectURL(videoFile);
      video.src = url;

      video.onloadeddata = () => {
        video.currentTime = 0.5;
      };
      video.onseeked = () => {
        try {
          const w = video.videoWidth;
          const h = video.videoHeight;
          if (!w || !h) {
            URL.revokeObjectURL(url);
            reject(new Error('Video dimensions not available'));
            return;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(video, 0, 0, w, h);
          const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
          const q = format === 'png' ? undefined : quality;
          canvas.toBlob(
            (blob) => {
              URL.revokeObjectURL(url);
              video.remove();
              if (blob) resolve(blob);
              else reject(new Error('Failed to create blob'));
            },
            mime,
            q
          );
        } catch (e) {
          URL.revokeObjectURL(url);
          video.remove();
          reject(e);
        }
      };
      video.onerror = () => {
        URL.revokeObjectURL(url);
        video.remove();
        reject(new Error('Video load failed'));
      };
    });
  };

  const handleBatchExtractThumbnails = async () => {
    if (videos.length === 0) {
      alert("Please add videos from the Upload tab first.");
      return;
    }

    const ok = await tryBackendProcessing('thumbnail', () => {
      const fd = new FormData();
      videos.forEach(v => fd.append('videos', v instanceof File ? v : (v.file || v)));
      fd.append('format', thumbnailFormat || 'png');
      return fd;
    });
    if (ok) return;

    setThumbnailExtracting(true);
    setThumbnailProgress(0);
    setExtractedThumbnails([]);
    const newThumbnails = [];
    const ext = thumbnailFormat === 'png' ? 'png' : thumbnailFormat === 'webp' ? 'webp' : 'jpg';
    try {
      for (let i = 0; i < videos.length; i++) {
        const file = videos[i];
        const imageName = `${i + 1}.${ext}`; // Numeric sequence: 1.png, 2.png, ...
        setLogs(`Extracting thumbnail ${i + 1}/${videos.length}: ${file.name}`);
        try {
          const blob = await extractThumbnailFromVideo(file, thumbnailFormat, thumbnailQuality);
          const url = URL.createObjectURL(blob);
          newThumbnails.push({
            id: Date.now() + i,
            name: imageName,
            url,
            blob,
            videoName: file.name
          });
          setExtractedThumbnails([...newThumbnails]);
        } catch (err) {
          console.error(`Thumbnail failed ${file.name}:`, err);
          setLogs(`Failed: ${file.name}`);
        }
        setThumbnailProgress(Math.round(((i + 1) / videos.length) * 100));
      }
      setLogs(`Done! ${newThumbnails.length} thumbnails extracted.`);
    } catch (e) {
      setLogs("Error: " + (e.message || e));
    } finally {
      setThumbnailExtracting(false);
    }
  };

  const downloadThumbnail = (url, name) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const downloadAllThumbnailsAsZip = async () => {
    if (extractedThumbnails.length === 0) return;
    setLogs("Creating ZIP...");
    try {
      const zip = new window.JSZip();
      const folderName = (thumbnailFolderName || 'video_thumbnails').trim().replace(/[/\\?*:|"]/g, '_') || 'video_thumbnails';
      const folder = zip.folder(folderName);
      for (const t of extractedThumbnails) {
        folder.file(t.name, t.blob);
      }
      const content = await zip.generateAsync({ type: "blob" });
      window.saveAs(content, `${folderName}.zip`);
      setLogs("ZIP downloaded!");
    } catch (e) {
      setLogs("ZIP error: " + (e.message || e));
    }
  };

  const clearThumbnails = () => {
    extractedThumbnails.forEach(t => URL.revokeObjectURL(t.url));
    setExtractedThumbnails([]);
    setLogs("Thumbnails cleared.");
  };

  // `startImageProcessing`, `handleStopProcessing`, `handlePauseProcessing` are provided by `useVideoPipeline`

  const fonts = [
    'Arial', 'Arial Black', 'Verdana', 'Tahoma', 'Trebuchet MS',
    'Times New Roman', 'Georgia', 'Garamond', 'Palatino',
    'Courier New', 'Lucida Console', 'Monaco',
    'Impact', 'Comic Sans MS', 'Brush Script MT',
    'Segoe UI', 'Roboto', 'Open Sans', 'Helvetica'
  ];

  const isLoggedIn = !!(user || api.isLoggedIn());
  const isAdmin = user?.role === 'admin';

  const handleLogin = async (e) => {
    if (e) e.preventDefault();
    if (!authEmail || !authPassword) { setLoginError('Email and password are required'); return; }
    setLoginLoading(true);
    setLoginError('');
    try {
      const d = await api.login(authEmail, authPassword);
      setUser(d.user);
      autoSavePresetSkipFirstRef.current = true; // so auto-save does not run immediately after login
      setActiveTab('upload');
      setAuthPassword('');
      setLoginError('');
      setTimeout(() => loadUserPresets(), 500);
    } catch (e) {
      setLoginError(e?.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoginLoading(false);
    }
  };

  const loadUserPresets = async () => {
    if (!user) return;
    setPresetLoading(true);
    try {
      const list = await api.getUserPresets();
      setUserPresets(Array.isArray(list) ? list : []);
    } catch (e) {
      console.warn('Failed to load presets:', e);
    } finally {
      setPresetLoading(false);
    }
  };

  const collectCurrentSettings = () => ({
    config: JSON.parse(JSON.stringify(config)),
    videoMode,
    audioMode,
    imageMode,
    imageBatchSize,
    videoBatchSize,
    voiceBatchSize,
    musicBatchSize,
    excelRowsPerVideo,
    excelFrameMode,
    imageCombineMode,
    imageSlideDurationSec,
  });

  const applyPresetSettings = (settings) => {
    if (!settings) return;
    if (settings.config) {
      setConfig(prev => {
        const merged = { ...prev };
        if (settings.config.video) merged.video = { ...prev.video, ...settings.config.video };
        if (settings.config.audio) merged.audio = { ...prev.audio, ...settings.config.audio };
        if (settings.config.background) merged.background = { ...prev.background, ...settings.config.background };
        if (settings.config.overlays) merged.overlays = settings.config.overlays;
        if (settings.config.contentMode) merged.contentMode = settings.config.contentMode;
        if (settings.config.imageAspectRatio) merged.imageAspectRatio = settings.config.imageAspectRatio;
        if (settings.config.imageFormat) merged.imageFormat = settings.config.imageFormat;
        if (settings.config.parallelJobs != null) merged.parallelJobs = settings.config.parallelJobs;
        if (settings.config.autoDownload != null) merged.autoDownload = settings.config.autoDownload;
        return merged;
      });
    }
    if (settings.videoMode) setVideoMode(settings.videoMode);
    if (settings.audioMode) setAudioMode(settings.audioMode);
    if (settings.imageMode) setImageMode(settings.imageMode);
    if (settings.imageBatchSize != null) setImageBatchSize(String(settings.imageBatchSize));
    if (settings.videoBatchSize != null) setVideoBatchSize(String(settings.videoBatchSize));
    if (settings.voiceBatchSize != null) setVoiceBatchSize(String(settings.voiceBatchSize));
    if (settings.musicBatchSize != null) setMusicBatchSize(String(settings.musicBatchSize));
    if (settings.excelRowsPerVideo != null) setExcelRowsPerVideo(String(settings.excelRowsPerVideo));
    if (settings.excelFrameMode) setExcelFrameMode(settings.excelFrameMode);
    if (settings.imageCombineMode != null) setImageCombineMode(settings.imageCombineMode);
    if (settings.imageSlideDurationSec != null) setImageSlideDurationSec(settings.imageSlideDurationSec);
  };

  const saveCurrentPreset = async () => {
    if (!presetName.trim()) { setLogs('Please enter a preset name.'); return; }
    setPresetSaving(true);
    try {
      const settings = collectCurrentSettings();
      await api.saveUserPreset(presetName.trim(), settings);
      setLogs(`Preset "${presetName.trim()}" saved successfully.`);
      setPresetName('');
      await loadUserPresets();
    } catch (e) {
      setLogs('Error saving preset: ' + (e?.message || e));
    } finally {
      setPresetSaving(false);
    }
  };

  const deleteUserPreset = async (id, name) => {
    try {
      await api.deleteUserPreset(id);
      setUserPresets(prev => prev.filter(p => p._id !== id));
      setLogs(`Preset "${name}" deleted.`);
    } catch (e) {
      setLogs('Error deleting preset: ' + (e?.message || e));
    }
  };

  // Auto-save current settings to "Current" preset whenever user changes any option (Text tab, Settings, etc.)
  useEffect(() => {
    if (!user) return;
    if (autoSavePresetSkipFirstRef.current) {
      autoSavePresetSkipFirstRef.current = false;
      return;
    }
    if (autoSavePresetTimerRef.current) clearTimeout(autoSavePresetTimerRef.current);
    autoSavePresetTimerRef.current = setTimeout(async () => {
      autoSavePresetTimerRef.current = null;
      try {
        const settings = collectCurrentSettings();
        const list = await api.getUserPresets().catch(() => []);
        const existing = (Array.isArray(list) ? list : []).find(p => p.name === AUTO_SAVE_PRESET_NAME);
        if (existing) {
          await api.updateUserPreset(existing._id, { settings });
        } else {
          await api.saveUserPreset(AUTO_SAVE_PRESET_NAME, settings);
        }
        await loadUserPresets();
      } catch (e) {
        console.warn('Auto-save preset failed:', e);
      }
    }, 1500);
    return () => {
      if (autoSavePresetTimerRef.current) clearTimeout(autoSavePresetTimerRef.current);
    };
  }, [
    user,
    config,
    videoMode,
    audioMode,
    imageMode,
    imageBatchSize,
    videoBatchSize,
    voiceBatchSize,
    musicBatchSize,
    excelRowsPerVideo,
    excelFrameMode,
    imageCombineMode,
    imageSlideDurationSec,
  ]);

  const loadAdminData = async () => {
    setAdminLoading(true);
    try {
      const [usersData, statsData] = await Promise.all([api.adminGetUsers(), api.adminGetStats()]);
      setAdminUsers(usersData.users || []);
      setAdminStats(statsData);
    } catch (e) {
      setLogs('Admin error: ' + (e?.message || e));
    } finally {
      setAdminLoading(false);
    }
  };

  const adminCreateUser = async () => {
    if (!adminNewEmail || !adminNewPassword) { setLogs('Email and password required'); return; }
    setAdminLoading(true);
    try {
      await api.adminCreateUser(adminNewEmail, adminNewPassword, adminNewName, adminNewRole);
      setAdminNewEmail(''); setAdminNewPassword(''); setAdminNewName(''); setAdminNewRole('user');
      await loadAdminData();
      setLogs('User created successfully');
    } catch (e) {
      setLogs('Create error: ' + (e?.message || e));
    } finally {
      setAdminLoading(false);
    }
  };

  const adminToggleActive = async (userId, currentActive) => {
    try {
      await api.adminUpdateUser(userId, { active: !currentActive });
      await loadAdminData();
    } catch (e) { setLogs('Update error: ' + (e?.message || e)); }
  };

  const adminSaveEdit = async (userId) => {
    try {
      await api.adminUpdateUser(userId, adminEditData);
      setAdminEditId(null); setAdminEditData({});
      await loadAdminData();
      setLogs('User updated');
    } catch (e) { setLogs('Update error: ' + (e?.message || e)); }
  };

  const adminDeleteUser = async (userId) => {
    if (!confirm('Are you sure you want to delete this user?')) return;
    try {
      await api.adminDeleteUser(userId);
      await loadAdminData();
      setLogs('User deleted');
    } catch (e) { setLogs('Delete error: ' + (e?.message || e)); }
  };

  if (!isLoggedIn) {
    return (
      <LoginScreen
        authEmail={authEmail}
        setAuthEmail={setAuthEmail}
        authPassword={authPassword}
        setAuthPassword={setAuthPassword}
        handleLogin={handleLogin}
        loginError={loginError}
        loginLoading={loginLoading}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#06080f] text-white font-sans antialiased relative overflow-x-hidden">
      {/* Background ambience - richer with multiple layers */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 right-[10%] w-[700px] h-[700px] bg-indigo-600/[0.035] rounded-full blur-[120px]"></div>
        <div className="absolute top-[40%] -left-40 w-[500px] h-[500px] bg-violet-600/[0.03] rounded-full blur-[100px]"></div>
        <div className="absolute bottom-[10%] right-[20%] w-[400px] h-[400px] bg-cyan-500/[0.02] rounded-full blur-[100px]"></div>
      </div>

      <div className="relative z-10 max-w-[1440px] mx-auto">

        <AppHeader
          videosCount={videos.length}
          excelRowsCount={excelData.length}
          processedCount={processedVideos.length}
          voiceFilesCount={voiceFiles.length}
          musicFilesCount={musicFiles.length}
          processing={processing}
          finished={finished}
          libsLoaded={libsLoaded}
          startProcessing={startProcessing}
          isAdmin={isAdmin}
          onOpenAdmin={() => { setShowAdminPanel(true); loadAdminData(); }}
          userLabel={user?.name || user?.email || api.getUser()?.email || 'User'}
          userInitial={(user?.name || user?.email || 'U')[0].toUpperCase()}
          onLogout={() => { api.logout(); setUser(null); setProjects([]); setUserPresets([]); setActiveTab('upload'); setShowAdminPanel(false); }}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
        />

        <div className="p-2 sm:p-4 md:p-5 grid grid-cols-1 lg:grid-cols-12 gap-3 md:gap-5">

          {/* LEFT: Controls - Tabbed */}
          <div className="lg:col-span-4 xl:col-span-3 space-y-3 lg:max-h-[calc(100vh-10rem)] lg:overflow-y-auto lg:pr-2 pb-8 custom-scrollbar">
            
            {/* Status Bar */}
            <div className="bg-gradient-to-r from-emerald-500/[0.06] to-cyan-500/[0.04] border border-emerald-500/10 p-2 sm:p-2.5 rounded-xl text-[10px] text-emerald-300/80 flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse flex-shrink-0 shadow-sm shadow-emerald-400/50"></div>
              <span className="font-medium">{libsLoaded ? 'All systems ready' : 'Loading...'}</span>
            </div>

            <TTSControls
              libsLoaded={libsLoaded}
              activeTab={activeTab}
              ttsMode={ttsMode}
              setTtsMode={setTtsMode}
              ttsColumn={ttsColumn}
              setTtsColumn={setTtsColumn}
              excelData={excelData}
              ttsSelectedRows={ttsSelectedRows}
              setTtsSelectedRows={setTtsSelectedRows}
              backendVoices={backendVoices}
              availableVoices={availableVoices}
              ttsSpeaker={ttsSpeaker}
              setTtsSpeaker={setTtsSpeaker}
              getNeuralVoiceCategoriesForUI={getNeuralVoiceCategoriesForUI}
              getNeuralVoicesForUI={getNeuralVoicesForUI}
              speakerGenderOptions={speakerGenderOptions}
              ttsSpeakerGender={ttsSpeakerGender}
              setTtsSpeakerGender={setTtsSpeakerGender}
              moodPresets={moodPresets}
              applyMood={applyMood}
              ttsMood={ttsMood}
              audioEffects={audioEffects}
              ttsEffect={ttsEffect}
              setTtsEffect={setTtsEffect}
              getFinalVoiceSettings={getFinalVoiceSettings}
              ttsRate={ttsRate}
              setTtsRate={setTtsRate}
              ttsPitch={ttsPitch}
              setTtsPitch={setTtsPitch}
              ttsPreviewText={ttsPreviewText}
              setTtsPreviewText={setTtsPreviewText}
              previewTTS={previewTTS}
              serverProcessing={serverProcessing}
              serverJobType={serverJobType}
              serverProgress={serverProgress}
              ttsProgress={ttsProgress}
              ttsGenerating={ttsGenerating}
              generateAllTTS={generateAllTTS}
              backendVoiceCategories={backendVoiceCategories}
              voiceAnalysis={voiceAnalysis}
              generatedAudios={generatedAudios}
              setGeneratedAudios={setGeneratedAudios}
              downloadSingleAudio={downloadSingleAudio}
              addGeneratedAudioToVoiceLibrary={addGeneratedAudioToVoiceLibrary}
              addAllGeneratedToVoiceLibrary={addAllGeneratedToVoiceLibrary}
              downloadAllTTSAudios={downloadAllTTSAudios}
              voiceQualityMode={voiceQualityMode}
              setVoiceQualityMode={setVoiceQualityMode}
              voiceQualityModes={voiceQualityModes}
            />

            <STTControls
              activeTab={activeTab}
              capabilitiesFetched={capabilitiesFetched}
              backendCapabilities={backendCapabilities}
              STT_LANGUAGES={STT_LANGUAGES}
              sttLanguage={sttLanguage}
              setSttLanguage={setSttLanguage}
              voiceFiles={voiceFiles}
              videos={videos}
              sttResults={sttResults}
              sttProcessing={sttProcessing}
              sttTranscribeSingle={sttTranscribeSingle}
              sttTranscribeAll={sttTranscribeAll}
              sttBatchJobId={sttBatchJobId}
              sttProgress={sttProgress}
              sttClearAll={sttClearAll}
              sttDownloadAllTXT={sttDownloadAllTXT}
              sttDownloadAllSRT={sttDownloadAllSRT}
              sttApplyAll={sttApplyAll}
              sttDownloadFile={sttDownloadFile}
              sttApplyResult={sttApplyResult}
            />

            <MoreFeaturesPanel
              activeTab={activeTab}
              videos={videos}
              VIDEO_MERGE_TRANSITIONS={VIDEO_MERGE_TRANSITIONS}
              mergedResults={mergedResults}
              videoMerging={videoMerging}
              mergeProgress={mergeProgress}
              mergeStartTime={mergeStartTime}
              mergeTimeTotal={mergeTimeTotal}
              formatTime={formatTime}
              mergeVideosInBatches={mergeVideosInBatches}
              audioExtractionQuality={audioExtractionQuality}
              setAudioExtractionQuality={setAudioExtractionQuality}
              handleBatchExtractAudio={handleBatchExtractAudio}
              batchExtracting={batchExtracting}
              progress={progress}
              extractedAudios={extractedAudios}
              addAllExtractedToVoice={addAllExtractedToVoice}
              addAllExtractedToMusic={addAllExtractedToMusic}
              downloadAllExtractedAudios={downloadAllExtractedAudios}
              clearExtractedAudios={clearExtractedAudios}
              downloadExtractedAudio={downloadExtractedAudio}
              thumbnailFolderName={thumbnailFolderName}
              setThumbnailFolderName={setThumbnailFolderName}
              thumbnailFormat={thumbnailFormat}
              setThumbnailFormat={setThumbnailFormat}
              thumbnailQuality={thumbnailQuality}
              setThumbnailQuality={setThumbnailQuality}
              thumbnailExtracting={thumbnailExtracting}
              thumbnailProgress={thumbnailProgress}
              handleBatchExtractThumbnails={handleBatchExtractThumbnails}
              extractedThumbnails={extractedThumbnails}
              downloadAllThumbnailsAsZip={downloadAllThumbnailsAsZip}
              clearThumbnails={clearThumbnails}
              downloadThumbnail={downloadThumbnail}
            />

            <UploadTab
              activeTab={activeTab}
              videos={videos}
              handleVideoUpload={handleVideoUpload}
              handleVideoFolderUpload={handleVideoFolderUpload}
              videoFolderInputRef={videoFolderInputRef}
              clearVideos={clearVideos}
              removeVideo={removeVideo}
              videoMode={videoMode}
              setVideoMode={setVideoMode}
              videoBatchSize={videoBatchSize}
              setVideoBatchSize={setVideoBatchSize}

              imageFiles={imageFiles}
              handleImageUpload={handleImageUpload}
              handleImageFolderUpload={handleImageFolderUpload}
              imageFolderInputRef={imageFolderInputRef}
              clearImages={clearImages}
              removeImageFile={removeImageFile}
              imageMode={imageMode}
              setImageMode={setImageMode}
              imageBatchSize={imageBatchSize}
              setImageBatchSize={setImageBatchSize}
              imageCombineMode={imageCombineMode}
              setImageCombineMode={setImageCombineMode}
              imageSlideDurationSec={imageSlideDurationSec}
              setImageSlideDurationSec={setImageSlideDurationSec}

              voiceFiles={voiceFiles}
              handleVoiceUpload={handleVoiceUpload}
              handleVoiceFolderUpload={handleVoiceFolderUpload}
              voiceFolderInputRef={voiceFolderInputRef}
              clearVoiceFiles={clearVoiceFiles}
              removeVoiceFile={removeVoiceFile}
              audioMode={audioMode}
              setAudioMode={setAudioMode}
              voiceBatchSize={voiceBatchSize}
              setVoiceBatchSize={setVoiceBatchSize}

              musicFiles={musicFiles}
              handleMusicUpload={handleMusicUpload}
              handleMusicFolderUpload={handleMusicFolderUpload}
              musicFolderInputRef={musicFolderInputRef}
              clearMusicFiles={clearMusicFiles}
              removeMusicFile={removeMusicFile}
              musicBatchSize={musicBatchSize}
              setMusicBatchSize={setMusicBatchSize}

              excelData={excelData}
              handleExcelUpload={handleExcelUpload}
              previewRowIndex={previewRowIndex}
              setPreviewRowIndex={setPreviewRowIndex}
            />

            <ProjectsPanel
              activeTab={activeTab}
              api={api}
              config={config}
              excelData={excelData}
              setExcelData={setExcelData}
              setPreviewRowIndex={setPreviewRowIndex}
              setConfig={setConfig}
              setLogs={setLogs}
              projects={projects}
              setProjects={setProjects}
              projectName={projectName}
              setProjectName={setProjectName}
              videos={videos}
              voiceFiles={voiceFiles}
              musicFiles={musicFiles}
            />

            <SettingsPanel
              activeTab={activeTab}
              isLoggedIn={isLoggedIn}
              userPresets={userPresets}
              presetName={presetName}
              setPresetName={setPresetName}
              saveCurrentPreset={saveCurrentPreset}
              presetSaving={presetSaving}
              presetLoading={presetLoading}
              applyPresetSettings={applyPresetSettings}
              setLogs={setLogs}
              collectCurrentSettings={collectCurrentSettings}
              api={api}
              loadUserPresets={loadUserPresets}
              deleteUserPreset={deleteUserPreset}

              logoFile={logoFile}
              logoEnabled={logoEnabled}
              setLogoEnabled={setLogoEnabled}
              handleLogoUpload={handleLogoUpload}
              logoPreview={logoPreview}
              removeLogo={removeLogo}
              logoPosition={logoPosition}
              setLogoPosition={setLogoPosition}
              logoSize={logoSize}
              setLogoSize={setLogoSize}
              logoOpacity={logoOpacity}
              setLogoOpacity={setLogoOpacity}
              logoPadding={logoPadding}
              setLogoPadding={setLogoPadding}

              videoMode={videoMode}
              setVideoMode={setVideoMode}
              audioMode={audioMode}
              setAudioMode={setAudioMode}
              imageMode={imageMode}
              setImageMode={setImageMode}
            />

            <RunControlsPanel
              processing={processing}
              finished={finished}
              libsLoaded={libsLoaded}
              logs={logs}
              progress={progress}
              estimatedTime={estimatedTime}
              parallelProgress={parallelProgress}
              config={config}
              zipFolderName={zipFolderName}
              setZipFolderName={setZipFolderName}
              serverProcessing={serverProcessing}
              serverProgress={serverProgress}
              serverJobType={serverJobType}
              startProcessing={startProcessing}
              startImageProcessing={startImageProcessing}
              handlePauseProcessing={handlePauseProcessing}
              handleStopProcessing={handleStopProcessing}
              isPaused={isPaused}
              setFinished={setFinished}
              excelData={excelData}
              imageFiles={imageFiles}
              videos={videos}
            />
          </div>

          {/* CENTER/RIGHT: Preview & Results */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-3">
          <PreviewAndResultsPanel
            excelData={excelData}
            previewRowIndex={previewRowIndex}
            setPreviewRowIndex={setPreviewRowIndex}
            previewCanvasRef={previewCanvasRef}
            estimatedExportDurationSec={estimatedExportDurationSec}
            config={config}
            imageFiles={imageFiles}
            videos={videos}
            voiceFiles={voiceFiles}
            musicFiles={musicFiles}
            togglePreviewPlay={togglePreviewPlay}
            isPreviewPlaying={isPreviewPlaying}
            getAspectRatioDimensions={getAspectRatioDimensions}
            getEffectiveDimensions={getEffectiveDimensions}
            processedVideos={processedVideos}
            finished={finished}
            downloadAllZip={downloadAllZip}
            downloadSingleVideo={downloadSingleVideo}
          />

            <GeneratedAudiosPanel
              generatedAudios={generatedAudios}
              addAllGeneratedToVoiceLibrary={addAllGeneratedToVoiceLibrary}
              downloadAllTTSAudios={downloadAllTTSAudios}
              addGeneratedAudioToVoiceLibrary={addGeneratedAudioToVoiceLibrary}
              downloadSingleAudio={downloadSingleAudio}
            />

            <SettingsOverlayGrid
              activeTab={activeTab}
              config={config}
              updateGlobalConfig={updateGlobalConfig}
              detectedVideoDims={detectedVideoDims}
              getAutoExportSettings={getAutoExportSettings}
              setConfig={setConfig}
              BACKGROUND_PATTERN_PRESETS={BACKGROUND_PATTERN_PRESETS}
              activeOverlayIndex={activeOverlayIndex}
              setActiveOverlayIndex={setActiveOverlayIndex}
              updateOverlayConfig={updateOverlayConfig}
              excelData={excelData}
              excelFrameMode={excelFrameMode}
              setExcelFrameMode={setExcelFrameMode}
              excelRowsPerVideo={excelRowsPerVideo}
              setExcelRowsPerVideo={setExcelRowsPerVideo}
              LINE_ANIM_MODES={LINE_ANIM_MODES}
              LINE_ANIM_EFFECTS={LINE_ANIM_EFFECTS}
              AUTO_PRESETS={AUTO_PRESETS}
              AUTO_PRESET_CATEGORIES={AUTO_PRESET_CATEGORIES}
              videos={videos}
              WORD_HIGHLIGHT_LINE_OPTIONS={WORD_HIGHLIGHT_LINE_OPTIONS}
              KINETIC_EFFECTS={KINETIC_EFFECTS}
              KINETIC_LOGIC_PRESETS={KINETIC_LOGIC_PRESETS}
              KINETIC_EXTRA_LOGIC={KINETIC_EXTRA_LOGIC}
              ANIMATION_PRESETS={ANIMATION_PRESETS}
              ANIMATION_LOGIC_PRESETS={ANIMATION_LOGIC_PRESETS}
              FONT_LOGIC_PRESETS={FONT_LOGIC_PRESETS}
              FONT_PRESETS={FONT_PRESETS}
              FONTS={FONTS}
              COLOR_PRESETS={COLOR_PRESETS}
              GRADIENT_PRESETS={GRADIENT_PRESETS}
              COLOR_LOGIC_PRESETS={COLOR_LOGIC_PRESETS}
              extractedPalette={extractedPalette}
              extractPaletteFromMedia={extractPaletteFromMedia}
              ICON_LOGIC_PRESETS={ICON_LOGIC_PRESETS}
              ICON_CATEGORIES={ICON_CATEGORIES}
              ICON_LIBRARY={ICON_LIBRARY}
              ELEMENT_LIBRARY={ELEMENT_LIBRARY}
              GRAPHIC_LIBRARY={GRAPHIC_LIBRARY}
              ICON_POSITION_PRESETS={ICON_POSITION_PRESETS}
              ICON_ANIMATION_PRESETS={ICON_ANIMATION_PRESETS}
              TEXT_BG_LOGIC_PRESETS={TEXT_BG_LOGIC_PRESETS}
              TEXT_BG_PATTERN_CATEGORIES={TEXT_BG_PATTERN_CATEGORIES}
              TEXT_BG_PATTERNS={TEXT_BG_PATTERNS}
              DOODLE_LOGIC_PRESETS={DOODLE_LOGIC_PRESETS}
              DOODLE_CATEGORIES={DOODLE_CATEGORIES}
              DOODLE_LIBRARY={DOODLE_LIBRARY}
              DOODLE_ANIMATION_PRESETS={DOODLE_ANIMATION_PRESETS}
              previewRowIndex={previewRowIndex}
            />

          </div>
        </div>

        <AdminPanelContainer
          show={showAdminPanel}
          isAdmin={isAdmin}
          onClose={() => setShowAdminPanel(false)}
          adminStats={adminStats}
          adminUsers={adminUsers}
          adminNewEmail={adminNewEmail}
          setAdminNewEmail={setAdminNewEmail}
          adminNewPassword={adminNewPassword}
          setAdminNewPassword={setAdminNewPassword}
          adminNewName={adminNewName}
          setAdminNewName={setAdminNewName}
          adminNewRole={adminNewRole}
          setAdminNewRole={setAdminNewRole}
          adminCreateUser={adminCreateUser}
          adminLoading={adminLoading}
          loadAdminData={loadAdminData}
          adminEditId={adminEditId}
          setAdminEditId={setAdminEditId}
          adminEditData={adminEditData}
          setAdminEditData={setAdminEditData}
          adminSaveEdit={adminSaveEdit}
          adminToggleActive={adminToggleActive}
          adminDeleteUser={adminDeleteUser}
        />

        {/* Hidden elements */}
        <div className="hidden">
          <video ref={extractionVideoRef} playsInline crossOrigin="anonymous" />
          <video ref={previewVideoRef} playsInline muted loop crossOrigin="anonymous" />
          <audio ref={previewAudioRef} />
        </div>
      </div>
    </div>
  );
};

export default App;
