import { describe, it, expect } from "vitest";
import { z } from "zod";
import { WebsiteCreateSchema, KeywordCreateSchema, ContentDocumentCreateSchema, AutomationJobCreateSchema } from "@blueflutex/shared";
describe("shared schemas", () => {
  it("validates website create", () => { expect(WebsiteCreateSchema.safeParse({ name:"Plainly", domain:"https://plainly.blueflutex.in" }).success).toBe(true); });
  it("rejects bad domain", () => { expect(WebsiteCreateSchema.safeParse({ name:"X", domain:"not-url" }).success).toBe(false); });
  it("validates keyword with optional evidence", () => { expect(KeywordCreateSchema.safeParse({ website_id:"550e8400-e29b-41d4-a716-446655440000", term:"merge pdf", intent:"transactional", source:"manual" }).success).toBe(true); });
  it("rejects difficulty >100", () => { expect(KeywordCreateSchema.safeParse({ website_id:"550e8400-e29b-41d4-a716-446655440000", term:"x", intent:"informational", difficulty:101, source:"manual" }).success).toBe(false); });
  it("validates automation job", () => { expect(AutomationJobCreateSchema.safeParse({ type:"keyword_research", enabled:true }).success).toBe(true); });
});
