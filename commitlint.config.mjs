// Team convention: <type>(<scope>): <subject>, see CONTRIBUTING.md
export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "type-enum": [
      2,
      "always",
      [
        "feat",
        "fix",
        "docs",
        "style",
        "refactor",
        "perf",
        "test",
        "build",
        "ci",
        "revert",
      ],
    ],
    // The scope is optional, but must be one of these when given
    "scope-enum": [
      2,
      "always",
      [
        "api",
        "web",
        "mobile",
        "engine",
        "auth",
        "db",
        "startgg",
        "docs",
        "deps",
      ],
    ],
    "subject-max-length": [2, "always", 50],
  },
};
