// Runs from apps/api on the staged files of the API (see the root husky hook)
const lintStagedConfig = {
  '*.ts': ['prettier --write', 'oxlint --type-aware'],
};

export default lintStagedConfig;
