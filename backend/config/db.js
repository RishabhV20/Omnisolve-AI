const mongoose = require('mongoose');
const { config } = require('./env');

async function connectDB() {
  await mongoose.connect(config.mongoUri, { family: 4 });
  console.log('MongoDB connected');
}

module.exports = connectDB;
