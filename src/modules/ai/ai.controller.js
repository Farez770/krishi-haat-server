import { generateReply } from "./ai.service.js";

export async function chat(req, res) {
  res.set("Cache-Control", "no-store");
  res.json(await generateReply(req.body));
}
