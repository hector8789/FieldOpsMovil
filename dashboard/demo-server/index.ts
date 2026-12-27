/**
 * Servidor GraphQL SIMULADO para desarrollar y demostrar el panel sin PostgreSQL.
 * Usa el mismo contrato (schema.graphql) y suscripciones reales por WebSocket,
 * pero guarda los datos en memoria y su autenticación no sirve para producción.
 * Solo escucha en localhost.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@as-integrations/express5';
import { makeExecutableSchema } from '@graphql-tools/schema';
import cors from 'cors';
import express from 'express';
import { useServer } from 'graphql-ws/use/ws';
import { WebSocketServer } from 'ws';
import { resolvers, userFromHeader, userFromToken, type Context } from './resolvers.js';

const PORT = Number(process.env.DEMO_PORT ?? 4100);
const typeDefs = readFileSync(new URL('../schema.graphql', import.meta.url), 'utf8');
const schema = makeExecutableSchema({ typeDefs, resolvers });

const app = express();
const httpServer = createServer(app);
const wsServer = new WebSocketServer({ server: httpServer, path: '/graphql' });
useServer(
  {
    schema,
    onConnect: (ctx) => userFromToken(ctx.connectionParams?.accessToken) !== null,
    context: (ctx): Context => ({ user: userFromToken(ctx.connectionParams?.accessToken) }),
  },
  wsServer,
);

const apollo = new ApolloServer<Context>({ schema });
await apollo.start();
app.use('/graphql', cors(), express.json(), expressMiddleware(apollo, {
  context: async ({ req }) => ({ user: userFromHeader(req.headers.authorization) }),
}));
httpServer.listen(PORT, '127.0.0.1', () => {
  console.log(`Servidor SIMULADO en http://localhost:${PORT}/graphql (datos en memoria)`);
});
