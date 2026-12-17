# Environment `uc-vast` — no gateway

## Direct endpoints

| Module | Service | Endpoint | Host URL |
| --- | --- | --- | --- |
| `unity-catalog-oss` | `unitycatalog` | `rest` | http://localhost:8080/api/2.1/unity-catalog |
| `unity-catalog-oss` | `unitycatalog` | `rest_alias` | http://localhost:8080/unity-catalog |

## Services

| Module | Service | Role | Placement | Endpoints |
| --- | --- | --- | --- | --- |
| `postgres` | `db` | `relational_db` | container `db` | sql:5432 |
| `unity-catalog-oss` | `unitycatalog` | `data_catalog` | container `unitycatalog` | rest:8080, rest_alias:8080 |
| `vast` | `s3` | `object_store` | external `https://vast-tenant-vip.example.com` | s3:443 |

## Hosted resources

Provided outside the stack: README.md walks through creating the listed resources
and setting the secrets before the stack starts.

| Module | Vendor | Cloud | Reached at | Must exist | Secrets |
| --- | --- | --- | --- | --- | --- |
| `vast` | VAST | — | `https://vast-tenant-vip.example.com` | `lake` | `VAST_S3_ACCESS_KEY_ID`, `VAST_S3_ENDPOINT`, `VAST_S3_ROLE_ARN`, `VAST_S3_SECRET_ACCESS_KEY` |
