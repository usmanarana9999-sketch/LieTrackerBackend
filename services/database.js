const mongoose = require('mongoose');
const { MONGO_URI } = require('../config/constants');
const { seedTestUser } = require('./seedTestUser');

function connectToDatabase() {
  return mongoose.connect(MONGO_URI)
    .then(async () => {
      console.log('[Backend] Connected to MongoDB');
      await seedTestUser();
    })
    .catch((err) => console.error('[Backend] MongoDB connection error:', err));
}

module.exports = {
  connectToDatabase,
};
