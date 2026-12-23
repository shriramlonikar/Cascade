import { app } from "./app";
import express from "express";
import mongoose from "mongoose";

async function connect() {
  try {
    await mongoose.connect(
      process.env.MONGODB_URI || "mongodb://127.0.0.1:27019/cascade",
      { serverSelectionTimeoutMS: 2000, socketTimeoutMS: 5000 },
    );
  } catch {
    console.warn(
      "MongoDB unavailable. Simulations are unsaved. Retrying in 5 seconds.",
    );
    setTimeout(connect, 5000).unref();
  }
}
void connect();
if (process.argv.includes("--production"))
  app.use(express.static("client/dist"));
else
  app.use(
    (
      await (
        await import("vite")
      ).createServer({
        root: "client",
        server: { middlewareMode: true, fs: { allow: [process.cwd()] } },
      })
    ).middlewares,
  );
app.listen(5173, "127.0.0.1", () =>
  console.log("Cascade http://127.0.0.1:5173"),
);
