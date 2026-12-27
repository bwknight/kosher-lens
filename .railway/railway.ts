import { defineRailway, github, postgres, project, service, volume } from "railway/iac";

export default defineRailway(() => {
  const db = postgres("postgres");
  // Keep these as they are: changing the region or shrinking the volume can lose photos.
  const photos = volume("photos", { region: "iad", sizeMB: 500 });
  const api = service("api", {
    source: github("bwknight/kosher-lens", { branch: "ver2" }),
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile", watchPatterns: ["server/**", "admin/**", "web/**", "Dockerfile", ".dockerignore"] },
    healthcheck: "/health",
    healthcheckTimeout: 120,
    env: {
      DATABASE_URL: db.env.DATABASE_URL,
      AI_DAILY_BUDGET_USD: "10",
      // Sign-in name for the first admin. The password is generated once; read it in the service's Variables tab.
      ADMIN_EMAIL: "admin@kosherlens.app",
      ADMIN_PASSWORD: { generator: "${{secret(24)}}" },
    },
    // The photo volume can attach to one instance only, so keep a single replica.
    volumeMounts: { "/data": photos },
  });
  return project("KosherLens 2", {
    // Set by hand in Railway, never in this file.
    variables: { ignore: ["api/ANTHROPIC_API_KEY"] },
    resources: [db, photos, api],
  });
});
