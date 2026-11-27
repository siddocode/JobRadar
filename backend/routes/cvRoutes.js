const express = require('express');
const router = express.Router();
const multer = require('multer');
const cvController = require('../controllers/cvController');
const { requireAuth } = require('../middleware/authMiddleware');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const lower = (file.originalname || '').toLowerCase();
    const isPdf = file.mimetype === 'application/pdf' || lower.endsWith('.pdf');
    const isDocx =
      file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      lower.endsWith('.docx');
    if (isPdf || isDocx) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF (.pdf) and Word (.docx) resumes are supported.'));
    }
  }
});

router.get('/master', requireAuth, cvController.getMasterCv);
router.post('/extract', requireAuth, upload.single('file'), cvController.extractAndSaveMasterCv);
router.patch('/master', requireAuth, cvController.updateMasterCv);
router.post('/fit-check', requireAuth, cvController.preflightFitCheck);
router.post('/tailor', requireAuth, cvController.tailorCv);
router.post('/export', requireAuth, cvController.exportCv);
router.delete('/history/:id', requireAuth, cvController.deleteTailoredHistoryItem);

module.exports = router;

