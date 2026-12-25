require("node:dns").setServers(["1.1.1.1"]);

require("dotenv").config();
console.log("JWT secret loaded:", Boolean(process.env.JWT_SECRET));

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const swaggerUi = require("swagger-ui-express");

const app = express();

app.use(cors());

// Webhook needs the original request body.
app.use(
  "/api/payments",
  express.raw({ type: "application/json" }),
  require("./routes/payments")
);

app.use(express.json());

app.get("/", (req, res) => {
  res.json({
    project: "Tomato Live",
    status: "Backend is running"
  });
});

app.use("/api/auth", require("./routes/auth"));
app.use("/api/orders", require("./routes/orders"));

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "Tomato Live" });
});

const apiDocs = {
  openapi: "3.0.3",
  info: { title: "Tomato Live API", version: "1.0.0" },
  paths: {
    "/api/health": {
      get: {
        summary: "Check server health",
        responses: {
          "200": { description: "Server is running" }
        }
      }
    }
  }
};

app.use("/docs", swaggerUi.serve, swaggerUi.setup(apiDocs));

mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.error("MongoDB connection failed:", err.message));

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Tomato Live running on port ${PORT}`);
});