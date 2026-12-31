import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { RootLayout } from "./routes/RootLayout";
import { EditorPage } from "./routes/EditorPage";
import { DesignsPage } from "./routes/DesignsPage";
import { SettingsPage } from "./routes/SettingsPage";
import { NotFoundPage } from "./routes/NotFoundPage";

const rootRoute = createRootRoute({
	component: RootLayout,
	notFoundComponent: NotFoundPage,
});

const editorRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/",
	component: EditorPage,
});

const designsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/designs",
	component: DesignsPage,
});

const settingsRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/settings",
	component: SettingsPage,
});

const routeTree = rootRoute.addChildren([editorRoute, designsRoute, settingsRoute]);

export function createAppRouter() {
	return createRouter({
		routeTree,
		defaultPreload: "intent",
	});
}

export const router = createAppRouter();

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}
