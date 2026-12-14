import { useEffect, useState } from "react";
import { preloadBundledFonts } from "@/core/rendering/fonts";

export function useFontsLoadedVersion(): number {
	const [version, setVersion] = useState(0);

	useEffect(() => {
		if (typeof document === "undefined" || !("fonts" in document)) return;

		let active = true;
		const bump = () => {
			if (active) setVersion(v => v + 1);
		};

		document.fonts.addEventListener("loadingdone", bump);
		void preloadBundledFonts().then(bump);

		return () => {
			active = false;
			document.fonts.removeEventListener("loadingdone", bump);
		};
	}, []);

	return version;
}
