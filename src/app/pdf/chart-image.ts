import { init } from 'echarts/core';
import { buildChartData, ChartOptions, ReportChart, View } from '../../core';
import { buildOption, Palette } from '../chart/chart-option';

/** Always light, whatever the page theme (same values as :root in styles.scss). */
export const PRINT_PALETTE: Palette = {
  dark: false,
  fg: '#1d2330',
  muted: '#5b6474',
  grid: '#e6e9ef',
  border: '#c9d0dc',
  surface: '#ffffff',
};

const PIXEL_RATIO = 2;
/** Width per date label under the axis, px. */
const PX_PER_DATE = 46;
/** Everything but the plot itself: the top gap, the strip of triangles and the dates. */
const CHART_FRAME = 54;

/** Logical size in px; the PDF scales the picture, so a smaller width means larger text. */
export interface ChartSize {
  readonly width: number;
  readonly height: number;
}

/** Draws the chart off screen and returns it as a PNG data URL. `axis` is the x range, `days` the part with data. */
export function chartImage(
  view: View,
  options: ChartOptions,
  { axis, days }: ReportChart,
  { width, height }: ChartSize,
): string {
  const part: View = {
    ...view,
    period: axis,
    rows: view.rows.filter((r) => r.date >= days.from && r.date <= days.to),
  };
  const chart = init(document.createElement('div'), null, {
    renderer: 'canvas',
    width,
    height,
    devicePixelRatio: PIXEL_RATIO,
  });
  try {
    chart.setOption(
      buildOption(part, buildChartData(part, options), {
        palette: PRINT_PALETTE,
        narrow: false,
        labels: Math.floor(width / PX_PER_DATE),
        print: true,
        labelWidth: Math.min(200, height - CHART_FRAME - 8),
      }),
    );
    return chart.getDataURL({ type: 'png', pixelRatio: PIXEL_RATIO, backgroundColor: '#ffffff' });
  } finally {
    chart.dispose();
  }
}
