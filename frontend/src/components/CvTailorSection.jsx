import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Upload,
  Sparkles,
  Download,
  RefreshCw,
  Edit3,
  Eye,
  AlertTriangle,
  RotateCcw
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

/**
 * CvTailorSection (inside JobEligibilityModal Tab 3)
 * Uses the unified CV Builder engine (/api/cv/*):
 * - Zero friction when Master CV is already uploaded
 * - Inline PDF/DOCX upload if no Master CV exists (or to replace)
 * - Preflight Fit Check + AI/Deterministic Dynamic Tailor + Truthfulness Lock
 * - Live editable DynamicCvDocument + Publication-grade PDF & DOCX export
 */
export default function CvTailorSection({ job, candidateProfile, onProfileUpdated }) {
  const {
    isAuthenticated,
    openAuthModal,
    authFetch,
    masterCv: globalMasterCv,
    setMasterCv: setGlobalMasterCv
  } = useAuth();
  const [masterCv, setMasterCv] = useState(globalMasterCv || null);
  const [loadingMaster, setLoadingMaster] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [tailoring, setTailoring] = useState(false);
  const [exportingFmt, setExportingFmt] = useState(null);
  const [tailorResult, setTailorResult] = useState(null);
  const [editableTailored, setEditableTailored] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState(null);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    setLoadingMaster(true);
    authFetch('/api/cv/master')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.success) {
          setMasterCv(data.masterCv || null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingMaster(false);
      });
    return () => { active = false; };
  }, [isAuthenticated, authFetch]);

  const handleUploadMaster = async (file) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
      setError('Please upload a PDF (.pdf) or Word (.docx) resume.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await authFetch('/api/cv/extract', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to parse resume');
      setMasterCv(data.masterCv);
      setGlobalMasterCv(data.masterCv);
      if (data.profile && onProfileUpdated) onProfileUpdated(data.profile);
    } catch (err) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleTailorForJob = async () => {
    if (!isAuthenticated) {
      openAuthModal(`Sign in to tailor your CV for ${job?.company || 'this role'}.`, 'login');
      return;
    }
    if (!masterCv?.dynamicCv) {
      setError('Upload your PDF or DOCX resume above first.');
      return;
    }
    setTailoring(true);
    setError(null);
    try {
      const jobId = job?._id || job?.sourceJobId;
      const res = await authFetch('/api/cv/tailor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cv: masterCv.dynamicCv,
          jobId,
          company: job?.company || '',
          jobTitle: job?.title || '',
          jobDescription: job?.descriptionHtml || ''
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to tailor CV');
      setTailorResult(data);
      setEditableTailored(data.tailoredCv);
      setIsEditing(false);
    } catch (err) {
      setError(err.message || 'Tailoring failed. Please try again.');
    } finally {
      setTailoring(false);
    }
  };

  const handleExport = async (format) => {
    if (!editableTailored) return;
    setExportingFmt(format);
    setError(null);
    try {
      const res = await authFetch('/api/cv/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dynamicCv: editableTailored,
          format,
          company: job?.company || '',
          jobTitle: job?.title || ''
        })
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Export failed');
      }
      await triggerBlobDownload(
        res,
        `${(editableTailored.header?.fullName || 'Resume').replace(/\s+/g, '_')}_${(job?.company || 'Tailored').replace(/\s+/g, '_')}.${format}`
      );
    } catch (err) {
      setError(err.message || 'Export failed');
    } finally {
      setExportingFmt(null);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="cv-tailor-setup-card cv-tailor-auth-gate">
        <div className="tailor-auth-gate-content">
          <div className="tailor-auth-gate-text">
            <h4>Sign in to tailor your CV for {job?.company || 'this role'}</h4>
            <p>
              Upload your PDF or DOCX Master CV once to unlock AI-powered ATS tailoring and 1-click publication-grade PDF &amp; Word exports.
            </p>
          </div>
          <div className="tailor-auth-gate-actions">
            <button
              type="button"
              className="cv-btn cv-btn-primary"
              onClick={() => openAuthModal(`Sign in to tailor your CV for ${job?.company || 'this role'}.`, 'login')}
            >
              Sign In to Tailor CV
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '4px 0 12px' }}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadMaster(f);
          e.target.value = '';
        }}
      />

      {error && (
        <div className="cv-studio-banner error" style={{ marginBottom: '12px' }}>
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700, color: 'inherit' }}
          >
            ×
          </button>
        </div>
      )}

      {loadingMaster ? (
        <div className="state-box" style={{ padding: '28px' }}>
          <div className="spinner" />
          <p className="state-title">Loading your Master CV...</p>
        </div>
      ) : !tailorResult ? (
        <div className="cv-card">
          {masterCv?.dynamicCv ? (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <div className="cv-file-pill" style={{ marginBottom: '6px' }}>
                    <FileText size={13} />
                    <span>Master CV Ready: {masterCv.originalFileName} ({masterCv.fileType})</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                    Targeting <strong>{job?.title}</strong> at <strong>{job?.company}</strong> • Preserves your exact layout, links &amp; truth.
                  </p>
                </div>
                <button
                  type="button"
                  className="cv-btn cv-btn-secondary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  <Upload size={13} />
                  <span>{uploading ? 'Extracting...' : 'Use Different PDF/DOCX'}</span>
                </button>
              </div>

              <button
                type="button"
                className="cv-btn cv-btn-primary"
                style={{ width: '100%', justifyContent: 'center', padding: '11px 16px', fontSize: '13.5px' }}
                onClick={handleTailorForJob}
                disabled={tailoring}
              >
                {tailoring ? <RefreshCw size={15} className="spin" /> : <Sparkles size={15} />}
                <span>
                  {tailoring
                    ? `Optimizing your CV for ${job?.company}...`
                    : `Tailor My CV for ${job?.company}`}
                </span>
              </button>
            </div>
          ) : (
            <div
              className={`cv-dropzone ${dragOver ? 'drag-over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleUploadMaster(f);
              }}
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="cv-dropzone-icon">
                {uploading ? <RefreshCw size={20} className="spin" /> : <Upload size={20} />}
              </div>
              <h3>{uploading ? 'Extracting your Master CV...' : 'Upload your Master CV (PDF or DOCX)'}</h3>
              <p>
                Upload once to tailor for <strong>{job?.company}</strong> and automatically sync your JobRadar eligibility profile.
              </p>
            </div>
          )}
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

          {/* ATS Coverage + Export Toolbar */}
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
                  {tailorResult.usedAI ? 'AI Tailored' : 'ATS Optimized'}
                </span>
              </div>
              <div className="cv-kw-chips">
                {(tailorResult.matchedKeywords || []).slice(0, 10).map((kw, i) => (
                  <span key={i} className="cv-kw-chip matched">✓ {kw}</span>
                ))}
                {(tailorResult.atsReport?.missingKeywords || []).slice(0, 5).map((kw, i) => (
                  <span key={`m-${i}`} className="cv-kw-chip missing">Gap: {kw}</span>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="cv-btn cv-btn-secondary"
                onClick={() => setIsEditing((v) => !v)}
              >
                {isEditing ? <Eye size={13} /> : <Edit3 size={13} />}
                <span>{isEditing ? 'Preview' : 'Edit'}</span>
              </button>
              <button
                type="button"
                className="cv-btn cv-btn-primary"
                onClick={() => handleExport('pdf')}
                disabled={Boolean(exportingFmt)}
              >
                <Download size={13} />
                <span>{exportingFmt === 'pdf' ? 'Rendering...' : 'Download PDF'}</span>
              </button>
              <button
                type="button"
                className="cv-btn cv-btn-accent"
                onClick={() => handleExport('docx')}
                disabled={Boolean(exportingFmt)}
              >
                <Download size={13} />
                <span>{exportingFmt === 'docx' ? 'Building...' : 'DOCX'}</span>
              </button>
              <button
                type="button"
                className="cv-btn cv-btn-secondary"
                onClick={() => {
                  setTailorResult(null);
                  setEditableTailored(null);
                }}
                title="Re-tailor"
              >
                <RotateCcw size={13} />
              </button>
            </div>
          </div>

          {tailorResult.changesSummary?.length > 0 && (
            <div className="cv-changes-list">
              <strong>Tailoring Summary (100% Verified Credentials):</strong>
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
            isEditing={isEditing}
            matchedKeywords={tailorResult.matchedKeywords || []}
          />
        </div>
      )}
    </div>
  );
}
