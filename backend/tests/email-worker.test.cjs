const test = require("node:test");
const assert = require("node:assert/strict");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

for (const authorized of [true, false]) {
  test(`submission email ${authorized ? "includes creator details for an IP manager" : "is not sent without authorized contact lookup"}`, async () => {
    const calls = [];
    let resolveFinished;
    const finished = new Promise((resolve) => { resolveFinished = resolve; });
    const sender = { sendMail: async (message) => { calls.push({ message }); }, close() {} };
    const mockQuery = async (statement) => {
      calls.push({ statement });
      if (statement.includes("OUTPUT inserted.id")) return { recordset: [{ id: 8, email: "manager@example.test", attempts: 1, title: "Disclosure submitted", resourceType: "disclosure", resourceId: 7 }] };
      if (statement.includes("SELECT creator.displayName")) {
        return { recordset: authorized ? [{ displayName: "Creator", email: "creator@example.test" }] : [] };
      }
      resolveFinished();
      return { recordset: [] };
    };
    const restores = [
      installMock("nodemailer", { createTransport: () => sender }),
      installMock("../src/config.js", { config: { SMTP_ENABLED: true, SMTP_HOST: "smtp.example.test", SMTP_PORT: 25, SMTP_SECURE: false, EMAIL_USER: "sender@example.test", PORTAL_BASE_URL: "https://portal.example.test" } }),
      installMock("../src/db/query.js", { query: mockQuery })
    ];
    const workerPath = require.resolve("../src/email/worker.js");
    delete require.cache[workerPath];
    const previousError = console.error;
    console.error = () => {};
    let stop;
    try {
      stop = require(workerPath).startEmailWorker();
      await finished;
      await stop();
      const lookup = calls.find((item) => item.statement && item.statement.includes("SELECT creator.displayName"));
      assert.match(lookup.statement, /recipient\.isActive=1/);
      assert.match(lookup.statement, /r\.name='MANAGER_IP'/);
      const sent = calls.find((item) => item.message);
      if (authorized) {
        assert.match(sent.message.text, /Creator: Creator\nEmail: creator@example\.test\nPhone: Not available/);
      } else {
        assert.equal(sent, undefined);
      }
      const update = calls.find((item) => item.statement && item.statement.includes("WHERE id=@id AND leaseToken=@lease"));
      assert.match(update.statement, authorized ? /status='SENT'/ : /FAILED/);
    } finally {
      console.error = previousError;
      if (stop) await stop();
      delete require.cache[workerPath];
      restores.reverse().forEach((restore) => restore());
    }
  });
}

