package com.optidata.service;

import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/** Shared planner state (single-user demo). */
@Service
public class PlannerService {

    public record PlannerJob(String id, String title, int pages, int priority) {
    }

    private final List<PlannerJob> jobs = new ArrayList<>();
    private int scanners = 3;
    private int speed = 300;
    private String rule = "priority";
    private int nextId = 11;

    public PlannerService() {
        List.of(
                new PlannerJob("job-1", "Meditations", 254, 2),
                new PlannerJob("job-2", "The Art of War", 112, 3),
                new PlannerJob("job-3", "Dune", 620, 2),
                new PlannerJob("job-4", "War and Peace", 1225, 1),
                new PlannerJob("job-5", "Clean Code", 464, 2),
                new PlannerJob("job-6", "The Odyssey", 560, 1),
                new PlannerJob("job-7", "Sapiens", 498, 2),
                new PlannerJob("job-8", "Thinking, Fast and Slow", 499, 3),
                new PlannerJob("job-9", "The Little Prince", 96, 1),
                new PlannerJob("job-10", "Crime and Punishment", 671, 2)
        ).forEach(jobs::add);
    }

    public synchronized void configure(int scannerCount, int pagesPerDay, String schedulingRule) {
        scanners = Math.max(1, Math.min(5, scannerCount));
        speed = Math.max(50, Math.min(2000, pagesPerDay));
        if (List.of("priority", "longest", "shortest").contains(schedulingRule)) {
            rule = schedulingRule;
        }
    }

    public synchronized void add(String title, int pages, int priority) {
        if (title == null || title.isBlank() || pages <= 0) {
            return;
        }
        jobs.add(new PlannerJob("job-" + nextId++, title.trim(), pages,
                Math.max(1, Math.min(3, priority))));
    }

    public synchronized void remove(String jobId) {
        jobs.removeIf(job -> job.id().equals(jobId));
    }

    public synchronized List<PlannerJob> jobs() {
        return List.copyOf(jobs);
    }

    public synchronized int scanners() {
        return scanners;
    }

    public synchronized int speed() {
        return speed;
    }

    public synchronized String rule() {
        return rule;
    }

    public synchronized ComputeService.Schedule schedule() {
        return ComputeService.schedule(
                jobs.stream().map(job -> new ComputeService.Job(job.id(), job.title(), job.pages(), job.priority())).toList(),
                scanners, speed, rule);
    }
}
