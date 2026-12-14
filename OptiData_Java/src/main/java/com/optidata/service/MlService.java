package com.optidata.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Small, explainable machine-learning layer in pure Java:
 * k-means clustering, least-squares regression and z-score anomaly detection.
 */
public final class MlService {

    public record MemberFeature(int memberId, String name, double frequency,
                                double recencyDays, double lateRatio, double fineDue) {
    }

    public record ClusterPoint(int memberId, String name, double frequency, double recencyDays,
                               double lateRatio, double fineDue, int cluster) {
    }

    public record KMeansResult(List<ClusterPoint> points, List<String> clusterLabels,
                               List<Integer> clusterSizes) {
    }

    public record RegressionResult(double slope, double intercept, double rSquared,
                                   List<Double> forecasts) {
    }

    public record AnomalyPoint(String label, double value, double zScore) {
    }

    private MlService() {
    }

    /** k-means with deterministic farthest-first seeding over normalised features. */
    public static KMeansResult clusterBorrowers(List<MemberFeature> members, int requestedK) {
        if (members.isEmpty()) {
            return new KMeansResult(List.of(), List.of(), List.of());
        }
        int k = Math.max(1, Math.min(requestedK, members.size()));
        double[][] raw = members.stream()
                .map(m -> new double[]{m.frequency(), m.recencyDays(), m.lateRatio(), m.fineDue()})
                .toArray(double[][]::new);
        double[][] normalized = normalize(raw);

        List<double[]> centroids = new ArrayList<>();
        centroids.add(normalized[0].clone());
        while (centroids.size() < k) {
            int farthestIndex = 0;
            double farthestDistance = -1;
            for (int i = 0; i < normalized.length; i++) {
                final double[] point = normalized[i];
                double distance = centroids.stream().mapToDouble(c -> squaredDistance(point, c)).min().orElse(0);
                if (distance > farthestDistance) {
                    farthestDistance = distance;
                    farthestIndex = i;
                }
            }
            centroids.add(normalized[farthestIndex].clone());
        }

        int[] assignments = new int[normalized.length];
        for (int iteration = 0; iteration < 60; iteration++) {
            boolean changed = false;
            for (int i = 0; i < normalized.length; i++) {
                int best = 0;
                double bestDistance = Double.MAX_VALUE;
                for (int c = 0; c < centroids.size(); c++) {
                    double distance = squaredDistance(normalized[i], centroids.get(c));
                    if (distance < bestDistance) {
                        bestDistance = distance;
                        best = c;
                    }
                }
                if (assignments[i] != best) {
                    assignments[i] = best;
                    changed = true;
                }
            }
            if (!changed && iteration > 0) {
                break;
            }
            for (int c = 0; c < centroids.size(); c++) {
                final int cluster = c;
                List<Integer> membersOfCluster = new ArrayList<>();
                for (int i = 0; i < normalized.length; i++) {
                    if (assignments[i] == cluster) {
                        membersOfCluster.add(i);
                    }
                }
                if (membersOfCluster.isEmpty()) {
                    continue;
                }
                for (int d = 0; d < centroids.get(c).length; d++) {
                    final int dimension = d;
                    centroids.get(c)[d] = membersOfCluster.stream()
                            .mapToDouble(i -> normalized[i][dimension]).average().orElse(0);
                }
            }
        }

        List<ClusterPoint> points = new ArrayList<>();
        for (int i = 0; i < members.size(); i++) {
            MemberFeature m = members.get(i);
            points.add(new ClusterPoint(m.memberId(), m.name(), m.frequency(), m.recencyDays(),
                    m.lateRatio(), m.fineDue(), assignments[i]));
        }
        points.sort(Comparator.comparingInt(ClusterPoint::cluster)
                .thenComparing(Comparator.comparingDouble(ClusterPoint::frequency).reversed()));

        List<Integer> orderedByStrength = new ArrayList<>();
        for (int c = 0; c < k; c++) {
            final int cluster = c;
            double strength = points.stream().filter(p -> p.cluster() == cluster)
                    .mapToDouble(ClusterPoint::frequency).average().orElse(0);
            orderedByStrength.add(cluster);
            orderedByStrength.sort((a, b) -> Double.compare(strengthOf(points, b), strengthOf(points, a)));
        }

        List<String> labels = new ArrayList<>();
        for (int i = 0; i < k; i++) {
            labels.add("");
        }
        for (int rank = 0; rank < orderedByStrength.size(); rank++) {
            int cluster = orderedByStrength.get(rank);
            labels.set(cluster, switch (k) {
                case 1 -> "All borrowers";
                case 2 -> rank == 0 ? "Active" : "Low activity";
                default -> switch (rank) {
                    case 0 -> "Champions";
                    case 1 -> "Regulars";
                    default -> "At risk";
                };
            });
        }

        List<Integer> sizes = new ArrayList<>();
        for (int c = 0; c < k; c++) {
            final int cluster = c;
            sizes.add((int) points.stream().filter(p -> p.cluster() == cluster).count());
        }
        return new KMeansResult(points, labels, sizes);
    }

