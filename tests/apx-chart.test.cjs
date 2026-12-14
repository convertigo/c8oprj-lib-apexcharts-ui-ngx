// node --test tests/apx-chart.test.cjs (TypeScript: C8OFORMS_TS, or a typescript package that require finds)
// #update-in-place: apx-chart (ng-apexcharts) destroyed the chart and drew it again from nothing when any input but series
// changed; apxChart now gives such a change to the drawn chart (updateOptions). #tooltip-point-color: the marker of a shared
// tooltip takes the color of the point when a color of a series is a function.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function typescript() {
  for (const candidate of [process.env.C8OFORMS_TS, 'typescript']) {
    try {
      if (candidate) return require(candidate);
    } catch (e) {}
  }
  return null;
}
const ts = typescript();
const yaml = fs.readFileSync(path.join(__dirname, '..', '_c8oProject/mobileSharedComponents/apxChart.yaml'), 'utf8');
const script = yaml.split('\n').map((line) => line.replace(/^ {8}/, '')).join('\n').replace(/''/g, "'");
const between = (begin, end) => script.slice(script.indexOf(begin) + begin.length, script.indexOf(end));

let ApxChart = null;
function component() {
  if (ApxChart == null) {
    const source = 'class ApxChart {\n' + between('/*Begin_c8o_CompDeclaration*/', '/*End_c8o_CompDeclaration*/') + '\n'
      + between('/*Begin_c8o_CompFunction*/', '/*End_c8o_CompFunction*/') + '\n}';
    const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
    ApxChart = vm.runInThisContext('(function (NgZone) {\n' + js + '\nreturn ApxChart;\n})')(function NgZone() {});
  }
  const chart = new ApxChart();
  chart.ref = { detectChanges: () => chart.detected = (chart.detected || 0) + 1 };
  chart.getInstance = () => ({ runOutsideAngular: (fn) => fn() });
  chart.PointClick = { observed: false };
  return chart;
}
// a drawn ApexCharts instance that records its updates
const instance = () => ({ updates: [], updateOptions(options, redraw, animate) { this.updates.push({ options, redraw, animate }); } });
const skip = (t) => ts == null && (t.skip('no TypeScript compiler (C8OFORMS_TS)'), true);

test('#update-in-place: the inputs go to apx-chart until its chart is drawn, then the options it was drawn with', (t) => {
  if (skip(t)) return;
  const c = component();
  const chart = { type: 'bar' };
  const annotations = { yaxis: [{ y: 60 }] };
  const series = [{ data: [1, 2] }];
  Object.assign(c, { chart, annotations, series });
  assert.equal(c.getApxChartConfig(), chart, 'no PointClick listener: the chart input itself');
  assert.equal(c.getApxInput('annotations'), annotations);
  // apx-chart drew the chart with these inputs
  const drawn = instance();
  c.apxChart = { chartInstance: () => drawn, chart, annotations, series };
  c.onApxChartReady({ chartObj: drawn });
  assert.equal(drawn.updates.length, 0, 'nothing changed while the chart was made');
  // a new line of the objective: the chart is updated in place, apx-chart keeps its inputs
  const moved = { yaxis: [{ y: 80 }] };
  c.annotations = moved;
  c.updateApxChartInPlace({ annotations: { previousValue: annotations, currentValue: moved } });
  assert.deepEqual(drawn.updates, [{ options: { annotations: moved }, redraw: false, animate: true }], 'updateOptions from the current paths, animated');
  assert.equal(c.getApxInput('annotations'), annotations, 'apx-chart sees no change: it does not create the chart again');
  assert.equal(c.getApxChartConfig(), chart);
  // the data: in place too
  const more = [{ data: [3, 4] }];
  c.series = more;
  c.updateApxChartInPlace({ series: { previousValue: series, currentValue: more } });
  assert.deepEqual(drawn.updates[1].options, { series: more });
  assert.equal(c.getApxInput('series'), series);
  // a change of no option of the chart (owner): nothing
  c.updateApxChartInPlace({ owner: { previousValue: null, currentValue: {} } });
  assert.equal(drawn.updates.length, 2);
});

test('#update-in-place: another type of chart, or an option added or taken away, lets apx-chart draw the chart again', (t) => {
  if (skip(t)) return;
  const setup = () => {
    const c = component();
    const chart = { type: 'bar', height: 300 };
    Object.assign(c, { chart, annotations: { yaxis: [] }, markers: null });
    const drawn = instance();
    c.apxChart = { chartInstance: () => drawn, chart, annotations: c.annotations, markers: null };
    c.onApxChartReady({ chartObj: drawn });
    return { c, drawn, chart };
  };
  let { c, drawn, chart } = setup();
  c.chart = { type: 'line', height: 300 };
  c.updateApxChartInPlace({ chart: { previousValue: chart, currentValue: c.chart } });
  assert.equal(drawn.updates.length, 0);
  assert.equal(c.getApxChartConfig(), c.chart, 'the new type goes to apx-chart, which draws the chart again');
  ({ c, drawn, chart } = setup());
  c.chart = { type: 'bar', height: 400 };
  c.updateApxChartInPlace({ chart: { previousValue: chart, currentValue: c.chart } });
  assert.deepEqual(drawn.updates[0].options, { chart: c.chart }, 'the same type: in place');
  ({ c, drawn } = setup());
  c.annotations = null;
  c.updateApxChartInPlace({ annotations: { previousValue: {}, currentValue: null } });
  assert.equal(drawn.updates.length, 0);
  assert.equal(c.getApxInput('annotations'), null, 'an option taken away: apx-chart draws the chart again without it');
  ({ c, drawn } = setup());
  c.markers = { size: 4 };
  c.updateApxChartInPlace({ markers: { previousValue: null, currentValue: c.markers } });
  assert.equal(c.getApxInput('markers'), c.markers, 'an option added: apx-chart draws the chart again with it');
  ({ c, drawn } = setup());
  c.apxChart = null;
  c.annotations = { yaxis: [{ y: 1 }] };
  c.updateApxChartInPlace({ annotations: { previousValue: {}, currentValue: c.annotations } });
  assert.equal(c.getApxInput('annotations'), c.annotations, 'no chart instance: as before');
});

