import { ObjectId } from "mongodb";
import { getDb } from "../../config/database.js";
import { AppError } from "../../utils/AppError.js";

// Return operators where isVerified is not true yet.
export async function getPendingOperators() {
  const db = getDb();

  try {
    const operators = await db
      .collection("user")
      .find({ role: "operator", isVerified: { $ne: true } })
      .project({
        name: 1,
        email: 1,
        phone: 1,
        district: 1,
        farmName: 1,
        createdAt: 1,
      })
      .sort({ createdAt: 1 })
      .toArray();

    // Convert ObjectId to string so the JSON response stays the same.
    return operators.map((operator) => ({
      ...operator,
      _id: operator._id.toString(),
    }));
  } catch (error) {
    console.dir(error);
    throw new AppError(500, "Could not load pending operators.");
  }
}

// Set isVerified to true for one operator account.
export async function verifyOperatorById(id) {
  const db = getDb();

  if (!ObjectId.isValid(id)) {
    throw new AppError(400, "Invalid operator id.");
  }

  try {
    const operator = await db.collection("user").findOneAndUpdate(
      { _id: new ObjectId(id), role: "operator" },
      { $set: { isVerified: true, updatedAt: new Date() } },
      { returnDocument: "after" },
    );

    if (!operator) {
      throw new AppError(404, "Operator not found.");
    }

    return { ...operator, _id: operator._id.toString() };
  } catch (error) {
    // 404 is an expected error, so send it back unchanged.
    if (error instanceof AppError) throw error;

    console.dir(error);
    throw new AppError(500, "Could not verify the operator.");
  }
}
