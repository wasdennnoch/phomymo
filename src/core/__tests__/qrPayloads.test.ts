import { describe, expect, it } from "vitest";
import { buildQrData, escapeContactValue, escapeWifiValue, isLikelyUrl, parseVcf } from "../rendering/qrPayloads";

describe("qrPayloads", () => {
	it.each([
		{ input: "plain", expected: "plain" },
		{ input: 'my;wifi,name:1"\\', expected: 'my\\;wifi\\,name\\:1\\"\\\\' },
	])("escapes Wi-Fi values ($input)", ({ input, expected }) => {
		expect(escapeWifiValue(input)).toBe(expected);
	});

	it("escapes contact values for vCard and MECARD", () => {
		expect(escapeContactValue("A; B, C\\D:E\r\nF")).toBe("A\\; B\\, C\\\\D:E\\nF");
		expect(escapeContactValue("A; B, C\\D:E\nF", { colon: true })).toBe("A\\; B\\, C\\\\D\\:E\\nF");
	});

	it.each([
		{ type: "text" as const, fields: { text: "Hello" }, expected: "Hello" },
		{ type: "url" as const, fields: { url: "example.com" }, expected: "https://example.com" },
		{ type: "url" as const, fields: { url: "https://phomymo.app" }, expected: "https://phomymo.app" },
		{
			type: "email" as const,
			fields: { email: "hi@example.com", subject: "Hello", body: "World" },
			expected: "mailto:hi@example.com?subject=Hello&body=World",
		},
		{ type: "phone" as const, fields: { phone: "+49 30 1234 56" }, expected: "tel:+4930123456" },
		{
			type: "sms" as const,
			fields: { phone: "+1 555 0100", message: "Hi there" },
			expected: "SMSTO:+15550100:Hi there",
		},
		{
			type: "wifi" as const,
			fields: { ssid: "Home;Net", encryption: "WPA", password: "a,b:c", hidden: "true" },
			expected: "WIFI:T:WPA;S:Home\\;Net;P:a\\,b\\:c;H:true;;",
		},
		{
			type: "location" as const,
			fields: { lat: "52.52", lon: "13.405" },
			expected: "geo:52.52,13.405",
		},
		{
			type: "mecard" as const,
			fields: { firstName: "Ada", lastName: "Lovelace", phone: "+44 20 1234", note: "A:B;C" },
			expected: "MECARD:N:Lovelace,Ada;TEL:+44201234;NOTE:A\\:B\\;C;;",
		},
	])("builds $type QR payload", ({ type, fields, expected }) => {
		expect(buildQrData(type, fields)).toBe(expected);
	});

	it("builds escaped vCard payload with stripped phone whitespace", () => {
		const payload = buildQrData("vcard", {
			firstName: "Ada",
			lastName: "Lovelace",
			org: "Engines; Ltd",
			phone: "+44 20 1234",
			email: "ada@example.com",
			note: "Line 1\nLine 2",
		});
		expect(payload).toContain("BEGIN:VCARD\nVERSION:3.0");
		expect(payload).toContain("N:Lovelace;Ada;;;");
		expect(payload).toContain("FN:Ada Lovelace");
		expect(payload).toContain("ORG:Engines\\; Ltd");
		expect(payload).toContain("TEL:+44201234");
		expect(payload).toContain("NOTE:Line 1\\nLine 2");
		expect(payload).toContain("END:VCARD");
	});

	it("detects URLs accurately", () => {
		expect(isLikelyUrl("https://example.com")).toBe(true);
		expect(isLikelyUrl("http://example.com/path")).toBe(true);
		expect(isLikelyUrl("just text")).toBe(false);
	});

	it("parses folded Apple-style .vcf contacts with group prefixes and escaped delimiters", () => {
		const vcf = [
			"BEGIN:VCARD",
			"VERSION:3.0",
			"N:Doe;Jane;;;",
			"FN:Jane Doe",
			"item1.TEL;type=CELL:+49 170 1234567",
			"item2.URL:https://example.com",
			"ORG:Acme\\; Corp",
			"EMAIL:jane@example.com",
			"NOTE:First line",
			"  continued\\, second\\nline",
			"END:VCARD",
		].join("\r\n");

		expect(parseVcf(vcf)).toEqual({
			lastName: "Doe",
			firstName: "Jane",
			phone: "+49 170 1234567",
			website: "https://example.com",
			org: "Acme; Corp",
			email: "jane@example.com",
			note: "First line continued, second\nline",
		});
	});
});
