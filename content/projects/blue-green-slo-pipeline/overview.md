# Zero-Downtime Blue/Green Deploy Pipeline & SLO Alerting Lab

Build the traffic-safety, SLO error-budget alerting, and container hardening gates required for reliable production deployments.

## What You Will Build

1. **Readiness & Graceful Drain Controller (`01-readiness-drain-controller`)**: Blue/green traffic router requiring consecutive readiness passes before cutover, draining in-flight connections before shutdown, and supporting healthy instant rollback.
2. **Multi-Window SLO Burn-Rate Calculator (`02-slo-burn-rate-calculator`)**: Error-budget calculator and multi-window burn-rate evaluator eliminating noisy single-window pager fatigue.
3. **Dockerfile Stage & Hardening Auditor (`03-dockerfile-stage-auditor`)**: Static Dockerfile analyzer enforcing pinned base tags/digests, multi-stage builder isolation, non-root `USER`, `COPY` over `ADD`, and `HEALTHCHECK`.

## Why It Matters

Production outages during deploys usually stem from cutting traffic to unready instances, killing active connections mid-flight, paging on noisy short error spikes, or shipping bloated root containers.
