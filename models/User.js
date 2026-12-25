const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ["customer", "restaurant", "rider", "admin"],
      default: "customer"
    },
    isOnline: {
      type: Boolean,
      default: false
    },
    capacity: {
      type: Number,
      min: 1,
      default: 2
    },
    activeOrders: {
      type: Number,
      min: 0,
      default: 0
    },
    location: {
      latitude: { type: Number, min: -90, max: 90 },
      longitude: { type: Number, min: -180, max: 180 },
      updatedAt: { type: Date, default: null }
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);