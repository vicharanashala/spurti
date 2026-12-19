import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

export const ROLES = ['admin', 'teacher', 'student'];

// Global identity + top-level role. Course-scoped roles live on Membership (Phase 2);
// this global role only distinguishes the platform admin from ordinary users.
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'student', index: true },
    isActive: { type: Boolean, default: true },
    // Federated identities from LTI 1.3 launches. Multiple platforms per user supported;
    // stable identity on a platform is (issuer, subject). The first LTI launch seeds
    // this; subsequent launches upsert by (issuer, subject).
    lti: {
      type: [
        new mongoose.Schema(
          {
            issuer: { type: String, required: true },
            subject: { type: String, required: true },
            platformUserId: { type: String },
            firstLaunchAt: { type: Date, default: Date.now },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  { timestamps: true }
);

// Find a user by federated identity (issuer + subject), excluding soft-deleted accounts.
userSchema.statics.findByLtiIdentity = function findByLtiIdentity(issuer, subject) {
  return this.findOne({ 'lti.issuer': issuer, 'lti.subject': subject, isActive: true });
};

// Never leak the hash when a user document is serialised.
userSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    return ret;
  },
});

userSchema.methods.verifyPassword = function verifyPassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.statics.hashPassword = function hashPassword(plain) {
  return bcrypt.hash(plain, 10);
};

export const User = mongoose.model('User', userSchema);
