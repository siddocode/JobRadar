import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  FileText,
  Upload,
  Sparkles,
  Download,
  Save,
  RefreshCw,
  Edit3,
  Eye,
  Sliders,
  AlertTriangle,
  CheckCircle2,
  History,
  Trash2,
  User
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import DynamicCvDocument from './DynamicCvDocument';
import './CvStudioView.css';

async function triggerBlobDownload(res, fallbackName) {
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function CvStudioView({
  initialTailorJob = null,
  onClearInitialTailorJob,
  initialEditMode = false,
  onClearInitialEditMode
}) {
  const {
    isAuthenticated,
    openAuthModal,
    authFetch,
    candidateProfile,
    updateCandidateProfile,
    masterCv: globalMasterCv,
    setMasterCv: setGlobalMasterCv
  } = useAuth();

  const [studioTab, setStudioTab] = useState(initialTailorJob ? 'tailor' : 'master'); // 'master' | 'tailor' | 'preferences'
  const [loadingMaster, setLoadingMaster] = useState(false);
  const [masterCv, setMasterCv] = useState(globalMasterCv || null); // { dynamicCv, fileType, originalFileName, hasOriginalDocx, updatedAt }
  const [editableMaster, setEditableMaster] = useState(globalMasterCv?.dynamicCv || null);
  const [isEditingMaster, setIsEditingMaster] = useState(Boolean(initialEditMode));
  const [tailoredHistory, setTailoredHistory] = useState([]);
  const [aiConfigured, setAiConfigured] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [savingMaster, setSavingMaster] = useState(false);
  const [exportingFmt, setExportingFmt] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [banner, setBanner] = useState(null); // { type: 'success'|'error'|'info', text }

  // Quick Tailor state
  const [targetCompany, setTargetCompany] = useState(initialTailorJob?.company || '');
  const [targetTitle, setTargetTitle] = useState(initialTailorJob?.title || '');
  const [targetJd, setTargetJd] = useState('');
  const [targetJobId, setTargetJobId] = useState(initialTailorJob?._id || initialTailorJob?.sourceJobId || null);
  const [tailoring, setTailoring] = useState(false);
  const [tailorResult, setTailorResult] = useState(null);
  const [editableTailored, setEditableTailored] = useState(null);
  const [isEditingTailored, setIsEditingTailored] = useState(false);

  // Matching preferences state
  const [prefs, setPrefs] = useState({
    country: 'India',
    city: 'Bengaluru',
    hasUSWorkAuth: false,
    totalYearsExperience: 0,
    experienceMonths: 0,
    isFresher: true,
    targetRolesText: 'Software Engineer, Full-Stack Engineer',
    preferredLocationsText: 'Bengaluru, Hyderabad, Remote',
    minLpa: 12
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  const fileInputRef = useRef(null);

  // Open directly in Master CV edit mode when triggered from Discover Jobs / Job Modal "Edit"
  useEffect(() => {
    if (initialEditMode) {
      setStudioTab('master');
      setIsEditingMaster(true);
      if (onClearInitialEditMode) onClearInitialEditMode();
    }
  }, [initialEditMode, onClearInitialEditMode]);

  // Sync initialTailorJob when navigated from Discover Jobs / Modal
  useEffect(() => {
    if (initialTailorJob) {
      setStudioTab('tailor');
      setTargetCompany(initialTailorJob.company || '');
      setTargetTitle(initialTailorJob.title || '');
      setTargetJobId(initialTailorJob._id || initialTailorJob.sourceJobId || null);
      setTargetJd(initialTailorJob.descriptionHtml || '');
      setTailorResult(null);
      setEditableTailored(null);
      if (onClearInitialTailorJob) onClearInitialTailorJob();
    }
  }, [initialTailorJob, onClearInitialTailorJob]);

  // Sync preferences from candidateProfile
  useEffect(() => {
    if (!candidateProfile) return;
    const totalMos = candidateProfile.totalExperienceMonths ??
      ((Number(candidateProfile.totalYearsExperience) || 0) * 12 + (Number(candidateProfile.experienceMonths) || 0));
    setPrefs({
      country: candidateProfile.country && candidateProfile.country !== 'Unspecified' ? candidateProfile.country : 'India',
      city: candidateProfile.city || 'Bengaluru',
      hasUSWorkAuth: Boolean(candidateProfile.hasUSWorkAuth),
      totalYearsExperience: Math.floor(totalMos / 12),
      experienceMonths: totalMos % 12,
      isFresher: totalMos === 0,
      targetRolesText: Array.isArray(candidateProfile.targetRoles)
        ? candidateProfile.targetRoles.join(', ')
        : 'Software Engineer, Full-Stack Engineer',
      preferredLocationsText: Array.isArray(candidateProfile.preferredLocations)
        ? candidateProfile.preferredLocations.join(', ')
        : 'Bengaluru, Hyderabad, Remote',
      minLpa: candidateProfile.minLpa || 12
    });
  }, [candidateProfile]);

  const loadMasterCv = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingMaster(true);
    try {
      const res = await authFetch('/api/cv/master');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setMasterCv(data.masterCv);
        setGlobalMasterCv(data.masterCv || null);
        setEditableMaster(data.masterCv?.dynamicCv || null);
        setTailoredHistory(data.tailoredHistory || []);
        setAiConfigured(Boolean(data.aiConfigured));
      }
    } catch (err) {
      console.error('Failed to load Master CV:', err);
    } finally {
      setLoadingMaster(false);
    }
  }, [isAuthenticated, authFetch]);

  useEffect(() => {
    loadMasterCv();
  }, [loadMasterCv]);

  const handleUploadFile = async (file) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
      setBanner({ type: 'error', text: 'Please upload a PDF (.pdf) or Word (.docx) resume.' });
      return;
    }

    setUploading(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await authFetch('/api/cv/extract', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to extract resume.');
      }
      setMasterCv(data.masterCv);
      setGlobalMasterCv(data.masterCv);
      setEditableMaster(data.masterCv.dynamicCv);
      setAiConfigured(Boolean(data.aiConfigured));
      if (data.profile) {
        await updateCandidateProfile(data.profile);
      }
      setBanner({
        type: 'success',
        text: `Uploaded ${data.masterCv.originalFileName} (${data.masterCv.fileType}) — ${data.profile?.skills?.length || 0} skills & ${data.profile?.experienceDisplay || 'experience'} synced across JobRadar.`
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not process resume file.' });
    } finally {
      setUploading(false);
    }
  };

  const handleSaveMaster = async () => {
    if (!editableMaster) return;
    setSavingMaster(true);
    setBanner(null);
    try {
      const res = await authFetch('/api/cv/master', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dynamicCv: editableMaster })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to save Master CV');
      setMasterCv(data.masterCv);
      setGlobalMasterCv(data.masterCv);
      setEditableMaster(data.masterCv.dynamicCv);
      setIsEditingMaster(false);
      if (data.profile) {
        await updateCandidateProfile(data.profile);
      }
      setBanner({ type: 'success', text: 'Master CV saved and synced with JobRadar eligibility matcher.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setSavingMaster(false);
    }
  };

  const handleExport = async (cvData, format, company = '', jobTitle = '') => {
    if (!cvData) return;
    setExportingFmt(format);
    setBanner(null);
    try {
      const res = await authFetch('/api/cv/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dynamicCv: cvData, format, company, jobTitle })
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Export failed (${res.status})`);
      }
      const ext = format === 'docx' ? 'docx' : 'pdf';
      await triggerBlobDownload(res, `Resume_${company || 'Master'}.${ext}`);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Export failed.' });
    } finally {
      setExportingFmt(null);
    }
  };

  const handleTailorSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!editableMaster) {
      setBanner({ type: 'error', text: 'Upload your Master CV first before tailoring.' });
      setStudioTab('master');
      return;
    }
    if (!targetJobId && targetJd.trim().length < 15) {
      setBanner({ type: 'error', text: 'Paste a job description (at least 15 characters) to tailor your CV.' });
      return;
    }

    setTailoring(true);
    setBanner(null);
    try {
      const res = await authFetch('/api/cv/tailor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cv: editableMaster,
          jobId: targetJobId || undefined,
          company: targetCompany,
          jobTitle: targetTitle,
          jobDescription: targetJd
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Tailoring failed.');
      setTailorResult(data);
      setEditableTailored(data.tailoredCv);
      setIsEditingTailored(false);
      loadMasterCv(); // Refresh history
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setTailoring(false);
    }
  };

  const handleSavePreferences = async (e) => {
    e.preventDefault();
    setSavingPrefs(true);
    setBanner(null);
    try {
      const yrs = Math.max(0, parseInt(prefs.totalYearsExperience, 10) || 0);
      const mos = Math.max(0, Math.min(11, parseInt(prefs.experienceMonths, 10) || 0));
      const totalMos = yrs * 12 + mos;
      const isFresher = totalMos === 0;
      const experienceDisplay =
        totalMos === 0 ? 'Fresher (0 Exp)'
          : totalMos < 12 ? `${totalMos} Month${totalMos === 1 ? '' : 's'}`
            : mos === 0 ? `${yrs} Year${yrs === 1 ? '' : 's'}`
              : `${yrs} Yr${yrs > 1 ? 's' : ''} ${mos} Mos`;

      const updated = {
        ...(candidateProfile || {}),
        country: prefs.country,
        city: prefs.city,
        isIndiaResident: prefs.country.toLowerCase() === 'india',
        hasUSWorkAuth: Boolean(prefs.hasUSWorkAuth),
        totalYearsExperience: yrs,
        experienceMonths: mos,
        totalExperienceMonths: totalMos,
        experienceDisplay,
        isFresher,
        targetRoles: prefs.targetRolesText.split(',').map((s) => s.trim()).filter(Boolean),
        preferredLocations: prefs.preferredLocationsText.split(',').map((s) => s.trim()).filter(Boolean),
        minLpa: Number(prefs.minLpa) || 12,
        updatedAt: new Date().toISOString()
      };
      await updateCandidateProfile(updated);
      setBanner({ type: 'success', text: 'Matching preferences updated — JobRadar eligibility scores refreshed.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleDeleteHistory = async (id) => {
    try {
      const res = await authFetch(`/api/cv/history/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok && data.success) {
        setTailoredHistory(data.tailoredHistory || []);
      }
    } catch {}
  };

  const updateStyleProfile = (patch) => {
    if (!editableMaster) return;
    setEditableMaster({
      ...editableMaster,
      styleProfile: { ...(editableMaster.styleProfile || {}), ...patch }
    });
  };

  if (!isAuthenticated) {
    return (
      <div className="auth-gate-box">
        <User size={48} className="text-forest opacity-80" />
        <h2 className="auth-gate-title">Sign in to open CV Studio</h2>
        <p className="auth-gate-text">
          Upload your PDF or DOCX resume once. Edit it in our WYSIWYG CV Studio, tailor it to any job with ATS keyword intelligence, and export publication-grade PDF &amp; Word documents.
        </p>
        <button
          type="button"
          className="cv-btn cv-btn-primary"
          onClick={() => openAuthModal('Sign in to access CV Studio & Profile', 'login')}
        >
          Sign In / Create Account
        </button>
      </div>
    );
  }

  return (
    <div className="cv-studio-wrap">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadFile(f);
          e.target.value = '';
        }}
      />

      {/* Header */}
      <div className="cv-studio-header">
        <div>
          <h1 className="cv-studio-title">CV Studio &amp; Career Profile</h1>
          <p className="cv-studio-subtitle">
            Single source of truth for your Master CV, AI job tailoring, and JobRadar eligibility matching.
          </p>
        </div>
        <div className="cv-studio-header-actions">
          <button
            type="button"
            className="cv-btn cv-btn-secondary"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? <RefreshCw size={14} className="spin" /> : <Upload size={14} />}
            <span>{masterCv ? 'Replace PDF / DOCX' : 'Upload PDF / DOCX'}</span>
          </button>
          {editableMaster && studioTab === 'master' && (
            <>
              <button
                type="button"
                className="cv-btn cv-btn-secondary"
                onClick={() => handleExport(editableMaster, 'pdf', 'Master')}
                disabled={Boolean(exportingFmt)}
              >
                <Download size={14} />
                <span>{exportingFmt === 'pdf' ? 'Rendering...' : 'PDF'}</span>
              </button>
              <button
                type="button"
                className="cv-btn cv-btn-secondary"
                onClick={() => handleExport(editableMaster, 'docx', 'Master')}
                disabled={Boolean(exportingFmt)}
              >
                <Download size={14} />
                <span>{exportingFmt === 'docx' ? 'Building...' : 'DOCX'}</span>
              </button>
              <button
                type="button"
                className="cv-btn cv-btn-primary"
                onClick={handleSaveMaster}
                disabled={savingMaster}
              >
                {savingMaster ? <RefreshCw size={14} className="spin" /> : <Save size={14} />}
                <span>Save &amp; Sync</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="cv-studio-tabs" role="tablist">
        <button
          type="button"
          className={`cv-studio-tab-btn ${studioTab === 'master' ? 'active' : ''}`}
          onClick={() => setStudioTab('master')}
        >
          <FileText size={14} />
          <span>Master CV</span>
          {masterCv && <span className="cv-tab-pill">{masterCv.fileType}</span>}
        </button>
        <button
          type="button"
          className={`cv-studio-tab-btn ${studioTab === 'tailor' ? 'active' : ''}`}
          onClick={() => setStudioTab('tailor')}
        >
          <Sparkles size={14} />
          <span>Tailor for Any Job</span>
          {aiConfigured && <span className="cv-tab-pill">AI</span>}
        </button>
        <button
          type="button"
          className={`cv-studio-tab-btn ${studioTab === 'preferences' ? 'active' : ''}`}
          onClick={() => setStudioTab('preferences')}
        >
          <Sliders size={14} />
          <span>Matching &amp; History</span>
          {tailoredHistory.length > 0 && <span className="cv-tab-pill">{tailoredHistory.length}</span>}
        </button>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div className={`cv-studio-banner ${banner.type}`}>
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700, color: 'inherit' }}
          >
            ×
          </button>
        </div>
      )}

      {/* ================================================================
          TAB 1: MASTER CV WORKSPACE
         ================================================================ */}
      {studioTab === 'master' && (
        loadingMaster ? (
          <div className="state-box">
            <div className="spinner" />
            <p className="state-title">Loading your Master CV...</p>
          </div>
        ) : !editableMaster ? (
          <div className="cv-upload-hero">
            <div
              className={`cv-dropzone ${dragOver ? 'drag-over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleUploadFile(f);
              }}
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="cv-dropzone-icon">
                {uploading ? <RefreshCw size={22} className="spin" /> : <Upload size={22} />}
              </div>
              <h3>{uploading ? 'Extracting sections, hyperlinks & style DNA...' : 'Upload your Master CV (PDF or DOCX)'}</h3>
              <p>
                We preserve your exact sections, clickable GitHub/LinkedIn/Live links, and typography — and automatically sync your JobRadar eligibility profile.
              </p>
              <div className="cv-dropzone-badges">
                <span className="cv-format-badge">PDF (LaTeX / Overleaf / Modern)</span>
                <span className="cv-format-badge">DOCX (Lossless In-Place Patch)</span>
                <span className="cv-format-badge">Auto-Syncs Job Eligibility</span>
              </div>
            </div>
          </div>
        ) : (
          <div>
            {/* Master CV Controls Bar */}
            <div className="cv-master-toolbar">
              <div className="cv-master-meta">
                <span className="cv-file-pill">
                  <FileText size={13} />
                  {masterCv?.originalFileName || 'Master CV'}
                </span>
                {masterCv?.hasOriginalDocx && (
                  <span className="cv-format-badge" style={{ color: '#065f46', borderColor: 'rgba(16,185,129,0.3)' }}>
                    ✓ In-Place DOCX Clone Ready
                  </span>
                )}
                <button
                  type="button"
                  className={`cv-btn ${!isEditingMaster ? 'cv-btn-primary' : 'cv-btn-secondary'}`}
                  onClick={() => setIsEditingMaster(false)}
                >
                  <Eye size={13} /> Preview
                </button>
                <button
                  type="button"
                  className={`cv-btn ${isEditingMaster ? 'cv-btn-primary' : 'cv-btn-secondary'}`}
                  onClick={() => setIsEditingMaster(true)}
                >
                  <Edit3 size={13} /> Edit Sections
                </button>
              </div>

              <div className="cv-dna-controls">
                <select
                  className="cv-dna-select"
                  value={editableMaster.styleProfile?.fontCategory || 'latex-serif'}
                  onChange={(e) => updateStyleProfile({ fontCategory: e.target.value })}
                  title="Typography Style"
                >
                  <option value="latex-serif">LaTeX Serif</option>
                  <option value="classic-serif">Classic Serif</option>
                  <option value="modern-sans">Modern Sans</option>
                </select>
                <select
                  className="cv-dna-select"
                  value={editableMaster.styleProfile?.headerAlignment || 'center'}
                  onChange={(e) => updateStyleProfile({ headerAlignment: e.target.value })}
                  title="Header Alignment"
                >
                  <option value="center">Centered Header</option>
                  <option value="left">Left-Aligned Header</option>
                </select>
                <select
                  className="cv-dna-select"
                  value={editableMaster.styleProfile?.linkDisplay || 'icons'}
                  onChange={(e) => updateStyleProfile({ linkDisplay: e.target.value })}
                  title="Link Display"
                >
                  <option value="icons">Icon Links</option>
                  <option value="labels">Text Links</option>
                </select>
              </div>
            </div>

            <DynamicCvDocument
              cv={editableMaster}
              onChange={setEditableMaster}
              isEditing={isEditingMaster}
            />
          </div>
        )
      )}

      {/* ================================================================
          TAB 2: QUICK TAILOR FOR ANY JOB (JobRadar OR External JD)
         ================================================================ */}
      {studioTab === 'tailor' && (
        <div className="cv-tailor-grid">
          <form className="cv-card" onSubmit={handleTailorSubmit}>
            <h3 className="cv-card-title">
              <Sparkles size={15} /> Target Job Details
            </h3>
            <div className="cv-field">
              <label>Company Name</label>
              <input
                type="text"
                placeholder="e.g. Stripe, Razorpay, Google"
                value={targetCompany}
                onChange={(e) => setTargetCompany(e.target.value)}
              />
            </div>
            <div className="cv-field">
              <label>Job Title</label>
              <input
                type="text"
                placeholder="e.g. Full-Stack Software Engineer"
                value={targetTitle}
                onChange={(e) => setTargetTitle(e.target.value)}
              />
            </div>
            <div className="cv-field">
              <label>Job Description / Requirements</label>
              <textarea
                placeholder="Paste the full job description here (portal noise & boilerplate are stripped automatically)..."
                value={targetJd}
                onChange={(e) => {
                  setTargetJd(e.target.value);
                  if (targetJobId) setTargetJobId(null);
                }}
              />
            </div>
            <button
              type="submit"
              className="cv-btn cv-btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: '10px 14px' }}
              disabled={tailoring || !editableMaster}
            >
              {tailoring ? <RefreshCw size={14} className="spin" /> : <Sparkles size={14} />}
              <span>{tailoring ? 'Optimizing CV for ATS & Recruiter Scan...' : 'Tailor Master CV for This Role'}</span>
            </button>
            {!editableMaster && (
              <p style={{ fontSize: '12px', color: '#b45309', marginTop: '8px' }}>
                Upload your Master CV in the Master CV tab first.
              </p>
            )}
          </form>

          <div>
            {!tailorResult || !editableTailored ? (
              <div className="cv-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
                <Sparkles size={28} style={{ color: 'var(--primary)', marginBottom: '10px' }} />
                <h3 style={{ margin: '0 0 6px', fontSize: '16px' }}>Ready to Tailor</h3>
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '460px', marginInline: 'auto' }}>
                  Paste any job description on the left (or click "Tailor CV" on any JobRadar listing). We check fit gaps first, mirror verified JD terminology without fabricating anything, and export a 1-page PDF or Word DOCX.
                </p>
              </div>
            ) : (
              <div>
                {/* Preflight Fit Warnings */}
                {(tailorResult.fitCheck?.warnings || []).map((w, i) => (
                  <div key={i} className={`cv-fit-warning ${w.severity}`}>
                    <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div>
                      <strong>{w.title}</strong>
                      <div>{w.detail}</div>
                    </div>
                  </div>
                ))}

                {/* ATS Coverage Card */}
                <div className="cv-ats-strip">
                  <div>
                    <div className="cv-score-pair">
                      <div className="cv-score-box">
                        <span className="cv-score-lbl">Before</span>
                        <span className="cv-score-val">{tailorResult.atsReport?.beforeScore ?? 0}%</span>
                      </div>
                      <span style={{ fontSize: '18px', color: 'var(--text-secondary)' }}>→</span>
                      <div className="cv-score-box">
                        <span className="cv-score-lbl">After Tailoring</span>
                        <span className="cv-score-val is-after">{tailorResult.atsReport?.afterScore ?? 0}%</span>
                      </div>
                      <span className="cv-format-badge">
                        {tailorResult.usedAI ? 'AI Tailored' : 'Deterministic ATS Match'}
                      </span>
                    </div>
                    <div className="cv-kw-chips">
                      {(tailorResult.matchedKeywords || []).slice(0, 12).map((kw, i) => (
                        <span key={i} className="cv-kw-chip matched">✓ {kw}</span>
                      ))}
                      {(tailorResult.atsReport?.missingKeywords || []).slice(0, 6).map((kw, i) => (
                        <span key={`m-${i}`} className="cv-kw-chip missing">Missing: {kw}</span>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="cv-btn cv-btn-secondary"
                      onClick={() => setIsEditingTailored((v) => !v)}
                    >
                      {isEditingTailored ? <Eye size={13} /> : <Edit3 size={13} />}
                      <span>{isEditingTailored ? 'Preview' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      className="cv-btn cv-btn-primary"
                      onClick={() => handleExport(editableTailored, 'pdf', tailorResult.detectedCompany, tailorResult.detectedJobTitle)}
                      disabled={Boolean(exportingFmt)}
                    >
                      <Download size={13} />
                      <span>{exportingFmt === 'pdf' ? 'Rendering...' : 'Download PDF'}</span>
                    </button>
                    <button
                      type="button"
                      className="cv-btn cv-btn-accent"
                      onClick={() => handleExport(editableTailored, 'docx', tailorResult.detectedCompany, tailorResult.detectedJobTitle)}
                      disabled={Boolean(exportingFmt)}
                    >
                      <Download size={13} />
                      <span>{exportingFmt === 'docx' ? 'Building...' : 'Download DOCX'}</span>
                    </button>
                  </div>
                </div>

                {/* Changes Summary */}
                {tailorResult.changesSummary?.length > 0 && (
                  <div className="cv-changes-list">
                    <strong>What Changed (Truthfulness Locked):</strong>
                    <ul>
                      {tailorResult.changesSummary.map((c, i) => (
                        <li key={i}><strong>{c.section}:</strong> {c.summary}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <DynamicCvDocument
                  cv={editableTailored}
                  onChange={setEditableTailored}
                  isEditing={isEditingTailored}
                  matchedKeywords={tailorResult.matchedKeywords || []}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          TAB 3: MATCHING PREFERENCES & TAILORED HISTORY
         ================================================================ */}
      {studioTab === 'preferences' && (
        <div className="cv-prefs-grid">
          <form className="cv-card" onSubmit={handleSavePreferences}>
            <h3 className="cv-card-title">
              <Sliders size={15} /> JobRadar Eligibility &amp; Matching Settings
            </h3>
            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: 0, marginBottom: '14px' }}>
              These values are auto-derived from your Master CV and power the "Eligible Roles Only" filter and Match % badges. Override anything here if needed.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div className="cv-field">
                <label>Country of Residence</label>
                <select
                  value={prefs.country}
                  onChange={(e) => setPrefs({ ...prefs, country: e.target.value })}
                >
                  <option value="India">India</option>
                  <option value="United States">United States</option>
                  <option value="United Kingdom">United Kingdom</option>
                  <option value="Canada">Canada</option>
                  <option value="Germany">Germany</option>
                  <option value="Singapore">Singapore</option>
                  <option value="Australia">Australia</option>
                </select>
              </div>
              <div className="cv-field">
                <label>Base City</label>
                <input
                  type="text"
                  value={prefs.city}
                  onChange={(e) => setPrefs({ ...prefs, city: e.target.value })}
                  placeholder="Bengaluru"
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div className="cv-field">
                <label>Full-Time Experience (Years)</label>
                <input
                  type="number"
                  min="0"
                  max="35"
                  value={prefs.totalYearsExperience}
                  onChange={(e) => setPrefs({ ...prefs, totalYearsExperience: e.target.value })}
                />
              </div>
              <div className="cv-field">
                <label>Additional Months</label>
                <input
                  type="number"
                  min="0"
                  max="11"
                  value={prefs.experienceMonths}
                  onChange={(e) => setPrefs({ ...prefs, experienceMonths: e.target.value })}
                />
              </div>
            </div>

            <div className="cv-field">
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={prefs.hasUSWorkAuth}
                  onChange={(e) => setPrefs({ ...prefs, hasUSWorkAuth: e.target.checked })}
                />
                <span>I hold valid US Work Authorization</span>
              </label>
            </div>

            <div className="cv-field">
              <label>Target Roles (comma-separated)</label>
              <input
                type="text"
                value={prefs.targetRolesText}
                onChange={(e) => setPrefs({ ...prefs, targetRolesText: e.target.value })}
              />
            </div>

            <div className="cv-field">
              <label>Preferred Locations (comma-separated)</label>
              <input
                type="text"
                value={prefs.preferredLocationsText}
                onChange={(e) => setPrefs({ ...prefs, preferredLocationsText: e.target.value })}
              />
            </div>

            <button type="submit" className="cv-btn cv-btn-primary" disabled={savingPrefs}>
              {savingPrefs ? <RefreshCw size={14} className="spin" /> : <CheckCircle2 size={14} />}
              <span>Save Matching Settings</span>
            </button>
          </form>

          <div className="cv-card">
            <h3 className="cv-card-title">
              <History size={15} /> Recent Tailored CVs ({tailoredHistory.length})
            </h3>
            {tailoredHistory.length === 0 ? (
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                No tailored CVs yet. Tailor your Master CV for any JobRadar opening or pasted JD and it will be saved here for instant re-download.
              </p>
            ) : (
              tailoredHistory.map((item) => (
                <div key={item.id} className="cv-history-item">
                  <div className="cv-history-meta">
                    <h4>{item.jobTitle} — {item.company}</h4>
                    <span>
                      ATS {item.beforeScore}% → <strong>{item.afterScore}%</strong> • {new Date(item.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="cv-history-actions">
                    <button
                      type="button"
                      className="cv-btn cv-btn-secondary"
                      onClick={() => {
                        setTailorResult({
                          detectedCompany: item.company,
                          detectedJobTitle: item.jobTitle,
                          matchedKeywords: item.matchedKeywords,
                          changesSummary: item.changesSummary,
                          usedAI: item.usedAI,
                          atsReport: {
                            beforeScore: item.beforeScore,
                            afterScore: item.afterScore,
                            matchedKeywords: item.matchedKeywords,
                            missingKeywords: item.missingKeywords
                          }
                        });
                        setEditableTailored(item.tailoredCv);
                        setStudioTab('tailor');
                      }}
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      className="cv-btn cv-btn-primary"
                      onClick={() => handleExport(item.tailoredCv, 'pdf', item.company, item.jobTitle)}
                    >
                      PDF
                    </button>
                    <button
                      type="button"
                      className="dcv-icon-btn danger"
                      onClick={() => handleDeleteHistory(item.id)}
                      title="Delete from history"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

