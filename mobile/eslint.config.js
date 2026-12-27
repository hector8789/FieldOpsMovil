const expo = require('eslint-config-expo/flat');

const globals = { jest: 'readonly' };

module.exports = [
  ...expo,
  { files: ['jest.setup.js'], languageOptions: { globals } },
  { ignores: ['dist/*', 'src/**/*generated.ts'] },
];
