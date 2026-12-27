import type { CodegenConfig } from "@graphql-codegen/cli";

const config: CodegenConfig = {
  schema: "../docs/schema.graphql",
  generates: {
    "src/generated/graphql.ts": {
      plugins: ["typescript", "typescript-resolvers"],
      config: {
        contextType: "../graphql/context.js#GraphQLContext",
        useTypeImports: true,
        enumsAsTypes: true,
        scalars: { DateTime: "Date", ID: "string" },
        mappers: {
          User: "./prisma/client.js#User as UserRow",
          Organization: "./prisma/client.js#Organization as OrganizationRow",
          Customer: "./prisma/client.js#Customer as CustomerRow",
          ServiceOrder: "./prisma/client.js#ServiceOrder as ServiceOrderRow",
          ServiceOrderEvent: "./prisma/client.js#ServiceOrderEvent as ServiceOrderEventRow",
          Evidence: "./prisma/client.js#Evidence as EvidenceRow",
        },
      },
    },
  },
};
export default config;
