import { app } from "./app";
import { config } from "./config";
import { closePool } from "./db/pool";
import { startEmailWorker } from "./email/worker";
import { startAssignmentWorker } from "./workflow/assignmentWorker";

const stopEmailWorker = startEmailWorker();
const stopAssignmentWorker = startAssignmentWorker();
const server = app.listen(config.PORT, () => {
  console.log(`ARC-LNR API listening on port ${config.PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => {
      void Promise.all([stopEmailWorker(), stopAssignmentWorker()]).then(closePool).finally(() => process.exit(0));
    });
  });
}
