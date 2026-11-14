import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  reporter: [["list"], ["junit", { outputFile: "reports/e2e-junit.xml" }]],
  use: {
    channel: "chrome",                       // Google Chrome has H.264/AAC; bundled Chromium does not
    viewport: { width: 1920, height: 1080 }, // TV canvas
    baseURL: "http://localhost:4173",
    trace: "retain-on-failure",
  },
  webServer: [
    { command: "npm run build && npx vite preview --port 4173 --strictPort", port: 4173, reuseExistingServer: true },
    // The real license server (dev mode: test keys, dev entitlement endpoint). Built by fc-drm-server's buildFatJar.
    { command: "java -jar build/libs/fc-drm-server-all.jar", cwd: "../fc-drm-server", url: "http://localhost:8090/health",
      reuseExistingServer: true, env: { DRM_ENV: "dev", DRM_AUDIT_FILE: "/tmp/fc-e2e.audit.jsonl", PATH: `${process.env.JAVA_HOME ? process.env.JAVA_HOME + "/bin:" : ""}${process.env.PATH}` } },
    // The real QoE ingest service: the E2E checks that events actually arrive.
    { command: "java -jar build/libs/fc-qoe-ingest-all.jar", cwd: "../fc-qoe-ingest", url: "http://localhost:8092/health",
      reuseExistingServer: true, env: { QOE_ENV: "dev", QOE_EVENTS_FILE: "/tmp/fc-e2e.events.jsonl", PATH: `${process.env.JAVA_HOME ? process.env.JAVA_HOME + "/bin:" : ""}${process.env.PATH}` } },
  ],
});
