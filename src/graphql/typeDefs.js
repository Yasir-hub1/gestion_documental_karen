const typeDefs = `#graphql
  scalar DateTime

  enum ContractStatus {
    PENDING_BLOCKCHAIN
    CONFIRMED
    FAILED
    VERIFIED_OK
    VERIFIED_TAMPERED
  }

  enum VerificationSource {
    cache
    database
    blockchain
  }

  type Contract {
    id: ID!
    contratoId: ID!
    hashDocumento: String!
    ipfsCid: String!
    ipfsUrl: String
    downloadUrl: String!
    txHash: String
    blockNumber: Int
    status: ContractStatus!
    retryCount: Int!
    clienteId: String!
    vehiculoId: String!
    reservaId: String!
    confirmedAt: DateTime
    lastVerifiedAt: DateTime
    createdAt: DateTime!
    updatedAt: DateTime!
    blockchain: BlockchainRecord
  }

  type BlockchainRecord {
    contratoId: ID!
    hashDocumento: String!
    timestamp: DateTime!
    registradoPor: String!
    red: String!
  }

  type Pagination {
    total: Int!
    page: Int!
    limit: Int!
    totalPages: Int!
  }

  type ContractConnection {
    nodes: [Contract!]!
    pagination: Pagination!
  }

  input ContractFilterInput {
    status: ContractStatus
    clienteId: String
    reservaId: String
  }

  input RegisterContractInput {
    """UUID v4 del contrato en el sistema documental"""
    contratoId: ID!
    clienteId: String!
    vehiculoId: String!
    reservaId: String!
    """PDF codificado en base64"""
    pdfBase64: String!
  }

  type RegisterContractPayload {
    message: String!
    contract: Contract!
  }

  type VerifyContractPayload {
    message: String!
    contratoId: ID!
    integro: Boolean!
    fuente: VerificationSource!
    hashDocumento: String!
    txHash: String
    registradoEn: DateTime
    verificadoEn: DateTime!
  }

  type Query {
    """Obtiene un contrato por contratoId"""
    contract(contratoId: ID!, includeBlockchain: Boolean = false): Contract!

    """Lista contratos con filtros y paginacion"""
    contracts(filter: ContractFilterInput, page: Int = 1, limit: Int = 10): ContractConnection!

    """Contratos pendientes o fallidos en blockchain"""
    pendingContracts: [Contract!]!
  }

  type Mutation {
    """Registra PDF en IPFS (Pinata) y hash en blockchain"""
    registerContract(input: RegisterContractInput!): RegisterContractPayload!

    """Verifica integridad del documento"""
    verifyContract(contratoId: ID!, recalculate: Boolean = false): VerifyContractPayload!
  }
`;

module.exports = typeDefs;
