package com.optidata.service;

import org.jfree.chart.ChartFactory;
import org.jfree.chart.ChartUtils;
import org.jfree.chart.JFreeChart;
import org.jfree.chart.annotations.XYShapeAnnotation;
import org.jfree.chart.annotations.XYTextAnnotation;
import org.jfree.chart.axis.CategoryAxis;
import org.jfree.chart.axis.CategoryLabelPositions;
import org.jfree.chart.axis.NumberAxis;
import org.jfree.chart.axis.SymbolAxis;
import org.jfree.chart.plot.CategoryPlot;
import org.jfree.chart.plot.PiePlot;
import org.jfree.chart.plot.PlotOrientation;
import org.jfree.chart.plot.XYPlot;
import org.jfree.chart.renderer.category.BarRenderer;
import org.jfree.chart.renderer.category.GanttRenderer;
import org.jfree.chart.renderer.xy.XYBubbleRenderer;
import org.jfree.chart.renderer.xy.XYLineAndShapeRenderer;
import org.jfree.data.category.DefaultCategoryDataset;
import org.jfree.data.gantt.Task;
import org.jfree.data.gantt.TaskSeries;
import org.jfree.data.gantt.TaskSeriesCollection;
import org.jfree.data.xy.DefaultXYZDataset;
import org.jfree.data.xy.XYSeries;
import org.jfree.data.xy.XYSeriesCollection;
import org.springframework.stereotype.Service;

import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.geom.Rectangle2D;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.Map;

/** Server-side charts with JFreeChart, rendered to PNG. */
@Service
public class ChartService {

    private static final Color BG = new Color(0x0F, 0x0F, 0x0F);
    private static final Color TEXT = new Color(0xFA, 0xFA, 0xFA);
    private static final Color MUTED = new Color(0xA3, 0xA3, 0xA3);
    private static final Color GRID = new Color(0x26, 0x26, 0x26);

    public static final Color[] PALETTE = {
            new Color(0xF5, 0x9E, 0x0B), new Color(0x3B, 0x82, 0xF6), new Color(0x22, 0xC5, 0x5E),
            new Color(0xEF, 0x44, 0x44), new Color(0xA8, 0x55, 0xF7), new Color(0x06, 0xB6, 0xD4),
            new Color(0xEA, 0xB3, 0x08), new Color(0xEC, 0x48, 0x99), new Color(0x14, 0xB8, 0xA6),
            new Color(0xF9, 0x73, 0x16), new Color(0x8B, 0x5C, 0xF6),
    };

    public static final Color[] PRIORITY_COLORS = {
            Color.GRAY, new Color(0x3B, 0x82, 0xF6), new Color(0xF5, 0x9E, 0x0B), new Color(0xEF, 0x44, 0x44),
    };

