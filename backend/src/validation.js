"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nonEmptyString = exports.idSchema = void 0;
exports.parseBody = parseBody;
const zod_1 = require("zod");
const errors_1 = require("./errors");
function parseBody(schema, value) {
    const parsed = schema.safeParse(value);
    if (!parsed.success)
        throw new errors_1.HttpError(400, parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "), "validation_error");
    return parsed.data;
}
exports.idSchema = zod_1.z.coerce.number().int().positive();
exports.nonEmptyString = zod_1.z.string().trim().min(1).max(4000);