for (const shouldFail of [false, true]) {
  test(`email worker ${shouldFail ? "records delivery failures" : "sends generic email and records acceptance"}`, async () => {
    const calls = [];
    let resolveFinished;
    const finished = new Promise((resolve) => { resolveFinished = resolve; });
    const sender = { sendMail: async (message) => {
      calls.push({ message });
      if (shouldFail) throw Object.assign(new Error("relay rejected"), {
        code: "EENVELOPE", command: "RCPT TO", responseCode: 550,
        response: "550 5.7.1 Relay denied for private@example.test"
      });
    }, close() {} };
    const mockQuery = async (statement, bind) => {
      const inputs = {};
      const request = { input: (name, _type, value) => { inputs[name] = value; return request; } };
      if (bind) bind(request);
      calls.push({ statement, inputs });
      if (statement.includes("OUTPUT inserted.id")) return { recordset: [{ id: 8, email: "person@example.test", attempts: 1, title: "Assessment submitted", resourceType: "assessment", resourceId: 7 }] };
      resolveFinished();
      return { recordset: [] };
    };
    const restores = [
      installMock("nodemailer", { createTransport: (options) => { calls.push({ options }); return sender; } }),
      installMock("../src/config.js", { config: { SMTP_ENABLED: true, SMTP_HOST: "smtp.example.test", SMTP_PORT: 25, SMTP_SECURE: false, EMAIL_USER: "sender@example.test", PORTAL_BASE_URL: "https://portal.example.test" } }),
      installMock("../src/db/query.js", { query: mockQuery })
    ];
    const workerPath = require.resolve("../src/email/worker.js");
    delete require.cache[workerPath];
    const previousError = console.error;
    console.error = (...args) => { calls.push({ log: args }); };
    let stop;
    try {
      stop = require(workerPath).startEmailWorker();
      await finished;
      await stop();
      assert.notEqual(calls.find((item) => item.options).options.requireTLS, true);
      const claim = calls.find((item) => item.statement && item.statement.includes("OUTPUT inserted.id")).statement;
      assert.match(claim, /SET TRANSACTION ISOLATION LEVEL READ COMMITTED/);
      assert.match(claim, /UPDLOCK,READPAST,READCOMMITTEDLOCK/);
      assert.equal(calls.find((item) => item.message).message.to, "person@example.test");
      assert.match(calls.find((item) => item.message).message.text, /Sign in/);
      assert.match(calls.find((item) => item.message).message.text, /Assessment #7.*senior-manager review/);
      assert.match(calls.find((item) => item.message).message.text, /https:\/\/portal\.example\.test\/assessments\/7/);
      const update = calls.find((item) => item.statement && item.statement.includes("WHERE id=@id AND leaseToken=@lease"));
      assert.match(update.statement, shouldFail ? /FAILED/ : /status='SENT'/);
      if (shouldFail) {
        assert.equal(update.inputs.error, "EENVELOPE RCPT TO 550 5.7.1");
        const log = calls.find((item) => item.log).log;
        assert.equal(log[1].command, "RCPT TO");
        assert.equal(log[1].responseCode, 550);
        assert.equal(log[1].enhancedStatus, "5.7.1");
        assert.doesNotMatch(JSON.stringify(log), /private@example\.test/);
      }
    } finally {
      console.error = previousError;
      if (stop) await stop();
      delete require.cache[workerPath];
      restores.reverse().forEach((restore) => restore());
    }
  });
}

test("accepted assignment email uses contact data only for the disclosure creator", async () => {
  const calls = [];
  let resolveFinished;
  const finished = new Promise((resolve) => { resolveFinished = resolve; });
  const sender = { sendMail: async (message) => { calls.push({ message }); }, close() {} };
  const mockQuery = async (statement) => {
    calls.push({ statement });
    if (statement.includes("OUTPUT inserted.id")) return { recordset: [{
      id: 8, email: "creator@example.test", attempts: 1, title: "Disclosure assignment accepted",
      resourceType: "disclosure", resourceId: 7
    }] };
    if (statement.includes("SELECT n.message")) return { recordset: [{
      message: "An IP manager accepted disclosure 7.\nManager: Manager\nEmail: manager@example.test\nPhone: Not available"
    }] };
    resolveFinished();
    return { recordset: [] };
  };
  const restores = [
    installMock("nodemailer", { createTransport: () => sender }),
    installMock("../src/config.js", { config: { SMTP_ENABLED: true, SMTP_HOST: "smtp.example.test", SMTP_PORT: 25,
      SMTP_SECURE: false, EMAIL_USER: "sender@example.test", PORTAL_BASE_URL: "https://portal.example.test" } }),
    installMock("../src/db/query.js", { query: mockQuery })
  ];
  const workerPath = require.resolve("../src/email/worker.js");
  delete require.cache[workerPath];
  let stop;
  try {
    stop = require(workerPath).startEmailWorker();
    await finished;
    await stop();
    const lookup = calls.find((item) => item.statement && item.statement.includes("SELECT n.message"));
    assert.match(lookup.statement, /d\.createdBy=n\.recipientId/);
    const email = calls.find((item) => item.message).message;
    assert.equal(email.to, "creator@example.test");
    assert.match(email.text, /Manager: Manager\nEmail: manager@example\.test\nPhone: Not available/);
    assert.match(email.text, /https:\/\/portal\.example\.test\/disclosures\/7/);
  } finally {
    if (stop) await stop();
    delete require.cache[workerPath];
    restores.reverse().forEach((restore) => restore());
  }
});

test("disabled email does not create an SMTP transport", async () => {
  let transportCreated = false;
  const restoreMailer = installMock("nodemailer", {
    createTransport: () => { transportCreated = true; throw new Error("transport must not start"); }
  });
  const restoreConfig = installMock("../src/config.js", {
    config: { SMTP_ENABLED: false }
  });
  const workerPath = require.resolve("../src/email/worker.js");
  delete require.cache[workerPath];
  try {
    const stop = require(workerPath).startEmailWorker();
    await stop();
    assert.equal(transportCreated, false);
  } finally {
    delete require.cache[workerPath];
    restoreConfig();
    restoreMailer();
  }
});
