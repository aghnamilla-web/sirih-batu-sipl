/** WGS84 lon/lat -> UTM zone 49S (EPSG:32749), the grid the data was made on (MI-03). */
import proj4 from "proj4";

const UTM49S = "+proj=utm +zone=49 +south +datum=WGS84 +units=m +no_defs";
const toUtm = proj4("EPSG:4326", UTM49S);

export function lonLatToUtm49S(lon: number, lat: number): [easting: number, northing: number] {
  const [e, n] = toUtm.forward([lon, lat]);
  return [e, n];
}
