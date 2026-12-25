import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { ALERT_EVERY_MS, alertKey, faultProvider } from "@/lib/platform-fault-alert";
import { isPlatformFault } from "@/lib/platform-fault";

describe("the owner is told which provider's account refused", () => {
  it("names the provider from the failure's own words", () => {
    expect(faultProvider("Claude 401 authentication_error invalid x-api-key").id).toBe("anthropic");
    expect(faultProvider("ModelArk 403 AccountOverdueError").id).toBe("byteplus");
    expect(faultProvider('fal fal-ai/flux-2-pro submit 403 {"detail":"User is locked. Reason: Exhausted balance"}').id).toBe("fal");
    expect(faultProvider("ElevenLabs 401 quota_exceeded").id).toBe("elevenlabs");
    expect(faultProvider("openai 429 insufficient_quota").id).toBe("openai");
    expect(faultProvider("خطأ ٧٨٧").id).toBe("other");
  });

  it("a model of another maker run through fal is fal's account", () => {
    expect(faultProvider("fal bytedance/seedance/v2/pro submit 403 user is locked").id).toBe("fal");
    expect(faultProvider("fal pixverse/v7/reference-to-video submit 403 exhausted balance").id).toBe("fal");
  });

  it("the failures seen on the dashboard are the platform's", () => {
    expect(isPlatformFault('fal fal-ai/flux-2-pro submit 403 {"detail":"User is locked. Reason: Exhausted balance"}')).toBe(true);
    expect(isPlatformFault("ModelArk 403 AccountOverdueError")).toBe(true);
  });

  it("one alert a provider for each stretch of time", () => {
    const t = 1_800_000_000_000;
    expect(alertKey("fal", t)).toBe(alertKey("fal", t + 60_000));
    expect(alertKey("fal", t)).not.toBe(alertKey("openai", t));
    expect(alertKey("fal", t)).not.toBe(alertKey("fal", t + ALERT_EVERY_MS));
    expect(alertKey("fal", t).length).toBeLessThanOrEqual(64);
  });
});
