import {
  createCrop,
  deleteCropById,
  getActiveCrops,
  getAllCrops,
  updateCropById,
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
// Public: returns only active crops as an array.
export async function listActiveCrops(req, res) {
  const crops = await getActiveCrops();
  res.json(crops);
}

// GET /crops/all
// Admin only: returns every crop as an array.
export async function listCrops(req, res) {
  const crops = await getAllCrops();
  res.json(crops);
}

// PATCH /crops/:id
// Admin only: update crop fields or activate/deactivate the crop.
export async function editCrop(req, res) {
  const crop = await updateCropById(req.params.id, req.body);

  res.json({
    message: "Crop updated successfully.",
    crop,
  });
}

// DELETE /crops/:id
// Admin only: delete a crop when no batch uses it.
export async function removeCrop(req, res) {
  await deleteCropById(req.params.id);

  res.json({ message: "Crop deleted successfully." });
}
