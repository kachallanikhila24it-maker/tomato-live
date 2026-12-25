const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");

const router = express.Router();

router.post("/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "Name, email and password are required"
      });
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        message: "Email already registered"
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await User.create({
      name,
      email,
      passwordHash,
      role: "customer"
    });

    return res.status(201).json({
      message: "Registration successful",
      userId: user._id
    });
  } catch (err) {
    return res.status(500).json({
      message: "Registration failed"
    });
  }
});

const jwt = require("jsonwebtoken");

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (typeof email !== "string" ||
        typeof password !== "string" ||
        !email.trim() || !password) {
      return res.status(400).json({
        message: "Email and password are required"
      });
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase()
    });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    const token = jwt.sign(
      { role: user.role },
      process.env.JWT_SECRET,
      { subject: user._id.toString(), expiresIn: "1h" }
    );

    return res.json({ message: "Login successful", token });
  }   catch (err) {
  console.error("Login error:", err.name, err.message);
  return res.status(500).json({ message: "Login failed" });
}
});

const auth = require("../middleware/auth");

router.patch("/rider/availability", auth, async (req, res) => {
  try {
    const rider = await User.findById(req.user.id);

    if (!rider || rider.role !== "rider") {
      return res.status(403).json({
        message: "Rider access required"
      });
    }

    const { isOnline } = req.body;

    if (typeof isOnline !== "boolean") {
      return res.status(400).json({
        message: "isOnline must be true or false"
      });
    }

    rider.isOnline = isOnline;
    await rider.save();

    return res.json({
      message: "Availability updated",
      isOnline: rider.isOnline
    });
  } catch (err) {
    return res.status(500).json({
      message: "Availability update failed"
    });
  }
});

module.exports = router;