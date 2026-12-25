const express = require("express");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const Order = require("../models/Order");

const router = express.Router();

router.post("/webhook", async (req, res) => {
  try {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;

    if (!secret) {
      return res.status(503).json({
        error: "Payment webhook is not configured"
      });
    }

    if (!Buffer.isBuffer(req.body)) {
      return res.status(400).json({
        error: "Expected a raw JSON body"
      });
    }

    const parts = Object.fromEntries(
      (req.get("X-Signature") || "")
        .split(",")
        .map(part => part.trim().split("="))
    );

    const { t, v1 } = parts;
    const now = Math.floor(Date.now() / 1000);

    if (
      !t || !/^\d+$/.test(t) ||
      Math.abs(now - Number(t)) > 300 ||
      !v1 || !/^[a-fA-F0-9]{64}$/.test(v1)
    ) {
      return res.status(401).json({
        error: "Invalid signature or timestamp"
      });
    }

    const expected = crypto
      .createHmac("sha256", secret)
      .update(`${t}.`)
      .update(req.body)
      .digest();

    if (!crypto.timingSafeEqual(expected, Buffer.from(v1, "hex"))) {
      return res.status(401).json({
        error: "Invalid signature"
      });
    }

    let event;
    try {
      event = JSON.parse(req.body.toString("utf8"));
    } catch {
      return res.status(400).json({ error: "Invalid JSON" });
    }

    const orderId = event?.data?.order_id;
    const amount = event?.data?.amount;

    if (
      event?.type !== "payment.succeeded" ||
      typeof event.id !== "string" || !event.id.trim() ||
      typeof orderId !== "string" ||
      !mongoose.isValidObjectId(orderId) ||
      typeof amount !== "number" || !Number.isFinite(amount)
    ) {
      return res.status(400).json({ error: "Invalid payment event" });
    }

    const order = await Order.findById(orderId);

    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }

    if (order.total !== amount) {
      return res.status(400).json({ error: "Amount mismatch" });
    }

    const updated = await Order.findOneAndUpdate(
      {
        _id: orderId,
        paymentStatus: "pending",
        status: "placed"
      },
      {
        $set: {
          paymentStatus: "succeeded",
          paymentEventId: event.id
        }
      },
      { new: true }
    );

    if (!updated) {
      const current = await Order.findById(orderId);

      if (
        current?.paymentStatus === "succeeded" &&
        current.paymentEventId === event.id
      ) {
        return res.json({ ok: true, duplicate: true });
      }

      return res.status(409).json({
        error: "Order cannot receive this payment"
      });
    }

    return res.json({ ok: true, order_id: updated._id });
  } catch (err) {
    console.error("Payment webhook error:", err.message);
    return res.status(500).json({ error: "Payment processing failed" });
  }
});

module.exports = router;