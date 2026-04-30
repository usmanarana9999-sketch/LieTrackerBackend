const { loadEnvironment } = require('./config/env');

loadEnvironment();

const app = require('./app');
const { getCloudinaryConfigStatus } = require('./config/cloudinary');
const { PORT, HOST } = require('./config/constants');
const { connectToDatabase } = require('./services/database');

const cloudinaryConfigStatus = getCloudinaryConfigStatus();

if (cloudinaryConfigStatus.missing.length) {
  console.error('[Backend] Cloudinary configuration missing:', cloudinaryConfigStatus.missing.join(', '));
} else {
  console.log('[Backend] Cloudinary configuration loaded');
}

connectToDatabase();

app.listen(PORT, HOST, () => {
  console.log(`[Backend] Monitask backend listening on ${HOST}:${PORT}`);
});
