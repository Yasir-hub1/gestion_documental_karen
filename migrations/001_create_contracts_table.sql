CREATE TYPE contract_status AS ENUM (
  'PENDING_BLOCKCHAIN',
  'CONFIRMED',
  'FAILED',
  'VERIFIED_OK',
  'VERIFIED_TAMPERED'
);

CREATE TABLE IF NOT EXISTS contracts (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id      VARCHAR(100) NOT NULL UNIQUE,
  hash_documento   CHAR(64)     NOT NULL,
  s3_key           VARCHAR(500) NOT NULL,
  s3_url           TEXT,
  tx_hash          CHAR(66),
  block_number     INTEGER,
  status           contract_status NOT NULL DEFAULT 'PENDING_BLOCKCHAIN',
  retry_count      INTEGER      NOT NULL DEFAULT 0,
  last_error       TEXT,
  cliente_id       VARCHAR(100) NOT NULL,
  vehiculo_id      VARCHAR(100) NOT NULL,
  reserva_id       VARCHAR(100) NOT NULL,
  confirmed_at     TIMESTAMPTZ,
  last_verified_at TIMESTAMPTZ,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contracts_contrato_id ON contracts(contrato_id);
CREATE INDEX IF NOT EXISTS idx_contracts_status ON contracts(status);
CREATE INDEX IF NOT EXISTS idx_contracts_reserva_id ON contracts(reserva_id);
CREATE INDEX IF NOT EXISTS idx_contracts_cliente_id ON contracts(cliente_id);
