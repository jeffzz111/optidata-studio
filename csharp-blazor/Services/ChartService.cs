using ScottPlot;

namespace csharp_blazor.Services;

/// <summary>
/// Server-side chart rendering with ScottPlot. Each method returns a responsive
/// SVG string that a Blazor component can embed with MarkupString - no JS
/// interop. These renderers sit side by side with the ECharts versions so the
/// two engines can be compared.
/// </summary>
public static class ChartService
{
    private const string Background = "#0f0f0f";
    private const string AxisColor = "#a3a3a3";
    private const string GridColor = "#1f1f1f";
    private const string TextColor = "#fafafa";

    public static readonly string[] Palette =
    [
        "#f59e0b", "#3b82f6", "#22c55e", "#ef4444", "#a855f7", "#06b6d4",
        "#eab308", "#ec4899", "#14b8a6", "#f97316", "#8b5cf6",
    ];

    public static readonly Dictionary<int, string> PriorityColors = new()
    {
        [1] = "#3b82f6",
        [2] = "#f59e0b",
        [3] = "#ef4444",
    };

    private static Plot NewPlot()
    {
        var plot = new Plot();
        plot.FigureBackground.Color = Color.FromHex(Background);
        plot.DataBackground.Color = Color.FromHex(Background);
        plot.Axes.Color(Color.FromHex(AxisColor));
        plot.Grid.MajorLineColor = Color.FromHex(GridColor);
        return plot;
    }

    // ------------------------------------------------------------ dashboard
    public static string GenreBooksSvg(IReadOnlyList<Dictionary<string, object?>> rows, int width = 640, int height = 260)
    {
        var plot = NewPlot();
        var labels = rows.Select(row => Fmt.Text(row["genre"])).ToArray();
        var values = rows.Select(row => (double)Fmt.Int(row["books"])).ToArray();

        var bars = plot.Add.Bars(values);
        for (var index = 0; index < bars.Bars.Count; index++)
        {
            bars.Bars[index].FillColor = Color.FromHex(Palette[index % Palette.Length]);
        }

        for (var index = 0; index < values.Length; index++)
        {
            var text = plot.Add.Text(values[index].ToString("0"), index, values[index] + 0.15);
            text.LabelFontSize = 9;
            text.LabelFontColor = Color.FromHex("#a3a3a3");
            text.Alignment = Alignment.LowerCenter;
        }

        plot.Axes.Bottom.SetTicks(
            Enumerable.Range(0, labels.Length).Select(index => (double)index).ToArray(),
            labels);
        plot.Axes.Bottom.TickLabelStyle.Rotation = -30;
        plot.Axes.AutoScale();
        return ToResponsiveSvg(plot, width, height);
    }

    public static string GenreLoansSvg(IReadOnlyList<Dictionary<string, object?>> rows, int width = 640, int height = 360)
    {
        var plot = NewPlot();
        var values = rows.Select(row => (double)Fmt.Int(row["loans"])).ToArray();
        var total = values.Sum();
        var startAngle = -90.0;

        for (var index = 0; index < values.Length; index++)
        {
            var sweep = total == 0 ? 0 : values[index] / total * 360.0;
            if (sweep <= 0) continue;

            var wedge = plot.Add.Polygon(DonutWedgePoints(startAngle, sweep, 0.5, 1.0));
            wedge.FillColor = Color.FromHex(Palette[index % Palette.Length]);
            wedge.LineColor = Color.FromHex(Background);
            wedge.LineWidth = 1;
            startAngle += sweep;
        }

        // Center total.
        var centerValue = plot.Add.Text(total.ToString("0"), 0, 0.02);
        centerValue.LabelFontSize = 20;
        centerValue.LabelFontColor = Color.FromHex(TextColor);
        centerValue.Alignment = Alignment.MiddleCenter;
        var centerCaption = plot.Add.Text("loans", 0, -0.14);
        centerCaption.LabelFontSize = 9;
        centerCaption.LabelFontColor = Color.FromHex(AxisColor);
        centerCaption.Alignment = Alignment.MiddleCenter;

        // Legend with percentages.
        var legendStep = Math.Min(0.18, 1.9 / Math.Max(rows.Count, 1));
        var legendY = 1.0 - legendStep / 2;
        for (var index = 0; index < rows.Count; index++)
        {
            var swatch = plot.Add.Polygon(SquarePoints(1.6, legendY, 0.055));
            swatch.FillColor = Color.FromHex(Palette[index % Palette.Length]);
            swatch.LineWidth = 0;

            var percent = total == 0 ? 0 : values[index] / total * 100.0;
            var label = plot.Add.Text($"{Fmt.Text(rows[index]["genre"])}  {percent:0.#}%", 1.75, legendY);
            label.LabelFontSize = 10;
            label.LabelFontColor = Color.FromHex(AxisColor);
            label.Alignment = Alignment.MiddleLeft;
            legendY -= legendStep;
        }

        plot.Axes.Bottom.IsVisible = false;
        plot.Axes.Left.IsVisible = false;
        plot.Axes.Top.IsVisible = false;
        plot.Axes.Right.IsVisible = false;
        plot.HideGrid();
        plot.Axes.SetLimits(-1.1, 3.2, -1.1, 1.1);
        plot.Axes.SquareUnits();
        return ToResponsiveSvg(plot, width, height);
    }

