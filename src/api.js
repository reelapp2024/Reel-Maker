/**
 * Backend API client - Video Text App
 * Base URL: VITE_API_URL (default http://localhost:3000 for dev)
 */
// Dev: use proxy ('' = same origin). Prod: set VITE_API_URL to backend URL
const BASE = import.meta.env.VITE_API_URL || ''

const getToken = () => localStorage.getItem('videoTextToken')
const setToken = (t) => { if (t) localStorage.setItem('videoTextToken', t); else localStorage.removeItem('videoTextToken') }

const headers = (json = true) => {
  const h = {}
  if (json) h['Content-Type'] = 'application/json'
  const t = getToken()
  if (t) h['Authorization'] = `Bearer ${t}`
  return h
}

const res = async (r) => {
  if (!r.ok) {
    const err = await r.json().catch(() => ({}))
    throw new Error(err.error || err.message || r.statusText)
  }
  return r.json().catch(() => ({}))
}

// ----- Auth -----
export const api = {
  async login(email, password) {
    const d = await res(await fetch(`${BASE}/api/auth/login`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ email, password })
    }))
    if (d.token) { setToken(d.token); if (d.user) localStorage.setItem('videoTextUser', JSON.stringify(d.user)) }
    return d
  },
  async signup(email, password, name = '') {
    const d = await res(await fetch(`${BASE}/api/auth/signup`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ email, password, name })
    }))
    if (d.token) { setToken(d.token); if (d.user) localStorage.setItem('videoTextUser', JSON.stringify(d.user)) }
    return d
  },
  logout() { setToken(null); localStorage.removeItem('videoTextUser') },
  getUser() {
    try { return JSON.parse(localStorage.getItem('videoTextUser') || 'null') } catch { return null }
  },
  isLoggedIn() { return !!getToken() },

  // ----- Capabilities -----
  async getCapabilities() {
    try {
      const r = await fetch(`${BASE}/api/capabilities`, { headers: headers(false) })
      if (!r.ok) return { serverless: true, features: {} }
      return r.json()
    } catch { return { serverless: true, features: {} } }
  },

  // ----- Presets -----
  async getPresets() {
    return res(await fetch(`${BASE}/api/presets`, { headers: headers(false) }))
  },
  async getTextPresets() {
    return res(await fetch(`${BASE}/api/presets/text`, { headers: headers(false) }))
  },
  async getBackgroundPresets() {
    return res(await fetch(`${BASE}/api/presets/background`, { headers: headers(false) }))
  },

  // ----- Projects -----
  async getProjects() {
    return res(await fetch(`${BASE}/api/projects`, { headers: headers(false) }))
  },
  async getProject(id) {
    return res(await fetch(`${BASE}/api/projects/${id}`, { headers: headers(false) }))
  },
  async saveProject(name, config, thumbnail) {
    return res(await fetch(`${BASE}/api/projects`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ name, config, thumbnail })
    }))
  },
  async updateProject(id, data) {
    return res(await fetch(`${BASE}/api/projects/${id}`, {
      method: 'PUT', headers: headers(), body: JSON.stringify(data)
    }))
  },
  async deleteProject(id) {
    return res(await fetch(`${BASE}/api/projects/${id}`, { method: 'DELETE', headers: headers() }))
  },

  // ----- User Presets -----
  async getUserPresets() {
    return res(await fetch(`${BASE}/api/user-presets`, { headers: headers() }))
  },
  async saveUserPreset(name, settings) {
    return res(await fetch(`${BASE}/api/user-presets`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ name, settings })
    }))
  },
  async updateUserPreset(id, data) {
    return res(await fetch(`${BASE}/api/user-presets/${id}`, {
      method: 'PUT', headers: headers(), body: JSON.stringify(data)
    }))
  },
  async deleteUserPreset(id) {
    return res(await fetch(`${BASE}/api/user-presets/${id}`, { method: 'DELETE', headers: headers() }))
  },

  // ----- Upload -----
  async uploadVideo(file) {
    const fd = new FormData()
    fd.append('file', file)
    return res(await fetch(`${BASE}/api/upload/video`, {
      method: 'POST', headers: { Authorization: getToken() ? `Bearer ${getToken()}` : '' }, body: fd
    }))
  },
  async uploadAudio(file) {
    const fd = new FormData()
    fd.append('file', file)
    return res(await fetch(`${BASE}/api/upload/audio`, {
      method: 'POST', headers: { Authorization: getToken() ? `Bearer ${getToken()}` : '' }, body: fd
    }))
  },

  // ----- Excel parse -----
  async parseExcel(file) {
    const fd = new FormData()
    fd.append('file', file)
    return res(await fetch(`${BASE}/api/excel/parse`, {
      method: 'POST', headers: { Authorization: getToken() ? `Bearer ${getToken()}` : '' }, body: fd
    }))
  },

  // ----- Analytics -----
  async track(action, payload = {}) {
    try {
      await fetch(`${BASE}/api/analytics`, {
        method: 'POST', headers: headers(), body: JSON.stringify({ action, payload })
      })
    } catch (_) {}
  },

  // ----- Export history -----
  async processVideoOnServer(formData) {
    const r = await fetch(`${BASE}/api/video/process`, {
      method: 'POST',
      headers: { Authorization: getToken() ? `Bearer ${getToken()}` : '' },
      body: formData,
    })
    if (!r.ok) {
      const err = await r.json().catch(() => ({}))
      throw new Error(err.error || r.statusText)
    }
    return r.json()
  },
  async processSlideshowOnServer(formData) {
    const r = await fetch(`${BASE}/api/video/slideshow`, {
      method: 'POST',
      headers: { Authorization: getToken() ? `Bearer ${getToken()}` : '' },
      body: formData,
    })
    if (!r.ok) {
      const err = await r.json().catch(() => ({}))
      throw new Error(err.error || r.statusText)
    }
    return r.json()
  },
  async getVideoJobStatus(jobId) {
    return res(await fetch(`${BASE}/api/video/job/${jobId}`, { headers: headers(false) }))
  },
  async logExport(projectId, format = 'mp4', duration = 0) {
    try {
      await fetch(`${BASE}/api/exports`, {
        method: 'POST', headers: headers(), body: JSON.stringify({ projectId, format, duration })
      })
    } catch (_) {}
  },

  async extractAudioOnServer(formData) {
    const r = await fetch(`${BASE}/api/audio/extract`, {
      method: 'POST',
      headers: { Authorization: getToken() ? `Bearer ${getToken()}` : '' },
      body: formData,
    })
    if (!r.ok) { const err = await r.json().catch(() => ({})); throw new Error(err.error || r.statusText) }
    return r.json()
  },

  async extractThumbnailsOnServer(formData) {
    const r = await fetch(`${BASE}/api/thumbnails/extract`, {
      method: 'POST',
      headers: { Authorization: getToken() ? `Bearer ${getToken()}` : '' },
      body: formData,
    })
    if (!r.ok) { const err = await r.json().catch(() => ({})); throw new Error(err.error || r.statusText) }
    return r.json()
  },

  async mergeVideosOnServer(formData) {
    const r = await fetch(`${BASE}/api/video/merge`, {
      method: 'POST',
      headers: { Authorization: getToken() ? `Bearer ${getToken()}` : '' },
      body: formData,
    })
    if (!r.ok) { const err = await r.json().catch(() => ({})); throw new Error(err.error || r.statusText) }
    return r.json()
  },

  async fetchTTSVoices() {
    return res(await fetch(`${BASE}/api/tts/generate/voices`, { headers: headers() }))
  },

  async generateTTSOnServer({ texts, speaker, rate, pitch, volume, quality, excelData, column, mode, rows }) {
    return res(await fetch(`${BASE}/api/tts/generate`, {
      method: 'POST', headers: headers(),
      body: JSON.stringify({ texts, speaker, rate, pitch, volume, quality, excelData, column, mode, rows })
    }))
  },

  async generateImagesOnServer(formData) {
    const r = await fetch(`${BASE}/api/images/generate`, {
      method: 'POST',
      headers: { Authorization: getToken() ? `Bearer ${getToken()}` : '' },
      body: formData,
    })
    if (!r.ok) { const err = await r.json().catch(() => ({})); throw new Error(err.error || r.statusText) }
    return r.json()
  },

  async transcribeFile(file, language = 'en', originalName = '') {
    if (!file || !(file instanceof Blob)) throw new Error('Invalid file')
    const fd = new FormData()
    const name = originalName || file.name || 'audio'
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : (file.type && file.type.startsWith('audio/') ? '.mp3' : '.mp4')
    fd.append('file', file, name.endsWith(ext) ? name : `audio${ext}`)
    fd.append('language', language)
    fd.append('originalName', name)
    const r = await fetch(`${BASE}/api/stt/transcribe`, { method: 'POST', body: fd })
    if (!r.ok) { const err = await r.json().catch(() => ({})); throw new Error(err.error || r.statusText) }
    return r.json()
  },

  async transcribeBatch(files, language = 'en', originalNames = []) {
    const fd = new FormData()
    const names = Array.isArray(originalNames) ? originalNames : []
    files.forEach((f, i) => {
      const name = names[i] || f?.name || `file_${i}`
      const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : (f?.type?.startsWith?.('audio/') ? '.mp3' : '.mp4')
      fd.append('files', f, name.endsWith(ext) ? name : `file_${i}${ext}`)
    })
    fd.append('language', language)
    fd.append('originalNames', JSON.stringify(names.length ? names : files.map((f, i) => f?.name || `file_${i}`)))
    const r = await fetch(`${BASE}/api/stt/transcribe-batch`, { method: 'POST', body: fd })
    if (!r.ok) { const err = await r.json().catch(() => ({})); throw new Error(err.error || r.statusText) }
    return r.json()
  },

  async getSTTJobStatus(jobId) {
    return res(await fetch(`${BASE}/api/stt/job/${jobId}`, { headers: headers(false) }))
  },

  // Admin
  async adminGetUsers() {
    return res(await fetch(`${BASE}/api/admin/users`, { headers: headers(false) }))
  },
  async adminCreateUser(email, password, name, role) {
    return res(await fetch(`${BASE}/api/admin/users`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ email, password, name, role })
    }))
  },
  async adminUpdateUser(id, data) {
    return res(await fetch(`${BASE}/api/admin/users/${id}`, {
      method: 'PUT', headers: headers(), body: JSON.stringify(data)
    }))
  },
  async adminDeleteUser(id) {
    return res(await fetch(`${BASE}/api/admin/users/${id}`, { method: 'DELETE', headers: headers() }))
  },
  async adminGetStats() {
    return res(await fetch(`${BASE}/api/admin/stats`, { headers: headers(false) }))
  },
}

export default api
