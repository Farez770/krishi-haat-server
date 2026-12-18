import { MongoClient } from "mongodb";
import { MONGODB_URL } from "./env.js";
import { AppError } from "../utils/AppError.js";

// The existing KrishiHaat database. Do not create a new database name here.
const DATABASE_NAME = "krishi-haat-DB";

// This backend still uses the native MongoDB driver.
// Mongoose models will be added later during the Mongoose migration phase.
let client;
let db;

export async function connectToMongoDB() {
  try {
    if (!MONGODB_URL) {
      throw new Error("MONGODB_URL is missing from the environment.");
    }

    client = new MongoClient(MONGODB_URL);
    await client.connect();
    db = client.db(DATABASE_NAME);
    console.log("You successfully connected to MongoDB!");
    return db;
  } catch (error) {
    console.dir(error);
  }
}

export function isDatabaseConnected() {
  return Boolean(db);
}

// Every service gets the shared database connection from here.
// If the server is not connected yet, return a clear 503 error.
export function getDb() {
  if (!db) {
    throw new AppError(503, "Database is not connected yet.");
  }

  return db;
}
