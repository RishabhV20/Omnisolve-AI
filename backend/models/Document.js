const mongoose = require('mongoose');

const documentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true },
    size: Number,
    chunkCount: Number,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Document', documentSchema);
