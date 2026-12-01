import type { Location, WeatherZoneId } from "../domain/types";

/** Starting points you can pick without precise location permissions. Coordinates are approximate centroids. */
const P = (name: string, region: string, lat: number, lon: number, weatherZone: WeatherZoneId = "christchurch"): Location => ({ name, region, lat, lon, approximate: true, weatherZone });

export const PLACES: Location[] = [
  P("Christchurch Central", "Christchurch", -43.531, 172.6365),
  P("Riccarton", "Christchurch", -43.53, 172.597),
  P("Addington", "Christchurch", -43.543, 172.615),
  P("Sydenham", "Christchurch", -43.55, 172.636),
  P("St Albans", "Christchurch", -43.51, 172.637),
  P("Papanui", "Christchurch", -43.495, 172.608),
  P("Ilam", "Christchurch", -43.522, 172.578),
  P("Fendalton", "Christchurch", -43.517, 172.6),
  P("Merivale", "Christchurch", -43.513, 172.621),
  P("Hornby", "Christchurch", -43.544, 172.525),
  P("Halswell", "Christchurch", -43.586, 172.567),
  P("Cashmere", "Christchurch", -43.573, 172.63),
  P("Sumner", "Christchurch", -43.568, 172.76),
  P("New Brighton", "Christchurch", -43.507, 172.73),
  P("Burwood", "Christchurch", -43.49, 172.69),
  P("Linwood", "Christchurch", -43.535, 172.67),
  P("Woolston", "Christchurch", -43.553, 172.68),
  P("Lyttelton", "Banks Peninsula", -43.603, 172.719, "banks-peninsula"),
  P("Rolleston", "Selwyn", -43.59, 172.38, "selwyn-plains"),
  P("Lincoln", "Selwyn", -43.64, 172.486, "selwyn-plains"),
  P("Kaiapoi", "Waimakariri", -43.383, 172.656, "north-canterbury"),
  P("Rangiora", "Waimakariri", -43.304, 172.595, "north-canterbury"),
  P("Akaroa", "Banks Peninsula", -43.8035, 172.9686, "banks-peninsula"),
  P("Ashburton", "Mid Canterbury", -43.903, 171.746, "elsewhere"),
  P("Methven", "Mid Canterbury", -43.633, 171.647, "mid-canterbury-alps"),
  P("Hanmer Springs", "Hurunui", -42.5236, 172.8288, "hanmer"),
  P("Kaikōura", "Kaikōura", -42.4005, 173.6814, "kaikoura"),
  P("Arthur's Pass", "Selwyn", -42.94, 171.56, "arthurs-pass"),
  P("Lake Tekapo", "Mackenzie", -44.0047, 170.4772, "mackenzie"),
  P("Timaru", "South Canterbury", -44.396, 171.254, "elsewhere"),
  P("Dunedin", "Otago", -45.874, 170.503, "elsewhere"),
  P("Queenstown", "Otago", -45.031, 168.663, "elsewhere"),
  P("Nelson", "Nelson", -41.271, 173.284, "elsewhere"),
  P("Wellington", "Wellington", -41.286, 174.776, "elsewhere"),
  P("Auckland", "Auckland", -36.848, 174.763, "elsewhere"),
];

export function customLocation(name: string, lat: number, lon: number): Location {
  return { name, region: "Custom", lat, lon, approximate: true, weatherZone: "elsewhere" };
}
