/** Measures streaming frames with repeatable workloads to compare performance. */

export async function measureStreamingFrames(page, settings = {}) {
  return page.evaluate(async ({ palette, capture, input, signal }) => {
    const { NumericSeriesBuffer } = await import('@fae-suite/charts-core');
    const { createCartesianChart } = await import('@fae-suite/charts-cartesian');
    const seriesCount = 16, history = 2048, batches = 60;
    const value = signal === 'jagged'
      ? (j,i) => (j % 100) + Math.sin(j * 2.13 + i) * 4 + i
      : (j,i) => (j % 100) + i;
    const series = Array.from({ length: seriesCount }, (_, i) => ({
      id: String(i), name: 'Series ' + i, color: palette?.[i % palette.length] ?? '#307fb5',
    }));
    const sources = series.map(() => new NumericSeriesBuffer(history));
    const host = document.createElement('div');
    host.style.cssText = 'width:640px;height:320px';
    document.body.append(host);
    const chart = createCartesianChart(host, { series, tooltip: false });
    const afterDraw = () => new Promise(resolve => requestAnimationFrame(resolve));
    const times = [], publishTimes = [];
    try {
      for (const [i, source] of sources.entries()) {
        source.appendMany(Array.from({ length: history }, (_, j) => j), Array.from({ length: history }, (_, j) => value(j,i)));
        chart.model.bindNumericSeries(String(i), source, chart.invalidate);
      }
      await afterDraw();
      if (input) await window.observeInput(true);
      for (let batch = 0; batch < batches; batch++) {
        const start = performance.now();
        for (const [i, source] of sources.entries()) source.append(history + batch, value(batch,i));
        publishTimes.push(performance.now() - start);
        await afterDraw();
        times.push(performance.now() - start);
      }
      if (input) await window.observeInput(false);
      if (!chart.model.setDataCursorAt(history + batches - 1)) throw new Error('Last streaming observation is missing.');
      const datum = chart.model.getTooltipDatumSnapshot();
      if (datum?.key !== history + batches - 1 || sources.some(source => source.length !== history))
        throw new Error('Stream retention or chart cursor is out of date.');
      if (capture) {
        const card = document.createElement('article');
        card.style.cssText = 'display:inline-block;padding:22px 26px;background:#fff;color:#192e40;font:15px "Segoe UI",Arial,sans-serif';
        const title = document.createElement('h2');
        title.style.cssText = 'font-size:21px;margin:0 0 5px';
        title.textContent = '16 live series';
        const note = document.createElement('p');
        note.style.cssText = 'margin:0 0 14px;color:#516879';
        note.textContent = '2,048 retained observations per series · after 60 updates';
        host.replaceWith(card);
        card.append(title,note,host);
        await window.captureStream();
        card.replaceWith(host);
      }
      times.sort((a, b) => a - b);
      publishTimes.sort((a, b) => a - b);
      return { seriesCount, history, batches, medianMs: times[30], p95Ms: times[56],
        over20Ms: times.filter(value => value > 20).length, over33Ms: times.filter(value => value > 33).length,
        publishMedianMs: publishTimes[30], publishP95Ms: publishTimes[56] };
    } finally {
      chart.dispose();
      for (const source of sources) source.dispose();
      host.remove();
    }
  }, settings);
}
