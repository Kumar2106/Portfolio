export interface PipelineStep {
  /** Milliseconds after the run starts. */
  readonly delay: number;
  /** Progress bar percentage once this step is reached. */
  readonly progress: number;
  readonly log: string;
}

/** Scripted log output for the CI/CD pipeline demo. */
export const PIPELINE_STEPS: readonly PipelineStep[] = [
  { delay: 100, progress: 5, log: '➔ Starting simulated pipeline run...' },
  { delay: 400, progress: 10, log: '➔ [STAGE 1] Code Linting: npm run lint' },
  { delay: 800, progress: 20, log: '  ✔ All source files formatted correctly.' },
  { delay: 1200, progress: 25, log: '➔ [STAGE 2] JUnit Tests: mvn clean test' },
  { delay: 1700, progress: 35, log: '  ✔ Running the unit test suite' },
  { delay: 2200, progress: 45, log: '  ✔ Tests passed successfully.' },
  { delay: 2600, progress: 50, log: '➔ [STAGE 3] Dockerize: docker build -t backend:latest .' },
  { delay: 3100, progress: 60, log: '  ✔ Step 1/4: FROM openjdk:21-slim' },
  { delay: 3500, progress: 68, log: '  ✔ Step 4/4: ENTRYPOINT ["java", "-jar", "app.jar"]' },
  {
    delay: 4000,
    progress: 75,
    log: '➔ [STAGE 4] Push ECR: docker push <account-id>.dkr.ecr.<region>.amazonaws.com/backend:latest',
  },
  {
    delay: 4600,
    progress: 85,
    log: '  ✔ Image backend:latest pushed to AWS Elastic Container Registry.',
  },
  {
    delay: 5100,
    progress: 90,
    log: '➔ [STAGE 5] Deploy ECS: aws ecs update-service --cluster prod-cluster --service web',
  },
  { delay: 5700, progress: 95, log: '  ✔ Desired task count running. Rolling update finished.' },
  {
    delay: 6300,
    progress: 100,
    log: '➔ Pipeline Run SUCCESSFUL. Service healthy behind the ALB (prod-cluster/web).',
  },
];
