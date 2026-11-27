const User = require('../models/User');
const Job = require('../models/Job');
const { extractDocument } = require('../services/cv/cvExtractor');
const { buildDynamicCvFromExtraction, deriveCandidateProfileFromDynamicCv } = require('../services/cv/dynamicCvParser');
const { runPreflightFitCheck } = require('../services/cv/fitCheck');
const { tailorDynamicCv } = require('../services/cv/dynamicTailor');
const { buildDocxFromDynamicCv, patchDocxFromDynamicCv } = require('../services/cv/docxBuilder');
const { buildPdfFromDynamicCv, convertDocxBufferToPdf } = require('../services/cv/pdfBuilder');
const { isAiConfigured } = require('../services/cv/aiProvider');

function sanitizeFileName(name) {
  return String(name || 'Resume')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80);
}

/**
 * GET /api/cv/master
 * Returns the authenticated user's Master DynamicCv, tailored history, and AI status
 */
exports.getMasterCv = async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
      .select('masterCv tailoredCvHistory candidateProfile name email')
      .lean();

    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const masterCv = user.masterCv
      ? {
          dynamicCv: user.masterCv.dynamicCv,
          fileType: user.masterCv.fileType,
          originalFileName: user.masterCv.originalFileName,
          hasOriginalDocx: Boolean(user.masterCv.originalDocxBase64),
          updatedAt: user.masterCv.updatedAt
        }
      : null;

    return res.status(200).json({
      success: true,
      masterCv,
      tailoredHistory: Array.isArray(user.tailoredCvHistory) ? user.tailoredCvHistory : [],
      aiConfigured: isAiConfigured()
    });
  } catch (err) {
    console.error('[cvController:getMasterCv] Error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to load Master CV' });
  }
};

/**
 * POST /api/cv/extract
 * Uploads a PDF or DOCX CV, extracts full DynamicCv structure with hyperlinks & style DNA,
 * saves it as the user's Master CV, and auto-syncs candidateProfile for JobRadar matching.
 */
exports.extractAndSaveMasterCv = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'Please upload a PDF or DOCX CV file.' });
    }

    const originalFileName = req.file.originalname || 'Resume.pdf';
    const lowerName = originalFileName.toLowerCase();
    const isDocx =
      lowerName.endsWith('.docx') ||
      req.file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const fileType = isDocx ? 'DOCX' : 'PDF';

    const extraction = await extractDocument(req.file.buffer, fileType);
    const dynamicCv = buildDynamicCvFromExtraction(extraction, originalFileName);

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const syncedProfile = deriveCandidateProfileFromDynamicCv(
      dynamicCv,
      extraction.rawText,
      user.candidateProfile
    );

    // Store original DOCX base64 (if <= 3MB) for 100% lossless in-place XML patching on export
    const originalDocxBase64 =
      fileType === 'DOCX' && req.file.buffer.length <= 3 * 1024 * 1024
        ? req.file.buffer.toString('base64')
        : null;

    user.masterCv = {
      dynamicCv,
      fileType,
      originalFileName,
      extractedRawText: extraction.rawText,
      originalDocxBase64,
      updatedAt: new Date().toISOString()
    };
    user.candidateProfile = syncedProfile;
    user.markModified('masterCv');
    user.markModified('candidateProfile');
    await user.save();

    return res.status(200).json({
      success: true,
      message: `${fileType} Master CV extracted and synced with your JobRadar profile.`,
      masterCv: {
        dynamicCv,
        fileType,
        originalFileName,
        hasOriginalDocx: Boolean(originalDocxBase64),
        updatedAt: user.masterCv.updatedAt
      },
      profile: syncedProfile,
      aiConfigured: isAiConfigured()
    });
  } catch (err) {
    console.error('[cvController:extractAndSaveMasterCv] Error:', err);
    return res.status(400).json({ success: false, error: err.message || 'Failed to extract CV' });
  }
};

/**
 * PATCH /api/cv/master
 * Saves user edits to their Master DynamicCv and re-syncs candidateProfile
 */
