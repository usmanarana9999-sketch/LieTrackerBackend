const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-key-change-in-production';
const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://foodzyAdmin:7Fm7KQh5dtbkhyrG@cluster0.f0puutl.mongodb.net/FoodzyDB?retryWrites=true&w=majority';
const PORT = Number(process.env.PORT) || 5000;
const HOST = '0.0.0.0';
const SUMMARY_CACHE_TTL_MS = 15000;

module.exports = {
  JWT_SECRET,
  MONGO_URI,
  PORT,
  HOST,
  SUMMARY_CACHE_TTL_MS,
};
