import { addDays } from "../time/nz";

export type SlotId =
  | "fri-evening"
  | "sat-morning"
  | "sat-afternoon"
  | "sat-evening"
  | "sun-morning"
  | "sun-afternoon"
  | "sun-evening";

export interface SlotDef {
  id: SlotId;
  label: string;
  dayOffset: number; // from Friday
  start: string;
  end: string;
}

export const WEEKEND_SLOTS: SlotDef[] = [
  { id: "fri-evening", label: "Friday evening", dayOffset: 0, start: "17:30", end: "23:00" },
  { id: "sat-morning", label: "Saturday morning", dayOffset: 1, start: "07:30", end: "12:00" },
  { id: "sat-afternoon", label: "Saturday afternoon", dayOffset: 1, start: "12:45", end: "17:45" },
  { id: "sat-evening", label: "Saturday evening", dayOffset: 1, start: "18:00", end: "23:00" },
  { id: "sun-morning", label: "Sunday morning", dayOffset: 2, start: "07:30", end: "12:00" },
  { id: "sun-afternoon", label: "Sunday afternoon", dayOffset: 2, start: "12:45", end: "17:30" },
  { id: "sun-evening", label: "Sunday evening", dayOffset: 2, start: "17:30", end: "21:30" },
];

export function slotDate(friday: string, slot: SlotDef): string {
  return addDays(friday, slot.dayOffset);
}
