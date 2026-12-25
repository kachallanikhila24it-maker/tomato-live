const { createHash } = require("crypto");
const express = require("express");
const Order = require("../models/Order");
const User = require("../models/User");
const auth = require("../middleware/auth");

const router = express.Router();

const validId = id =>
  typeof id === "string" && /^[a-fA-F0-9]{24}$/.test(id);

router.get("/health", (req, res) => {
  res.json({ message: "Orders route is mounted" });
});

// Create order
router.post("/", auth, async (req, res) => {
  if (req.user.role !== "customer") {
    return res.status(403).json({ message: "Customer access required" });
  }

  const key = req.get("Idempotency-Key")?.trim();
  const { items, restaurantId } = req.body || {};

  if (!key || key.length > 128) {
    return res.status(400).json({ message: "Valid Idempotency-Key required" });
  }

  if (!validId(restaurantId)) {
    return res.status(400).json({ message: "Valid restaurantId required" });
  }

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: "At least one item is required" });
  }

  const valid = items.every(item =>
    item &&
    typeof item.name === "string" && item.name.trim() &&
    Number.isInteger(item.quantity) && item.quantity >= 1 &&
    Number.isFinite(item.price) && item.price >= 0
  );

  if (!valid) {
    return res.status(400).json({ message: "Invalid item details" });
  }

  const normalized = items.map(({ name, quantity, price }) => ({
    name: name.trim(),
    quantity,
    price
  }));

  const total = normalized.reduce(
    (sum, item) => sum + item.quantity * item.price, 0
  );

  if (!Number.isFinite(total)) {
    return res.status(400).json({ message: "Invalid total" });
  }

  const hash = createHash("sha256")
    .update(JSON.stringify({
      restaurantId: restaurantId.toLowerCase(),
      items: normalized
    }))
    .digest("hex");

  try {
    const restaurant = await User.findOne({
      _id: restaurantId,
      role: "restaurant"
    }).select("_id");

    if (!restaurant) {
      return res.status(404).json({ message: "Restaurant not found" });
    }

    const order = await Order.create({
      customer: req.user.id,
      restaurant: restaurant._id,
      items: normalized,
      total,
      idempotencyKey: key,
      requestHash: hash
    });

    return res.status(201).json(order);
  } catch (err) {
    if (err.code === 11000 && err.keyPattern?.idempotencyKey) {
      try {
        const existing = await Order.findOne({
          customer: req.user.id,
          idempotencyKey: key
        });

        if (!existing || existing.requestHash !== hash) {
          return res.status(409).json({
            message: "Key already used with different order details"
          });
        }

        return res.status(200).json(existing);
      } catch (lookupErr) {
        console.error("Order lookup failed:", lookupErr.message);
      }
    }

    console.error("Order creation failed:", err.message);
    return res.status(500).json({ message: "Order creation failed" });
  }
});

// Customer orders
router.get("/", auth, async (req, res) => {
  if (req.user.role !== "customer") {
    return res.status(403).json({ message: "Customer access required" });
  }

  try {
    const orders = await Order.find({ customer: req.user.id })
      .sort({ createdAt: -1 });
    return res.json(orders);
  } catch (err) {
    return res.status(500).json({ message: "Order fetch failed" });
  }
});

// Rider assigned orders
router.get("/rider", auth, async (req, res) => {
  if (req.user.role !== "rider") {
    return res.status(403).json({ message: "Rider access required" });
  }

  try {
    const orders = await Order.find({ rider: req.user.id })
      .sort({ createdAt: -1 });
    return res.json(orders);
  } catch (err) {
    return res.status(500).json({ message: "Rider orders fetch failed" });
  }
});

// Rider offers
router.get("/offers", auth, async (req, res) => {
  if (req.user.role !== "rider") {
    return res.status(403).json({ message: "Rider access required" });
  }

  try {
    const offers = await Order.find({
      status: "ready",
      rider: null,
      offeredTo: req.user.id,
      offerExpiresAt: { $gt: new Date() }
    });
    return res.json(offers);
  } catch (err) {
    return res.status(500).json({ message: "Offer fetch failed" });
  }
});