    /// <summary>Points of a ring sector: outer arc forwards, inner arc backwards.</summary>
    private static Coordinates[] DonutWedgePoints(double startDegrees, double sweepDegrees, double inner, double outer)
    {
        var points = new List<Coordinates>();
        var steps = Math.Max(2, (int)Math.Ceiling(Math.Abs(sweepDegrees) / 3.0));

        for (var step = 0; step <= steps; step++)
        {
            var angle = (startDegrees + sweepDegrees * step / steps) * Math.PI / 180.0;
            points.Add(new Coordinates(outer * Math.Cos(angle), outer * Math.Sin(angle)));
        }
        for (var step = steps; step >= 0; step--)
        {
            var angle = (startDegrees + sweepDegrees * step / steps) * Math.PI / 180.0;
            points.Add(new Coordinates(inner * Math.Cos(angle), inner * Math.Sin(angle)));
        }
        return points.ToArray();
    }

    private static Coordinates[] SquarePoints(double x, double y, double half) =>
    [
        new(x - half, y - half),
        new(x + half, y - half),
        new(x + half, y + half),
        new(x - half, y + half),
    ];

    public static string WeeklyStockSvg(IReadOnlyList<Dictionary<string, object?>> rows, int width = 640, int height = 260)
    {
        var plot = NewPlot();
        var xs = Enumerable.Range(0, rows.Count).Select(index => (double)index).ToArray();

        var available = plot.Add.Scatter(xs, rows.Select(row => (double)Fmt.Int(row["available"])).ToArray());
        available.MarkerSize = 0;
        available.LineWidth = 2;
        available.Color = Color.FromHex("#22c55e");

        var onLoan = plot.Add.Scatter(xs, rows.Select(row => (double)Fmt.Int(row["on_loan"])).ToArray());
        onLoan.MarkerSize = 0;
        onLoan.LineWidth = 2;
        onLoan.Color = Color.FromHex("#f59e0b");

        var tickPositions = xs.Where((_, index) => index % 4 == 0).ToArray();
        var tickLabels = rows.Where((_, index) => index % 4 == 0).Select(row => Fmt.Text(row["week"])).ToArray();
        plot.Axes.Bottom.SetTicks(tickPositions, tickLabels);

        // Value labels along the available-copies curve.
        for (var index = 0; index < rows.Count; index += 4)
        {
            var value = Fmt.Int(rows[index]["available"]);
            var text = plot.Add.Text(value.ToString(), index, value + 4);
            text.LabelFontSize = 13;
            text.LabelFontColor = Color.FromHex("#a3a3a3");
            text.Alignment = Alignment.LowerCenter;
        }
        var last = rows.Count - 1;
        var lastValue = Fmt.Int(rows[last]["available"]);
        var lastText = plot.Add.Text(lastValue.ToString(), last, lastValue + 4);
        lastText.LabelFontSize = 13;
        lastText.LabelFontColor = Color.FromHex("#22c55e");
        lastText.Alignment = Alignment.LowerCenter;

        plot.Axes.AutoScale();
        return ToResponsiveSvg(plot, width, height);
    }