    public byte[] genreBooksBar(List<Map<String, Object>> rows) {
        DefaultCategoryDataset dataset = new DefaultCategoryDataset();
        for (Map<String, Object> row : rows) {
            dataset.addValue(((Number) row.get("books")).intValue(), "books", (String) row.get("genre"));
        }
        JFreeChart chart = ChartFactory.createBarChart(null, null, null, dataset,
                PlotOrientation.VERTICAL, false, true, false);
        styleCategoryPlot(chart, true);
        CategoryPlot plot = chart.getCategoryPlot();
        BarRenderer renderer = new BarRenderer() {
            @Override
            public java.awt.Paint getItemPaint(int row, int column) {
                return PALETTE[column % PALETTE.length];
            }
        };
        renderer.setBarPainter(new org.jfree.chart.renderer.category.StandardBarPainter());
        renderer.setShadowVisible(false);
        renderer.setDrawBarOutline(false);
        renderer.setMaximumBarWidth(0.07);
        renderer.setDefaultItemLabelsVisible(true);
        renderer.setDefaultItemLabelFont(new java.awt.Font("SansSerif", java.awt.Font.PLAIN, 9));
        renderer.setDefaultItemLabelPaint(MUTED);
        renderer.setDefaultItemLabelGenerator(new org.jfree.chart.labels.StandardCategoryItemLabelGenerator());
        plot.setRenderer(renderer);

        CategoryAxis domain = plot.getDomainAxis();
        domain.setLowerMargin(0.01);
        domain.setUpperMargin(0.01);
        domain.setCategoryMargin(0.12);
        plot.getRangeAxis().setUpperMargin(0.12);
        return toPng(chart, 660, 330);
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    public byte[] genreLoansPie(List<Map<String, Object>> rows) {
        org.jfree.data.general.DefaultPieDataset dataset = new org.jfree.data.general.DefaultPieDataset();
        for (Map<String, Object> row : rows) {
            dataset.setValue((String) row.get("genre"), ((Number) row.get("loans")).doubleValue());
        }

        // RingPlot = donut, matching the ECharts version.
        org.jfree.chart.plot.RingPlot plot = new org.jfree.chart.plot.RingPlot(dataset);
        plot.setSectionDepth(0.45);
        plot.setInteriorGap(0.02);
        plot.setCircular(true);
        plot.setSeparatorsVisible(true);
        plot.setSeparatorPaint(BG);
        plot.setSeparatorStroke(new BasicStroke(2f));
        plot.setShadowPaint(null);
        plot.setBackgroundPaint(BG);
        plot.setOutlineVisible(false);
        plot.setLabelGenerator(null);
        plot.setSectionOutlinesVisible(false);

        int index = 0;
        for (Object key : dataset.getKeys()) {
            plot.setSectionPaint((Comparable) key, PALETTE[index % PALETTE.length]);
            index++;
        }

        JFreeChart chart = new JFreeChart(null, JFreeChart.DEFAULT_TITLE_FONT, plot, true);
        chart.setBackgroundPaint(BG);
        chart.setBorderVisible(false);
        if (chart.getLegend() != null) {
            chart.getLegend().setPosition(org.jfree.chart.ui.RectangleEdge.BOTTOM);
            chart.getLegend().setBackgroundPaint(BG);
            chart.getLegend().setItemPaint(MUTED);
            chart.getLegend().setItemFont(new java.awt.Font("SansSerif", java.awt.Font.PLAIN, 9));
            chart.getLegend().setFrame(org.jfree.chart.block.BlockBorder.NONE);
        }
        return toPng(chart, 640, 320);
    }

    public byte[] weeklyStockLines(List<Map<String, Object>> rows) {
        XYSeries available = new XYSeries("Available");
        XYSeries onLoan = new XYSeries("On loan");
        for (int i = 0; i < rows.size(); i++) {
            available.add(i, ((Number) rows.get(i).get("available")).doubleValue());
            onLoan.add(i, ((Number) rows.get(i).get("on_loan")).doubleValue());
        }
        XYSeriesCollection dataset = new XYSeriesCollection();
        dataset.addSeries(available);
        dataset.addSeries(onLoan);
        JFreeChart chart = ChartFactory.createXYLineChart(null, null, null, dataset,
                PlotOrientation.VERTICAL, true, true, false);
        styleXYPlot(chart);
        XYPlot plot = chart.getXYPlot();
        XYLineAndShapeRenderer renderer = (XYLineAndShapeRenderer) plot.getRenderer();
        renderer.setSeriesPaint(0, new Color(0x22, 0xC5, 0x5E));
        renderer.setSeriesPaint(1, new Color(0xF5, 0x9E, 0x0B));
        renderer.setSeriesShapesVisible(0, false);
        renderer.setSeriesShapesVisible(1, false);
        renderer.setSeriesStroke(0, new BasicStroke(2f));
        renderer.setSeriesStroke(1, new BasicStroke(2f));
        return toPng(chart, 640, 280);
    }

    public byte[] mostReadBubbles(List<Map<String, Object>> rows) {
        DefaultXYZDataset dataset = new DefaultXYZDataset();
        double maxLoans = rows.stream()
                .mapToDouble(row -> ((Number) row.get("times_borrowed")).doubleValue())
                .max().orElse(1);
        double minLoans = rows.stream()
                .mapToDouble(row -> ((Number) row.get("times_borrowed")).doubleValue())
                .min().orElse(0);

        for (Map<String, Object> row : rows) {
            double pages = ((Number) row.get("pages")).doubleValue();
            double loans = ((Number) row.get("times_borrowed")).doubleValue();
            // z is in axis units: keep bubbles small (roughly 10-20 px) instead
            // of scaling raw loan counts against the short y-axis range.
            double z = 0.1 + (loans / maxLoans) * 0.3;
            dataset.addSeries((String) row.get("title"), new double[][]{{pages}, {loans}, {z}});
        }
        NumberAxis xAxis = new NumberAxis("pages");
        NumberAxis yAxis = new NumberAxis("loans");
        yAxis.setRange(Math.max(0, minLoans - 1.5), maxLoans + 1.5);
        XYBubbleRenderer renderer = new XYBubbleRenderer(XYBubbleRenderer.SCALE_ON_RANGE_AXIS);
        XYPlot plot = new XYPlot(dataset, xAxis, yAxis, renderer);
        JFreeChart chart = new JFreeChart(null, JFreeChart.DEFAULT_TITLE_FONT, plot, false);
        styleXYPlot(chart);
        for (int i = 0; i < dataset.getSeriesCount(); i++) {
            renderer.setSeriesPaint(i, PALETTE[i % PALETTE.length]);
        }
        return toPng(chart, 700, 420);
    }

    public byte[] gantt(ComputeService.Schedule schedule) {
        return toPng(buildGantt(schedule), 900, 380);
    }

    /** Vector version of the Gantt: text stays crisp at any size. */
    public String ganttSvg(ComputeService.Schedule schedule) {
        JFreeChart chart = buildGantt(schedule);
        org.jfree.svg.SVGGraphics2D graphics = new org.jfree.svg.SVGGraphics2D(900, 380);
        chart.draw(graphics, new Rectangle2D.Double(0, 0, 900, 380));
        return graphics.getSVGElement();
    }

    private JFreeChart buildGantt(ComputeService.Schedule schedule) {
        XYPlot plot = new XYPlot();
        int laneCount = Math.max(schedule.loads().size(), 1);
        double makespan = Math.max(schedule.makespan(), 1);

        NumberAxis xAxis = new NumberAxis("days");
        xAxis.setRange(0, makespan + 0.3);
        xAxis.setTickLabelPaint(MUTED);
        xAxis.setLabelPaint(MUTED);
        xAxis.setAxisLinePaint(GRID);
        xAxis.setTickMarkPaint(GRID);

        SymbolAxis yAxis = new SymbolAxis("", schedule.loads().stream()
                .map(ComputeService.ScannerLoad::name).toArray(String[]::new));
        yAxis.setRange(-0.5, laneCount - 0.5);
        yAxis.setGridBandsVisible(false);
        yAxis.setTickLabelPaint(MUTED);
        yAxis.setAxisLinePaint(GRID);
        yAxis.setTickMarkPaint(GRID);

        plot.setDomainAxis(xAxis);
        plot.setRangeAxis(yAxis);
        plot.setBackgroundPaint(BG);
        plot.setOutlineVisible(false);
        plot.setDomainGridlinePaint(GRID);
        plot.setRangeGridlinePaint(GRID);

        // Lane backgrounds.
        for (int lane = 0; lane < laneCount; lane++) {
            plot.addAnnotation(new XYShapeAnnotation(
                    new Rectangle2D.Double(0, lane - 0.32, makespan, 0.64),
                    new BasicStroke(0f), new Color(0x16, 0x16, 0x16), new Color(0x16, 0x16, 0x16)));
        }

        // Task bars with titles, colored by priority - same look as the ECharts Gantt.
        for (ComputeService.Task task : schedule.tasks()) {
            double start = task.start() + 0.03;
            double end = Math.max(task.end() - 0.03, start + 0.12);
            Color color = PRIORITY_COLORS[Math.max(1, Math.min(3, task.priority()))];

            plot.addAnnotation(new XYShapeAnnotation(
                    new Rectangle2D.Double(start, task.scanner() - 0.22, end - start, 0.44),
                    new BasicStroke(0f), color, color));

            XYTextAnnotation label = new XYTextAnnotation(task.title(), start + 0.06, task.scanner());
            label.setFont(new java.awt.Font("SansSerif", java.awt.Font.PLAIN, 8));
            label.setPaint(Color.WHITE);
            label.setTextAnchor(org.jfree.chart.ui.TextAnchor.CENTER_LEFT);
            plot.addAnnotation(label);
        }

        JFreeChart chart = new JFreeChart(null, JFreeChart.DEFAULT_TITLE_FONT, plot, false);
        chart.setBackgroundPaint(BG);
        chart.setBorderVisible(false);
        return chart;
    }

    // ---------------------------------------------------------------- helpers
    private static JFreeChart styleCategoryPlot(JFreeChart chart, boolean rotateLabels) {
        chart.setBackgroundPaint(BG);
        chart.setBorderVisible(false);
        chart.getPlot().setBackgroundPaint(BG);
        CategoryPlot plot = chart.getCategoryPlot();
        plot.setOutlineVisible(false);
        plot.setRangeGridlinePaint(GRID);
        plot.setDomainGridlinePaint(GRID);
        CategoryAxis domain = plot.getDomainAxis();
        domain.setTickLabelPaint(MUTED);
        domain.setAxisLinePaint(GRID);
        domain.setTickMarksVisible(false);
        if (rotateLabels) {
            domain.setCategoryLabelPositions(
                    CategoryLabelPositions.createUpRotationLabelPositions(Math.PI / 6));
        }
        domain.setTickLabelFont(new java.awt.Font("SansSerif", java.awt.Font.PLAIN, 10));
        plot.getRangeAxis().setTickLabelPaint(MUTED);
        plot.getRangeAxis().setAxisLinePaint(GRID);
        return chart;
    }

    private static void styleXYPlot(JFreeChart chart) {
        chart.setBackgroundPaint(BG);
        chart.setBorderVisible(false);
        XYPlot plot = chart.getXYPlot();
        plot.setBackgroundPaint(BG);
        plot.setOutlineVisible(false);
        plot.setRangeGridlinePaint(GRID);
        plot.setDomainGridlinePaint(GRID);
        plot.getDomainAxis().setTickLabelPaint(MUTED);
        plot.getDomainAxis().setLabelPaint(MUTED);
        plot.getDomainAxis().setAxisLinePaint(GRID);
        plot.getRangeAxis().setTickLabelPaint(MUTED);
        plot.getRangeAxis().setLabelPaint(MUTED);
        plot.getRangeAxis().setAxisLinePaint(GRID);
        if (plot.getLegendItems() != null && chart.getLegend() != null) {
            chart.getLegend().setBackgroundPaint(BG);
            chart.getLegend().setItemPaint(MUTED);
        }
    }

    private static byte[] toPng(JFreeChart chart, int width, int height) {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ChartUtils.writeChartAsPNG(out, chart, width, height);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Cannot render chart", e);
        }
    }
}
