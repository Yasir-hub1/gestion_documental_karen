const { ApolloServer } = require("@apollo/server");
const { expressMiddleware } = require("@as-integrations/express5");
const {
  ApolloServerPluginLandingPageLocalDefault
} = require("@apollo/server/plugin/landingPage/default");
const typeDefs = require("./typeDefs");
const resolvers = require("./resolvers");
const { buildContext } = require("./context");
const { formatGraphQLError } = require("./errors");

function createApolloServer() {
  return new ApolloServer({
    typeDefs,
    resolvers,
    introspection: process.env.NODE_ENV !== "production",
    formatError: formatGraphQLError,
    plugins: [
      ApolloServerPluginLandingPageLocalDefault({
        embed: true,
        includeCookies: false
      })
    ]
  });
}

async function mountGraphQL(app) {
  const server = createApolloServer();
  await server.start();

  app.use(
    "/graphql",
    expressMiddleware(server, {
      context: buildContext
    })
  );

  return server;
}

module.exports = { createApolloServer, mountGraphQL };
