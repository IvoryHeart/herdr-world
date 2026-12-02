import { createContext } from "react";
import type { WorldObject } from "../worldObject";

/**
 * The World object Town shows, for a place that acts on it from inside
 * (Apartments' resident card resumes into its rooms). The same object
 * TownView reads, passed down, never a copy.
 */
export const TownWorldObjectContext = createContext<WorldObject | null>(null);