test('#update-in-place: an input changed while the chart was made is given to it once ready', (t) => {
  if (skip(t)) return;
  const c = component();
  const chart = { type: 'bar' };
  const first = { yaxis: [{ y: 60 }] };
  const late = { yaxis: [{ y: 70 }] };
  Object.assign(c, { chart, annotations: late });
  const drawn = instance();
  c.apxChart = { chartInstance: () => drawn, chart, annotations: first };
  c.onApxChartReady({ chartObj: drawn });
  assert.deepEqual(drawn.updates.map((update) => update.options), [{ annotations: late }]);
  assert.equal(c.getApxInput('annotations'), first);
});

test('#point-click: with a listener, the chart option keeps a copy with the events while drawn', (t) => {
  if (skip(t)) return;
  const c = component();
  c.PointClick = { observed: true, emit() {} };
  c.chart = { type: 'bar' };
  const config = c.getApxChartConfig();
  assert.notEqual(config, c.chart);
  assert.equal(typeof config.events.dataPointSelection, 'function');
  assert.equal(c.getApxChartConfig(), config, 'kept while the chart input keeps its reference');
  const drawn = instance();
  c.apxChart = { chartInstance: () => drawn, chart: config };
  c.onApxChartReady({ chartObj: drawn });
  assert.equal(drawn.updates.length, 0, 'the copy of the same chart input is no change');
  c.chart = { type: 'bar', height: 200 };
  c.updateApxChartInPlace({ chart: { previousValue: {}, currentValue: c.chart } });
  assert.equal(drawn.updates[0].options.chart.height, 200);
  assert.equal(typeof drawn.updates[0].options.chart.events.click, 'function', 'the new chart option keeps the events of a tap');
  assert.equal(c.getApxChartConfig(), config);
});

test('#tooltip-point-color: the marker of the tooltip takes the color of the point given by a color function', (t) => {
  if (skip(t)) return;
  const c = component();
  const own = (value) => value + ' %';
  const tooltip = { shared: true, y: { formatter: own, title: { formatter: (name) => name } } };
  const wrapped = c.wrapApxTooltip(tooltip);
  assert.notEqual(wrapped, tooltip);
  assert.equal(c.wrapApxTooltip(tooltip), wrapped, 'kept while the tooltip input keeps its reference');
  assert.equal(wrapped.shared, true);
  assert.equal(wrapped.y.title, tooltip.y.title);
  const point = ({ dataPointIndex }) => ['#dc2626', '#16a34a'][dataPointIndex];
  const w = { config: { colors: [point, '#2563eb'], tooltip: { marker: {} } }, globals: { series: [[25, 100], [60, 60]], colors: ['#dc2626', '#2563eb'] } };
  assert.equal(wrapped.y.formatter(100, { seriesIndex: 0, dataPointIndex: 1, w }), '100 %', 'the formatter given still formats');
  assert.deepEqual(w.config.tooltip.marker.fillColors, ['#16a34a', '#2563eb'], 'the green of the point, the color of the other series');
  wrapped.y.formatter(25, { seriesIndex: 0, dataPointIndex: 0, w });
  assert.deepEqual(w.config.tooltip.marker.fillColors, ['#dc2626', '#2563eb']);
  // no formatter given: the one ApexCharts uses then
  const bare = c.wrapApxTooltip({ enabled: true });
  const plain = { config: { colors: [point], tooltip: { marker: {} } }, globals: { series: [[25, 100]], colors: ['#dc2626'], yLabelFormatters: [(value) => 'v' + value] } };
  assert.equal(bare.y.formatter(100, { seriesIndex: 0, dataPointIndex: 1, w: plain }), 'v100');
  assert.deepEqual(plain.config.tooltip.marker.fillColors, ['#16a34a']);
  // colors without a function: ApexCharts colors the markers as before
  const fixed = { config: { colors: ['#111111'], tooltip: { marker: {} } }, globals: { series: [[1]], colors: ['#111111'], yLabelFormatters: [String] } };
  c.wrapApxTooltip({ y: {} }).y.formatter(1, { seriesIndex: 0, dataPointIndex: 0, w: fixed });
  assert.equal(fixed.config.tooltip.marker.fillColors, undefined);
  // marker colors set by the author, or no tooltip: as given
  const authored = { marker: { fillColors: ['#000000'] } };
  assert.equal(c.wrapApxTooltip(authored), authored);
  assert.equal(c.wrapApxTooltip(false), false);
  assert.equal(c.wrapApxTooltip(null), null);
});
