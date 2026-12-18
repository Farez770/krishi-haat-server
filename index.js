import app from "./src/app.js";
import { connectToMongoDB } from "./src/config/database.js";
import { PORT } from "./src/config/env.js";

// This file only connects to MongoDB and starts the Express server.
// App setup (CORS, routes, middleware) lives in src/app.js.
async function startServer() {
  await connectToMongoDB();

  app.listen(PORT, () => {
    console.log(`KrishiHaat API listening on port ${PORT}`);
    console.log(`API running at http://localhost:${PORT}`);
  });
}

startServer();
