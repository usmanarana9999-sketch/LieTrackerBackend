const isProduction = process.env.NODE_ENV === 'production';

function readRequiredEnv(name, fallback = '') {
  const value = String(process.env[name] || fallback).trim();

  if (!value && isProduction) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

const JWT_SECRET = readRequiredEnv('JWT_SECRET', isProduction ? '' : 'dev-only-jwt-secret');
const MONGO_URI = readRequiredEnv('MONGO_URI', isProduction ? '' : 'mongodb://127.0.0.1:27017/monitask');
const PORT = Number(process.env.PORT) || 5000;
const HOST = '0.0.0.0';
const SUMMARY_CACHE_TTL_MS = 15000;
const CORS_ALLOWED_ORIGINS = String(process.env.CORS_ALLOWED_ORIGINS || '').trim();

module.exports = {
  JWT_SECRET,
  MONGO_URI,
  PORT,
  HOST,
  SUMMARY_CACHE_TTL_MS,
  CORS_ALLOWED_ORIGINS,
};
