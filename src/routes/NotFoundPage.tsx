import { Link } from "@tanstack/react-router";
import { ArrowLeft, FileQuestion } from "lucide-react";

export function NotFoundPage() {
	return (
		<div className="flex flex-1 items-center justify-center overflow-y-auto p-4 sm:p-6">
			<div className="w-full max-w-sm space-y-4 rounded-xl border border-neutral-200 bg-white p-8 text-center shadow-2xs">
				<FileQuestion className="mx-auto h-10 w-10 text-neutral-300" aria-hidden="true" />
				<div className="space-y-1">
					<p className="text-xs font-semibold tracking-wider text-neutral-400 uppercase">404</p>
					<h1 className="text-lg font-semibold text-neutral-900">Page not found</h1>
					<p className="text-xs text-neutral-500">The page you're looking for doesn't exist or was moved.</p>
				</div>
				<Link
					to="/"
					className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-neutral-900 px-3.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-neutral-900/30 focus-visible:outline-none active:bg-neutral-950">
					<ArrowLeft className="h-4 w-4" aria-hidden="true" />
					Back to Editor
				</Link>
			</div>
		</div>
	);
}