// Restaurant status transitions
router.post("/:id/status", auth, async (req, res) => {
  if (req.user.role !== "restaurant") {
    return res.status(403).json({ message: "Restaurant access required" });
  }

  if (!validId(req.params.id)) {
    return res.status(400).json({ message: "Invalid order ID" });
  }

  const { status } = req.body || {};

  if (!["accepted", "ready"].includes(status)) {
    return res.status(400).json({ message: "Invalid status" });
  }

  const previousStatus = status === "accepted" ? "placed" : "accepted";

  try {
    const order = await Order.findOneAndUpdate(
      {
        _id: req.params.id,
        restaurant: req.user.id,
        status: previousStatus,
        paymentStatus: "succeeded"
      },
      { $set: { status } },
      { returnDocument: "after", runValidators: true }
    );

    if (!order) {
      return res.status(409).json({
        message: "Order unavailable, payment pending, or invalid transition"
      });
    }

    return res.json(order);
  } catch (err) {
    return res.status(500).json({ message: "Status update failed" });
  }
});

// Admin manual assignment
router.patch("/:id/assign", auth, async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  const { riderId } = req.body || {};

  if (!validId(req.params.id) || !validId(riderId)) {
    return res.status(400).json({ message: "Invalid order or rider ID" });
  }

  try {
    const rider = await User.findOne({
      _id: riderId,
      role: "rider",
      isOnline: true
    });

    if (!rider) {
      return res.status(409).json({ message: "Online rider not found" });
    }

    const order = await Order.findOneAndUpdate(
      {
        _id: req.params.id,
        status: "ready",
        rider: null,
        $or: [
          { offeredTo: null },
          { offerExpiresAt: { $lte: new Date() } }
        ]
      },
      {
        $set: {
          rider: rider._id,
          status: "assigned",
          offeredTo: null,
          offerExpiresAt: null
        }
      },
      { returnDocument: "after", runValidators: true }
    );

    if (!order) {
      return res.status(409).json({ message: "Order unavailable" });
    }

    return res.json(order);
  } catch (err) {
    return res.status(500).json({ message: "Assignment failed" });
  }
});

// Rider delivery status
router.patch("/:id/status", auth, async (req, res) => {
  if (req.user.role !== "rider") {
    return res.status(403).json({ message: "Rider access required" });
  }

  if (!validId(req.params.id)) {
    return res.status(400).json({ message: "Invalid order ID" });
  }

  const { status } = req.body || {};

  if (!["picked_up", "delivered"].includes(status)) {
    return res.status(400).json({ message: "Invalid status" });
  }

  const previousStatus = status === "picked_up" ? "assigned" : "picked_up";

  try {
    const order = await Order.findOneAndUpdate(
      {
        _id: req.params.id,
        rider: req.user.id,
        status: previousStatus
      },
      { $set: { status } },
      { returnDocument: "after", runValidators: true }
    );

    if (!order) {
      return res.status(409).json({ message: "Invalid status transition" });
    }

    return res.json(order);
  } catch (err) {
    return res.status(500).json({ message: "Status update failed" });
  }
});

// Admin manual offer
router.post("/:id/offer", auth, async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  const { riderId } = req.body || {};

  if (!validId(req.params.id) || !validId(riderId)) {
    return res.status(400).json({ message: "Invalid order or rider ID" });
  }

  try {
    const rider = await User.findOne({
      _id: riderId,
      role: "rider",
      isOnline: true
    });

    if (!rider) {
      return res.status(409).json({ message: "Online rider not found" });
    }

    const now = new Date();
    const order = await Order.findOneAndUpdate(
      {
        _id: req.params.id,
        status: "ready",
        rider: null,
        offeredRiders: { $ne: rider._id },
        $or: [
          { offeredTo: null },
          { offerExpiresAt: { $lte: now } }
        ]
      },
      {
        $set: {
          offeredTo: rider._id,
          offerExpiresAt: new Date(now.getTime() + 30000)
        },
        $addToSet: { offeredRiders: rider._id }
      },
      { returnDocument: "after", runValidators: true }
    );

    if (!order) {
      return res.status(409).json({ message: "Order or offer unavailable" });
    }

    return res.json(order);
  } catch (err) {
    return res.status(500).json({ message: "Offer creation failed" });
  }
});

