-- Migracion: S3 -> IPFS/Pinata
ALTER TABLE contracts RENAME COLUMN s3_key TO ipfs_cid;
ALTER TABLE contracts RENAME COLUMN s3_url TO ipfs_url;
ALTER TABLE contracts ALTER COLUMN ipfs_cid TYPE VARCHAR(100);
