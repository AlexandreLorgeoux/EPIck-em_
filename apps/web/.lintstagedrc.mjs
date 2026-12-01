// Runs from apps/web on the staged files of the web app (see the root husky hook)
const lintStagedConfig = {
  "*.{ts,tsx,mjs}": ["eslint --fix", "prettier --write"],
  "*.css": ["prettier --write"],
};

export default lintStagedConfig;
