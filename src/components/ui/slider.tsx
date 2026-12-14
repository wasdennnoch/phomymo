import { Slider as BaseSlider } from "@base-ui/react/slider";
import { cn } from "@/lib/utils";

export interface AppSliderProps {
	value: number;
	min: number;
	max: number;
	step?: number;
	onValueChange: (value: number) => void;
	ariaLabel?: string;
	className?: string;
}

export function AppSlider({ value, min, max, step = 1, onValueChange, ariaLabel, className }: AppSliderProps) {
	return (
		<BaseSlider.Root
			value={value}
			min={min}
			max={max}
			step={step}
			onValueChange={next => {
				const numeric = typeof next === "number" ? next : next[0];
				if (typeof numeric === "number") onValueChange(numeric);
			}}
			className={cn("relative flex w-full touch-none items-center py-2 select-none", className)}>
			<BaseSlider.Control className="flex w-full cursor-pointer items-center">
				<BaseSlider.Track className="relative h-1.5 w-full grow rounded-full bg-neutral-200">
					<BaseSlider.Indicator className="absolute h-full rounded-full bg-neutral-900" />
					<BaseSlider.Thumb
						aria-label={ariaLabel}
						className="block h-4 w-4 rounded-full border-2 border-neutral-900 bg-white shadow-xs focus-visible:ring-2 focus-visible:ring-neutral-900/30 focus-visible:outline-none"
					/>
				</BaseSlider.Track>
			</BaseSlider.Control>
		</BaseSlider.Root>
	);
}
