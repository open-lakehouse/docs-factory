#!/usr/bin/env bash
# try_storage.sh — register an S3-compatible bucket with Unity Catalog and read
# and write a table through credentials the catalog vends.
# Run:      from uc-docs-env/uc-local, once the stack is up (`docker compose up -d --wait`
#           with UC_SERVER_CREDENTIAL_ENCRYPTION_KEY exported):
#           bash try_storage.sh
# Needs:    the uc-local environment running (Unity Catalog, PostgreSQL, RustFS),
#           uv (for a one-off AWS CLI that creates the bucket).
# Verified: 2026-12-15 on uc-local (Unity Catalog 0.8.0, RustFS 1.0.6), from a
#           fresh start.
set -euo pipefail

# --8<-- [start:cli]
# The CLI ships in the server image. The store answers at http://s3.uc-local.localhost:9000
# both inside the stack and on the host.
uc() { docker compose exec -T unitycatalog bin/uc "$@"; }
# --8<-- [end:cli]

# --8<-- [start:bucket]
AWS_ACCESS_KEY_ID=rustfs-root AWS_SECRET_ACCESS_KEY=rustfs-root-secret \
  uvx --from awscli aws --endpoint-url http://s3.uc-local.localhost:9000 --region us-east-1 \
  s3 mb s3://lakehouse
# --8<-- [end:bucket]

# --8<-- [start:credential]
uc credential create \
  --name lakehouse_storage \
  --s3_access_key_id rustfs-root \
  --s3_secret_access_key rustfs-root-secret \
  --s3_role_arn arn:aws:iam::000000000000:role/local-storage
# --8<-- [end:credential]

# --8<-- [start:location]
uc external_location create \
  --name lakehouse \
  --url s3://lakehouse \
  --credential_name lakehouse_storage \
  --endpoint http://s3.uc-local.localhost:9000 \
  --path_style_access true
# --8<-- [end:location]

# --8<-- [start:catalog]
uc catalog create --name shop --storage_root s3://lakehouse/managed
uc schema create --catalog shop --name sales
# --8<-- [end:catalog]

# --8<-- [start:table]
uc table create \
  --full_name shop.sales.orders \
  --columns "id INT, item STRING" \
  --storage_location s3://lakehouse/tables/orders
uc table write --full_name shop.sales.orders
uc table read --full_name shop.sales.orders
# --8<-- [end:table]
