"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loginPhone = loginPhone;
const zod_1 = require("zod");
const contactSchema = zod_1.z.object({
    email: zod_1.z.string().trim().email().max(320),
    phone: zod_1.z.string().trim().max(100).nullable().optional()
});
function loginPhone(response, verifiedEmail) {
    const envelope = zod_1.z.object({ user: contactSchema }).safeParse(response);
    if (!envelope.success)
        throw new Error("ARC Auth login response has no valid user contact");
    if (envelope.data.user.email.toLowerCase() !== verifiedEmail.trim().toLowerCase()) {
        throw new Error("ARC Auth login email does not match the validated portal identity");
    }
    const phone = envelope.data.user.phone;
    if (phone && /[\r\n]/.test(phone))
        throw new Error("ARC Auth returned an invalid phone number");
    return phone || null;
}
