import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { config } from "../config";
import { query } from "../db/query";
import { sql } from "../db/pool";
import { notificationEmail } from "./content";

interface EmailJob {
  id: number;
  email: string;
  attempts: number;
  title: string;
  resourceType: string | null;
  resourceId: number | null;
}

export const claimEmailStatement = `SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
    UPDATE target SET status='SENDING', leaseToken=@lease,
      leaseUntil=DATEADD(minute,2,SYSUTCDATETIME()), attempts=attempts+1
      OUTPUT inserted.id,u.email,inserted.attempts,n.title,n.resourceType,n.resourceId
      FROM dbo.notification_email_outbox target
      JOIN dbo.notifications n ON n.id=target.notificationId
      JOIN dbo.users u ON u.id=n.recipientId
      WHERE target.id=(
        SELECT TOP 1 id FROM dbo.notification_email_outbox WITH (UPDLOCK,READPAST,READCOMMITTEDLOCK)
        WHERE (status='PENDING' AND nextAttemptAt<=SYSUTCDATETIME())
           OR (status='SENDING' AND leaseUntil<SYSUTCDATETIME())
        ORDER BY id
      )`;

export function startEmailWorker(): () => Promise<void> {
  if (!config.SMTP_ENABLED) {
    console.log("Email notifications are disabled (SMTP_ENABLED=false)");
    return async () => {};
  }
  const transporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
    requireTLS: !config.SMTP_SECURE,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000
  });
  let stopped = false;
  let running: Promise<void> | null = null;
  let timer: NodeJS.Timeout | undefined;

  async function processOne(): Promise<void> {
    const lease = randomUUID();
    const result = await query<EmailJob>(claimEmailStatement, (request) => request.input("lease", sql.UniqueIdentifier, lease));
    const job = result.recordset[0];
    if (!job) return;
    try {
      const content = notificationEmail(job, config.PORTAL_BASE_URL);
      await transporter.sendMail({
        from: config.EMAIL_USER,
        to: job.email,
        ...content
      });
      await query(`UPDATE dbo.notification_email_outbox SET status='SENT',sentAt=SYSUTCDATETIME(),leaseUntil=NULL,leaseToken=NULL,lastError=NULL
        WHERE id=@id AND leaseToken=@lease`,
      (request) => request.input("id", sql.Int, job.id).input("lease", sql.UniqueIdentifier, lease));
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code.slice(0, 100) : "delivery_error";
      console.error("Email notification delivery failed", { outboxId: job.id, attempt: job.attempts, code });
      await query(`UPDATE dbo.notification_email_outbox SET status=CASE WHEN attempts>=10 THEN 'FAILED' ELSE 'PENDING' END,
        nextAttemptAt=DATEADD(minute,5,SYSUTCDATETIME()),leaseUntil=NULL,leaseToken=NULL,lastError=@error
        WHERE id=@id AND leaseToken=@lease`,
      (request) => request.input("id", sql.Int, job.id).input("lease", sql.UniqueIdentifier, lease).input("error", sql.NVarChar(500), code));
    }
  }

  function schedule(): void {
    if (stopped) return;
    running = processOne().catch((error: unknown) => {
      console.error("Email notification worker failed", error instanceof Error ? error.message : "Unknown error");
    }).finally(() => {
      running = null;
      if (!stopped) timer = setTimeout(schedule, 15000);
    });
  }
  schedule();
  return async () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    if (running) await running;
    transporter.close();
  };
}
