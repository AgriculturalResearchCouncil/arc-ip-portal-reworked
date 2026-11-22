"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const app_1 = require("./app");
const config_1 = require("./config");
const pool_1 = require("./db/pool");
const worker_1 = require("./email/worker");
const assignmentWorker_1 = require("./workflow/assignmentWorker");
const stopEmailWorker = (0, worker_1.startEmailWorker)();
const stopAssignmentWorker = (0, assignmentWorker_1.startAssignmentWorker)();
const server = app_1.app.listen(config_1.config.PORT, () => {
    console.log(`ARC-LNR API listening on port ${config_1.config.PORT}`);
});
for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
        server.close(() => {
            void Promise.all([stopEmailWorker(), stopAssignmentWorker()]).then(pool_1.closePool).finally(() => process.exit(0));
        });
    });
}
