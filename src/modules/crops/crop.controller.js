import {
  createCrop,
  getActiveCrops,
  getAllCrops,
} from "./crop.service.js";

// POST /crops
// Only admins reach this controller (verifyToken + verifyAdmin).
export async function addCrop(req, res) {
  const crop = await createCrop(req.body);

  res.status(201).json({
    message: "Crop created successfully.",
    crop,
  });
}

// GET /crops
// Admin only: returns every crop as an array.
export async function listCrops(req, res) {
  const crops = await getAllCrops();
  res.json(crops);
}

// GET /crops/active
// Verified operators and admins: returns only active crops.
export async function listActiveCrops(req, res) {
  const crops = await getActiveCrops();
  res.json(crops);
}
