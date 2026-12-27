import type { CodegenConfig } from '@graphql-codegen/cli';

// El contrato vive en ../docs/schema.graphql. `npm run schema:sync` lo copia aquí.
const config: CodegenConfig = {
  schema: './schema.graphql',
  documents: ['src/graphql/operations.ts'],
  generates: {
    './src/graphql/generated/': {
      preset: 'client',
      presetConfig: { fragmentMasking: false },
      config: {
        useTypeImports: true,
        enumsAsTypes: true,
        strictScalars: true,
        scalars: { DateTime: 'string' },
      },
    },
  },
};
export default config;