    private static double strengthOf(List<ClusterPoint> points, int cluster) {
        return points.stream().filter(p -> p.cluster() == cluster)
                .mapToDouble(ClusterPoint::frequency).average().orElse(0);
    }

    /** Ordinary least squares over x = 0..n-1 plus future forecasts. */
    public static RegressionResult linearRegression(List<Double> values, int forecastCount) {
        if (values.size() < 2) {
            double only = values.isEmpty() ? 0 : values.get(0);
            List<Double> flat = new ArrayList<>();
            for (int i = 0; i < forecastCount; i++) {
                flat.add(only);
            }
            return new RegressionResult(0, only, 0, flat);
        }
        int n = values.size();
        double meanX = (n - 1) / 2.0;
        double meanY = values.stream().mapToDouble(Double::doubleValue).average().orElse(0);
        double covariance = 0;
        double varianceX = 0;
        for (int i = 0; i < n; i++) {
            covariance += (i - meanX) * (values.get(i) - meanY);
            varianceX += (i - meanX) * (i - meanX);
        }
        double slope = varianceX == 0 ? 0 : covariance / varianceX;
        double intercept = meanY - slope * meanX;

        double total = 0;
        double residual = 0;
        for (int i = 0; i < n; i++) {
            double predicted = intercept + slope * i;
            total += (values.get(i) - meanY) * (values.get(i) - meanY);
            residual += (values.get(i) - predicted) * (values.get(i) - predicted);
        }
        double rSquared = total == 0 ? 0 : 1 - residual / total;

        List<Double> forecasts = new ArrayList<>();
        for (int i = 0; i < forecastCount; i++) {
            forecasts.add(intercept + slope * (n + i));
        }
        return new RegressionResult(slope, intercept, rSquared, forecasts);
    }

    /** Points more than 1.5 standard deviations from the mean. */
    public static List<AnomalyPoint> detectAnomalies(List<String> labels, List<Double> values,
                                                     double threshold) {
        if (values.size() < 3) {
            return List.of();
        }
        double mean = values.stream().mapToDouble(Double::doubleValue).average().orElse(0);
        double variance = values.stream().mapToDouble(v -> (v - mean) * (v - mean)).average().orElse(0);
        double std = Math.sqrt(variance);
        if (std == 0) {
            return List.of();
        }
        List<AnomalyPoint> anomalies = new ArrayList<>();
        for (int i = 0; i < values.size(); i++) {
            double z = (values.get(i) - mean) / std;
            if (Math.abs(z) >= threshold) {
                anomalies.add(new AnomalyPoint(labels.get(i), values.get(i), z));
            }
        }
        anomalies.sort(Comparator.comparingDouble((AnomalyPoint a) -> Math.abs(a.zScore())).reversed());
        return anomalies;
    }

    private static double squaredDistance(double[] a, double[] b) {
        double sum = 0;
        for (int i = 0; i < a.length; i++) {
            sum += (a[i] - b[i]) * (a[i] - b[i]);
        }
        return sum;
    }

    private static double[][] normalize(double[][] rows) {
        int dimensions = rows[0].length;
        double[][] result = new double[rows.length][dimensions];
        for (int d = 0; d < dimensions; d++) {
            double min = Double.MAX_VALUE;
            double max = -Double.MAX_VALUE;
            for (double[] row : rows) {
                min = Math.min(min, row[d]);
                max = Math.max(max, row[d]);
            }
            double span = max - min;
            for (int i = 0; i < rows.length; i++) {
                result[i][d] = span == 0 ? 0 : (rows[i][d] - min) / span;
            }
        }
        return result;
    }
}
