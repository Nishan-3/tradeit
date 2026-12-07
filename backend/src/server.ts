import "dotenv/config";
import { createApp } from "./app.js";

const port = Number(process.env.PORT) || 4000;
const server = createApp().listen(port, () => {
  console.log(`Server running on port ${port}`);
});
server.requestTimeout = 60_000;
server.headersTimeout = 15_000;
