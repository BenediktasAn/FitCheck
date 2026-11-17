import { describe, expect, it } from "vitest";
import { decrypt, decryptOrNull, encrypt } from "../src/lib/crypto.js";

describe("crypto", () => {
  it("round-trips text", () => {
    const secret = "Felt tired after the meeting";
    const enc = encrypt(secret);
    expect(enc).not.toContain(secret);
    expect(decrypt(enc)).toBe(secret);
  });
  it("uses a fresh IV each time", () => {
    expect(encrypt("same")).not.toBe(encrypt("same"));
  });
  it("detects tampering", () => {
    const enc = encrypt("hello");
    const parts = enc.split(":");
    parts[3] = Buffer.from("evil").toString("base64");
    expect(() => decrypt(parts.join(":"))).toThrow();
    expect(decryptOrNull(parts.join(":"))).toBeNull();
  });
});
