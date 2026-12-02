const mongoose = require('mongoose');

const chunkSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  docId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  docName: String,
  idx: Number,
  text: { type: String, required: true },
  embedding: { type: [Number], required: true },
});

module.exports = mongoose.model('Chunk', chunkSchema);
