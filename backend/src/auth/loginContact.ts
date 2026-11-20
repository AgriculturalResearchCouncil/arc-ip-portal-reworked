import { z } from "zod";

const contactSchema = z.object({
  email: z.string().trim().email().max(320),
  phone: z.string().trim().max(100).nullable().optional()
});

export function loginPhone(response: unknown, verifiedEmail: string): string | null {
  const envelope = z.object({ user: contactSchema }).safeParse(response);
  if (!envelope.success) throw new Error("ARC Auth login response has no valid user contact");
  if (envelope.data.user.email.toLowerCase() !== verifiedEmail.trim().toLowerCase()) {
    throw new Error("ARC Auth login email does not match the validated portal identity");
  }
  const phone = envelope.data.user.phone;
  if (phone && /[\r\n]/.test(phone)) throw new Error("ARC Auth returned an invalid phone number");
  return phone || null;
}
