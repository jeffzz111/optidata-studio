// ECharts interop used by the Blazor components.
window.charts = {
  render: function (id, option) {
    const el = document.getElementById(id);
    if (!el || !window.echarts) return;
    const chart = echarts.getInstanceByDom(el) || echarts.init(el);
    chart.setOption(option, true);
  },

  // Custom-series Gantt: ECharts needs renderItem to be a JS function, so the
  // renderer lives here while the data comes from C#.
  renderGantt: function (id, lanes, tasks, makespan) {
    const el = document.getElementById(id);
    if (!el || !window.echarts) return;
    const chart = echarts.getInstanceByDom(el) || echarts.init(el);
    const colors = { 1: '#3b82f6', 2: '#f59e0b', 3: '#ef4444' };

    const renderItem = (params, api) => {
      const scanner = api.value(0);
      const start = api.coord([api.value(1), scanner]);
      const end = api.coord([api.value(2), scanner]);
      const height = api.size([0, 1])[1] * 0.55;
      const rect = echarts.graphic.clipRectByRect(
        {
          x: start[0] + 2,
          y: start[1] - height / 2,
          width: Math.max(end[0] - start[0] - 4, 2),
          height: height,
        },
        {
          x: params.coordSys.x,
          y: params.coordSys.y,
          width: params.coordSys.width,
          height: params.coordSys.height,
        }
      );
      return rect && {
        type: 'rect',
        shape: rect,
        style: api.style({
          fill: api.visual('color'),
          text: api.value(3),
          textFill: '#ffffff',
          fontSize: 10,
        }),
      };
    };

    chart.setOption(
      {
        grid: { left: 78, right: 20, top: 34, bottom: 28 },
        tooltip: {
          backgroundColor: '#111111',
          borderColor: '#333333',
          textStyle: { color: '#e5e5e5', fontSize: 12 },
          formatter: (p) => {
            const v = p.value;
            return (
              '<b>' + v[3] + '</b><br/>Scanner ' + String.fromCharCode(65 + v[0]) +
              ' · day ' + v[1] + '–' + v[2] + '<br/>' + v[4] + ' pages'
            );
          },
        },
        xAxis: {
          type: 'value',
          min: 0,
          max: Math.max(makespan, 1),
          name: 'days',
          nameTextStyle: { color: '#737373' },
          axisLabel: { color: '#a3a3a3' },
          axisLine: { lineStyle: { color: '#2a2a2a' } },
          splitLine: { lineStyle: { color: '#1a1a1a' } },
        },
        yAxis: {
          type: 'category',
          data: lanes,
          axisLabel: { color: '#a3a3a3' },
          axisLine: { lineStyle: { color: '#2a2a2a' } },
          splitLine: { show: true, lineStyle: { color: '#1a1a1a' } },
        },
        series: [
          {
            type: 'custom',
            renderItem: renderItem,
            encode: { x: [1, 2], y: 0 },
            data: tasks.map((task) => ({
              value: [task.scanner, task.start, task.end, task.title, task.pages, task.priority],
              itemStyle: { color: colors[task.priority] || '#737373' },
            })),
          },
        ],
      },
      true
    );
  },
};
