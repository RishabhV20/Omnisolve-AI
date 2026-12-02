const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'ai'], required: true },
    content: mongoose.Schema.Types.Mixed, // user: string, ai: { domain, summary, confidence, sources }
    photoName: String,
  },
  { _id: false }
);

// One document == one chat thread. Named "Query" to stay compatible with existing data.
const querySchema = new mongoose.Schema(
  {
    userEmail: { type: String, required: true, index: true },
    title: String,
    messages: { type: [messageSchema], default: [] },
    // legacy single-turn fields (older chats); new chats only use `messages`
    question: String,
    answer: String,
  },
  { timestamps: true }
);

querySchema.index({ userEmail: 1, updatedAt: -1 });

module.exports = mongoose.model('Query', querySchema);
