import { createContext, useContext } from "react";
import type { Map as MlMap } from "maplibre-gl";

/** The live MapLibre instance for controls outside the canvas (search, home). Null until the map exists. */
export const MapContext = createContext<MlMap | null>(null);
export const useMap = () => useContext(MapContext);
