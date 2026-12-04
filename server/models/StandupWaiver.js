import mongoose from 'mongoose';

// READ-ONLY for the app. Written once by pipeline/standup-waiver-build.cjs when
// stand-ups closed (28 Nov 2026): students below 3,600 minutes whose remaining
// stand-up minutes were waived. Minutes stay real; the goal counts as done.
const standupWaiverSchema = new mongoose.Schema({
  email: { type: String, lowercase: true, trim: true, index: true },
  minutesAtWaiver: Number,
  waivedFrom: Date,
  reason: String
}, { strict: false, autoIndex: false });

export default mongoose.model('StandupWaiver', standupWaiverSchema, 'standup_waivers');
