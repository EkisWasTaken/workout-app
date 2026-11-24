// src/nav.ts
//
// The app's map: one list the sidebar, bottom nav, breadcrumbs and command
// palette all read, so a page added here shows up everywhere at once.
import { markRaw, type Component } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import {
	GridOutline,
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
	/** Shorter label for the phone's bottom bar. */
	short?: string
}

export interface NavGroup {
	/** Null for the ungrouped top of the sidebar. */
	label: string | null
	items: NavItem[]
}

const item = (key: string, label: string, icon: Component, short?: string): NavItem =>
	({ key, label, to: { name: key }, icon: markRaw(icon), short })

export const NAV_GROUPS: NavGroup[] = [
	{ label: null, items: [item('Home', 'Home', GridOutline)] },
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

/** Reached from the account menu rather than the sidebar list. */
export const PROFILE_ITEM = item('Profile', 'Profile & settings', PersonCircleOutline, 'Profile')

/** Phone bottom bar: the daily four plus your profile. */
export const MOBILE_NAV = ['Home', 'Schedule', 'Food', 'Goals'].map(
	k => NAV_GROUPS.flatMap(g => g.items).find(i => i.key === k)!,
)

/** Where a route name sits in the map: its group label and item. */
export function findNav(key: string | undefined): { group: string | null; item: NavItem } | null {
	if (key === PROFILE_ITEM.key) return { group: 'Account', item: PROFILE_ITEM }
	for (const g of NAV_GROUPS) {
		const found = g.items.find(i => i.key === key)
		if (found) return { group: g.label, item: found }
	}
	return null
}