exports.updateMasterCv = async (req, res) => {
  try {
    const { dynamicCv } = req.body || {};
    if (!dynamicCv || typeof dynamicCv !== 'object' || !dynamicCv.header || !Array.isArray(dynamicCv.sections)) {
      return res.status(400).json({ success: false, error: 'Valid dynamicCv payload is required.' });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const existingMaster = user.masterCv || {};
    user.masterCv = {
      ...existingMaster,
      dynamicCv,
      fileType: dynamicCv.sourceFileType || existingMaster.fileType || 'PDF',
      originalFileName: dynamicCv.sourceFileName || existingMaster.originalFileName || 'Master_CV.pdf',
      updatedAt: new Date().toISOString()
    };

    const syncedProfile = deriveCandidateProfileFromDynamicCv(
      dynamicCv,
      existingMaster.extractedRawText || '',
      user.candidateProfile
    );
    user.candidateProfile = syncedProfile;
    user.markModified('masterCv');
    user.markModified('candidateProfile');
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Master CV saved and synced with JobRadar matching profile.',
      masterCv: {
        dynamicCv,
        fileType: user.masterCv.fileType,
        originalFileName: user.masterCv.originalFileName,
        hasOriginalDocx: Boolean(user.masterCv.originalDocxBase64),
        updatedAt: user.masterCv.updatedAt
      },
      profile: syncedProfile
    });
  } catch (err) {
    console.error('[cvController:updateMasterCv] Error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to update Master CV' });
  }
};

/**
 * POST /api/cv/fit-check
 * Runs preflight fit check on a DynamicCv against a JobRadar jobId OR pasted jobDescription
 */
exports.preflightFitCheck = async (req, res) => {
  try {
    let { cv, jobId, jobDescription = '' } = req.body || {};

    if (!cv) {
      const user = await User.findById(req.user.id).select('masterCv').lean();
      cv = user?.masterCv?.dynamicCv;
    }
    if (!cv) {
      return res.status(400).json({ success: false, error: 'Upload a Master CV first to run fit check.' });
    }

    if (jobId && !jobDescription) {
      let job = null;
      if (/^[0-9a-fA-F]{24}$/.test(String(jobId))) job = await Job.findById(jobId).lean();
      if (!job) job = await Job.findOne({ sourceJobId: String(jobId) }).lean();
      if (job) {
        jobDescription = `${job.title}\n${job.company}\n${job.descriptionHtml || ''}`;
      }
    }

    const result = runPreflightFitCheck(cv, jobDescription);
    return res.status(200).json({ success: true, fitCheck: result });
  } catch (err) {
    console.error('[cvController:preflightFitCheck] Error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Fit check failed' });
  }
};

/**
 * POST /api/cv/tailor
 * Tailors Master CV (or provided DynamicCv) for a JobRadar jobId OR any pasted JD.
 * Runs Preflight Fit Check + AI/Deterministic Dynamic Tailor + saves to tailoredCvHistory.
 */
exports.tailorCv = async (req, res) => {
  try {
    let { cv, jobId, company = '', jobTitle = '', jobDescription = '' } = req.body || {};

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ success: false, error: 'User not found' });

    if (!cv) {
      cv = user.masterCv?.dynamicCv;
    }
    if (!cv || !cv.header || !Array.isArray(cv.sections)) {
      return res.status(400).json({
        success: false,
        error: 'No Master CV found. Upload your PDF or DOCX resume in CV Studio first.'
      });
    }

    let resolvedJob = null;
    if (jobId) {
      if (/^[0-9a-fA-F]{24}$/.test(String(jobId))) resolvedJob = await Job.findById(jobId).lean();
      if (!resolvedJob) resolvedJob = await Job.findOne({ sourceJobId: String(jobId) }).lean();
      if (resolvedJob) {
        company = company || resolvedJob.company || '';
        jobTitle = jobTitle || resolvedJob.title || '';
        if (!jobDescription) {
          jobDescription = `${resolvedJob.title} at ${resolvedJob.company}\n${resolvedJob.descriptionHtml || ''}`;
        }
      }
    }

    if (!jobDescription || jobDescription.trim().length < 15) {
      return res.status(400).json({
        success: false,
        error: 'Please select a job or paste at least a short job description to tailor your CV.'
      });
    }

    const fitCheck = runPreflightFitCheck(cv, jobDescription);
    const { output, usedAI } = await tailorDynamicCv({
      cv,
      company: company.trim(),
      jobTitle: jobTitle.trim(),
      jobDescription
    });

    // Save to tailored history (keep latest 20)
    const historyItem = {
      id: `tailor-${Date.now()}`,
      jobId: resolvedJob?._id ? String(resolvedJob._id) : (jobId || null),
      company: output.detectedCompany || company || 'Target Company',
      jobTitle: output.detectedJobTitle || jobTitle || 'Target Role',
      beforeScore: output.atsReport.beforeScore,
      afterScore: output.atsReport.afterScore,
      matchedKeywords: output.matchedKeywords,
      missingKeywords: output.atsReport.missingKeywords,
      changesSummary: output.changesSummary,
      tailoredCv: output.tailoredCv,
      usedAI,
      createdAt: new Date().toISOString()
    };

    const prevHistory = Array.isArray(user.tailoredCvHistory) ? user.tailoredCvHistory : [];
    user.tailoredCvHistory = [historyItem, ...prevHistory].slice(0, 20);
    user.markModified('tailoredCvHistory');
    await user.save();

    return res.status(200).json({
      success: true,
      historyId: historyItem.id,
      detectedCompany: historyItem.company,
      detectedJobTitle: historyItem.jobTitle,
      extractedRequirements: output.extractedRequirements,
      tailoredCv: output.tailoredCv,
      changesSummary: output.changesSummary,
      matchedKeywords: output.matchedKeywords,
      atsReport: output.atsReport,
      fitCheck,
      usedAI
    });
  } catch (err) {
    console.error('[cvController:tailorCv] Error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to tailor CV' });
  }
};

