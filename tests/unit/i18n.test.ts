import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  getAntiCheatNoticeMessage,
  getBatchStatusLabel,
  getIntegrityEventLabel,
  getIntegrityTierLabel,
  getParticipantStatusLabel,
  normalizeLocale,
  pickText,
} from "@/lib/i18n";

describe("Indonesian-first i18n helpers", () => {
  it("defaults to Indonesian ('id') and normalizes unknown values to 'id'", () => {
    expect(DEFAULT_LOCALE).toBe("id");
    expect(LOCALE_STORAGE_KEY).toBe("thetrial_locale");
    expect(normalizeLocale(undefined)).toBe("id");
    expect(normalizeLocale("fr")).toBe("id");
    expect(normalizeLocale("en")).toBe("en");
    expect(pickText("id", "Masuk", "Sign In")).toBe("Masuk");
    expect(pickText("en", "Masuk", "Sign In")).toBe("Sign In");
  });

  it("provides localized Indonesian and English status, tier, and anti-cheat labels", () => {
    expect(getBatchStatusLabel("lobby", "id")).not.toBe(
      getBatchStatusLabel("lobby", "en")
    );
    expect(getParticipantStatusLabel("not_joined", "id")).toBe("Belum Masuk");
    expect(getParticipantStatusLabel("not_joined", "en")).toBe("Not Joined");
    expect(getIntegrityTierLabel("Clean", "id")).toBe("Bersih");
    expect(getIntegrityTierLabel("Clean", "en")).toBe("Clean");
    expect(getIntegrityEventLabel("paste_attempt", "id")).toContain("Tempel");
    expect(getAntiCheatNoticeMessage("window_blur", "id", 2)).toContain("2");
    expect(getAntiCheatNoticeMessage("window_blur", "en", 2)).toContain("2");
  });
});
