/** Mounts a scrollable legend for Cartesian series. */

import { attachScrollArea } from '@fae-suite/core/scroll';
import { scrollingLegend } from '@fae-suite/charts-core';

export const mountSeriesLegend = scrollingLegend(attachScrollArea);
