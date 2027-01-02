export type QrContentType = "text" | "url" | "email" | "phone" | "sms" | "wifi" | "location" | "vcard" | "mecard";

export interface QrTypeOption {
	value: QrContentType;
	label: string;
}

export const QR_TYPE_OPTIONS: QrTypeOption[] = [
	{ value: "text", label: "Plain Text" },
	{ value: "url", label: "URL" },
	{ value: "email", label: "Email" },
	{ value: "phone", label: "Phone" },
	{ value: "sms", label: "SMS" },
	{ value: "wifi", label: "Wi-Fi" },
	{ value: "location", label: "Location" },
	{ value: "vcard", label: "vCard" },
	{ value: "mecard", label: "MECARD" },
];

export type QrFields = Partial<Record<string, string>>;

export function escapeWifiValue(value: string): string {
	return value.replace(/([\\;,"':])/g, "\\$1");
}

export function escapeContactValue(value: string, options?: { colon?: boolean }): string {
	const escaped = options?.colon ? value.replace(/([\\;,:])/g, "\\$1") : value.replace(/([\\;,])/g, "\\$1");
	return escaped.replace(/\r?\n/g, "\\n");
}

function unescapeVcfValue(value: string): string {
	return value.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

function stripPhoneWhitespace(phone: string): string {
	return phone.replace(/\s+/g, "");
}

function splitUnescaped(value: string, delimiter: string): string[] {
	const parts: string[] = [];
	let current = "";
	for (let i = 0; i < value.length; i++) {
		const ch = value[i];
		if (ch === "\\" && i + 1 < value.length) {
			current += ch + value[i + 1];
			i++;
		} else if (ch === delimiter) {
			parts.push(current);
			current = "";
		} else {
			current += ch;
		}
	}
	parts.push(current);
	return parts;
}

export function buildQrData(type: QrContentType, fields: QrFields): string {
	const get = (key: string) => fields[key] ?? "";

	switch (type) {
		case "text":
			return get("text");
		case "url": {
			const raw = get("url").trim();
			if (!raw) return "";
			if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw;
			return `https://${raw}`;
		}
		case "email": {
			const to = get("email").trim();
			if (!to) return "";
			const params = new URLSearchParams();
			if (get("subject").trim()) params.set("subject", get("subject").trim());
			if (get("body").trim()) params.set("body", get("body").trim());
			const query = params.toString();
			return query ? `mailto:${to}?${query}` : `mailto:${to}`;
		}
		case "phone": {
			const phone = stripPhoneWhitespace(get("phone"));
			return phone ? `tel:${phone}` : "";
		}
		case "sms": {
			const phone = stripPhoneWhitespace(get("phone"));
			const message = get("message");
			if (!phone && !message) return "";
			return `SMSTO:${phone}:${message}`;
		}
		case "wifi": {
			const ssid = get("ssid");
			if (!ssid) return "";
			const encryption = get("encryption") || "WPA";
			const password = get("password");
			const hidden = get("hidden") === "true" ? "H:true;" : "";
			const passPart = encryption === "nopass" ? "" : `P:${escapeWifiValue(password)};`;
			return `WIFI:T:${encryption};S:${escapeWifiValue(ssid)};${passPart}${hidden};`;
		}
		case "location": {
			const lat = get("lat").trim();
			const lon = get("lon").trim();
			if (!lat || !lon) return "";
			return `geo:${lat},${lon}`;
		}
		case "vcard": {
			const firstName = get("firstName").trim();
			const lastName = get("lastName").trim();
			const fullName = [firstName, lastName].filter(Boolean).join(" ");
			const lines = ["BEGIN:VCARD", "VERSION:3.0"];
			lines.push(`N:${escapeContactValue(lastName)};${escapeContactValue(firstName)};;;`);
			if (fullName) lines.push(`FN:${escapeContactValue(fullName)}`);
			if (get("org").trim()) lines.push(`ORG:${escapeContactValue(get("org").trim())}`);
			if (get("title").trim()) lines.push(`TITLE:${escapeContactValue(get("title").trim())}`);
			const phone = stripPhoneWhitespace(get("phone"));
			if (phone) lines.push(`TEL:${phone}`);
			if (get("email").trim()) lines.push(`EMAIL:${escapeContactValue(get("email").trim())}`);
			if (get("website").trim()) lines.push(`URL:${get("website").trim()}`);
			if (get("address").trim()) lines.push(`ADR:;;${escapeContactValue(get("address").trim())};;;;`);
			if (get("note").trim()) lines.push(`NOTE:${escapeContactValue(get("note").trim())}`);
			lines.push("END:VCARD");
			return lines.join("\n");
		}
		case "mecard": {
			const parts: string[] = [];
			const firstName = get("firstName").trim();
			const lastName = get("lastName").trim();
			if (lastName || firstName) {
				parts.push(
					`N:${escapeContactValue(lastName, { colon: true })},${escapeContactValue(firstName, { colon: true })}`,
				);
			}
			const phone = stripPhoneWhitespace(get("phone"));
			if (phone) parts.push(`TEL:${phone}`);
			if (get("email").trim()) parts.push(`EMAIL:${escapeContactValue(get("email").trim(), { colon: true })}`);
			if (get("website").trim()) parts.push(`URL:${get("website").trim()}`);
			if (get("org").trim()) parts.push(`ORG:${escapeContactValue(get("org").trim(), { colon: true })}`);
			if (get("address").trim()) parts.push(`ADR:${escapeContactValue(get("address").trim(), { colon: true })}`);
			if (get("note").trim()) parts.push(`NOTE:${escapeContactValue(get("note").trim(), { colon: true })}`);
			return parts.length > 0 ? `MECARD:${parts.join(";")};;` : "";
		}
	}
}

export function isLikelyUrl(value: string): boolean {
	return /^https?:\/\/\S+$/i.test(value.trim());
}

export function parseVcf(rawText: string): QrFields {
	const unfolded = rawText.replace(/\r?\n[ \t]/g, "");
	const lines = unfolded.split(/\r?\n/);
	const fields: QrFields = {};

	for (const line of lines) {
		const colonIndex = line.indexOf(":");
		if (colonIndex <= 0) continue;

		const rawKey = line.slice(0, colonIndex);
		const rawValue = line.slice(colonIndex + 1).trim();
		if (!rawValue) continue;

		const propPart = rawKey.split(";")[0] ?? "";
		const propName = propPart.replace(/^[^.]+\./, "").toUpperCase();

		switch (propName) {
			case "N": {
				const [last = "", first = ""] = splitUnescaped(rawValue, ";").map(unescapeVcfValue);
				if (first.trim()) fields.firstName = first.trim();
				if (last.trim()) fields.lastName = last.trim();
				break;
			}
			case "FN": {
				if (!fields.firstName && !fields.lastName) {
					const full = unescapeVcfValue(rawValue).trim();
					const spaceIdx = full.indexOf(" ");
					if (spaceIdx > 0) {
						fields.firstName = full.slice(0, spaceIdx).trim();
						fields.lastName = full.slice(spaceIdx + 1).trim();
					} else if (full) {
						fields.firstName = full;
					}
				}
				break;
			}
			case "ORG": {
				const org = splitUnescaped(rawValue, ";")[0] ?? rawValue;
				fields.org ??= unescapeVcfValue(org).trim();
				break;
			}
			case "TITLE":
				fields.title ??= unescapeVcfValue(rawValue).trim();
				break;
			case "TEL":
				fields.phone ??= unescapeVcfValue(rawValue).trim();
				break;
			case "EMAIL":
				fields.email ??= unescapeVcfValue(rawValue).trim();
				break;
			case "URL":
				fields.website ??= unescapeVcfValue(rawValue).trim();
				break;
			case "ADR": {
				if (!fields.address) {
					const parts = splitUnescaped(rawValue, ";")
						.map(p => unescapeVcfValue(p).trim())
						.filter(Boolean);
					if (parts.length > 0) fields.address = parts.join(", ");
				}
				break;
			}
			case "NOTE":
				fields.note ??= unescapeVcfValue(rawValue).trim();
				break;
		}
	}

	return fields;
}
