import { createRouter, createWebHashHistory } from "vue-router";
import HomeView from "@/views/HomeView.vue";

const routes = [
	{
		path: "/",
		name: "Home",
		component: HomeView,
	},
	{
		path: "/schedule",
		name: "Schedule",
		component: () => import("@/views/DashboardView.vue"),
	},
	{
		path: "/workout/:id",
		name: "WorkoutDetail",
		meta: { nav: "Schedule", title: "Workout" },
		component: () => import("@/views/WorkoutDetailView.vue"),
	},
	{
		path: "/profile",
		name: "Profile",
		component: () => import("@/views/ProfileView.vue"),
	},
	{
		path: "/food",
		name: "Food",
		component: () => import("@/views/FoodView.vue"),
	},
	{
		path: "/goals",
		name: "Goals",
		component: () => import("@/views/GoalsView.vue"),
	},
	{
		path: "/templates",
		name: "Templates",
		component: () => import("@/views/TemplatesView.vue"),
	},
	{
		path: "/body/photos",
		name: "ProgressPhotos",
		component: () => import("@/views/ProgressPhotosView.vue"),
	},
	// Legacy redirects
	{ path: "/overview", redirect: "/" },
	{ path: "/progress", redirect: { path: "/", query: { tab: "progress" } } },
	{ path: "/dashboard", redirect: "/schedule" },
	{ path: "/ui-lab", redirect: "/profile" },
	{ path: "/exercises", redirect: { path: "/templates", query: { tab: "exercises" } } },
	// A mistyped or outdated address lands on Home rather than an empty page.
	{ path: "/:unknown(.*)*", redirect: "/" },
];

const router = createRouter({
	history: createWebHashHistory(),
	routes,
});

export default router;
