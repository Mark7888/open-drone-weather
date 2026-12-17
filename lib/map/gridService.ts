import { gridStorage } from '../cache/gridCache';
import { GridLoader } from './gridLoader';

/** The app's single grid loader, so cached map data survives leaving and re-entering the Map tab. */
export const gridLoader = new GridLoader({ storage: gridStorage });