// Rider accepts offer
router.patch("/:id/accept", auth, async (req, res) => {
  if (req.user.role !== "rider") {
    return res.status(403).json({ message: "Rider access required" });
  }

  if (!validId(req.params.id)) {
    return res.status(400).json({ message: "Invalid order ID" });
  }

  try {
    const rider = await User.findOne({
      _id: req.user.id,
      role: "rider",
      isOnline: true
    });

    if (!rider) {
      return res.status(409).json({ message: "Rider is offline" });
    }

    const order = await Order.findOneAndUpdate(
      {
        _id: req.params.id,
        status: "ready",
        rider: null,
        offeredTo: req.user.id,
        offerExpiresAt: { $gt: new Date() }
      },
      {
        $set: {
          rider: req.user.id,
          status: "assigned",
          offeredTo: null,
          offerExpiresAt: null
        }
      },
      { returnDocument: "after", runValidators: true }
    );

    if (!order) {
      return res.status(409).json({ message: "Offer expired or unavailable" });
    }

    return res.json(order);
  } catch (err) {
    return res.status(500).json({ message: "Offer acceptance failed" });
  }
});

// Rider order location
router.patch("/:id/location", auth, async (req, res) => {
  if (req.user.role !== "rider") {
    return res.status(403).json({ message: "Rider access required" });
  }

  if (!validId(req.params.id)) {
    return res.status(400).json({ message: "Invalid order ID" });
  }

  const { latitude, longitude, etaMinutes } = req.body || {};

  if (
    !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
    !Number.isFinite(longitude) || longitude < -180 || longitude > 180
  ) {
    return res.status(400).json({ message: "Invalid coordinates" });
  }

  if (etaMinutes !== undefined &&
      (!Number.isInteger(etaMinutes) || etaMinutes < 0)) {
    return res.status(400).json({ message: "Invalid etaMinutes" });
  }

  const updates = {
    riderLocation: { latitude, longitude, updatedAt: new Date() }
  };

  if (etaMinutes !== undefined) updates.etaMinutes = etaMinutes;

  try {
    const order = await Order.findOneAndUpdate(
      {
        _id: req.params.id,
        rider: req.user.id,
        status: { $in: ["assigned", "picked_up"] }
      },
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    );

    if (!order) {
      return res.status(409).json({ message: "Order not active for rider" });
    }

    return res.json(order);
  } catch (err) {
    return res.status(500).json({ message: "Location update failed" });
  }
});

// Customer order details
router.get("/:id", auth, async (req, res) => {
  if (req.user.role !== "customer") {
    return res.status(403).json({ message: "Customer access required" });
  }

  if (!validId(req.params.id)) {
    return res.status(400).json({ message: "Invalid order ID" });
  }

  try {
    const order = await Order.findOne({
      _id: req.params.id,
      customer: req.user.id
    });

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    return res.json(order);
  } catch (err) {
    return res.status(500).json({ message: "Order fetch failed" });
  }
});

// Automatic dispatch: ready orders only
let dispatchRunning = false;

async function dispatchOrders() {
  if (dispatchRunning) return;
  dispatchRunning = true;

  try {
    const orders = await Order.find({
      status: "ready",
      rider: null,
      $or: [
        { offeredTo: null },
        { offerExpiresAt: { $lte: new Date() } }
      ]
    }).sort({ createdAt: 1 });

    for (const order of orders) {
      const rider = await User.findOne({
        role: "rider",
        isOnline: true,
        _id: { $nin: order.offeredRiders || [] }
      }).sort({ _id: 1 });

      if (!rider) continue;

      const now = new Date();

      const updated = await Order.findOneAndUpdate(
        {
          _id: order._id,
          status: "ready",
          rider: null,
          offeredRiders: { $ne: rider._id },
          $or: [
            { offeredTo: null },
            { offerExpiresAt: { $lte: now } }
          ]
        },
        {
          $set: {
            offeredTo: rider._id,
            offerExpiresAt: new Date(now.getTime() + 30000)
          },
          $addToSet: { offeredRiders: rider._id }
        },
        { returnDocument: "after", runValidators: true }
      );

      if (updated) {
        console.log("Automatic offer created:", updated._id.toString());
      }
    }
  } catch (err) {
    console.error("Dispatch worker failed:", err.message);
  } finally {
    dispatchRunning = false;
  }
}

const dispatchTimer = setInterval(dispatchOrders, 5000);
dispatchTimer.unref();

module.exports = router;