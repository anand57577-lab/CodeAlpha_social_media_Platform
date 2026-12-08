"use strict";

require("dotenv").config();

const app = require("./app");
const prisma = require("./config/prisma");
const { validateCoreEnv } = require("./config/env");

const PORT = process.env.PORT || 8001;

async function startServer() {
  try {
    validateCoreEnv();
    await prisma.$connect();

    console.log("PostgreSQL connected successfully");

    app.listen(PORT, () => {
      console.log(`Aura API running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start Aura API:", error.message);

    await prisma.$disconnect();

    process.exit(1);
  }
}

async function shutdown() {
  console.log("Shutting down Aura API...");

  await prisma.$disconnect();

  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

startServer();
