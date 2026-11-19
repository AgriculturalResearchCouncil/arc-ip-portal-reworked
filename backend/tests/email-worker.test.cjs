const test = require("node:test");
const assert = require("node:assert/strict");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

for (const shouldFail of [false, true]) {
  test(`email worker ${shouldFail ? "records delivery failures" : "sends generic email and records acceptance"}`, async () => {
    const calls = [];
    let resolveFinished;
    const finished = new Promise((resolve) => { resolveFinished = resolve; });
    const sender = { sendMail: async (message) => {
      calls.push({ message });
      if (shouldFail) throw Object.assign(new Error("relay rejected"), { code: "EENVELOPE" });
    }, close() {} };
    const mockQuery = async (statement) => {
      calls.push({ statement });
      if (statement.includes("OUTPUT inserted.id")) return { recordset: [{ id: 8, email: "person@example.test", attempts: 1, title: "Assessment submitted", resourceType: "assessment", resourceId: 7 }] };
      resolveFinished();
      return { recordset: [] };
    };
    const restores = [
      installMock("nodemailer", { createTransport: (options) => { calls.push({ options }); return sender; } }),
      installMock("../dist/config.js", { config: { SMTP_ENABLED: true, SMTP_HOST: "smtp.example.test", SMTP_PORT: 25, SMTP_SECURE: false, EMAIL_USER: "sender@example.test", PORTAL_BASE_URL: "https://portal.example.test" } }),
      installMock("../dist/db/query.js", { query: mockQuery })
    ];
    const workerPath = require.resolve("../dist/email/worker.js");
    delete require.cache[workerPath];
    const previousError = console.error;
    console.error = () => {};
    let stop;
    try {
      stop = require(workerPath).startEmailWorker();
      await finished;
      await stop();
      assert.equal(calls.find((item) => item.options).options.requireTLS, true);
      const claim = calls.find((item) => item.statement && item.statement.includes("OUTPUT inserted.id")).statement;
      assert.match(claim, /SET TRANSACTION ISOLATION LEVEL READ COMMITTED/);
      assert.match(claim, /UPDLOCK,READPAST,READCOMMITTEDLOCK/);
      assert.equal(calls.find((item) => item.message).message.to, "person@example.test");
      assert.match(calls.find((item) => item.message).message.text, /Sign in/);
      assert.match(calls.find((item) => item.message).message.text, /Assessment #7.*senior-manager review/);
      assert.match(calls.find((item) => item.message).message.text, /https:\/\/portal\.example\.test\/assessments\/7/);
      const update = calls.find((item) => item.statement && item.statement.includes("WHERE id=@id AND leaseToken=@lease"));
      assert.match(update.statement, shouldFail ? /FAILED/ : /status='SENT'/);
    } finally {
      console.error = previousError;
      if (stop) await stop();
      delete require.cache[workerPath];
      restores.reverse().forEach((restore) => restore());
    }
  });
}
