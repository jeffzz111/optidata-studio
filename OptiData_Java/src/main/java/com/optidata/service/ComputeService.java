package com.optidata.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/** Pure-Java compute: list scheduling, borrower risk and rental fees. */
public final class ComputeService {

    public record Job(String id, String title, int pages, int priority) {
    }

    public record Task(String jobId, String title, int scanner, int start, int end, int pages, int priority) {
    }

    public record ScannerLoad(String name, int busyDays, double utilization) {
    }

    public record Schedule(List<Task> tasks, int makespan, int totalPages,
                           List<ScannerLoad> loads, double averageUtilization) {
    }

    public record Reputation(int risk, String band, String label) {
    }

    public static final Map<Integer, String> PRIORITY_LABELS = Map.of(1, "Low", 2, "Medium", 3, "High");

    private ComputeService() {
    }

    /** Greedy list scheduling: order jobs by rule, always use the scanner that frees up first. */
    public static Schedule schedule(List<Job> jobs, int scannerCount, int pagesPerDay, String rule) {
        int scanners = Math.max(1, scannerCount);
        int speed = Math.max(1, pagesPerDay);

        List<Job> ordered = new ArrayList<>(jobs);
        Comparator<Job> comparator = switch (rule) {
            case "longest" -> Comparator.comparingInt(Job::pages).reversed()
                    .thenComparing(Comparator.comparingInt(Job::priority).reversed());
            case "shortest" -> Comparator.comparingInt(Job::pages)
                    .thenComparing(Comparator.comparingInt(Job::priority).reversed());
            default -> Comparator.comparingInt(Job::priority).reversed()
                    .thenComparing(Comparator.comparingInt(Job::pages).reversed())
                    .thenComparing(Job::title);
        };
        ordered.sort(comparator);

        int[] available = new int[scanners];
        List<Task> tasks = new ArrayList<>();
        for (Job job : ordered) {
            int chosen = 0;
            for (int i = 1; i < scanners; i++) {
                if (available[i] < available[chosen]) {
                    chosen = i;
                }
            }
            int start = available[chosen];
            int duration = Math.max(1, (int) Math.ceil(job.pages() / (double) speed));
            int end = start + duration;
            available[chosen] = end;
            tasks.add(new Task(job.id(), job.title(), chosen, start, end, job.pages(), job.priority()));
        }

        int makespan = tasks.stream().mapToInt(Task::end).max().orElse(0);
        List<ScannerLoad> loads = new ArrayList<>();
        for (int scanner = 0; scanner < scanners; scanner++) {
            int index = scanner;
            int busy = tasks.stream().filter(t -> t.scanner() == index).mapToInt(t -> t.end() - t.start()).sum();
            loads.add(new ScannerLoad("Scanner " + (char) ('A' + scanner), busy,
                    makespan == 0 ? 0 : busy / (double) makespan));
        }
        double average = loads.stream().mapToDouble(ScannerLoad::utilization).average().orElse(0);
        int totalPages = jobs.stream().mapToInt(Job::pages).sum();
        return new Schedule(tasks, makespan, totalPages, loads, average);
    }

    /** 0-100 risk score; red above 70. */
    public static Reputation scoreRisk(int overdueLoans, int lateReturns, int returnedLoans,
                                       double avgDaysLate, double fineDue) {
        double lateRatio = returnedLoans > 0 ? lateReturns / (double) returnedLoans : 0;
        double raw = Math.min(overdueLoans * 22.0, 40.0)
                + lateRatio * 45.0
                + Math.min(avgDaysLate * 1.5, 15.0)
                + (fineDue > 0 ? 10.0 : 0.0);
        int risk = (int) Math.min(100.0, Math.round(raw));

        if (risk < 25) {
            return new Reputation(risk, "excellent", "Excellent standing");
        }
        if (risk < 50) {
            return new Reputation(risk, "good", "Good standing");
        }
        if (risk <= 70) {
            return new Reputation(risk, "watch", "Watch list");
        }
        return new Reputation(risk, "high", "High risk");
    }

    public static double rentalFee(int pages) {
        return Math.max(1, (int) Math.ceil(pages / 100.0)) * 0.5;
    }
}
