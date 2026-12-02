const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true },
    email: { type: String, unique: true, required: true, lowercase: true, trim: true },
    password: { type: String, select: false }, // absent for Google-only accounts; never returned by default
    googleId: String,
    profilePic: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
