const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    rider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    items: {
      type: [
        {
          name: { type: String, required: true, trim: true },
          quantity: { type: Number, required: true, min: 1 },
          price: { type: Number, required: true, min: 0 }
        }
      ],
      required: true,
      validate: {
        validator: (items) => items.length > 0,
        message: "At least one item is required"
      }
    },
    total: {
      type: Number,
      min: 0,
      default: 0
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 128
    },
    requestHash: { type: String },
    paymentStatus: {
      type: String,
      enum: ["pending", "succeeded"],
      default: "pending"
    },
    paymentEventId: {
      type: String,
      default: null
    },
    riderLocation: {
      latitude: { type: Number, min: -90, max: 90 },
      longitude: { type: Number, min: -180, max: 180 },
      updatedAt: { type: Date }
    },
    etaMinutes: {
      type: Number,
      min: 0,
      default: null
    },
    offeredTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    offerExpiresAt: {
      type: Date,
      default: null
    },
    offeredRiders: {
      type: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }],
      default: []
    },
    status: {
      type: String,
      enum: [
        "placed",
        "accepted",
        "ready",
        "assigned",
        "picked_up",
        "delivered",
        "cancelled"
      ],
      default: "placed"
    }
  },
  { timestamps: true }
);

orderSchema.index(
  { customer: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      idempotencyKey: { $type: "string" }
    }
  }
);

module.exports = mongoose.model("Order", orderSchema);