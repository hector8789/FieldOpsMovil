// Copia el SDL compartido a un módulo TypeScript, para que el servidor simulado lo ejecute dentro de la app.
import { readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../../docs/schema.graphql', import.meta.url);
const target = new URL('../src/mocks/schema.generated.ts', import.meta.url);

const sdl = readFileSync(source, 'utf8');
writeFileSync(
  target,
  `// Generado desde docs/schema.graphql con \`npm run codegen\`. No editar.\nexport const typeDefs = ${JSON.stringify(sdl)};\n`,
);
