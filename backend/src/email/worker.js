"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.claimEmailStatement = void 0;
exports.startEmailWorker = startEmailWorker;
const node_crypto_1 = require("node:crypto");
const nodemailer_1 = __importDefault(require("nodemailer"));
const config_1 = require("../config");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const content_1 = require("./content");
exports.claimEmailStatement = `SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
    UPDATE target SET status='SENDING', leaseToken=@lease,
      leaseUntil=DATEADD(minute,2,SYSUTCDATETIME()), attempts=attempts+1
      OUTPUT inserted.id,u.email,inserted.attempts,n.title,n.resourceType,n.resourceId,n.createdAt
      FROM dbo.notification_email_outbox target
      JOIN dbo.notifications n ON n.id=target.notificationId
      JOIN dbo.users u ON u.id=n.recipientId
      WHERE target.id=(
        SELECT TOP 1 id FROM dbo.notification_email_outbox WITH (UPDLOCK,READPAST,READCOMMITTEDLOCK)
        WHERE (status='PENDING' AND nextAttemptAt<=SYSUTCDATETIME())
           OR (status='SENDING' AND leaseUntil<SYSUTCDATETIME())
        ORDER BY id
      )`;
function startEmailWorker() {
    if (!config_1.config.SMTP_ENABLED) {
        console.log("Email notifications are disabled (SMTP_ENABLED=false)");
        return async () => { };
    }
    const transporter = nodemailer_1.default.createTransport({
        host: config_1.config.SMTP_HOST,
        port: config_1.config.SMTP_PORT,
        secure: config_1.config.SMTP_SECURE,
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 30000
    });
    let stopped = false;
    let running = null;
    let timer;
    async function processOne() {
        const lease = (0, node_crypto_1.randomUUID)();
        const result = await (0, query_1.query)(exports.claimEmailStatement, (request) => request.input("lease", pool_1.sql.UniqueIdentifier, lease));
        const job = result.recordset[0];
        if (!job)
            return;
        try {
            let creator;
            let assignmentMessage;
            if ((job.title === "Disclosure submitted" || job.title === "Disclosure assigned") && job.resourceType === "disclosure" && job.resourceId !== null) {
                const contact = await (0, query_1.query)(`SELECT creator.displayName,creator.email,creator.phone
           FROM dbo.notification_email_outbox o
           JOIN dbo.notifications n ON n.id=o.notificationId
           JOIN dbo.disclosures d ON d.id=n.resourceId
           JOIN dbo.users creator ON creator.id=d.createdBy
           JOIN dbo.users recipient ON recipient.id=n.recipientId AND recipient.isActive=1
           WHERE o.id=@id AND n.title IN ('Disclosure submitted','Disclosure assigned') AND n.resourceType='disclosure'
             AND EXISTS (SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
               WHERE ur.userId=recipient.id AND r.name='MANAGER_IP')`, (request) => request.input("id", pool_1.sql.Int, job.id));
                creator = contact.recordset[0];
            }
            if (job.title === "Disclosure assignment accepted" && job.resourceType === "disclosure") {
                const contact = await (0, query_1.query)(`
          SELECT n.message FROM dbo.notification_email_outbox o JOIN dbo.notifications n ON n.id=o.notificationId
          JOIN dbo.disclosures d ON d.id=n.resourceId AND d.createdBy=n.recipientId
          JOIN dbo.users u ON u.id=n.recipientId AND u.isActive=1
          WHERE o.id=@id AND n.title='Disclosure assignment accepted' AND n.resourceType='disclosure'`, (request) => request.input("id", pool_1.sql.Int, job.id));
                assignmentMessage = contact.recordset[0]?.message;
            }
            const content = (0, content_1.notificationEmail)(job, config_1.config.PORTAL_BASE_URL, creator, assignmentMessage);
            await transporter.sendMail({
                from: config_1.config.EMAIL_USER,
                to: job.email,
                ...content
            });
            await (0, query_1.query)(`UPDATE dbo.notification_email_outbox SET status='SENT',sentAt=SYSUTCDATETIME(),leaseUntil=NULL,leaseToken=NULL,lastError=NULL
        WHERE id=@id AND leaseToken=@lease`, (request) => request.input("id", pool_1.sql.Int, job.id).input("lease", pool_1.sql.UniqueIdentifier, lease));
        }
        catch (error) {
            const code = error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code.slice(0, 100) : "delivery_error";
            const command = error && typeof error === "object" && "command" in error
                && ["API", "MAIL FROM", "RCPT TO", "DATA"].includes(error.command) ? error.command : undefined;
            const responseCode = error && typeof error === "object" && "responseCode" in error
                && Number.isInteger(error.responseCode) && error.responseCode >= 400 && error.responseCode <= 599
                ? error.responseCode : undefined;
            const enhancedStatus = error && typeof error === "object" && "response" in error && typeof error.response === "string"
                ? error.response.match(/(?:^|[\s-])([245]\.\d{1,3}\.\d{1,3})(?:\s|$)/)?.[1] : undefined;
            const diagnostic = [code, command, responseCode, enhancedStatus].filter((value) => value !== undefined).join(" ");
            console.error("Email notification delivery failed", { outboxId: job.id, attempt: job.attempts, code, command, responseCode, enhancedStatus });
            await (0, query_1.query)(`UPDATE dbo.notification_email_outbox SET status=CASE WHEN attempts>=10 THEN 'FAILED' ELSE 'PENDING' END,
        nextAttemptAt=DATEADD(minute,CASE WHEN attempts>=5 THEN 60 ELSE 5*POWER(2,attempts-1) END,SYSUTCDATETIME()),leaseUntil=NULL,leaseToken=NULL,lastError=@error
        WHERE id=@id AND leaseToken=@lease`, (request) => request.input("id", pool_1.sql.Int, job.id).input("lease", pool_1.sql.UniqueIdentifier, lease).input("error", pool_1.sql.NVarChar(500), diagnostic));
        }
    }
    function schedule() {
        if (stopped)
            return;
        running = processOne().catch((error) => {
            console.error("Email notification worker failed", error instanceof Error ? error.message : "Unknown error");
        }).finally(() => {
            running = null;
            if (!stopped)
                timer = setTimeout(schedule, 15000);
        });
    }
    schedule();
    return async () => {
        stopped = true;
        if (timer)
            clearTimeout(timer);
        if (running)
            await running;
        transporter.close();
    };
}
