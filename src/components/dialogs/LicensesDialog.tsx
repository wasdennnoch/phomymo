import projectLicense from "../../../LICENSE?raw";
import thirdPartyLicenses from "../../../THIRD_PARTY_LICENSES.txt?raw";
import { AppDialog } from "@/components/ui/dialog";

export interface LicensesDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function LicensesDialog({ open, onOpenChange }: LicensesDialogProps) {
	return (
		<AppDialog
			open={open}
			onOpenChange={onOpenChange}
			title="Open-Source Licenses"
			description="Phomymo is an independent project not affiliated with Phomemo."
			className="w-[min(94vw,640px)]">
			<div className="space-y-4">
				<section className="space-y-1.5">
					<h3 className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">Phomymo</h3>
					<pre className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-neutral-700">
						{projectLicense.trim()}
					</pre>
				</section>

				<section className="space-y-1.5">
					<h3 className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">Third-Party Components</h3>
					<pre className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-neutral-700">
						{thirdPartyLicenses.trim()}
					</pre>
				</section>
			</div>
		</AppDialog>
	);
}
