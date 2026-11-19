import { app } from "./app";
import { config } from "./config";
import { closePool } from "./db/pool";
import { startEmailWorker } from "./email/worker";

const stopEmailWorker = startEmailWorker();
const server = app.listen(config.PORT, () => {
  console.log(`ARC-LNR API listening on port ${config.PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => {
      void stopEmailWorker().then(closePool).finally(() => process.exit(0));
    });
  });
}
