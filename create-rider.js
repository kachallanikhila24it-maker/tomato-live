require("dotenv").config();
require("dns").setServers(["1.1.1.1", "8.8.8.8"]);
const mongoose = require("mongoose");
const User = require("./models/User");

async function main() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    const rider = await User.findByIdAndUpdate(
      process.argv[2],
      { role: "rider", isOnline: true },
      { new: true }
    );

    if (!rider) throw new Error("User not found");

    console.log({
      role: rider.role,
      isOnline: rider.isOnline
    });
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

main();