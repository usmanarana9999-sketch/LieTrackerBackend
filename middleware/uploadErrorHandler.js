const { multer } = require('../config/multer');

function handleMulterError(error, req, res, next) {
  if (!(error instanceof multer.MulterError)) {
    next(error);
    return;
  }

  console.error('[Backend] Multer error:', {
    code: error.code,
    field: error.field || null,
    message: error.message,
  });

  if (error.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({
      success: false,
      message: 'Screenshot file is too large. Maximum allowed size is 5MB.',
    });
    return;
  }

  if (error.code === 'LIMIT_UNEXPECTED_FILE') {
    res.status(400).json({
      success: false,
      message: 'Unexpected upload field. Expected "screenshot".',
    });
    return;
  }

  res.status(400).json({
    success: false,
    message: error.message || 'Invalid screenshot upload request',
  });
}

module.exports = {
  handleMulterError,
};
