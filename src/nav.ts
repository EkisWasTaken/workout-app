// src/nav.ts
//
// The app's map: one list the header, the dock and the command palette
// all read, so a page added here shows up everywhere at once.
import { markRaw, type Component } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import {
	TodayOutline,
	StatsChartOutline,
	CalendarOutline,
	CopyOutline,
	FlagOutline,
	RestaurantOutline,
	ImagesOutline,
	PersonCircleOutline,
} from '@vicons/ionicons5'

export interface NavItem {
	/** The route name this item stands for. */
	key: string
	label: string
	to: RouteLocationRaw
	icon: Component
	/** Shorter label for the header and the dock. */
	short?: string
}

export interface NavGroup {
	/** Null for the ungrouped top of the list. */
	label: string | null
	items: NavItem[]
}

const item = (key: string, label: string, icon: Component, short?: string): NavItem =>
	({ key, label, to: { name: key }, icon: markRaw(icon), short })

export const NAV_GROUPS: NavGroup[] = [
	{
		label: null,
		items: [
			item('Home', 'Today', TodayOutline),
			// The same view as Home, told apart by its tab: every old ?tab= link still works.
			{ key: 'Progress', label: 'Progress', to: { name: 'Home', query: { tab: 'progress' } }, icon: markRaw(StatsChartOutline) },
		],
	},
	{
		label: 'Training',
		items: [
			item('Schedule', 'Schedule', CalendarOutline),
			item('Templates', 'Templates', CopyOutline),
			item('Goals', 'Goals & races', FlagOutline, 'Goals'),
		],
	},
	{
		label: 'Nutrition & body',
		items: [
			item('Food', 'Food', RestaurantOutline),
			item('ProgressPhotos', 'Progress photos', ImagesOutline, 'Photos'),
		],
	},
]

/** Reached from the account button rather than the lists. */
export const PROFILE_ITEM = item('Profile', 'Profile & settings', PersonCircleOutline, 'Profile')

const ITEMS = NAV_GROUPS.flatMap(g => g.items)
const pick = (keys: string[]) => keys.map(k => ITEMS.find(i => i.key === k)!)

/** The daily four, always one tap away. */
export const DOCK = pick(['Home', 'Schedule', 'Progress', 'Food'])
/** Everything else, in the header where there is room and behind search where there isn't. */
export const HEADER_LINKS = ITEMS.filter(i => !DOCK.includes(i))
