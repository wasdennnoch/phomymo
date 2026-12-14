import { AVAILABLE_FONTS, type LabelElement } from "@/core/schemas/label";

const LEGACY_FONT_MAP: Readonly<Partial<Record<string, string>>> = {
	'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif': AVAILABLE_FONTS[0].value,
	"Arial, Helvetica, sans-serif": AVAILABLE_FONTS[0].value,
	'Georgia, "Times New Roman", serif': AVAILABLE_FONTS[1].value,
	'"Courier New", ui-monospace, monospace': AVAILABLE_FONTS[2].value,
	'Impact, "Arial Black", sans-serif': AVAILABLE_FONTS[3].value,
};

export function normalizeFontFamily(fontFamily: string): string {
	return LEGACY_FONT_MAP[fontFamily] ?? fontFamily;
}

function getFontSet(): FontFaceSet | null {
	if (typeof document === "undefined" || !("fonts" in document)) return null;
	return document.fonts;
}

export async function ensureFontsForElements(elements: LabelElement[]): Promise<void> {
	const fontSet = getFontSet();
	if (!fontSet) return;

	const specs = new Set<string>();
	for (const el of elements) {
		if (el.type !== "text") continue;
		const style = el.fontStyle === "italic" ? "italic" : "normal";
		const weight = el.fontWeight === "bold" ? "700" : "400";
		specs.add(`${style} ${weight} 24px ${el.fontFamily}`);
	}

	if (specs.size > 0) {
		await Promise.allSettled(Array.from(specs, spec => fontSet.load(spec)));
	}
	await fontSet.ready;
}

let preloadPromise: Promise<void> | null = null;

export function preloadBundledFonts(): Promise<void> {
	if (preloadPromise) return preloadPromise;

	const fontSet = getFontSet();
	if (!fontSet) {
		preloadPromise = Promise.resolve();
		return preloadPromise;
	}

	preloadPromise = Promise.allSettled(
		AVAILABLE_FONTS.flatMap(font => [fontSet.load(`400 24px ${font.value}`), fontSet.load(`700 24px ${font.value}`)]),
	).then(() => undefined);

	return preloadPromise;
}