    public static string MostReadSvg(IReadOnlyList<Dictionary<string, object?>> rows, int width = 640, int height = 260)
    {
        var plot = NewPlot();

        // Bubble effect: one scatter per demand bucket with a different marker size.
        foreach (var bucket in rows.GroupBy(row =>
                 {
                     var loans = Fmt.Int(row["times_borrowed"]);
                     return loans <= 3 ? 1 : loans <= 5 ? 2 : 3;
                 }))
        {
            var scatter = plot.Add.Scatter(
                bucket.Select(row => (double)Fmt.Int(row["pages"])).ToArray(),
                bucket.Select(row => (double)Fmt.Int(row["times_borrowed"])).ToArray());
            scatter.MarkerSize = 8 + bucket.Key * 5;
            scatter.LineWidth = 0;
            scatter.Color = Color.FromHex(bucket.Key == 3 ? "#f59e0b" : "#d4d4d4");
        }

        plot.Axes.Bottom.Label.Text = "pages";
        plot.Axes.Left.Label.Text = "loans";
        plot.Axes.AutoScale();
        return ToResponsiveSvg(plot, width, height);
    }

    // ----------------------------------------------------------------- gantt
    public static string GanttSvg(ScheduleResult schedule, int width = 900, int height = 360)
    {
        var plot = NewPlot();
        plot.HideGrid();

        var scannerCount = Math.Max(schedule.Loads.Count, 1);
        var makespan = Math.Max(schedule.Makespan, 1);

        // Lane backgrounds.
        for (var lane = 0; lane < scannerCount; lane++)
        {
            var background = plot.Add.Line(0, lane, makespan, lane);
            background.LineWidth = 34;
            background.Color = Color.FromHex("#161616");
        }

        // Task bars.
        foreach (var task in schedule.Tasks)
        {
            var start = task.StartDay + 0.03;
            var end = Math.Max(task.EndDay - 0.03, start + 0.12);
            var bar = plot.Add.Line(start, task.Scanner, end, task.Scanner);
            bar.LineWidth = 26;
            bar.Color = Color.FromHex(PriorityColors.GetValueOrDefault(task.Priority, "#737373"));

            // Title label, truncated to the bar's available width.
            var maxChars = Math.Clamp((int)((end - start) / makespan * 70), 8, 28);
            var label = plot.Add.Text(Shorten(task.Title, maxChars), start + 0.04, task.Scanner);
            label.LabelFontSize = 11;
            label.LabelFontColor = Color.FromHex("#ffffff");
            label.Alignment = Alignment.MiddleLeft;
        }

        plot.Axes.Left.SetTicks(
            Enumerable.Range(0, scannerCount).Select(index => (double)index).ToArray(),
            schedule.Loads.Select(load => load.Name).ToArray());
        plot.Axes.SetLimits(-0.2, makespan + 0.2, -0.6, scannerCount - 0.4);
        return ToResponsiveSvg(plot, width, height);
    }

    // --------------------------------------------------------------- helpers
    private static string Shorten(string value, int max) =>
        value.Length <= max ? value : value[..(max - 1)] + "…";

    /// <summary>Makes the fixed-size ScottPlot SVG scale with its container.</summary>
    private static string ToResponsiveSvg(Plot plot, int width, int height)
    {
        var svg = plot.GetSvgXml(width, height);

        // Replace only the root <svg> tag's size - the background and clipPath
        // rectangles also carry these attributes and must keep their geometry.
        var marker = $"width=\"{width}\" height=\"{height}\"";
        var markerIndex = svg.IndexOf(marker, StringComparison.Ordinal);
        if (markerIndex >= 0)
        {
            svg = svg[..markerIndex] + "style=\"width:100%;height:auto\"" + svg[(markerIndex + marker.Length)..];
        }

        var svgIndex = svg.IndexOf("<svg", StringComparison.Ordinal);
        if (svgIndex >= 0)
        {
            svg = svg.Insert(svgIndex + 4, $" viewBox=\"0 0 {width} {height}\" preserveAspectRatio=\"xMidYMid meet\"");
        }
        return svg;
    }
}
