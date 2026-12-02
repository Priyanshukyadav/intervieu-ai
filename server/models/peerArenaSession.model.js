import mongoose from "mongoose";

const participantSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  displayName: {
    type: String,
    required: true,
  },
  transcriptionConsent: {
    type: Boolean,
    default: false,
  },
  feedback: {
    type: String,
    default: "",
  },
}, { _id: false });

const peerArenaSessionSchema = new mongoose.Schema({
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  participants: {
    type: [participantSchema],
    validate: {
      validator: participants => participants.length <= 2,
      message: "A peer arena session can have at most two participants.",
    },
  },
  topic: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
  },
  matchMode: {
    type: String,
    enum: ["automatic", "invite"],
    required: true,
  },
  format: {
    type: String,
    enum: ["fixed", "swap"],
    required: true,
  },
  inviteCode: {
    type: String,
    unique: true,
    sparse: true,
  },
  expiresAt: {
    type: Date,
    default: null,
  },
  status: {
    type: String,
    enum: ["waiting", "active", "completed", "cancelled"],
    default: "waiting",
  },
  durationSeconds: {
    type: Number,
    default: 1200,
  },
  round: {
    type: Number,
    default: 1,
  },
  startedAt: {
    type: Date,
    default: null,
  },
  endedAt: {
    type: Date,
    default: null,
  },
  feedbackStatus: {
    type: String,
    enum: ["none", "pending", "ready", "unavailable", "failed"],
    default: "none",
  },
}, { timestamps: true });

peerArenaSessionSchema.index({ status: 1, inviteCode: 1 });
peerArenaSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const PeerArenaSession = mongoose.model("PeerArenaSession", peerArenaSessionSchema);

export default PeerArenaSession;
