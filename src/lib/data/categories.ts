import type { ActivityCategory, CategoryId } from "../domain/types";

export const CATEGORIES: ActivityCategory[] = [
  { id: "hiking", label: "Hiking & tramping", emoji: "🥾", group: "outdoors" },
  { id: "walking", label: "Walks", emoji: "🚶", group: "outdoors" },
  { id: "waterfalls", label: "Waterfalls", emoji: "💧", group: "outdoors" },
  { id: "scenic", label: "Scenic spots", emoji: "🏔️", group: "outdoors" },
  { id: "beach", label: "Beaches", emoji: "🏖️", group: "outdoors" },
  { id: "nature", label: "Nature & wildlife", emoji: "🌿", group: "outdoors" },
  { id: "mountain-biking", label: "Mountain biking", emoji: "🚵", group: "active" },
  { id: "swimming", label: "Swimming & pools", emoji: "🏊", group: "active" },
  { id: "water-sports", label: "On the water", emoji: "🛶", group: "active" },
  { id: "snow", label: "Snow & alpine", emoji: "🎿", group: "active" },
  { id: "camping", label: "Camping", emoji: "⛺", group: "outdoors" },
  { id: "adventure", label: "Adventure", emoji: "🧗", group: "active" },
  { id: "sport", label: "Sport", emoji: "🏀", group: "active" },
  { id: "fitness", label: "Fitness", emoji: "💪", group: "active" },
  { id: "road-trip", label: "Road trips", emoji: "🚗", group: "trips" },
  { id: "day-trip", label: "Day trips", emoji: "🗺️", group: "trips" },
  { id: "getaway", label: "Weekend getaways", emoji: "🧳", group: "trips" },
  { id: "markets", label: "Markets", emoji: "🧺", group: "social" },
  { id: "festivals", label: "Festivals", emoji: "🎪", group: "social" },
  { id: "music", label: "Music & gigs", emoji: "🎸", group: "social" },
  { id: "social", label: "Social & meetups", emoji: "👋", group: "social" },
  { id: "games", label: "Board & card games", emoji: "🎲", group: "social" },
  { id: "food", label: "Food & drink", emoji: "🍜", group: "social" },
  { id: "museums", label: "Museums & galleries", emoji: "🏛️", group: "culture" },
  { id: "culture", label: "Arts & culture", emoji: "🎭", group: "culture" },
  { id: "tech", label: "Engineering & tech", emoji: "🤖", group: "learning" },
  { id: "workshops", label: "Workshops & classes", emoji: "🛠️", group: "learning" },
  { id: "volunteering", label: "Volunteering", emoji: "🤝", group: "learning" },
  { id: "relaxing", label: "Relaxing", emoji: "☕", group: "chill" },
];

export const CATEGORY_MAP: Record<CategoryId, ActivityCategory> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<CategoryId, ActivityCategory>;

export function categoryLabel(id: CategoryId): string {
  return CATEGORY_MAP[id]?.label ?? id;
}

/** Gradient palette per category group, used for illustrated card headers (no unlicensed photos). */
export const GROUP_GRADIENTS: Record<ActivityCategory["group"], [string, string]> = {
  outdoors: ["#1f7a5a", "#7cc49a"],
  active: ["#c2410c", "#f59e0b"],
  trips: ["#1d4ed8", "#60a5fa"],
  social: ["#be185d", "#f472b6"],
  culture: ["#6d28d9", "#a78bfa"],
  learning: ["#0f766e", "#2dd4bf"],
  chill: ["#92400e", "#fbbf24"],
};
