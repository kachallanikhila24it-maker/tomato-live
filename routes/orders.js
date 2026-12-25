const { createHash } = require("crypto");
const express = require("express");
const Order = require("../models/Order");
const User = require("../models/User");
const auth = require("../middleware/auth");

const router = express.Router();

router.get("/rider", auth, async (req, res) => {
  if (req.user.role !== "rider") {
    return res.status(403).json({ message: "Rider access required" });
  }

  try {
    const orders = await Order.find({ rider: req.user.id })
      .sort({ createdAt: -1 });

    return res.json(orders);
  } catch (err) {
    console.error("Rider orders fetch failed:", err.message);
    return res.status(500).json({ message: "Rider orders fetch failed" });
  }
});

router.get("/health", (req, res) => {
  res.json({ message: "Orders route is mounted" });
});

router.post("/", auth, async (req, res) => {
  if (req.user.role !== "customer") {
    return res.status(403).json({ message: "Customer access required" });
  }

  const key = req.get("Idempotency-Key")?.trim();
  if (!key || key.length > 128) {
    return res.status(400).json({
      message: "Valid Idempotency-Key required"
    });
  }

  const { items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      message: "At least one item is required"
    });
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

  const hash = createHash("sha256")
    .update(JSON.stringify(normalized))
    .digest("hex");

  try {
    const order = await Order.create({
      customer: req.user.id,
      items: normalized,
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

        if (!existing) {
          return res.status(409).json({ message: "Retry order request" });
        }

        if (existing.requestHash !== hash) {
          return res.status(409).json({
            message: "Key already used with different items"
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

router.get("/", auth, async (req, res) => {
  if (req.user.role !== "customer") {
    return res.status(403).json({ message: "Customer access required" });
  }

  try {
    const orders = await Order.find({ customer: req.user.id })
      .sort({ createdAt: -1 });

    return res.json(orders);
  } catch (err) {
    console.error("Order fetch failed:", err.message);
    return res.status(500).json({ message: "Order fetch failed" });
  }
});

router.get("/offers", auth, async (req, res) => {
  if (req.user.role !== "rider") {
    return res.status(403).json({ message: "Rider access required" });
  }

  try {
    const offers = await Order.find({
      status: "placed",
      rider: null,
      offeredTo: req.user.id,
      offerExpiresAt: { $gt: new Date() }
    });

    return res.status(200).json(offers);
  } catch (err) {
    console.error("Offer fetch failed:", err.message);
    return res.status(500).json({ message: "Failed to fetch offers" });
  }
});

router.get("/:id", auth, async (req, res) => {
  if (req.user.role !== "customer") {
    return res.status(403).json({ message: "Customer access required" });
  }

  if (!/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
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
    console.error("Order fetch failed:", err.message);
    return res.status(500).json({ message: "Order fetch failed" });
  }
});

router.patch("/:id/assign", auth, async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  const { riderId } = req.body || {};
  const validId = id =>
    typeof id === "string" && /^[a-fA-F0-9]{24}$/.test(id);

  if (!validId(req.params.id) || !validId(riderId)) {
    return res.status(400).json({ message: "Invalid order or rider ID" });
  }

  try {
    const rider = await User.findOne({ _id: riderId, role: "rider" });

    if (!rider) {
      return res.status(404).json({ message: "Rider not found" });
    }

    if (!rider.isOnline) {
      return res.status(409).json({ message: "Rider is offline" });
    }

    const order = await Order.findOneAndUpdate(
      {
        _id: req.params.id,
        status: "placed",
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
      return res.status(409).json({
        message: "Order unavailable or an offer is still active"
      });
    }

    return res.json(order);
  } catch (err) {
    console.error("Assignment failed:", err.message);
    return res.status(500).json({ message: "Assignment failed" });
  }
});

router.patch("/:id/status", auth, async (req, res) => {
  if (req.user.role !== "rider") {
    return res.status(403).json({ message: "Rider access required" });
  }

  if (!/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
    return res.status(400).json({ message: "Invalid order ID" });
  }

  const { status } = req.body || {};
  if (status !== "picked_up" && status !== "delivered") {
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
      return res.status(409).json({
        message: "Order not assigned to this rider or invalid status transition"
      });
    }

    return res.json(order);
  } catch (err) {
    console.error("Status update failed:", err.message);
    return res.status(500).json({ message: "Status update failed" });
  }
});

router.post("/:id/offer", auth, async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }

  const { riderId } = req.body || {};
  const validId = id =>
    typeof id === "string" && /^[a-fA-F0-9]{24}$/.test(id);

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
        status: "placed",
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
      return res.status(409).json({
        message: "Order unavailable, offer active, or rider already offered"
      });
    }

    return res.json(order);
  } catch (err) {
    console.error("Offer creation failed:", err.message);
    return res.status(500).json({ message: "Offer creation failed" });
  }
});

router.patch("/:id/accept", auth, async (req, res) => {
  if (req.user.role !== "rider") {
    return res.status(403).json({ message: "Rider access required" });
  }

  if (!/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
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
        status: "placed",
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
      return res.status(409).json({
        message: "Offer expired or unavailable"
      });
    }

    return res.json(order);
  } catch (err) {
    console.error("Offer acceptance failed:", err.message);
    return res.status(500).json({ message: "Offer acceptance failed" });
  }
});

router.patch("/:id/location", auth, async (req, res) => {
  if (req.user.role !== "rider") {
    return res.status(403).json({ message: "Rider access required" });
  }

  if (!/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
    return res.status(400).json({ message: "Invalid order ID" });
  }

  const { latitude, longitude, etaMinutes } = req.body || {};

  if (
    !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
    !Number.isFinite(longitude) || longitude < -180 || longitude > 180
  ) {
    return res.status(400).json({ message: "Invalid coordinates" });
  }

  if (
    etaMinutes !== undefined &&
    (!Number.isInteger(etaMinutes) || etaMinutes < 0)
  ) {
    return res.status(400).json({
      message: "etaMinutes must be a non-negative integer"
    });
  }

  const updates = {
    riderLocation: { latitude, longitude, updatedAt: new Date() }
  };

  if (etaMinutes !== undefined) {
    updates.etaMinutes = etaMinutes;
  }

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
      return res.status(409).json({
        message: "Order not assigned to this rider or no longer active"
      });
    }

    return res.json(order);
  } catch (err) {
    console.error("Location update failed:", err.message);
    return res.status(500).json({ message: "Location update failed" });
  }
});

let dispatchRunning = false;

async function dispatchOrders() {
  if (dispatchRunning) return;
  dispatchRunning = true;

  try {
    const now = new Date();

    const orders = await Order.find({
      status: "placed",
      rider: null,
      $or: [
        { offeredTo: null },
        { offerExpiresAt: { $lte: now } }
      ]
    }).sort({ createdAt: 1 });

    for (const order of orders) {
      const rider = await User.findOne({
        role: "rider",
        isOnline: true,
        _id: { $nin: order.offeredRiders || [] }
      }).sort({ _id: 1 });

      if (!rider) continue;

      const offerTime = new Date();

      const updated = await Order.findOneAndUpdate(
        {
          _id: order._id,
          status: "placed",
          rider: null,
          offeredRiders: { $ne: rider._id },
          $or: [
            { offeredTo: null },
            { offerExpiresAt: { $lte: offerTime } }
          ]
        },
        {
          $set: {
            offeredTo: rider._id,
            offerExpiresAt: new Date(
              offerTime.getTime() + 30000
            )
          },
          $addToSet: {
            offeredRiders: rider._id
          }
        },
        { returnDocument: "after", runValidators: true }
      );

      if (updated) {
        console.log(
          "Automatic offer created:",
          updated._id.toString()
        );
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