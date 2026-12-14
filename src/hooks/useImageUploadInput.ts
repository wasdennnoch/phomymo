import { useRef, type ChangeEvent } from "react";
import { toast } from "sonner";
import { useDesignStore } from "@/stores/useDesignStore";
import { useEditorStore } from "@/stores/useEditorStore";

export function useImageUploadInput() {
	const inputRef = useRef<HTMLInputElement | null>(null);
	const addImage = useDesignStore(s => s.addImage);
	const select = useEditorStore(s => s.select);

	const openPicker = () => inputRef.current?.click();

	const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file) return;

		const reader = new FileReader();
		reader.onload = () => {
			const dataUrl = reader.result;
			if (typeof dataUrl !== "string") return;
			const img = new Image();
			img.onload = () => {
				const id = addImage(dataUrl, img.naturalWidth, img.naturalHeight);
				select([id]);
			};
			img.onerror = () => toast.error("Could not load image file");
			img.src = dataUrl;
		};
		reader.readAsDataURL(file);
	};

	return { inputRef, openPicker, onFileChange };
}
