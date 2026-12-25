require("dotenv").config();

require("dns").setServers(["1.1.1.1"]);

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/User");

async function createAdmin() {
  try {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;

    if (!email || !password || password.length < 8) {
      throw new Error("Set admin email and a password of 8+ characters.");
    }

    await mongoose.connect(process.env.MONGODB_URI);

    const existing = await User.findOne({ email });
    if (existing) {
      throw new Error("Email already registered. Use a different email.");
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await User.create({
      name: "Test Admin",
      email,
      passwordHash,
      role: "admin"
    });

    console.log("Admin created successfully");
  } catch (err) {
    console.error("Admin setup failed:", err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

createAdmin();