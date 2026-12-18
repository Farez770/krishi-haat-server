import mongoose from "mongoose";
import { MONGODB_URL } from "./env.js";

// The existing KrishiHaat database. Do not create a new database name here.
const DATABASE_NAME = "krishi-haat-DB";

// Connect Mongoose to the same database and reuse one shared connection.
export async function connectToMongoDB() {
  try {
    if (!MONGODB_URL) {
      throw new Error("MONGODB_URL is missing from the environment.");
    }

    await mongoose.connect(MONGODB_URL, {
      dbName: DATABASE_NAME,
      // Do not let Mongoose create extra indexes on existing collections.
      autoIndex: false,
    });

    console.log("You successfully connected to MongoDB!");
    return mongoose.connection.db;
  } catch (error) {
    // Only log the error type, never connection details or credentials.
    console.error("MongoDB connection failed:", error.name);
  }
}

// readyState 1 means Mongoose is connected and ready to run queries.
export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}
