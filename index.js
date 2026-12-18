import { MongoClient, ObjectId } from "mongodb";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { createRemoteJWKSet, jwtVerify } from "jose";

dotenv.config();

const app = express();

// URL of the Next.js app (where BetterAuth runs).
const CLIENT_URL = (
  process.env.CLIENT_URL ||
  process.env.BETTER_AUTH_URL ||
  "http://localhost:3000"
).replace(/\/$/, "");

// BetterAuth signs JWT tokens with this issuer and audience.
const AUTH_URL = (
  process.env.BETTER_AUTH_URL ||
  process.env.CLIENT_URL ||
  "http://localhost:3000"
).replace(/\/$/, "");

const port = process.env.PORT || 5000;

// The browser sends the JWT in the Authorization header, so CORS must allow it.
app.use(
  cors({
    origin: CLIENT_URL,
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.use(express.json());

// // Public keys from BetterAuth's JWKS endpoint.
// // They are used to check that a JWT token is real (not fake).
// const JWKS = createRemoteJWKSet(new URL("/api/auth/jwks", AUTH_URL));

const client = new MongoClient(`${process.env.MONGODB_URL}`);
let db;

export async function connectToMongoDB() {
  try {
    await client.connect();
    db = client.db("krishi-haat-DB");
    console.log("You successfully connected to MongoDB!");
    return db;
  } catch (err) {
    console.dir(err);
  }
}

// function databaseReady(res) {
//   if (!db) {
//     res.status(503).json({ message: "Database is not connected yet." });
//     return false;
//   }
//   return true;
// }

// Step 1: Read "Authorization: Bearer <token>".
// Step 2: Verify the JWT signature using the JWKS public keys.
// Step 3: Load the user from MongoDB so role and isVerified are always fresh.
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";

  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  const token = authHeader.slice("Bearer ".length).trim();

  if (!token) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: AUTH_URL,
      audience: AUTH_URL,
    });

    if (!databaseReady(res)) return;

    const userId = typeof payload.sub === "string" ? payload.sub : "";

    if (!ObjectId.isValid(userId)) {
      return res.status(401).json({ message: "Invalid login token." });
    }

    const user = await db
      .collection("user")
      .findOne({ _id: new ObjectId(userId) });

    if (!user) {
      return res
        .status(401)
        .json({ message: "User not found. Please log in again." });
    }

    req.user = {
      id: String(user._id),
      name: user.name || "",
      email: user.email || "",
      role: user.role || "user",
      isVerified: Boolean(user.isVerified),
      farmName: user.farmName || "",
      district: user.district || "",
    };

    next();
  } catch (error) {
    return res.status(401).json({
      message: "Your login token is invalid or expired. Please log in again.",
    });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ message: "Admin access is required." });
  }

  next();
}

app.get("/", (req, res) => {
  res.send("KrishiHaat API is running.");
});

app.get("/health", (req, res) => {
  res.json({ status: "ok", database: Boolean(db) });
});

// Admin: list operators who are still waiting for verification.
// app.get(
//   "/admin/operators/pending",
//   requireAuth,
//   requireAdmin,
//   async (req, res) => {
//     if (!databaseReady(res)) return;

//     try {
//       const operators = await db
//         .collection("user")
//         .find({ role: "operator", isVerified: { $ne: true } })
//         .project({
//           name: 1,
//           email: 1,
//           phone: 1,
//           district: 1,
//           farmName: 1,
//           createdAt: 1,
//         })
//         .sort({ createdAt: 1 })
//         .toArray();

//       res.json(
//         operators.map((operator) => ({
//           ...operator,
//           _id: operator._id.toString(),
//         })),
//       );
//     } catch (error) {
//       console.dir(error);
//       res.status(500).json({ message: "Could not load pending operators." });
//     }
//   },
// );

// Admin: mark an operator as verified.
// app.patch(
//   "/admin/operators/:id/verify",
//   requireAuth,
//   requireAdmin,
//   async (req, res) => {
//     if (!databaseReady(res)) return;

//     const { id } = req.params;

//     if (!ObjectId.isValid(id)) {
//       return res.status(400).json({ message: "Invalid operator id." });
//     }

//     try {
//       const operator = await db
//         .collection("user")
//         .findOneAndUpdate(
//           { _id: new ObjectId(id), role: "operator" },
//           { $set: { isVerified: true, updatedAt: new Date() } },
//           { returnDocument: "after" },
//         );

//       if (!operator) {
//         return res.status(404).json({ message: "Operator not found." });
//       }

//       res.json({
//         message: "Operator verified successfully.",
//         operator: { ...operator, _id: operator._id.toString() },
//       });
//     } catch (error) {
//       console.dir(error);
//       res.status(500).json({ message: "Could not verify the operator." });
//     }
//   },
// );

// Operators can create batches only after an admin verifies them.
// app.post("/batches", requireAuth, async (req, res) => {
//   if (!databaseReady(res)) return;

//   if (req.user.role !== "operator") {
//     return res
//       .status(403)
//       .json({ message: "Only operator accounts can create batches." });
//   }

//   if (!req.user.isVerified) {
//     return res.status(403).json({
//       message:
//         "Your account is waiting for admin verification. You can create batches after you are verified.",
//     });
//   }

//   const body = req.body || {};
//   const cropName = String(body.cropName || "").trim();
//   const category = String(body.category || "").trim();
//   const unit = String(body.unit || "").trim();
//   const quantity = Number(body.quantity);
//   const price = Number(body.price);
//   const harvestDate = body.harvestDate ? new Date(body.harvestDate) : null;

//   const isValidDate =
//     harvestDate instanceof Date && !Number.isNaN(harvestDate.getTime());

//   if (
//     !cropName ||
//     !category ||
//     !unit ||
//     !Number.isFinite(quantity) ||
//     quantity <= 0 ||
//     !Number.isFinite(price) ||
//     price <= 0 ||
//     !isValidDate
//   ) {
//     return res
//       .status(400)
//       .json({ message: "Please provide valid batch information." });
//   }

//   try {
//     const batch = {
//       cropName,
//       category,
//       quantity,
//       unit,
//       price,
//       harvestDate,
//       operatorId: req.user.id,
//       operatorName: req.user.name,
//       farmName: req.user.farmName,
//       district: req.user.district,
//       status: "open",
//       createdAt: new Date(),
//     };

//     const result = await db.collection("batches").insertOne(batch);

//     res.status(201).json({
//       message: "Harvest batch created successfully.",
//       batch: { ...batch, _id: result.insertedId.toString() },
//     });
//   } catch (error) {
//     console.dir(error);
//     res.status(500).json({ message: "Could not create the harvest batch." });
//   }
// });

async function startServer() {
  await connectToMongoDB();

  app.listen(port, () => {
    console.log(`KrishiHaat API listening on port ${port}`);
    console.log(`API running at http://localhost:${port}`);
  });
}

startServer();
