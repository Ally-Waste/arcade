export const COMMUNITY_DISTANCE = 280;
export const COMMUNITIES = [
  {
    id: "terrace",
    name: "Palm Terrace",
    type: "GARDEN APARTMENTS",
    label: "SUNLIT STUCCO · PALM-LINED PATHS",
    color: "#d9ae80",
    sky: "#eec9a6",
    accent: "#5e887a",
  },
  {
    id: "lofts",
    name: "Foundry Lofts",
    type: "URBAN LOFTS",
    label: "RED BRICK · CITY CHARACTER",
    color: "#ab7362",
    sky: "#b4bfc4",
    accent: "#405767",
  },
  {
    id: "resort",
    name: "The Oasis",
    type: "RESORT COMMUNITIES",
    label: "POOLSIDE ROUTES · GOLDEN LIGHT",
    color: "#76b9b8",
    sky: "#bbd8d3",
    accent: "#ebce8a",
  },
  {
    id: "interior",
    name: "Parkline Residences",
    type: "INTERIOR CORRIDORS",
    label: "WARM OAK · HOTEL-STYLE LIVING",
    color: "#b3a38d",
    sky: "#bbad9d",
    accent: "#69805d",
  },
  {
    id: "modern",
    name: "Cedar & Glass",
    type: "MODERN MID-RISES",
    label: "CLEAN LINES · SKY-GARDEN VIEWS",
    color: "#8d9f8c",
    sky: "#c8d4cf",
    accent: "#b69a70",
  },
];
export const routeTheme = (distance, start = 0) =>
  (start + Math.floor(Math.max(0, distance) / COMMUNITY_DISTANCE)) %
  COMMUNITIES.length;