/**
 * POST /api/cv/export
 * Generates publication-grade PDF (Headless Chrome with 1-page auto-fit & SVG icons)
 * or DOCX (in-place XML patched if user uploaded DOCX, else clean borderless-table DOCX).
 */
exports.exportCv = async (req, res) => {
  try {
    const { dynamicCv, format = 'pdf', company = '', jobTitle = '', useInPlacePatch = true } = req.body || {};

    const user = await User.findById(req.user.id).select('masterCv').lean();
    const cvToExport = dynamicCv || user?.masterCv?.dynamicCv;

    if (!cvToExport || !cvToExport.header || !Array.isArray(cvToExport.sections)) {
      return res.status(400).json({ success: false, error: 'Valid CV data is required for export.' });
    }

    const baseName = sanitizeFileName(
      [cvToExport.header.fullName || 'Resume', company, jobTitle].filter(Boolean).join('_')
    );

    const fmt = String(format).toLowerCase();

    // Helper: build or in-place patch DOCX
    const buildDocx = async () => {
      if (useInPlacePatch && user?.masterCv?.fileType === 'DOCX' && user?.masterCv?.originalDocxBase64 && user?.masterCv?.dynamicCv) {
        try {
          const origBuf = Buffer.from(user.masterCv.originalDocxBase64, 'base64');
          const patched = await patchDocxFromDynamicCv(origBuf, user.masterCv.dynamicCv, cvToExport);
          if (patched.totalChanges === 0 || patched.patchedCount > 0) {
            return { buffer: patched.buffer, inPlace: true };
          }
        } catch (patchErr) {
          console.warn('[cvController:exportCv] In-place DOCX patch fallback:', patchErr.message);
        }
      }
      return { buffer: await buildDocxFromDynamicCv(cvToExport), inPlace: false };
    };

    if (fmt === 'docx') {
      const { buffer, inPlace } = await buildDocx();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.docx"`);
      res.setHeader('X-Generation-Mode', inPlace ? 'DOCX_IN_PLACE_CLONE' : 'DYNAMIC_DOCX');
      return res.status(200).send(buffer);
    }

    // PDF Export: if user uploaded a DOCX and in-place patch succeeded, LibreOffice preserves exact Word layout;
    // otherwise Headless Chrome HTML->PDF renders crisp LaTeX/modern styling with SVG icons & 1-page fit.
    let pdfBuffer = null;
    let generationMode = 'STYLE_CLONED_HTML_PDF';

    try {
      if (useInPlacePatch && user?.masterCv?.fileType === 'DOCX' && user?.masterCv?.originalDocxBase64) {
        const { buffer: docxBuf, inPlace } = await buildDocx();
        if (inPlace) {
          pdfBuffer = await convertDocxBufferToPdf(docxBuf);
          generationMode = 'DOCX_IN_PLACE_CLONE';
        }
      }
      if (!pdfBuffer) {
        pdfBuffer = await buildPdfFromDynamicCv(cvToExport);
      }
    } catch (chromeErr) {
      console.warn('[cvController:exportCv] Chrome PDF fallback to LibreOffice:', chromeErr.message);
      const { buffer: docxBuf } = await buildDocx();
      pdfBuffer = await convertDocxBufferToPdf(docxBuf);
      generationMode = 'DOCX_LIBREOFFICE_FALLBACK';
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.pdf"`);
    res.setHeader('X-Generation-Mode', generationMode);
    return res.status(200).send(pdfBuffer);
  } catch (err) {
    console.error('[cvController:exportCv] Error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to export CV' });
  }
};

/**
 * DELETE /api/cv/history/:id
 */
exports.deleteTailoredHistoryItem = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ success: false, error: 'User not found' });
    const prev = Array.isArray(user.tailoredCvHistory) ? user.tailoredCvHistory : [];
    user.tailoredCvHistory = prev.filter((item) => item.id !== req.params.id);
    user.markModified('tailoredCvHistory');
    await user.save();
    return res.status(200).json({ success: true, tailoredHistory: user.tailoredCvHistory });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

